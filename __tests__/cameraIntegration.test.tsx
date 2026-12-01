/**
 * @format
 * C6.5: FULL camera integration tests. The chain under test is
 *   Photos step -> camera entry -> availability check -> camera route -> capture lifecycle -> capture handler ->
 *   pipeline (validate, stage) -> photo metadata store -> capture sink -> observation session -> back to the Photos step,
 * all REAL, through the real root navigator. Only the native libraries are stand-ins: the VisionCamera Jest mock and an
 * in-memory file system behind the RNFS Jest mock (so every file the pipeline stages or removes is observable).
 *
 * This file adds ONLY what `cameraRoute.test.tsx` and the service suites do not already cover (see the gap list in the
 * C6.5 report): per-photo mapping, failures after earlier successes, a session that ends or changes mid-capture, the
 * sink's store failure, duplicate ids through the real route, focus loss without unmount, flash to metadata, stale
 * availability and registration failure.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import i18n from '../src/i18n';
import { useAuthStore } from '../src/features/auth/authStore';
import { RootNavigator } from '../src/navigation/RootNavigator';
import type { RootStackParamList } from '../src/navigation/types';
import { setCapturePorts } from '../src/features/observations/capture/ports';
import {
  discardCaptureSession,
  getCaptureState,
  resetCaptureSession,
  startCaptureSession,
} from '../src/features/observations/capture/useCaptureSession';
import { createCameraCaptureSink } from '../src/features/observations/camera/cameraCaptureSink';
import { resetCaptureControllerForTests } from '../src/services/camera/captureControllerRegistry';
import { resetCameraFsLoaderForTests } from '../src/services/camera/loadCameraFs';
import { resetCameraNativeLoadersForTests } from '../src/services/camera/loadCameraNative';
import { getPhotoMetadata, photoMetadataCount, resetPhotoMetadataStoreForTests } from '../src/services/camera/photoMetadataStore';
import { registerNativeCameraPort } from '../src/services/camera/registerNativeCameraPort';

const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;
const { __mock } = require('react-native-vision-camera') as {
  __mock: {
    reset(): void;
    setPermission(status: string): void;
    lastCamera(): { onStarted(): void };
    state: { cameras: unknown[]; requests: number; photoOutput: { capturePhotoToFile: jest.Mock } };
  };
};

jest.setTimeout(30000);

type R = ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const ref = createNavigationContainerRef<RootStackParamList>();
const mounted: R[] = [];

// ---- harness -------------------------------------------------------------------------------------------------------
function Harness() {
  return (
    <SafeAreaProvider>
      <NavigationContainer ref={ref}>
        <RootNavigator />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
  });
}

async function render(): Promise<R> {
  let renderer!: R;
  await act(async () => {
    renderer = ReactTestRenderer.create(<Harness />);
  });
  mounted.push(renderer);
  return renderer;
}

const hasId = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const texts = (r: R) =>
  r.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')))
    .join(' | ');
const pressable = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const stackNames = () => (ref.getRootState()?.routes ?? []).map(route => route.name as string);
const shutterDisabled = (r: R) => r.root.findAll(n => n.props.testID === 'camera-shutter' && typeof n.type === 'string')[0].props.accessibilityState.disabled === true;
const entryDisabled = (r: R) => r.root.findAll(n => n.props.testID === 'capture-open-camera' && typeof n.type === 'string')[0].props.accessibilityState.disabled === true;

// ---- the in-memory file system behind RNFS ---------------------------------------------------------------------------
const TEMP = '/data/user/0/mock/cache/VisionCamera_1.jpg';
const STAGING_DIR = '/data/user/0/mock/files/photos/staging/';
let files = new Map<string, number>();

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

const capture = () => __mock.state.photoOutput.capturePhotoToFile;
const stagedFiles = () => [...files.keys()].filter(p => p.startsWith(STAGING_DIR));
const uriToPath = (uri: string) => uri.replace(/^file:\/\//, '');

interface NativeShot {
  width: number;
  height: number;
  size: number;
  orientation: 'up' | 'right' | 'down' | 'left';
  isMirrored: boolean;
}
const SHOT: NativeShot = { width: 1440, height: 1920, size: 4000, orientation: 'right', isMirrored: false };

/** The native capture writes a temporary file of `size` bytes and answers like VisionCamera does. */
const nativeShot = (shot: NativeShot = SHOT) => async () => {
  files.set(TEMP, shot.size);
  return { filePath: TEMP, width: shot.width, height: shot.height, orientation: shot.orientation, isMirrored: shot.isMirrored };
};

