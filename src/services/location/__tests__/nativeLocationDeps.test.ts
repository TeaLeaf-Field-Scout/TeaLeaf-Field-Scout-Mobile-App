/**
 * F3.3-C: the native bindings, with the native modules mocked (no device, no GPS).
 */

import { PermissionsAndroid, Platform } from 'react-native';
import { getCapturePorts, setCapturePorts } from '../../../features/observations/capture/ports';

const mockSetRNConfiguration = jest.fn();
const mockRequestAuthorization = jest.fn();
const mockGetCurrentPosition = jest.fn();
jest.mock('@react-native-community/geolocation', () => ({
  __esModule: true,
  default: {
    setRNConfiguration: (...args: unknown[]) => mockSetRNConfiguration(...args),
    requestAuthorization: (...args: unknown[]) => mockRequestAuthorization(...args),
    getCurrentPosition: (...args: unknown[]) => mockGetCurrentPosition(...args),
  },
}));

import { createNativeLocationDeps, readNativeLocationPermissionLevel, registerNativeLocationPort } from '../nativeLocationDeps';
import {
  readLocationPermissionLevel,
  setLocationPermissionLevelReader,
} from '../../../features/observations/capture/locationPermissionLevel';

const FINE = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
const COARSE = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const repo = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', ...parts), 'utf8');
/** Source text without comments (the files explain themselves in comments). */
const code = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

beforeEach(() => {
  jest.restoreAllMocks();
  mockSetRNConfiguration.mockClear();
  mockRequestAuthorization.mockClear();
  mockGetCurrentPosition.mockClear();
});
afterEach(() => setCapturePorts(null));

describe('Android permission bindings', () => {
  test('isGranted checks the right permission and never prompts', async () => {
    const check = jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    const request = jest.spyOn(PermissionsAndroid, 'requestMultiple');
    const deps = createNativeLocationDeps();
    expect(await deps.androidPermissions!.isGranted('precise')).toBe(true);
    expect(await deps.androidPermissions!.isGranted('approximate')).toBe(true);
    expect(check).toHaveBeenNthCalledWith(1, FINE);
    expect(check).toHaveBeenNthCalledWith(2, COARSE);
    expect(request).not.toHaveBeenCalled();
  });

  test('request asks for fine and coarse together, once, and maps every outcome', async () => {
    const request = jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [FINE]: 'never_ask_again',
      [COARSE]: 'denied',
    } as never);
    const result = await createNativeLocationDeps().androidPermissions!.request();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith([FINE, COARSE]);
    expect(result).toEqual({ precise: 'never_ask_again', approximate: 'denied' });
    request.mockResolvedValue({ [FINE]: 'granted', [COARSE]: 'granted' } as never);
    expect(await createNativeLocationDeps().androidPermissions!.request()).toEqual({ precise: 'granted', approximate: 'granted' });
  });
});

describe('position and authorisation bindings', () => {
  test('getCurrentPosition configures the Android location provider once and passes the options through', () => {
    const deps = createNativeLocationDeps();
    const success = jest.fn();
    const error = jest.fn();
    const options = { timeout: 30_000, maximumAge: 0, enableHighAccuracy: true };
    deps.getCurrentPosition(options, success, error);
    deps.getCurrentPosition(options, success, error);
    expect(mockGetCurrentPosition).toHaveBeenCalledTimes(2);
    expect(mockGetCurrentPosition).toHaveBeenCalledWith(success, error, options);
    // Configured at most once per app run (it may already have been configured by an earlier test).
    expect(mockSetRNConfiguration.mock.calls.length).toBeLessThanOrEqual(1);
    for (const [config] of mockSetRNConfiguration.mock.calls) {
      expect(config).toEqual({ skipPermissionRequests: false, authorizationLevel: 'whenInUse', locationProvider: 'android' });
    }
  });

  test('iOS authorisation resolves on success and rejects on refusal', async () => {
    mockRequestAuthorization.mockImplementationOnce((ok: () => void) => ok());
    await expect(createNativeLocationDeps().requestIosAuthorization!()).resolves.toBeUndefined();
    mockRequestAuthorization.mockImplementationOnce((_ok: () => void, fail: (e: unknown) => void) => fail({ code: 1 }));
    await expect(createNativeLocationDeps().requestIosAuthorization!()).rejects.toEqual({ code: 1 });
  });

  test('the platform and clock come from React Native and Date', () => {
    const deps = createNativeLocationDeps();
    expect(deps.platform).toBe(Platform.OS);
    const spy = jest.spyOn(Date, 'now').mockReturnValue(1234);
    expect(deps.now()).toBe(1234);
    spy.mockRestore();
  });
});

