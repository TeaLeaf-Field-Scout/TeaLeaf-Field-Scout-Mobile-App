import {
  dismissApproximateGuidance,
  isApproximateGuidanceDismissed,
  readLocationPermissionLevel,
  resetApproximateGuidance,
  setLocationPermissionLevelReader,
  subscribeApproximateGuidance,
} from '../capture/locationPermissionLevel';

/** P5: the read-only permission level holder and the in-memory dismissal. Pure state, no native code. */

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

afterEach(() => {
  setLocationPermissionLevelReader(null);
  resetApproximateGuidance();
});

describe('readLocationPermissionLevel', () => {
  test('is unknown with no reader', async () => {
    expect(await readLocationPermissionLevel()).toBe('unknown');
  });

  test.each(['precise', 'approximate', 'none'] as const)('passes %s through', async level => {
    setLocationPermissionLevelReader(async () => level);
    expect(await readLocationPermissionLevel()).toBe(level);
  });

  test('a throwing or invalid reader is unknown (never an exception, never a guess)', async () => {
    setLocationPermissionLevelReader(async () => {
      throw new Error('boom');
    });
    expect(await readLocationPermissionLevel()).toBe('unknown');
    setLocationPermissionLevelReader((async () => 'coarse-ish') as never);
    expect(await readLocationPermissionLevel()).toBe('unknown');
  });
});

describe('dismissal (in memory only)', () => {
  test('starts not dismissed, dismisses once, notifies subscribers once, and resets', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeApproximateGuidance(listener);
    expect(isApproximateGuidanceDismissed()).toBe(false);
    dismissApproximateGuidance();
    dismissApproximateGuidance();
    expect(isApproximateGuidanceDismissed()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    resetApproximateGuidance();
    expect(isApproximateGuidanceDismissed()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('the module stays passive', () => {
  test('imports nothing and has no request, storage or native code', () => {
    const source: string = fs.readFileSync(path.join(__dirname, '..', 'capture', 'locationPermissionLevel.ts'), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bimport\b|\brequire\s*\(/);
    expect(code).not.toMatch(/request|AsyncStorage|localStorage|PermissionsAndroid|react-native|Geolocation/);
  });
});