/** A native capture that stays pending until `finish()` is called. */
function pendingNativeShot(shot: NativeShot = SHOT) {
  let finish!: () => void;
  capture().mockImplementation(
    () =>
      new Promise(resolve => {
        finish = () => {
          files.set(TEMP, shot.size);
          resolve({ filePath: TEMP, width: shot.width, height: shot.height, orientation: shot.orientation, isMirrored: shot.isMirrored });
        };
      }),
  );
  return () => finish();
}

// ---- the flow ----------------------------------------------------------------------------------------------------------
const sessionPhotos = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.photos.items : [];
};

/** A session at the Photos step; the camera port registered the way `index.js` does it; the real navigator. */
async function openPhotosStep(options: { register?: boolean } = {}): Promise<R> {
  startCaptureSession();
  if (options.register !== false) registerNativeCameraPort(setCapturePorts);
  const r = await render();
  await act(async () => {
    ref.navigate('CapturePhotos');
  });
  await settle();
  return r;
}

async function pressEntry(r: R) {
  await act(async () => {
    pressable(r, 'capture-open-camera').props.onPress();
  });
  await settle();
}

async function startPreview(r: R) {
  await act(async () => {
    __mock.lastCamera().onStarted();
  });
  expect(shutterDisabled(r)).toBe(false);
}

async function pressShutter(r: R) {
  await act(async () => {
    pressable(r, 'camera-shutter').props.onPress();
  });
  await settle();
}

/** The camera's own Back button. */
async function pressCameraBack(r: R) {
  await act(async () => {
    pressable(r, 'camera-back').props.onPress();
  });
  await settle();
}

/**
 * Photos step -> camera -> one capture -> back on the Photos step. Since C6.8 a capture leaves the camera OPEN (so the worker can
 * keep taking photos); the Back button is what returns to the Photos step.
 */
async function takeOnePhoto(r: R) {
  await pressEntry(r);
  await startPreview(r);
  await pressShutter(r);
  expect(ref.getCurrentRoute()?.name).toBe('Camera');
  await pressCameraBack(r);
}

beforeEach(async () => {
  useAuthStore.setState({ signedIn: true });
  __mock.reset();
  resetCaptureControllerForTests();
  resetCameraNativeLoadersForTests();
  resetCameraFsLoaderForTests();
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
  setCapturePorts(null);
  installFakeFiles();
  capture().mockReset();
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  jest.restoreAllMocks();
  await act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
    await new Promise<void>(resolve => setTimeout(resolve, 50));
  });
  setCapturePorts(null);
  resetCaptureSession();
});

// =====================================================================================================================
describe('G1: every photo keeps ITS OWN metadata, uri and file', () => {
  test('three different captures: id, uri, staged file and metadata match one-to-one, in capture order', async () => {
    const shots: NativeShot[] = [
      { width: 1440, height: 1920, size: 4100, orientation: 'right', isMirrored: false },
      { width: 1920, height: 1440, size: 5200, orientation: 'up', isMirrored: true },
      { width: 1200, height: 1600, size: 6300, orientation: 'left', isMirrored: false },
    ];
    let call = 0;
    capture().mockImplementation(() => nativeShot(shots[call++])());
    const r = await openPhotosStep();
    for (let i = 0; i < shots.length; i += 1) {
      await takeOnePhoto(r);
      expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    }

    const photos = sessionPhotos();
    expect(photos).toHaveLength(3);
    expect(new Set(photos.map(p => p.id)).size).toBe(3);
    photos.forEach((photo, index) => {
      const meta = getPhotoMetadata(photo.id);
      expect(meta).toBeDefined();
      expect(meta!.id).toBe(photo.id);
      expect(meta!.uri).toBe(photo.uri);
      expect(photo.uri.endsWith(`/${photo.id}.jpg`)).toBe(true);
      // the facts of capture number `index`, and not of another one
      expect(meta).toMatchObject({
        width: shots[index].width,
        height: shots[index].height,
        sizeBytes: shots[index].size,
        orientation: shots[index].orientation,
        isMirrored: shots[index].isMirrored,
        mimeType: 'image/jpeg',
      });
      // and the staged file behind the uri is exactly that capture's file
      expect(files.get(uriToPath(photo.uri))).toBe(shots[index].size);
    });
    const times = photos.map(p => getPhotoMetadata(p.id)!.capturedAt);
    expect([...times].sort()).toEqual(times); // capture order
    expect(photoMetadataCount()).toBe(3);
    expect(stagedFiles()).toHaveLength(3);
    expect(files.has(TEMP)).toBe(false);
  });
});

