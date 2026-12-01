/**
 * @format
 * C6.6: photo RETAKE, REMOVAL and DISCARD CLEANUP through the real root navigator, with the real handler, pipeline, sink,
 * metadata store, session store and cleanup. Only the native libraries are stand-ins: the VisionCamera Jest mock, and an
 * in-memory file system behind the RNFS Jest mock (so every file that is staged or deleted is observable).
 *
 * The sink-level and service-level cases are in `cameraPhotoLifecycle.test.ts`, `photoCleanup.test.ts` and
 * `sessionPhotoCleanup.test.ts`; this file proves them in the app: a retake from the camera route, the Photos step
 * following a removal, and the two production discard buttons (Capture tab and Review).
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
  dispatchCapture,
  getCaptureState,
  resetCaptureSession,
  startCaptureSession,
} from '../src/features/observations/capture/useCaptureSession';
import { removeCapturedPhoto, stopSessionPhotoCleanupForTests } from '../src/features/observations/camera/cameraCaptureSink';
import { resetCaptureControllerForTests } from '../src/services/camera/captureControllerRegistry';
import { resetCameraFsLoaderForTests } from '../src/services/camera/loadCameraFs';
import { resetCameraNativeLoadersForTests } from '../src/services/camera/loadCameraNative';
import { getPhotoMetadata, photoMetadataCount, resetPhotoMetadataStoreForTests } from '../src/services/camera/photoMetadataStore';
import { registerNativeCameraPort } from '../src/services/camera/registerNativeCameraPort';

declare const process: { on(event: string, listener: (reason: unknown) => void): void; off(event: string, listener: (reason: unknown) => void): void };
const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;
const { __mock } = require('react-native-vision-camera') as {
  __mock: {
    reset(): void;
    lastCamera(): { onStarted(): void };
    state: { cameras: unknown[]; photoOutput: { capturePhotoToFile: jest.Mock } };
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
    for (let i = 0; i < 8; i += 1) {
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

// ---- the in-memory file system behind RNFS ---------------------------------------------------------------------------
const TEMP = '/data/user/0/mock/cache/VisionCamera_1.jpg';
const STAGING_DIR = '/data/user/0/mock/files/photos/staging/';
let files = new Map<string, number>();
let unlinkCalls: string[] = [];
let failUnlinkFor: Set<string> = new Set();
let unlinkGate: Promise<void> | null = null;

function installFakeFiles() {
  files = new Map();
  unlinkCalls = [];
  failUnlinkFor = new Set();
  unlinkGate = null;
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
    unlinkCalls.push(p);
    if (unlinkGate) await unlinkGate;
    if (failUnlinkFor.has(p)) throw new Error('io');
    files.delete(p);
  });
}

const capture = () => __mock.state.photoOutput.capturePhotoToFile;
const stagedFiles = () => [...files.keys()].filter(p => p.startsWith(STAGING_DIR));
const uriToPath = (uri: string) => uri.replace(/^file:\/\//, '');

/** Every native capture writes a temporary file whose SIZE comes from the queue (so each photo is recognisable). */
function nativeSizes(...sizes: number[]) {
  let call = 0;
  capture().mockImplementation(async () => {
    const size = sizes[Math.min(call, sizes.length - 1)];
    call += 1;
    files.set(TEMP, size);
    return { filePath: TEMP, width: 1440, height: 1920, orientation: 'right', isMirrored: false };
  });
}

function pendingNativeShot(size = 9000) {
  let finish!: () => void;
  capture().mockImplementation(
    () =>
      new Promise(resolve => {
        finish = () => {
          files.set(TEMP, size);
          resolve({ filePath: TEMP, width: 1440, height: 1920, orientation: 'up', isMirrored: false });
        };
      }),
  );
  return () => finish();
}

// ---- the flow ----------------------------------------------------------------------------------------------------------
const photos = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.photos.items : [];
};
const ids = () => photos().map(p => p.id);

