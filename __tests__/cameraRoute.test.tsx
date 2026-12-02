/**
 * @format
 * The `Camera` route (Camera module, phase C4), through the REAL root navigator, signed in, with the Jest
 * stand-in for the native library. Nothing here touches a camera, a prompt or a device.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import i18n from '../src/i18n';
import { useAuthStore } from '../src/features/auth/authStore';
import { FLOW_ROUTE_NAMES } from '../src/navigation/routes';
import { RootNavigator } from '../src/navigation/RootNavigator';
import type { RootStackParamList } from '../src/navigation/types';
import { AppState } from 'react-native';
import { discardCaptureSession, dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { getPhotoMetadata, photoMetadataCount, resetPhotoMetadataStoreForTests } from '../src/services/camera/photoMetadataStore';
import { resetCameraFsLoaderForTests } from '../src/services/camera/loadCameraFs';
import { hasCaptureController, resetCaptureControllerForTests } from '../src/services/camera/captureControllerRegistry';
import { getCapturePorts, setCapturePorts } from '../src/features/observations/capture/ports';
import { registerNativeCameraPort } from '../src/services/camera/registerNativeCameraPort';
import { resetCameraNativeLoadersForTests } from '../src/services/camera/loadCameraNative';

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): {
  readFileSync(file: string, encoding: 'utf8'): string;
  readdirSync(dir: string, options: { withFileTypes: true }): Array<{ name: string; isDirectory(): boolean }>;
};
declare function require(id: 'path'): { join(...parts: string[]): string; sep: string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const { __mock } = require('react-native-vision-camera') as {
  __mock: { reset(): void; setPermission(status: string): void; state: { cameras: unknown[]; requests: number } };
};

jest.setTimeout(30000);

type R = ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const ref = createNavigationContainerRef<RootStackParamList>();
const mounted: R[] = [];

function Harness() {
  return (
    <SafeAreaProvider>
      <NavigationContainer ref={ref}>
        <RootNavigator />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

async function render(): Promise<R> {
  let renderer!: R;
  await act(async () => {
    renderer = ReactTestRenderer.create(<Harness />);
  });
  mounted.push(renderer);
  return renderer;
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) {
      await Promise.resolve();
    }
  });
}

async function openCamera(params?: RootStackParamList['Camera']) {
  await act(async () => {
    ref.navigate('Camera', params);
  });
  await flush();
}

const hasId = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const texts = (r: R) =>
  r.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')))
    .join(' | ');

beforeEach(async () => {
  useAuthStore.setState({ signedIn: true });
  __mock.reset();
  resetCaptureControllerForTests();
  resetCameraNativeLoadersForTests();
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
  resetCameraFsLoaderForTests();
  installFakeFiles();
  captureMock().mockReset();
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  await act(async () => {
    while (mounted.length) {
      mounted.pop()!.unmount();
    }
    await new Promise<void>(resolve => setTimeout(resolve, 100));
  });
  resetCaptureSession();
});

// ---- C6.2 helpers: the REAL handler, pipeline, staging and sink run; only the native library and RNFS are stand-ins ----
const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;
const TEMP = '/data/user/0/mock/cache/VisionCamera_1.jpg';
const STAGING_DIR = '/data/user/0/mock/files/photos/staging/';
let files = new Map<string, number>();

/** A tiny in-memory file system behind the RNFS stand-in: what the pipeline stages and removes is observable. */
function installFakeFiles() {
  files = new Map();
  (RNFS.exists as jest.Mock).mockImplementation(async (p: string) => files.has(p));
  (RNFS.stat as jest.Mock).mockImplementation(async (p: string) => {
    const size = files.get(p);
    if (size === undefined) throw new Error('ENOENT');
    return { size };
  });
  (RNFS.read as jest.Mock).mockImplementation(async () => '/9j/');
  (RNFS.mkdir as jest.Mock).mockImplementation(async () => undefined);
  (RNFS.moveFile as jest.Mock).mockImplementation(async (from: string, to: string) => {
    const size = files.get(from);
    if (size === undefined) throw new Error('ENOENT');
    files.set(to, size);
    files.delete(from);
  });
  (RNFS.unlink as jest.Mock).mockImplementation(async (p: string) => {
    files.delete(p);
  });
}

type CaptureMock = jest.Mock;
const captureMock = () => (__mock as unknown as { state: { photoOutput: { capturePhotoToFile: CaptureMock } } }).state.photoOutput.capturePhotoToFile;