// =====================================================================================================================
describe('G2: a failure after earlier successes leaves the earlier photos untouched', () => {
  const failures: Array<[string, () => void]> = [
    ['the native capture fails', () => capture().mockRejectedValueOnce(new Error('native boom'))],
    ['the file is not a JPEG', () => (RNFS.read as jest.Mock).mockImplementationOnce(async () => 'iVBO')],
    ['the file cannot be moved into storage', () => (RNFS.moveFile as jest.Mock).mockImplementationOnce(async () => {
      throw new Error('disk full');
    })],
  ];

  test.each(failures)('%s on the second capture: photo 1, its metadata and its file are exactly as before, and a later retake adds photo 2', async (_name, arrange) => {
    capture().mockImplementation(nativeShot());
    const r = await openPhotosStep();
    await takeOnePhoto(r);
    const first = sessionPhotos()[0];
    const firstMeta = getPhotoMetadata(first.id);
    const stateBefore = getCaptureState();
    const firstFiles = [...files.entries()];

    await pressEntry(r);
    await startPreview(r);
    arrange();
    await pressShutter(r);

    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    expect(sessionPhotos()).toEqual([first]); // the very same photo, and only it
    expect(sessionPhotos()[0]).toBe(first);
    expect(getPhotoMetadata(first.id)).toEqual(firstMeta);
    expect(photoMetadataCount()).toBe(1);
    expect([...files.entries()]).toEqual(firstFiles); // no extra file, no missing file, no changed size
    expect(getCaptureState().kind).toBe('active');
    if (stateBefore.kind === 'active') {
      const now = getCaptureState();
      expect(now.kind === 'active' && now.session.id).toBe(stateBefore.session.id);
    }

    // recover: retake succeeds and the earlier photo is still the first one
    await act(async () => {
      pressable(r, 'camera-retake').props.onPress();
    });
    await pressShutter(r);
    expect(sessionPhotos()).toHaveLength(2);
    expect(sessionPhotos()[0]).toBe(first);
    expect(new Set(sessionPhotos().map(p => p.id)).size).toBe(2);
    expect(stagedFiles()).toHaveLength(2);
  });
});