async function openPhotosStep(): Promise<R> {
  startCaptureSession();
  registerNativeCameraPort(setCapturePorts);
  const r = await render();
  await act(async () => {
    ref.navigate('CapturePhotos');
  });
  await settle();
  return r;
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

/** Photos step -> camera -> one capture -> back on the Photos step (a capture leaves the camera open since C6.8, so Back returns). */
async function takeOnePhoto(r: R) {
  await act(async () => {
    pressable(r, 'capture-open-camera').props.onPress();
  });
  await settle();
  await startPreview(r);
  await pressShutter(r);
  await act(async () => {
    pressable(r, 'camera-back').props.onPress();
  });
  await settle();
}

/** Opens the camera route FOR A RETAKE of `photoId` (the route parameter the Photo Preview screen will use later). */
async function openRetake(r: R, photoId: string) {
  await act(async () => {
    ref.navigate('Camera', { mode: 'specialized', retakePhotoId: photoId });
  });
  await settle();
  await startPreview(r);
}

/** Three photos with recognisable sizes. Returns their ids. */
async function threePhotos(r: R) {
  nativeSizes(1111, 2222, 3333);
  for (let i = 0; i < 3; i += 1) await takeOnePhoto(r);
  expect(photos()).toHaveLength(3);
  return ids();
}

beforeEach(async () => {
  useAuthStore.setState({ signedIn: true });
  __mock.reset();
  stopSessionPhotoCleanupForTests();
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
  stopSessionPhotoCleanupForTests();
  setCapturePorts(null);
  resetCaptureSession();
});

// =====================================================================================================================
describe('RETAKE through the camera route', () => {
  test('a retake REPLACES the photo: same count, same position; the original\'s metadata and file are removed; the others are untouched', async () => {
    const r = await openPhotosStep();
    const [p1, p2, p3] = await threePhotos(r);
    const photo1 = photos()[0];
    const photo3 = photos()[2];
    const meta1 = getPhotoMetadata(p1);
    const meta3 = getPhotoMetadata(p3);
    const oldUri = photos()[1].uri;

    nativeSizes(7777);
    await openRetake(r, p2);
    expect(hasId(r, 'camera-retaking-tag')).toBe(true);
    await pressShutter(r);

    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    expect(ids()).toHaveLength(3); // the count did not change
    expect(ids()[0]).toBe(p1);
    expect(ids()[2]).toBe(p3);
    const newId = ids()[1]; // the SAME position
    expect(newId).not.toBe(p2);
    expect(photos()[0]).toBe(photo1);
    expect(photos()[2]).toBe(photo3);

    expect(getPhotoMetadata(newId)).toMatchObject({ sizeBytes: 7777 });
    expect(files.get(uriToPath(photos()[1].uri))).toBe(7777);
    // the original is gone (metadata at once, the file once its deletion has run)
    expect(getPhotoMetadata(p2)).toBeUndefined();
    expect(files.has(uriToPath(oldUri))).toBe(false);
    // the others: metadata and files exactly as before
    expect(getPhotoMetadata(p1)).toEqual(meta1);
    expect(getPhotoMetadata(p3)).toEqual(meta3);
    expect(files.get(uriToPath(photo1.uri))).toBe(1111);
    expect(files.get(uriToPath(photo3.uri))).toBe(3333);
    expect(stagedFiles()).toHaveLength(3); // no orphan, no duplicate
    expect(photoMetadataCount()).toBe(3);
    expect(texts(r)).toContain('3 photos');
    expect(files.has(TEMP)).toBe(false);
  });

  test('retaking the same position twice keeps exactly one file and one metadata record per photo', async () => {
    const r = await openPhotosStep();
    const [, p2] = await threePhotos(r);
    nativeSizes(4444, 5555);
    await openRetake(r, p2);
    await pressShutter(r);
    const second = ids()[1];
    await openRetake(r, second);
    await pressShutter(r);
    expect(ids()).toHaveLength(3);
    expect(stagedFiles()).toHaveLength(3);
    expect(photoMetadataCount()).toBe(3);
    expect(files.get(uriToPath(photos()[1].uri))).toBe(5555);
  });

  test.each([
    ['the native capture fails', () => capture().mockRejectedValueOnce(new Error('native boom'))],
    ['the image is not a JPEG', () => (RNFS.read as jest.Mock).mockImplementationOnce(async () => 'iVBO')],
    ['the file cannot be moved into storage', () => (RNFS.moveFile as jest.Mock).mockImplementationOnce(async () => {
      throw new Error('disk full');
    })],
  ])('CAPTURE/STORAGE failure during a retake (%s): the original is COMPLETELY intact, then a second try succeeds', async (_name, arrange) => {
    const r = await openPhotosStep();
    const [, p2] = await threePhotos(r);
    const itemsBefore = [...photos()];
    const metaBefore = getPhotoMetadata(p2);
    const filesBefore = [...files.entries()];
    const stateBefore = getCaptureState();

    nativeSizes(8888);
    await openRetake(r, p2);
    arrange();
    await pressShutter(r);

    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    expect(getCaptureState()).toBe(stateBefore); // not a single dispatch
    expect(photos()).toEqual(itemsBefore);
    expect(getPhotoMetadata(p2)).toEqual(metaBefore);
    expect([...files.entries()]).toEqual(filesBefore); // same files, same sizes: no replacement file, no temp file

    await act(async () => {
      pressable(r, 'camera-retake').props.onPress();
    });
    await pressShutter(r);
    expect(ids()).toHaveLength(3);
    expect(ids()[1]).not.toBe(p2);
    expect(getPhotoMetadata(p2)).toBeUndefined();
  });

  test('DELIVERY failure: the original was REMOVED while the retake capture ran: the replacement is refused and its file removed, the others are intact', async () => {
    const r = await openPhotosStep();
    const [p1, p2, p3] = await threePhotos(r);
    const finish = pendingNativeShot(6000);
    await openRetake(r, p2);
    await pressShutter(r); // the native capture is running
    await act(async () => {
      await removeCapturedPhoto(p2);
    });
    await act(async () => finish());
    await settle();

    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(ids()).toEqual([p1, p3]);
    expect(photoMetadataCount()).toBe(2);
    expect(stagedFiles().sort()).toEqual([uriToPath(photos()[0].uri), uriToPath(photos()[1].uri)].sort());
    expect(files.has(TEMP)).toBe(false);
  });

  test('DELIVERY failure: the SESSION was replaced during the retake: refused (C6.5.1), the new session gets nothing, no replacement file remains', async () => {
    const r = await openPhotosStep();
    const [, p2] = await threePhotos(r);
    const finish = pendingNativeShot(6000);
    await openRetake(r, p2);
    await pressShutter(r);
    await act(async () => {
      discardCaptureSession();
      startCaptureSession(); // B
    });
    const sessionB = getCaptureState();
    await act(async () => finish());
    await settle();

    expect(getCaptureState()).toBe(sessionB);
    expect(photos()).toEqual([]);
    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(files.size).toBe(0); // A's photos were cleaned because A was discarded; the replacement file was removed too
    expect(photoMetadataCount()).toBe(0);
  });

  test('DUPLICATE replacement id: the retake is refused cleanly and the original (same id) stays intact', async () => {
    const r = await openPhotosStep();
    nativeSizes(1111);
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    jest.spyOn(Math, 'random').mockReturnValue(0.123456789);
    await takeOnePhoto(r); // its id comes from the constant clock and random source
    const original = photos()[0];
    const filesBefore = [...files.entries()];

    nativeSizes(2222);
    await openRetake(r, original.id); // the replacement would get the SAME id
    await pressShutter(r);

    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(photos()).toEqual([original]);
    expect(getPhotoMetadata(original.id)).toMatchObject({ sizeBytes: 1111 });
    expect([...files.entries()]).toEqual(filesBefore);
  });

  test('CLEANUP failure after a successful retake: the replacement STANDS, the session is fine, the original\'s file stays as a documented orphan', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      const r = await openPhotosStep();
      const [p1, p2, p3] = await threePhotos(r);
      const oldPath = uriToPath(photos()[1].uri);
      failUnlinkFor.add(oldPath);
      nativeSizes(7777);
      await openRetake(r, p2);
      await pressShutter(r);

      expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
      expect(ids()).toHaveLength(3);
      expect(ids()[1]).not.toBe(p2);
      expect(ids()[0]).toBe(p1);
      expect(ids()[2]).toBe(p3);
      expect(getPhotoMetadata(p2)).toBeUndefined(); // the metadata is gone even though the file could not be deleted
      expect(files.has(oldPath)).toBe(true); // the orphan
      expect(files.get(uriToPath(photos()[1].uri))).toBe(7777);
      expect(getCaptureState().kind).toBe('active');
      await settle();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
    expect(unhandled).toEqual([]);
  });

  test('a normal capture still ADDS a photo (the retake logic does not leak into the normal path)', async () => {
    const r = await openPhotosStep();
    await threePhotos(r);
    nativeSizes(4444);
    await takeOnePhoto(r);
    expect(ids()).toHaveLength(4);
    expect(texts(r)).toContain('4 photos');
  });
});