/** Makes the native capture write a temporary file and answer like VisionCamera does. */
function nativeCaptureWritesPhoto() {
  captureMock().mockImplementation(async () => {
    files.set(TEMP, 4000);
    return { filePath: TEMP, width: 1440, height: 1920, orientation: 'right', isMirrored: false };
  });
}

const shutter = (r: R) => r.root.findAll(n => n.props.testID === 'camera-shutter' && typeof n.type === 'string')[0];
const shutterDisabled = (r: R) => shutter(r).props.accessibilityState.disabled === true;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
  });
}

async function openReadyCamera(r: R, params?: RootStackParamList['Camera']) {
  await openCamera(params);
  await act(async () => {
    (__mock as unknown as { lastCamera(): { onStarted(): void } }).lastCamera().onStarted();
  });
  expect(shutterDisabled(r)).toBe(false);
}

/** The accessibility label of a control (the camera controls are icons since C6.8, so their words live here). */
const labelOf = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0].props.accessibilityLabel as string;

/** The camera's own Back button. */
async function pressCameraBack(r: R) {
  await act(async () => {
    r.root.findAll(n => n.props.testID === 'camera-back' && typeof n.props.onPress === 'function')[0].props.onPress();
  });
  await settle();
}

async function pressShutter(r: R) {
  await act(async () => {
    const node = r.root.findAll(n => n.props.testID === 'camera-shutter' && typeof n.props.onPress === 'function')[0];
    node.props.onPress();
  });
  await settle();
}

const sessionPhotos = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.photos.items : [];
};
const stagedFiles = () => [...files.keys()].filter(p => p.startsWith(STAGING_DIR));