// =====================================================================================================================
describe('G3: the observation session ends or changes while a capture is in flight', () => {
  test.each([
    ['discarded', () => discardCaptureSession()],
    ['reset', () => resetCaptureSession()],
  ] as const)('session %s during the NATIVE capture: the late photo is not delivered, nothing is left behind', async (_name, endSession) => {
    const finish = pendingNativeShot();
    const r = await openPhotosStep();
    await pressEntry(r);
    await startPreview(r);
    await pressShutter(r); // the native capture is running
    await act(async () => {
      endSession();
    });
    const after = getCaptureState();
    await act(async () => finish());
    await settle();

    expect(getCaptureState()).toBe(after); // delivery did not touch the ended session
    expect(sessionPhotos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0);
    expect(files.size).toBe(0); // temp file and the staged copy are both gone
    expect(hasId(r, 'camera-save-failed')).toBe(true); // the worker is told it was not saved
  });

  test('session discarded DURING staging (after the file was moved): the sink refuses, the staged file is removed again', async () => {
    capture().mockImplementation(nativeShot());
    const r = await openPhotosStep();
    await pressEntry(r);
    await startPreview(r);
    (RNFS.moveFile as jest.Mock).mockImplementationOnce(async (from: string, to: string) => {
      const size = files.get(from)!;
      files.set(to, size);
      files.delete(from);
      discardCaptureSession(); // the session ends right while the photo is being staged
    });
    await pressShutter(r);

    expect(getCaptureState().kind).toBe('discarded');
    expect(photoMetadataCount()).toBe(0);
    expect(files.size).toBe(0);
    expect(hasId(r, 'camera-save-failed')).toBe(true);
  });

  // C6.5.1 (was the KNOWN DEFECT found in C6.5): a capture belongs to the session that was active when it STARTED. If the
  // observation is replaced while the capture runs, the late photo is refused by the sink (typed error), the handler
  // removes the staged file and its metadata, and the replacement session receives nothing.
  test('session REPLACED by a new one during the NATIVE capture: the late photo is refused, the new session gets nothing, no file or metadata remains', async () => {
    const finish = pendingNativeShot();
    const r = await openPhotosStep();
    await pressEntry(r);
    await startPreview(r);
    await pressShutter(r);
    const original = getCaptureState();
    const originalId = original.kind === 'active' ? original.session.id : null;
    await act(async () => {
      discardCaptureSession();
      startCaptureSession(); // a different observation
    });
    const replacement = getCaptureState();
    expect(replacement.kind === 'active' && replacement.session.id).not.toBe(originalId);
    await act(async () => finish());
    await settle();

    expect(getCaptureState()).toBe(replacement); // session B: the very same state object, nothing was dispatched to it
    expect(sessionPhotos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0);
    expect(files.size).toBe(0); // the temp file and the staged copy are both gone
    expect(hasId(r, 'camera-save-failed')).toBe(true); // the worker is told the photo was not saved
  });

  test('session REPLACED during STAGING (after the file was moved): the sink refuses it and the staged file is removed again', async () => {
    capture().mockImplementation(nativeShot());
    const r = await openPhotosStep();
    await pressEntry(r);
    await startPreview(r);
    let replacement: ReturnType<typeof getCaptureState> | null = null;
    (RNFS.moveFile as jest.Mock).mockImplementationOnce(async (from: string, to: string) => {
      const size = files.get(from)!;
      files.set(to, size);
      files.delete(from);
      discardCaptureSession();
      startCaptureSession(); // the observation is replaced right while the photo is being staged
      replacement = getCaptureState();
    });
    await pressShutter(r);

    expect(replacement).not.toBeNull();
    expect(getCaptureState()).toBe(replacement);
    expect(sessionPhotos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0);
    expect(files.size).toBe(0);
    expect(hasId(r, 'camera-save-failed')).toBe(true);
  });

  test('after the refusal the NEXT capture belongs to the new session and is delivered there (normal delivery is unaffected)', async () => {
    const finish = pendingNativeShot();
    const r = await openPhotosStep();
    await pressEntry(r);
    await startPreview(r);
    await pressShutter(r);
    await act(async () => {
      discardCaptureSession();
      startCaptureSession(); // B
    });
    const idB = (() => {
      const state = getCaptureState();
      return state.kind === 'active' ? state.session.id : null;
    })();
    await act(async () => finish());
    await settle();
    expect(sessionPhotos()).toHaveLength(0);
    expect(hasId(r, 'camera-save-failed')).toBe(true);

    // retake: a new capture, started while B is active
    capture().mockImplementation(nativeShot());
    await act(async () => {
      pressable(r, 'camera-retake').props.onPress();
    });
    await pressShutter(r);

    expect(sessionPhotos()).toHaveLength(1);
    const state = getCaptureState();
    expect(state.kind === 'active' && state.session.id).toBe(idB);
    expect(photoMetadataCount()).toBe(1);
    expect(stagedFiles()).toHaveLength(1);
    expect(ref.getCurrentRoute()?.name).toBe('Camera'); // the camera stays open after a capture (C6.8)
  });

  test('a normal capture in the SAME session, while nothing changes, still succeeds (the ownership check never refuses its own session)', async () => {
    capture().mockImplementation(nativeShot());
    const r = await openPhotosStep();
    const original = getCaptureState();
    await takeOnePhoto(r);
    expect(sessionPhotos()).toHaveLength(1);
    const after = getCaptureState();
    expect(after.kind === 'active' && original.kind === 'active' && after.session.id).toBe(original.kind === 'active' && original.session.id);
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
  });
});