// =====================================================================================================================
describe('REMOVAL is reflected on the Photos step', () => {
  test('removing a photo updates the count and deletes only its metadata and file; removing them all shows the empty state again', async () => {
    const r = await openPhotosStep();
    const [p1, p2, p3] = await threePhotos(r);
    const photo1 = photos()[0];
    const photo3 = photos()[2];
    const uri2 = photos()[1].uri;

    let result: Awaited<ReturnType<typeof removeCapturedPhoto>> | undefined;
    await act(async () => {
      result = await removeCapturedPhoto(p2);
    });
    expect(result).toEqual({ kind: 'removed', metadataRemoved: true, fileRemoved: true });
    expect(texts(r)).toContain('2 photos');
    expect(ids()).toEqual([p1, p3]);
    expect(photos()[0]).toBe(photo1);
    expect(photos()[1]).toBe(photo3);
    expect(files.has(uriToPath(uri2))).toBe(false);
    expect(getPhotoMetadata(p2)).toBeUndefined();
    expect(stagedFiles()).toHaveLength(2);

    await act(async () => {
      await removeCapturedPhoto(p1);
      await removeCapturedPhoto(p3);
    });
    expect(hasId(r, 'capture-photos-empty')).toBe(true);
    expect(texts(r)).toContain('Take a photo');
    expect(files.size).toBe(0);
    expect(photoMetadataCount()).toBe(0);
  });

  test('removing an unknown or already removed photo changes nothing', async () => {
    const r = await openPhotosStep();
    const [p1] = await threePhotos(r);
    const before = getCaptureState();
    await act(async () => {
      await expect(removeCapturedPhoto('nope')).resolves.toEqual({ kind: 'refused', reason: 'unknownPhoto' });
      await removeCapturedPhoto(p1);
    });
    const afterFirst = getCaptureState();
    await act(async () => {
      await expect(removeCapturedPhoto(p1)).resolves.toEqual({ kind: 'refused', reason: 'unknownPhoto' });
    });
    expect(getCaptureState()).toBe(afterFirst);
    expect(afterFirst).not.toBe(before);
    expect(ids()).toHaveLength(2);
  });
});