describe('registration', () => {
  test('Camera is registered in the root stack OUTSIDE the placeholder registry (the flow-route list does not contain it)', () => {
    expect(FLOW_ROUTE_NAMES).toHaveLength(21); // 18 + the three Review Requests routes (Batch 8)
    expect(FLOW_ROUTE_NAMES as readonly string[]).not.toContain('Camera');
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'navigation', 'RootNavigator.tsx'), 'utf8');
    expect(source).toMatch(/<Stack\.Screen name="Camera" component=\{CameraRouteScreen\}/);
    // the registry-driven registration is still the original one
    expect(source).toMatch(/FLOW_ROUTE_NAMES\.map/);
  });

  test('exactly FOUR source files open the camera: the Photos step entry, the captured photos review (both Specialized), a Task completion and a Review Requests revision (both Normal)', () => {
    const srcRoot = path.join(__dirname, '..', 'src');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          if (/navigate\(\s*['"]Camera['"]/.test(text)) offenders.push(entry.name);
        }
      }
    };
    walk(srcRoot);
    expect(offenders.sort()).toEqual(['CaptureStepScreens.tsx', 'CapturedPhotosRoute.tsx', 'RevisionPhotosSection.tsx', 'TaskPhotosSection.tsx']);
    // A revision takes photos in Normal capture, into its own photo set (Batch 8).
    expect(fs.readFileSync(path.join(srcRoot, 'features', 'corrections', 'components', 'RevisionPhotosSection.tsx'), 'utf8')).toMatch(/navigation\.navigate\('Camera', \{ mode: 'normal', forRevision: true,/);
    // A Task takes photos in Normal capture, into its own photo set (contract 3.4, 4.23).
    expect(fs.readFileSync(path.join(srcRoot, 'features', 'tasks', 'completion', 'TaskPhotosSection.tsx'), 'utf8')).toMatch(/navigation\.navigate\('Camera', \{ mode: 'normal', forTask: true,/);
    const photosStep = fs.readFileSync(path.join(srcRoot, 'features', 'observations', 'screens', 'CaptureStepScreens.tsx'), 'utf8');
    expect(photosStep.match(/navigation\.navigate\('Camera', \{ mode: 'specialized' \}\)/g)).toHaveLength(1);
    const review = fs.readFileSync(path.join(srcRoot, 'features', 'observations', 'camera', 'CapturedPhotosRoute.tsx'), 'utf8');
    // the review opens the camera in Specialized mode only, with or without a retake target, and never in Normal mode
    expect(review).toMatch(/navigation\.navigate\('Camera', retakePhotoId === undefined \? \{ mode: 'specialized' \} : \{ mode: 'specialized', retakePhotoId \}\)/);
    expect(review).toMatch(/navigation\.replace\('Camera', \{ mode: 'specialized' \}\)/);
    expect(review).not.toMatch(/mode: 'normal'/);
  });

  test('before anyone opens it, no camera is mounted and no permission was requested', async () => {
    await render();
    expect(__mock.state.cameras).toHaveLength(0);
    expect(__mock.state.requests).toBe(0);
  });
});

describe('the Camera route', () => {
  test('opens the camera screen: Normal capture by default, leaf guide off, no retake tag, 0 photos', async () => {
    const r = await render();
    await openCamera();
    expect(hasId(r, 'camera-screen')).toBe(true);
    expect(texts(r)).toContain('Normal capture');
    expect(hasId(r, 'camera-leaf-guide')).toBe(false);
    expect(hasId(r, 'camera-retaking-tag')).toBe(false);
    expect(labelOf(r, 'camera-thumbnail')).toBe('Review photos (0)');
    expect(__mock.state.cameras.length).toBeGreaterThan(0); // permission is granted in the stand-in, so the preview mounts
  });

  test('mode and retake come from the route params', async () => {
    const r = await render();
    await openCamera({ mode: 'specialized', retakePhotoId: 'photo-1' });
    expect(texts(r)).toContain('Specialized capture');
    expect(hasId(r, 'camera-leaf-guide')).toBe(true);
    expect(hasId(r, 'camera-retaking-tag')).toBe(true);
    expect(hasId(r, 'camera-preview-button')).toBe(false); // hidden while retaking
  });

  test('the photo counter is the capture session\'s photos', async () => {
    startCaptureSession();
    dispatchCapture({ type: 'photoAdded', photo: { id: 'p1', uri: 'u1' }, now: 1 });
    const r = await render();
    await openCamera();
    expect(labelOf(r, 'camera-thumbnail')).toBe('Review photos (1)');
    expect(r.root.findAll(n => n.props.testID === 'camera-thumbnail-image').length).toBeGreaterThan(0); // the newest photo is the thumbnail
  });

  test('Back returns to the app and the camera view is gone', async () => {
    const r = await render();
    await openCamera();
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    await act(async () => {
      const back = r.root.findAll(n => n.props.testID === 'camera-back' && typeof n.props.onPress === 'function')[0];
      back.props.onPress();
    });
    await flush();
    expect(ref.getCurrentRoute()?.name).toBe('Home'); // the focused leaf of MainTabs
    expect(hasId(r, 'camera-screen')).toBe(false);
  });

  test('the shutter is enabled once the camera is ready (the route now supplies the capture handler); Preview is disabled with no photo', async () => {
    const r = await render();
    await openCamera();
    expect(shutterDisabled(r)).toBe(true); // not ready yet
    await act(async () => {
      (__mock as unknown as { lastCamera(): { onStarted(): void } }).lastCamera().onStarted();
    });
    expect(shutterDisabled(r)).toBe(false);
    expect(r.root.findAll(n => n.props.testID === 'camera-preview-button' && typeof n.type === 'string')[0].props.accessibilityState.disabled).toBe(true);
  });
});

describe('capture through the route (C6.2): the REAL handler, pipeline, staging and sink', () => {
  test('a capture is validated, staged and delivered to the observation session as { id, uri } only, with the full metadata kept by the camera module', async () => {
    startCaptureSession();
    nativeCaptureWritesPhoto();
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await openReadyCamera(r);
    await pressShutter(r);

    expect(captureMock()).toHaveBeenCalledTimes(1);
    expect(captureMock()).toHaveBeenCalledWith({ flashMode: 'auto' }, {});
    expect(sessionPhotos()).toHaveLength(1);
    const photo = sessionPhotos()[0];
    expect(Object.keys(photo).sort()).toEqual(['id', 'uri']);
    expect(photo.uri.startsWith(`file://${STAGING_DIR}`)).toBe(true);
    expect(getPhotoMetadata(photo.id)).toMatchObject({ width: 1440, height: 1920, orientation: 'right', isMirrored: false, flash: 'auto', uri: photo.uri });
    expect(JSON.stringify(getCaptureState())).not.toContain('1440');
    // the staged file exists, the temporary file is gone
    expect(stagedFiles()).toHaveLength(1);
    expect(files.has(TEMP)).toBe(false);
  });

  test('a successful capture KEEPS the camera open (C6.8): the worker takes the next photo without any screen in between; Back then returns to the Photos step', async () => {
    startCaptureSession();
    nativeCaptureWritesPhoto();
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await openReadyCamera(r);
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    await pressShutter(r);
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    expect(hasId(r, 'camera-screen')).toBe(true);
    expect(sessionPhotos()).toHaveLength(1);
    expect(labelOf(r, 'camera-thumbnail')).toBe('Review photos (1)');
    expect(shutterDisabled(r)).toBe(false); // ready for the next photo
    await pressShutter(r); // the second photo, still on the camera
    expect(sessionPhotos()).toHaveLength(2);
    expect(labelOf(r, 'camera-thumbnail')).toBe('Review photos (2)');
    expect((ref.getRootState()?.routes ?? []).map(route => route.name)).toEqual(['MainTabs', 'CapturePhotos', 'Camera']);
    await pressCameraBack(r);
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    expect(hasId(r, 'camera-screen')).toBe(false);
  });

  test('Preview opens the "Captured photos" screen in place of the camera (C6.7): the stack is Photos step, Captured photos', async () => {
    startCaptureSession();
    dispatchCapture({ type: 'photoAdded', photo: { id: 'earlier', uri: 'u' }, now: 1 });
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await openReadyCamera(r);
    const preview = () => r.root.findAll(n => n.props.testID === 'camera-preview-button' && typeof n.props.onPress === 'function')[0];
    expect(preview().props.accessibilityState.disabled).toBe(false);
    await act(async () => {
      preview().props.onPress();
    });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CapturedPhotos');
    expect((ref.getRootState()?.routes ?? []).map(route => route.name)).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']); // the camera was REPLACED
    expect(hasId(r, 'camera-screen')).toBe(false);
    expect(hasId(r, 'photo-preview-screen')).toBe(true);
  });

  test('the camera stays open on failure, the session is untouched, and the worker can retake and succeed', async () => {
    startCaptureSession();
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await openReadyCamera(r);
    captureMock().mockRejectedValueOnce(new Error('native boom at /data/user/0/mock/cache/x.jpg'));
    await pressShutter(r);

    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(texts(r)).not.toContain('/data/'); // the library message is never shown
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    expect(getCaptureState().kind).toBe('active');
    expect(sessionPhotos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0);
    expect(stagedFiles()).toHaveLength(0);

    // Retake: the camera view is back and a new capture works.
    await act(async () => {
      r.root.findAll(n => n.props.testID === 'camera-retake' && typeof n.props.onPress === 'function')[0].props.onPress();
    });
    expect(hasId(r, 'camera-screen')).toBe(true);
    nativeCaptureWritesPhoto();
    await pressShutter(r);
    expect(sessionPhotos()).toHaveLength(1);
    expect(ref.getCurrentRoute()?.name).toBe('Camera'); // the camera stays open after a successful capture (C6.8)
  });

  test('an invalid image (not a JPEG) is rejected: failure screen, the temporary file is removed, nothing is delivered', async () => {
    startCaptureSession();
    (RNFS.read as jest.Mock).mockImplementation(async () => 'iVBO');
    nativeCaptureWritesPhoto();
    const r = await render();
    await openReadyCamera(r);
    await pressShutter(r);
    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(sessionPhotos()).toHaveLength(0);
    expect(files.size).toBe(0);
    expect(photoMetadataCount()).toBe(0);
  });

  test('a storage failure (the move fails) is a failure screen with the temporary file removed and nothing delivered', async () => {
    startCaptureSession();
    (RNFS.moveFile as jest.Mock).mockImplementation(async () => {
      throw new Error('disk full');
    });
    nativeCaptureWritesPhoto();
    const r = await render();
    await openReadyCamera(r);
    await pressShutter(r);
    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(sessionPhotos()).toHaveLength(0);
    expect(files.size).toBe(0);
  });

  test.each([
    ['no capture session', () => undefined],
    ['a discarded session', () => {
      startCaptureSession();
      discardCaptureSession();
    }],
  ])('%s: no photo is delivered, the staged file is removed again and the session state is not changed', async (_name, setup) => {
    setup();
    const before = getCaptureState();
    nativeCaptureWritesPhoto();
    const r = await render();
    await openReadyCamera(r);
    await pressShutter(r);
    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(getCaptureState()).toBe(before);
    expect(photoMetadataCount()).toBe(0);
    expect(files.size).toBe(0); // the photo staged a moment ago was removed again; the temporary file is gone too
  });

  test('rapid repeated taps deliver ONE photo: one native capture, one session entry, one staged file', async () => {
    startCaptureSession();
    nativeCaptureWritesPhoto();
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await openReadyCamera(r);
    await act(async () => {
      const node = r.root.findAll(n => n.props.testID === 'camera-shutter' && typeof n.props.onPress === 'function')[0];
      node.props.onPress();
      node.props.onPress();
      node.props.onPress();
    });
    await settle();
    expect(captureMock()).toHaveBeenCalledTimes(1);
    expect(sessionPhotos()).toHaveLength(1);
    expect(photoMetadataCount()).toBe(1);
    expect(stagedFiles()).toHaveLength(1);
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
  });
});

describe('interruption and cleanup (C6.2)', () => {
  function pendingNativeCapture() {
    let finish!: () => void;
    captureMock().mockImplementation(
      () =>
        new Promise(resolve => {
          finish = () => {
            files.set(TEMP, 4000);
            resolve({ filePath: TEMP, width: 1440, height: 1920, orientation: 'up', isMirrored: false });
          };
        }),
    );
    return () => finish();
  }

  test('leaving the camera while a capture runs cancels it: the late photo is removed and NOTHING is delivered', async () => {
    startCaptureSession();
    const finish = pendingNativeCapture();
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await openReadyCamera(r);
    await pressShutter(r); // the native capture is still running
    expect(captureMock()).toHaveBeenCalledTimes(1);

    await act(async () => {
      r.root.findAll(n => n.props.testID === 'camera-back' && typeof n.props.onPress === 'function')[0].props.onPress();
    });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    expect(hasCaptureController()).toBe(false); // the preview unmounted and removed its controller

    await act(async () => finish()); // the native capture now returns, too late
    await settle();
    expect(sessionPhotos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0);
    expect(files.size).toBe(0);
  });

  test('the app going to the background while a capture runs cancels it: nothing is delivered, and the worker can capture again on return', async () => {
    startCaptureSession();
    const finish = pendingNativeCapture();
    const listeners: Array<(state: string) => void> = [];
    // Swapped by hand (not jest.spyOn): React Native's Jest setup already mocks this method, and mockRestore would wipe its
    // implementation for every later test.
    const target = AppState as unknown as { addEventListener: unknown };
    const original = target.addEventListener;
    target.addEventListener = (type: string, listener: (state: string) => void) => {
      if (type === 'change') listeners.push(listener);
      return {
        remove: () => {
          const index = listeners.indexOf(listener);
          if (index !== -1) listeners.splice(index, 1);
        },
      };
    };
    try {
      const r = await render();
      await openReadyCamera(r);
      await pressShutter(r);
      expect(listeners.length).toBeGreaterThan(0);

      await act(async () => listeners.slice().forEach(listener => listener('background')));
      await act(async () => finish());
      await settle();
      expect(sessionPhotos()).toHaveLength(0);
      expect(photoMetadataCount()).toBe(0);
      expect(files.size).toBe(0);

      // Back in the foreground: the cancelled capture is reported as not saved, and a retake works.
      await act(async () => listeners.slice().forEach(listener => listener('active')));
      await settle();
      if (hasId(r, 'camera-save-failed')) {
        await act(async () => {
          r.root.findAll(n => n.props.testID === 'camera-retake' && typeof n.props.onPress === 'function')[0].props.onPress();
        });
      }
      await act(async () => {
        (__mock as unknown as { lastCamera(): { onStarted(): void } }).lastCamera().onStarted();
      });
      nativeCaptureWritesPhoto();
      await pressShutter(r);
      expect(sessionPhotos()).toHaveLength(1);
    } finally {
      target.addEventListener = original;
    }
  });

  test('the capture controller and the handler are released when the route unmounts (nothing stays registered)', async () => {
    startCaptureSession();
    const r = await render();
    await openReadyCamera(r);
    expect(hasCaptureController()).toBe(true);
    await act(async () => r.unmount());
    mounted.pop();
    expect(hasCaptureController()).toBe(false);
  });

  test('under React StrictMode (effects run twice) one capture still gives exactly one photo and one staged file', async () => {
    startCaptureSession();
    nativeCaptureWritesPhoto();
    let renderer!: R;
    await act(async () => {
      renderer = ReactTestRenderer.create(
        <React.StrictMode>
          <Harness />
        </React.StrictMode>,
      );
    });
    mounted.push(renderer);
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await openReadyCamera(renderer);
    await pressShutter(renderer);
    expect(captureMock()).toHaveBeenCalledTimes(1);
    expect(sessionPhotos()).toHaveLength(1);
    expect(stagedFiles()).toHaveLength(1);
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
  });
});

describe('camera availability and registration (C6.3)', () => {
  const noticeIds = (r: R) => r.root.findAll(n => typeof n.props.testID === 'string' && n.props.testID.startsWith('capture-camera-notice') && typeof n.type === 'string').map(n => n.props.testID as string);

  async function openPhotosStep() {
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await settle();
    return r;
  }

  afterEach(() => setCapturePorts(null));

  test('port registered and the permission granted: the Photos step shows NO camera notice (the camera is ready)', async () => {
    startCaptureSession();
    registerNativeCameraPort(setCapturePorts);
    const r = await openPhotosStep();
    expect(noticeIds(r)).toEqual([]);
    expect(hasId(r, 'capture-photos-empty')).toBe(true); // an empty photo list is not a camera problem
  });

  test('port registered and the permission not asked yet: still ready, and the check never shows the system prompt', async () => {
    startCaptureSession();
    __mock.setPermission('not-determined');
    registerNativeCameraPort(setCapturePorts);
    const r = await openPhotosStep();
    expect(noticeIds(r)).toEqual([]);
    expect(__mock.state.requests).toBe(0);
  });

  test.each(['denied', 'restricted'] as const)('port registered and the permission %s: the Photos step says the permission is denied', async status => {
    startCaptureSession();
    __mock.setPermission(status);
    registerNativeCameraPort(setCapturePorts);
    const r = await openPhotosStep();
    expect(noticeIds(r)).toEqual(['capture-camera-notice-permissionDenied']);
    expect(__mock.state.requests).toBe(0);
  });

  test('port NOT registered: the Photos step says the camera is unavailable in this build (unchanged default)', async () => {
    startCaptureSession();
    const r = await openPhotosStep();
    expect(noticeIds(r)).toEqual(['capture-camera-notice-unavailable']);
  });

  test('registering never captures: no camera is mounted, no photo, no file, even after the Photos step checked availability', async () => {
    startCaptureSession();
    registerNativeCameraPort(setCapturePorts);
    await openPhotosStep();
    expect(__mock.state.cameras).toHaveLength(0);
    expect(captureMock()).not.toHaveBeenCalled();
    expect(sessionPhotos()).toHaveLength(0);
    expect(files.size).toBe(0);
    await expect(getCapturePorts().camera.capturePhoto()).resolves.toEqual({ kind: 'unavailable' });
    expect(files.size).toBe(0);
  });

  test('the registered port does not interfere with the route: a capture on the camera screen still delivers one photo', async () => {
    startCaptureSession();
    registerNativeCameraPort(setCapturePorts);
    nativeCaptureWritesPhoto();
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await settle();
    await openReadyCamera(r);
    await pressShutter(r);
    expect(sessionPhotos()).toHaveLength(1);
    expect(stagedFiles()).toHaveLength(1);
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    // and the port itself still refuses to capture
    await expect(getCapturePorts().camera.capturePhoto()).resolves.toEqual({ kind: 'unavailable' });
    expect(stagedFiles()).toHaveLength(1);
  });

  test.each(['denied', 'restricted'] as const)('the camera route with the permission %s: "Camera access is off", no shutter, nothing can be captured', async status => {
    startCaptureSession();
    __mock.setPermission(status);
    registerNativeCameraPort(setCapturePorts);
    const r = await render();
    await openCamera();
    expect(hasId(r, 'camera-access-off')).toBe(true);
    expect(hasId(r, 'camera-shutter')).toBe(false);
    expect(captureMock()).not.toHaveBeenCalled();
    expect(sessionPhotos()).toHaveLength(0);
    expect(files.size).toBe(0);
  });
});

describe('Photos step entry through the real navigator (C6.4)', () => {
  const stackNames = () => (ref.getRootState()?.routes ?? []).map(route => route.name as string);
  const entry = (r: R) => r.root.findAll(n => n.props.testID === 'capture-open-camera' && typeof n.props.onPress === 'function')[0];
  const entryDisabled = (r: R) => r.root.findAll(n => n.props.testID === 'capture-open-camera' && typeof n.type === 'string')[0].props.accessibilityState.disabled === true;
  const pressable = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];

  async function pressEntry(r: R) {
    await act(async () => {
      entry(r).props.onPress();
    });
    await settle();
  }

  async function startPreview(r: R) {
    await act(async () => {
      (__mock as unknown as { lastCamera(): { onStarted(): void } }).lastCamera().onStarted();
    });
    expect(shutterDisabled(r)).toBe(false);
  }

  /** A session at the Photos step, the camera port registered (as `index.js` does), the real navigator. */
  async function openPhotosStep(register = true) {
    startCaptureSession();
    if (register) registerNativeCameraPort(setCapturePorts);
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await settle();
    return r;
  }

  const sessionId = () => {
    const state = getCaptureState();
    return state.kind === 'active' ? state.session.id : null;
  };

  afterEach(() => setCapturePorts(null));

  test('the Photos step shows the camera entry, enabled when the camera is ready', async () => {
    const r = await openPhotosStep();
    expect(hasId(r, 'capture-open-camera')).toBe(true);
    expect(entryDisabled(r)).toBe(false);
    expect(texts(r)).toContain('Take a photo');
    expect(hasId(r, 'capture-photos-empty')).toBe(true);
  });

  test('the entry opens the EXISTING camera route in Specialized mode: one new route on top of the Photos step', async () => {
    const r = await openPhotosStep();
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    await pressEntry(r);
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    expect((ref.getCurrentRoute()?.params as { mode?: string } | undefined)?.mode).toBe('specialized');
    expect(texts(r)).toContain('Specialized capture');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'Camera']);
  });

  test('camera NOT available (port not registered): the entry is disabled, pressing does nothing, and no camera is mounted', async () => {
    const r = await openPhotosStep(false);
    expect(entryDisabled(r)).toBe(true);
    expect(hasId(r, 'capture-camera-notice-unavailable')).toBe(true);
    await pressEntry(r);
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    expect(__mock.state.cameras).toHaveLength(0);
  });

  test.each(['denied', 'restricted'] as const)('camera permission %s: the entry is disabled with the permission notice, and the camera cannot be entered', async status => {
    __mock.setPermission(status);
    const r = await openPhotosStep();
    expect(entryDisabled(r)).toBe(true);
    expect(hasId(r, 'capture-camera-notice-permissionDenied')).toBe(true);
    await pressEntry(r);
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    expect(__mock.state.requests).toBe(0); // the Photos step never shows the system prompt
  });

  test('a successful capture keeps the camera open (C6.8); Back returns to the Photos step, the count updates and the label becomes "Take another photo"', async () => {
    nativeCaptureWritesPhoto();
    const r = await openPhotosStep();
    const id = sessionId();
    await pressEntry(r);
    await startPreview(r);
    await pressShutter(r);

    expect(ref.getCurrentRoute()?.name).toBe('Camera'); // no intermediate screen: the worker can take the next photo
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'Camera']);
    await pressCameraBack(r);
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']); // the camera route is gone, not stacked
    expect(hasId(r, 'camera-screen')).toBe(false);
    expect(sessionPhotos()).toHaveLength(1);
    expect(texts(r)).toContain('1 photo');
    expect(hasId(r, 'capture-photos-empty')).toBe(false);
    expect(texts(r)).toContain('Take another photo');
    expect(sessionId()).toBe(id); // the same observation session
    expect(entryDisabled(r)).toBe(false);
  });

  test('several photos across repeated camera visits: each visit adds one, the count grows, and the stack and the session stay the same', async () => {
    nativeCaptureWritesPhoto();
    const r = await openPhotosStep();
    const id = sessionId();
    // Visit 1 takes TWO photos without leaving the camera; visits 2 and 3 take one each.
    const photosPerVisit = [2, 1, 1];
    let total = 0;
    for (const count of photosPerVisit) {
      await pressEntry(r);
      expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'Camera']);
      await startPreview(r);
      for (let i = 0; i < count; i += 1) {
        await pressShutter(r);
        total += 1;
        expect(ref.getCurrentRoute()?.name).toBe('Camera'); // the camera stays open
        expect(sessionPhotos()).toHaveLength(total);
      }
      await pressCameraBack(r);
      expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
      expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
      expect(texts(r)).toContain(total === 1 ? '1 photo' : `${total} photos`);
    }
    expect(total).toBe(4);
    expect(new Set(sessionPhotos().map(p => p.id)).size).toBe(4);
    expect(photoMetadataCount()).toBe(4);
    expect(stagedFiles()).toHaveLength(4);
    expect(sessionId()).toBe(id);
    expect(getCaptureState().kind === 'active' && getCaptureState().kind).toBe('active');
  });

  test('cancelling the camera (Back without a capture) returns to the Photos step and changes NOTHING in the session', async () => {
    const r = await openPhotosStep();
    const before = getCaptureState();
    await pressEntry(r);
    await startPreview(r);
    await act(async () => {
      pressable(r, 'camera-back').props.onPress();
    });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    expect(getCaptureState()).toBe(before); // the very same state object
    expect(photoMetadataCount()).toBe(0);
    expect(files.size).toBe(0);
    expect(captureMock()).not.toHaveBeenCalled();
  });

  test('opening and cancelling the camera repeatedly never stacks routes or creates sessions', async () => {
    const r = await openPhotosStep();
    const id = sessionId();
    for (let i = 0; i < 3; i += 1) {
      await pressEntry(r);
      expect(stackNames().filter(name => name === 'Camera')).toHaveLength(1);
      await act(async () => {
        pressable(r, 'camera-back').props.onPress();
      });
      await settle();
      expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    }
    expect(sessionId()).toBe(id);
    expect(sessionPhotos()).toHaveLength(0);
  });

  test('a double tap on the entry opens ONE camera route', async () => {
    const r = await openPhotosStep();
    await act(async () => {
      const node = entry(r);
      node.props.onPress();
      node.props.onPress();
      node.props.onPress();
    });
    await settle();
    expect(stackNames().filter(name => name === 'Camera')).toHaveLength(1);
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'Camera']);
  });

  test('a failed capture shows "Photo couldn\'t be saved"; "Back to photos" returns to the Photos step with nothing added and the entry still usable', async () => {
    const r = await openPhotosStep();
    captureMock().mockRejectedValueOnce(new Error('native boom'));
    await pressEntry(r);
    await startPreview(r);
    await pressShutter(r);
    expect(hasId(r, 'camera-save-failed')).toBe(true);
    await act(async () => {
      pressable(r, 'camera-back-to-photos').props.onPress();
    });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    expect(sessionPhotos()).toHaveLength(0);
    expect(hasId(r, 'capture-photos-empty')).toBe(true);
    expect(entryDisabled(r)).toBe(false);
  });

  test('the wizard still works around the camera: Next goes to the Disease step, Back returns, and the camera entry still opens the camera', async () => {
    nativeCaptureWritesPhoto();
    const r = await openPhotosStep();
    await pressEntry(r);
    await startPreview(r);
    await pressShutter(r);
    expect(sessionPhotos()).toHaveLength(1);
    await pressCameraBack(r); // the camera stays open after a capture (C6.8), so the worker goes back to the Photos step

    // Step 3 (Image Quality Check): a photo that has not been reviewed keeps Next disabled; the photos are reviewed first (here the
    // default port cannot run the check, so the worker acknowledges that and continues). The full review flow is covered in
    // `photoQualityFlow.test.tsx`.
    expect(r.root.findAll(n => n.props.testID === 'capture-next' && typeof n.type === 'string')[0].props.accessibilityState?.disabled).toBe(true);
    for (const id of [
      'capture-review-photos',
      'photo-preview-check-quality',
      'photo-quality-action-continueWithout',
      'photo-quality-confirm-confirm',
      'photos-reviewed-continue',
    ]) {
      await act(async () => {
        pressable(r, id).props.onPress();
      });
      await settle();
    }
    expect(ref.getCurrentRoute()?.name).toBe('CaptureDetails');
    await act(async () => {
      pressable(r, 'capture-back').props.onPress();
    });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    expect(sessionPhotos()).toHaveLength(1); // the photo is still there
    expect(texts(r)).toContain('1 of 5 photos');
    await pressEntry(r);
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
  });

  test('without an observation session the Photos step offers no camera entry', async () => {
    registerNativeCameraPort(setCapturePorts);
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await settle();
    expect(hasId(r, 'capture-no-session')).toBe(true);
    expect(hasId(r, 'capture-open-camera')).toBe(false);
  });
});