// =====================================================================================================================
describe('G4: the capture sink with the real session and metadata store', () => {
  const metaFor = (id: string) => ({
    id,
    uri: `file:///data/user/0/mock/files/photos/staging/${id || 'x'}.jpg`,
    width: 10,
    height: 20,
    sizeBytes: 30,
    mimeType: 'image/jpeg' as const,
    capturedAt: '2026-11-20T12:00:00.000Z',
    orientation: null,
    isMirrored: null,
    flash: 'auto' as const,
  });

  test('when the metadata store refuses the photo AFTER the session accepted it, the delivery is rolled back and throws', () => {
    startCaptureSession();
    const sink = createCameraCaptureSink();
    const before = getCaptureState();
    // An empty id is accepted by the session but refused by the store: the one reachable store failure.
    expect(() => sink(metaFor(''))).toThrow(/duplicatePhotoId/);
    expect(sessionPhotos()).toHaveLength(0); // the photo was taken back out of the session
    expect(photoMetadataCount()).toBe(0);
    const after = getCaptureState();
    expect(after.kind).toBe('active');
    expect(before.kind === 'active' && after.kind === 'active' && after.session.id).toBe(before.kind === 'active' && before.session.id);
  });

  test('after a rolled-back delivery the sink still works for a valid photo', () => {
    startCaptureSession();
    const sink = createCameraCaptureSink();
    expect(() => sink(metaFor(''))).toThrow();
    sink(metaFor('good'));
    expect(sessionPhotos().map(p => p.id)).toEqual(['good']);
    expect(getPhotoMetadata('good')).toBeDefined();
  });
});

// =====================================================================================================================
describe('G5: duplicate photo ids through the real route never produce duplicate photos', () => {
  /** Every capture generates the SAME photo id (a constant clock and random source). */
  function sameIdEveryTime() {
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    jest.spyOn(Math, 'random').mockReturnValue(0.123456789);
  }

  test('the same id twice: the second capture fails cleanly (the name is taken), the first photo and its file are untouched', async () => {
    capture().mockImplementation(nativeShot());
    const r = await openPhotosStep();
    sameIdEveryTime();
    await takeOnePhoto(r);
    const first = sessionPhotos()[0];
    const filesAfterFirst = [...files.entries()];

    await pressEntry(r);
    await startPreview(r);
    await pressShutter(r);

    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(sessionPhotos()).toEqual([first]);
    expect(photoMetadataCount()).toBe(1);
    expect([...files.entries()]).toEqual(filesAfterFirst); // nothing overwritten, the temp file of the failed capture removed
  });

  test('a duplicate id that reaches the sink (the first file vanished): the sink rejects, the new staged file is removed, no duplicate entry', async () => {
    capture().mockImplementation(nativeShot());
    const r = await openPhotosStep();
    sameIdEveryTime();
    await takeOnePhoto(r);
    const first = sessionPhotos()[0];
    const firstMeta = getPhotoMetadata(first.id);
    files.delete(uriToPath(first.uri)); // e.g. cleared by the system: the NAME is free again, the id is not

    await pressEntry(r);
    await startPreview(r);
    await pressShutter(r);

    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(sessionPhotos()).toHaveLength(1);
    expect(sessionPhotos()[0]).toBe(first);
    expect(getPhotoMetadata(first.id)).toEqual(firstMeta);
    expect(photoMetadataCount()).toBe(1);
    expect(files.size).toBe(0); // the second photo was staged, refused by the sink and removed again; its temp file is gone
  });
});

// =====================================================================================================================
describe('G6: losing focus WITHOUT unmounting cancels the capture, and the camera recovers', () => {
  test('another screen pushed on top of the camera cancels the running capture; coming back, the camera works again', async () => {
    const finish = pendingNativeShot();
    const r = await openPhotosStep();
    await pressEntry(r);
    await startPreview(r);
    await pressShutter(r); // running
    await act(async () => {
      ref.navigate('CaptureLocation'); // the camera is now blurred but still mounted
    });
    await settle();
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'Camera', 'CaptureLocation']);

    await act(async () => finish()); // the late native result
    await settle();
    expect(sessionPhotos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0);
    expect(files.size).toBe(0);

    await act(async () => {
      ref.goBack();
    });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    // the camera is usable again: dismiss the "not saved" message if it shows, restart the preview, capture
    if (hasId(r, 'camera-save-failed')) {
      await act(async () => {
        pressable(r, 'camera-retake').props.onPress();
      });
    }
    await startPreview(r);
    capture().mockImplementation(nativeShot());
    await pressShutter(r);
    expect(sessionPhotos()).toHaveLength(1);
    expect(ref.getCurrentRoute()?.name).toBe('Camera'); // the camera stays open after a capture (C6.8)
    expect(stagedFiles()).toHaveLength(1);
  });
});