// =====================================================================================================================
describe('DISCARD and RESET clean the session\'s photos (every production path)', () => {
  const expectCleaned = () => {
    expect(stagedFiles()).toEqual([]);
    expect(files.size).toBe(0);
    expect(photoMetadataCount()).toBe(0);
  };

  test('the Capture tab "Discard observation" button', async () => {
    const r = await openPhotosStep();
    await threePhotos(r);
    expect(stagedFiles()).toHaveLength(3);
    await act(async () => {
      ref.navigate('MainTabs', { screen: 'Capture' });
    });
    await settle();
    expect(hasId(r, 'capture-discard')).toBe(true);
    await act(async () => {
      pressable(r, 'capture-discard').props.onPress();
    });
    await settle();
    await act(async () => {
      pressable(r, 'discard-dialog-confirm').props.onPress();
    });
    await settle();
    expect(getCaptureState().kind).toBe('discarded');
    expectCleaned();
  });

  test('Keep on the discard confirmation leaves the session and all staged photo files unchanged', async () => {
    const r = await openPhotosStep();
    await threePhotos(r);
    const filesBefore = stagedFiles();
    expect(filesBefore).toHaveLength(3);
    await act(async () => {
      ref.navigate('MainTabs', { screen: 'Capture' });
    });
    await settle();
    await act(async () => {
      pressable(r, 'capture-discard').props.onPress();
    });
    await settle();
    await act(async () => {
      pressable(r, 'discard-dialog-cancel').props.onPress();
    });
    await settle();
    expect(getCaptureState().kind).toBe('active');
    expect(stagedFiles()).toEqual(filesBefore);
  });

  test('the Review step "Discard observation" button', async () => {
    const r = await openPhotosStep();
    await threePhotos(r);
    // The wizard only moves between NEIGHBOURING steps, and this test opened the Photos route directly (the session is still
    // at "start"), so walk the session through the steps the way the Next button would, then open the Review route.
    await act(async () => {
      for (const step of ['location', 'photos', 'details', 'validation', 'review'] as const) {
        expect(dispatchCapture({ type: 'goToStep', step, now: 1 }).accepted).toBe(true);
      }
      ref.navigate('CaptureReview');
    });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CaptureReview');
    expect(hasId(r, 'capture-discard')).toBe(true);
    await act(async () => {
      pressable(r, 'capture-discard').props.onPress();
    });
    await settle();
    await act(async () => {
      pressable(r, 'discard-dialog-confirm').props.onPress();
    });
    await settle();
    expect(getCaptureState().kind).toBe('discarded');
    expectCleaned();
  });

  test('resetCaptureSession() (the reset path)', async () => {
    const r = await openPhotosStep();
    await threePhotos(r);
    await act(async () => {
      resetCaptureSession();
    });
    await settle();
    expect(getCaptureState().kind).toBe('idle');
    expectCleaned();
  });

  test('photos of a session that had a RETAKE and a REMOVAL are cleaned exactly once: no file is deleted twice, none is left', async () => {
    const r = await openPhotosStep();
    const [p1, p2] = await threePhotos(r);
    nativeSizes(7777);
    await openRetake(r, p2);
    await pressShutter(r);
    await act(async () => {
      await removeCapturedPhoto(p1);
    });
    await settle();
    const unlinksBefore = unlinkCalls.length;
    const remainingPaths = stagedFiles();
    expect(remainingPaths).toHaveLength(2);
    await act(async () => {
      discardCaptureSession();
    });
    await settle();
    expectCleaned();
    expect(unlinkCalls.length - unlinksBefore).toBe(2);
    for (const path of remainingPaths) {
      expect(unlinkCalls.filter(p => p === path)).toHaveLength(1);
    }
  });

  test('a REPLACEMENT session is not touched: a photo captured in the new observation survives the old observation\'s cleanup', async () => {
    const r = await openPhotosStep();
    await threePhotos(r);
    const oldPaths = stagedFiles();
    let release!: () => void;
    unlinkGate = new Promise<void>(resolve => {
      release = resolve;
    }); // the old observation's deletions are slow
    await act(async () => {
      discardCaptureSession();
    });
    // Started in a SEPARATE step (as a real user does from another screen): the Photos step then sees the observation change
    // and checks the camera for the new one; in one batched update it would not (the check runs when the session appears).
    await act(async () => {
      startCaptureSession(); // the new observation
    });
    nativeSizes(5050);
    await settle(); // the camera check finishes; the entry is enabled afterwards
    expect(ref.getCurrentRoute()?.name).toBe('CapturePhotos');
    // capture in the NEW observation while the old cleanup is still waiting
    unlinkGate = null; // new deletions are not gated; the pending old ones keep waiting on the old promise
    await takeOnePhoto(r);
    expect(photos()).toHaveLength(1);
    const newId = ids()[0];
    const newPath = uriToPath(photos()[0].uri);
    release();
    await settle();

    for (const path of oldPaths) expect(files.has(path)).toBe(false);
    expect(files.get(newPath)).toBe(5050);
    expect(getPhotoMetadata(newId)).toBeDefined();
    expect(ids()).toEqual([newId]);
    expect(unlinkCalls).not.toContain(newPath);
  });

  test('FILE DELETION FAILURE during a discard: the session is discarded and healthy, the failing file is a documented orphan, and a new observation can capture', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      const r = await openPhotosStep();
      await threePhotos(r);
      const [firstPath, ...otherPaths] = stagedFiles();
      failUnlinkFor.add(firstPath);
      await act(async () => {
        discardCaptureSession();
      });
      await settle();

      expect(getCaptureState().kind).toBe('discarded');
      expect(files.has(firstPath)).toBe(true); // the orphan
      for (const path of otherPaths) expect(files.has(path)).toBe(false);
      expect(photoMetadataCount()).toBe(0);

      startCaptureSession();
      await act(async () => {
        ref.navigate('CapturePhotos');
      });
      await settle();
      nativeSizes(4040);
      await takeOnePhoto(r);
      expect(photos()).toHaveLength(1);
      expect(files.get(uriToPath(photos()[0].uri))).toBe(4040);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
    expect(unhandled).toEqual([]);
  });

  test('discarding twice (the second is a no-op) and discarding an observation with no photos are harmless', async () => {
    const r = await openPhotosStep();
    await act(async () => {
      discardCaptureSession();
    });
    await settle();
    expect(unlinkCalls).toEqual([]);
    startCaptureSession();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await settle();
    nativeSizes(1111);
    await takeOnePhoto(r);
    await act(async () => {
      discardCaptureSession();
      discardCaptureSession();
    });
    await settle();
    expectCleaned();
    expect(unlinkCalls).toHaveLength(1);
  });
});