describe('registration', () => {
  test('registerNativeLocationPort replaces only the location port, and asks for nothing by itself', () => {
    const before = getCapturePorts();
    const check = jest.spyOn(PermissionsAndroid, 'check');
    const request = jest.spyOn(PermissionsAndroid, 'requestMultiple');
    registerNativeLocationPort();
    const after = getCapturePorts();
    expect(after.location).not.toBe(before.location);
    expect(after.camera).toBe(before.camera);
    expect(after.photoCheck).toBe(before.photoCheck);
    expect(check).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(mockGetCurrentPosition).not.toHaveBeenCalled();
  });
});

describe('scope and configuration', () => {
  test('only the two location files import the native libraries; the capture feature and the UI never do', () => {
    const adapter = code(repo('src', 'services', 'location', 'NativeLocationPort.ts'));
    expect(adapter).not.toMatch(/react-native|@react-native-community/);
    const step = code(repo('src', 'features', 'observations', 'screens', 'LocationStep.tsx'));
    expect(step).not.toMatch(/PermissionsAndroid|@react-native-community|Geolocation/);
    for (const file of ['ports.ts', 'session.ts', 'captureReducer.ts', 'useCaptureSession.ts']) {
      expect(code(repo('src', 'features', 'observations', 'capture', file))).not.toMatch(/PermissionsAndroid|@react-native-community|Geolocation\./);
    }
  });

  test('Android: foreground location only (fine and coarse), no background location and no foreground service', () => {
    const manifest = code(repo('android', 'app', 'src', 'main', 'AndroidManifest.xml'));
    expect(manifest).toMatch(/android\.permission\.ACCESS_FINE_LOCATION/);
    expect(manifest).toMatch(/android\.permission\.ACCESS_COARSE_LOCATION/);
    expect(manifest).not.toMatch(/ACCESS_BACKGROUND_LOCATION|FOREGROUND_SERVICE/);
  });

  test('iOS: a non-empty when-in-use description and no background location mode or "always" key', () => {
    const plist = code(repo('ios', 'TeaLeafFieldScoutFoundation', 'Info.plist'));
    const match = /<key>NSLocationWhenInUseUsageDescription<\/key>\s*<string>([^<]*)<\/string>/.exec(plist);
    expect(match && match[1].trim().length).toBeGreaterThan(10);
    expect(plist).not.toMatch(/NSLocationAlways|UIBackgroundModes|location<\/string>/);
  });

  test('the dependency is pinned', () => {
    const pkg = JSON.parse(repo('package.json')) as { dependencies: Record<string, string> };
    expect(pkg.dependencies['@react-native-community/geolocation']).toBe('3.4.0');
  });

  test('the app registers the adapter at start-up, in the entry file only', () => {
    expect(repo('index.js')).toMatch(/registerNativeLocationPort\(\);/);
    expect(repo('src', 'app', 'App.tsx')).not.toMatch(/registerNativeLocationPort/);
  });
});

describe('P5: the read-only permission level', () => {
  const grant = (fine: boolean, coarse: boolean) =>
    jest.spyOn(PermissionsAndroid, 'check').mockImplementation(async permission => (permission === FINE ? fine : coarse));
  // The Jest preset runs as iOS: the Android reading needs the platform switched for the test.
  const originalOs = Platform.OS;
  const setOs = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  beforeEach(() => setOs('android'));
  afterEach(() => setOs(originalOs));

  test.each([
    [true, true, 'precise'],
    [true, false, 'precise'],
    [false, true, 'approximate'],
    [false, false, 'none'],
  ] as const)('fine=%s coarse=%s -> %s, and nothing is ever requested', async (fine, coarse, level) => {
    grant(fine, coarse);
    const request = jest.spyOn(PermissionsAndroid, 'requestMultiple');
    const requestSingle = jest.spyOn(PermissionsAndroid, 'request');
    expect(await readNativeLocationPermissionLevel()).toBe(level);
    expect(request).not.toHaveBeenCalled();
    expect(requestSingle).not.toHaveBeenCalled();
  });

  test('not Android: unknown, and no check is made', async () => {
    const check = jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    setOs('ios');
    expect(await readNativeLocationPermissionLevel()).toBe('unknown');
    expect(check).not.toHaveBeenCalled();
  });

  test('registering the adapter also registers the read-only reader', async () => {
    grant(false, true);
    setLocationPermissionLevelReader(null);
    registerNativeLocationPort();
    expect(await readLocationPermissionLevel()).toBe('approximate');
    setLocationPermissionLevelReader(null);
  });
});