// =====================================================================================================================
describe('G7: the flash chosen on the camera screen reaches the native call and the stored metadata', () => {
  test.each([
    [0, 'auto', 'auto'],
    [1, 'on', 'on'],
    [2, 'off', 'off'],
  ] as const)('after %i flash taps the capture asks for "%s" and the metadata records "%s"', async (taps, nativeMode, recorded) => {
    capture().mockImplementation(nativeShot());
    const r = await openPhotosStep();
    await pressEntry(r);
    await startPreview(r);
    for (let i = 0; i < taps; i += 1) {
      await act(async () => {
        pressable(r, 'camera-flash').props.onPress();
      });
    }
    await pressShutter(r);
    expect(capture()).toHaveBeenCalledTimes(1);
    expect(capture()).toHaveBeenCalledWith({ flashMode: nativeMode }, {});
    expect(getPhotoMetadata(sessionPhotos()[0].id)?.flash).toBe(recorded);
  });
});

// =====================================================================================================================
describe('G8 / G9: availability, permission and registration around the capture flow', () => {
  test('permission revoked AFTER the Photos step said "ready": the camera shows "Camera access is off", no shutter, no capture, nothing added', async () => {
    capture().mockImplementation(nativeShot());
    const r = await openPhotosStep();
    expect(entryDisabled(r)).toBe(false); // the check (permission granted) said ready
    __mock.setPermission('denied'); // revoked in the phone's Settings in the meantime
    await pressEntry(r);

    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    expect(hasId(r, 'camera-access-off')).toBe(true);
    expect(hasId(r, 'camera-shutter')).toBe(false);
    expect(capture()).not.toHaveBeenCalled();
    expect(sessionPhotos()).toHaveLength(0);
    expect(files.size).toBe(0);
    expect(__mock.state.requests).toBe(0); // the prompt is not shown for a refusal

    await act(async () => {
      pressable(r, 'app-bar-back').props.onPress(); // the app-bar back of the access-off view
    });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
  });

  test('registration FAILURE: the Photos entry stays disabled with the "unavailable" notice, but the camera route itself still captures', async () => {
    capture().mockImplementation(nativeShot());
    startCaptureSession();
    expect(
      registerNativeCameraPort(() => {
        throw new Error('registry failure');
      }),
    ).toBe(false);
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await settle();
    expect(entryDisabled(r)).toBe(true);
    expect(hasId(r, 'capture-camera-notice-unavailable')).toBe(true);
    await pressEntry(r);
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos'); // cannot enter from the Photos step

    // the camera route does not depend on the port: opened directly it works and delivers into the session
    await act(async () => {
      ref.navigate('Camera', { mode: 'specialized' });
    });
    await settle();
    await startPreview(r);
    await pressShutter(r);
    expect(sessionPhotos()).toHaveLength(1);
    expect(ref.getCurrentRoute()?.name).toBe('Camera'); // the camera stays open after a capture (C6.8)
  });

  test('the Photos step offers the camera again after a refusal is resolved: a new visit with the permission granted captures normally', async () => {
    capture().mockImplementation(nativeShot());
    __mock.setPermission('denied');
    const r = await openPhotosStep();
    expect(entryDisabled(r)).toBe(true);
    // the worker allows the camera in Settings; the step is re-entered (the check runs on arrival)
    __mock.setPermission('authorized');
    resetCameraNativeLoadersForTests();
    await act(async () => {
      ref.goBack();
    });
    await settle();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await settle();
    expect(texts(r)).toContain('Take a photo');
    expect(entryDisabled(r)).toBe(false);
    await takeOnePhoto(r);
    expect(sessionPhotos()).toHaveLength(1);
  });
});
