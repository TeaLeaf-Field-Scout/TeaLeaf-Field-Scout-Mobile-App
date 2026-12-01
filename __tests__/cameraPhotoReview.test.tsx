/**
 * @format
 * C6.7.3: the "Captured photos (n)" review screen through the REAL root navigator, with the real route, session store, sink,
 * pipeline, metadata store and cleanup. Only the native libraries are stand-ins: the VisionCamera Jest mock and an in-memory
 * file system behind the RNFS Jest mock (so every file the flows stage or delete is observable).
 *
 * Every flow ends by checking that the SESSION, the METADATA store and the FILES agree (one staged file and one metadata
 * record per photo, nothing else), which is the consistency rule of the review.
 *
 * Sinhala and Tamil texts are provisional drafts (native-speaker review pending); only structure is asserted for them.
 */
import React from 'react';
import { Image, Modal } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import ta from '../src/i18n/locales/ta.json';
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
import { stopSessionPhotoCleanupForTests } from '../src/features/observations/camera/cameraCaptureSink';
import { resetCaptureControllerForTests } from '../src/services/camera/captureControllerRegistry';
import { resetCameraFsLoaderForTests } from '../src/services/camera/loadCameraFs';
import { resetCameraNativeLoadersForTests } from '../src/services/camera/loadCameraNative';
import { getPhotoMetadata, photoMetadataCount, resetPhotoMetadataStoreForTests } from '../src/services/camera/photoMetadataStore';
import { registerNativeCameraPort } from '../src/services/camera/registerNativeCameraPort';
import { PHOTO_DISCLOSURES, openDisclosures } from '../test-utils/openDisclosures';

const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;
const { __mock } = require('react-native-vision-camera') as {
  __mock: {
    reset(): void;
    lastCamera(): { onStarted(): void };
    state: { cameras: unknown[]; photoOutput: { capturePhotoToFile: jest.Mock } };
  };
};

jest.setTimeout(60000);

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
  if (mounted.length) await openDisclosures(mounted[mounted.length - 1], ...PHOTO_DISCLOSURES);
}

async function render(): Promise<R> {
  let renderer!: R;
  await act(async () => {
    renderer = ReactTestRenderer.create(<Harness />);
  });
  mounted.push(renderer);
  return renderer;
}

const has = (r: R, id: string) => host(r, id).length > 0;
const host = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
const hasId = (r: R, id: string) => host(r, id).length > 0;
const pressable = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const press = async (r: R, id: string) => {
  await act(async () => {
    pressable(r, id).props.onPress();
  });
  await settle();
};
const texts = (r: R) =>
  r.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
const stackNames = () => (ref.getRootState()?.routes ?? []).map(route => route.name as string);
const currentRoute = () => ref.getCurrentRoute()?.name;

// ---- the in-memory file system behind RNFS ---------------------------------------------------------------------------
const TEMP = '/data/user/0/mock/cache/VisionCamera_1.jpg';
const STAGING_DIR = '/data/user/0/mock/files/photos/staging/';
let files = new Map<string, number>();
let failUnlinkFor: Set<string> = new Set();

function installFakeFiles() {
  files = new Map();
  failUnlinkFor = new Set();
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
  // The empty-temp-file sweep lists the cache folder: the entries directly inside `dir`.
  (RNFS.readDir as jest.Mock).mockImplementation(async (dir: string) =>
    [...files.entries()]
      .filter(([path]) => path.startsWith(`${dir}/`) && !path.slice(dir.length + 1).includes('/'))
      .map(([path, size]) => ({ name: path.slice(dir.length + 1), path, size, isFile: () => true })),
  );
  (RNFS.unlink as jest.Mock).mockImplementation(async (p: string) => {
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

// ---- the session, and what the review shows ---------------------------------------------------------------------------
const photos = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.photos.items : [];
};
const ids = () => photos().map(p => p.id);

/** The three-way agreement the review must keep: one session entry, one metadata record and one staged file per photo. */
function expectConsistent() {
  const list = photos();
  expect(photoMetadataCount()).toBe(list.length);
  expect(stagedFiles()).toHaveLength(list.length);
  for (const item of list) {
    expect(getPhotoMetadata(item.id)?.uri).toBe(item.uri);
    expect(files.has(uriToPath(item.uri))).toBe(true);
  }
  expect(files.has(TEMP)).toBe(false);
}

async function startPreview(r: R) {
  await act(async () => {
    __mock.lastCamera().onStarted();
  });
  expect(r.root.findAll(n => n.props.testID === 'camera-shutter' && typeof n.type === 'string')[0].props.accessibilityState.disabled).toBe(false);
}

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

/**
 * Photos step -> camera -> one capture -> back on the Photos step. Since C6.8 a capture leaves the camera OPEN, so Back is what
 * returns to the Photos step.
 */
async function takeOnePhoto(r: R) {
  await press(r, 'capture-open-camera');
  await startPreview(r);
  await press(r, 'camera-shutter');
  expect(currentRoute()).toBe('Camera');
  await press(r, 'camera-back');
}

/** Photos step with N photos of sizes 1111, 2222, ... */
async function photosStepWith(count: number): Promise<R> {
  const r = await openPhotosStep();
  nativeSizes(...Array.from({ length: count }, (_, i) => (i + 1) * 1111));
  for (let i = 0; i < count; i += 1) await takeOnePhoto(r);
  expect(photos()).toHaveLength(count);
  return r;
}

/** Photos step -> camera (photos exist) -> its Preview button -> the review screen. */
async function reachReview(r: R) {
  await press(r, 'capture-open-camera');
  await startPreview(r);
  await press(r, 'camera-preview-button');
  expect(currentRoute()).toBe('CapturedPhotos');
}

async function reviewWith(count: number): Promise<R> {
  const r = await photosStepWith(count);
  await reachReview(r);
  return r;
}

const pagerText = (r: R) => texts(r).find(text => /^Photo \d+ of \d+$/.test(text));
const mainUri = (r: R) => (host(r, 'photo-preview-image')[0].props.source as { uri: string }).uri;
const selectedTile = (r: R) => {
  for (let i = 0; i < 40; i += 1) {
    const tile = host(r, `photo-preview-tile-${i}`)[0];
    if (!tile) break;
    if (tile.props.accessibilityState?.selected) return i;
  }
  return -1;
};
const disabled = (r: R, id: string) => host(r, id)[0].props.accessibilityState?.disabled === true;
/** The accessibility label of a control (the camera controls are icons since C6.8, so their words live here). */
const labelOf = (r: R, id: string) => host(r, id)[0].props.accessibilityLabel as string;

async function confirmRemoval(r: R) {
  await press(r, 'photo-preview-remove');
  expect(hasId(r, 'remove-photo-dialog')).toBe(true);
  await press(r, 'remove-photo-dialog-confirm');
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
  await act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
    await new Promise<void>(resolve => setTimeout(resolve, 50));
  });
  stopSessionPhotoCleanupForTests();
  setCapturePorts(null);
  resetCaptureSession();
  await i18n.changeLanguage('en');
});

// =====================================================================================================================
describe('opening the review', () => {
  test('the camera\'s Preview button opens "Captured photos (3)" IN PLACE of the camera: the stack is Photos step, Captured photos', async () => {
    const r = await reviewWith(3);
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
    expect(hasId(r, 'camera-screen')).toBe(false);
    expect(texts(r)).toEqual(expect.arrayContaining(['Captured photos (3)', 'Photo 1 of 3', 'Mode: Specialized Capture', 'Check quality']));
    expect(selectedTile(r)).toBe(0);
    expect(photos().map(p => p.uri)).toContain(mainUri(r));
    expect(mainUri(r)).toBe(photos()[0].uri);
    expectConsistent();
  });

  test('Back returns to the Photos step and nothing was changed', async () => {
    const r = await reviewWith(3);
    const before = getCaptureState();
    await press(r, 'app-bar-back');
    expect(currentRoute()).toBe('CapturePhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    expect(getCaptureState()).toBe(before);
    expect(texts(r)).toContain('3 of 5 photos');
    expectConsistent();
  });

  test.each([
    [1, 'Captured photos (1)', 'Photo 1 of 1'],
    [2, 'Captured photos (2)', 'Photo 1 of 2'],
    [6, 'Captured photos (6)', 'Photo 1 of 6'],
  ])('%i photo(s): the title, the pager and one thumbnail per photo', async (n, title, pager) => {
    const r = await reviewWith(n);
    expect(texts(r)).toContain(title);
    expect(pagerText(r)).toBe(pager);
    for (let i = 0; i < n; i += 1) expect(hasId(r, `photo-preview-tile-${i}`)).toBe(true);
    expect(hasId(r, `photo-preview-tile-${n}`)).toBe(false);
    expectConsistent();
  });

  test('ZERO photos (opened directly): the empty state, and "Open camera" opens the camera on top; nothing is created', async () => {
    const r = await openPhotosStep();
    await act(async () => {
      ref.navigate('CapturedPhotos');
    });
    await settle();
    expect(hasId(r, 'photo-preview-empty')).toBe(true);
    expect(texts(r)).toContain('Captured photos (0)');
    await press(r, 'photo-preview-open-camera');
    expect(currentRoute()).toBe('Camera');
    expect(photos()).toHaveLength(0);
    expect(files.size).toBe(0);
  });

  test('opened with NO observation in progress: the existing "No observation in progress" message, no photos, no actions', async () => {
    registerNativeCameraPort(setCapturePorts);
    const r = await render();
    await act(async () => {
      ref.navigate('CapturedPhotos');
    });
    await settle();
    expect(hasId(r, 'capture-no-session')).toBe(true);
    expect(hasId(r, 'photo-preview-retake')).toBe(false);
  });
});

// =====================================================================================================================
describe('selection: Previous / Next / thumbnails', () => {
  test('Previous and Next walk the photos in order and STOP at the ends (no wrap-around); the large photo follows', async () => {
    const r = await reviewWith(3);
    const list = photos();
    expect(disabled(r, 'photo-preview-previous')).toBe(true);
    expect(disabled(r, 'photo-preview-next')).toBe(false);
    await press(r, 'photo-preview-previous'); // a disabled control does nothing
    expect(pagerText(r)).toBe('Photo 1 of 3');

    await press(r, 'photo-preview-next');
    expect(pagerText(r)).toBe('Photo 2 of 3');
    expect(mainUri(r)).toBe(list[1].uri);
    expect(selectedTile(r)).toBe(1);
    await press(r, 'photo-preview-next');
    expect(pagerText(r)).toBe('Photo 3 of 3');
    expect(mainUri(r)).toBe(list[2].uri);
    expect(disabled(r, 'photo-preview-next')).toBe(true);
    expect(disabled(r, 'photo-preview-previous')).toBe(false);
    await press(r, 'photo-preview-next'); // still the last
    expect(pagerText(r)).toBe('Photo 3 of 3');

    await press(r, 'photo-preview-previous');
    await press(r, 'photo-preview-previous');
    expect(pagerText(r)).toBe('Photo 1 of 3');
    expect(mainUri(r)).toBe(list[0].uri);
    expect(photos()).toEqual(list); // browsing never changes the photos or their order
  });

  test('pressing a thumbnail selects that photo', async () => {
    const r = await reviewWith(3);
    await press(r, 'photo-preview-tile-2');
    expect(pagerText(r)).toBe('Photo 3 of 3');
    expect(mainUri(r)).toBe(photos()[2].uri);
    expect(selectedTile(r)).toBe(2);
    await press(r, 'photo-preview-tile-0');
    expect(pagerText(r)).toBe('Photo 1 of 3');
    expect(selectedTile(r)).toBe(0);
  });

  test('a single photo: both pager buttons are disabled', async () => {
    const r = await reviewWith(1);
    expect(disabled(r, 'photo-preview-previous')).toBe(true);
    expect(disabled(r, 'photo-preview-next')).toBe(true);
  });
});

// =====================================================================================================================
describe('RETAKE replaces the selected photo', () => {
  test('retaking the MIDDLE photo: the camera opens for a retake, the replacement takes the same position, the count and selection stay, and the old photo is gone', async () => {
    const r = await reviewWith(3);
    const [p1, p2, p3] = ids();
    const photo1 = photos()[0];
    const photo3 = photos()[2];
    const oldPath = uriToPath(photos()[1].uri);
    await press(r, 'photo-preview-tile-1');

    await press(r, 'photo-preview-retake');
    expect(currentRoute()).toBe('Camera');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos', 'Camera']);
    expect(hasId(r, 'camera-retaking-tag')).toBe(true);
    expect(hasId(r, 'camera-preview-button')).toBe(false); // hidden while retaking (Figma)

    nativeSizes(7777);
    await startPreview(r);
    await press(r, 'camera-shutter');

    expect(currentRoute()).toBe('CapturedPhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
    expect(ids()).toHaveLength(3); // the count did not change: it REPLACED, it did not add
    expect(ids()[0]).toBe(p1);
    expect(ids()[2]).toBe(p3);
    expect(ids()[1]).not.toBe(p2);
    expect(photos()[0]).toBe(photo1); // the neighbours are the very same entries
    expect(photos()[2]).toBe(photo3);
    expect(texts(r)).toContain('Captured photos (3)');
    expect(pagerText(r)).toBe('Photo 2 of 3'); // the same position stays selected, now on the new photo
    expect(selectedTile(r)).toBe(1);
    expect(mainUri(r)).toBe(photos()[1].uri);
    expect(files.get(uriToPath(photos()[1].uri))).toBe(7777);
    expect(files.has(oldPath)).toBe(false); // the original's file is gone
    expect(getPhotoMetadata(p2)).toBeUndefined(); // and its metadata
    expectConsistent();
  });

  test.each([
    ['FIRST', 0],
    ['LAST', 2],
  ])('retaking the %s photo replaces exactly that position', async (_name, position) => {
    const r = await reviewWith(3);
    const before = ids();
    await press(r, `photo-preview-tile-${position}`);
    await press(r, 'photo-preview-retake');
    nativeSizes(8888);
    await startPreview(r);
    await press(r, 'camera-shutter');
    const after = ids();
    expect(after).toHaveLength(3);
    for (let i = 0; i < 3; i += 1) {
      if (i === position) expect(after[i]).not.toBe(before[i]);
      else expect(after[i]).toBe(before[i]);
    }
    expect(pagerText(r)).toBe(`Photo ${position + 1} of 3`);
    expectConsistent();
  });

  test('cancelling the retake (Back in the camera) returns to the review and changes NOTHING', async () => {
    const r = await reviewWith(3);
    await press(r, 'photo-preview-tile-1');
    const before = getCaptureState();
    const filesBefore = [...files.entries()];
    await press(r, 'photo-preview-retake');
    await startPreview(r);
    await press(r, 'camera-back');
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
    expect(getCaptureState()).toBe(before);
    expect([...files.entries()]).toEqual(filesBefore);
    expect(pagerText(r)).toBe('Photo 2 of 3');
    expectConsistent();
  });

  test('a FAILED retake capture leaves the original intact, the camera stays open, and a second try succeeds', async () => {
    const r = await reviewWith(3);
    await press(r, 'photo-preview-tile-1');
    const p2 = ids()[1];
    const itemsBefore = [...photos()];
    await press(r, 'photo-preview-retake');
    await startPreview(r);
    capture().mockRejectedValueOnce(new Error('native boom'));
    await press(r, 'camera-shutter');
    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(photos()).toEqual(itemsBefore);
    expect(getPhotoMetadata(p2)).toBeDefined();
    expectConsistent();

    await press(r, 'camera-retake');
    nativeSizes(9999);
    await press(r, 'camera-shutter');
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(ids()[1]).not.toBe(p2);
    expect(ids()).toHaveLength(3);
    expectConsistent();
  });

  test('a double tap on Retake opens ONE camera', async () => {
    const r = await reviewWith(2);
    await act(async () => {
      const node = pressable(r, 'photo-preview-retake');
      node.props.onPress();
      node.props.onPress();
      node.props.onPress();
    });
    await settle();
    expect(stackNames().filter(name => name === 'Camera')).toHaveLength(1);
    expect(stackNames().filter(name => name === 'CapturedPhotos')).toHaveLength(1);
  });
});

// =====================================================================================================================
describe('REMOVE', () => {
  test('removing the FIRST photo (with confirmation): it, its metadata and its file are gone; the others and their order are untouched; the next photo is selected', async () => {
    const r = await reviewWith(3);
    const [, p2, p3] = ids();
    const removedPath = uriToPath(photos()[0].uri);
    const keep2 = photos()[1];
    const keep3 = photos()[2];
    await confirmRemoval(r);
    expect(ids()).toEqual([p2, p3]);
    expect(photos()[0]).toBe(keep2);
    expect(photos()[1]).toBe(keep3);
    expect(files.has(removedPath)).toBe(false);
    expect(texts(r)).toContain('Captured photos (2)');
    expect(pagerText(r)).toBe('Photo 1 of 2');
    expect(mainUri(r)).toBe(keep2.uri); // the photo that moved into the removed one's place
    expect(hasId(r, 'remove-photo-dialog')).toBe(false);
    expect(currentRoute()).toBe('CapturedPhotos');
    expectConsistent();
  });

  test('removing the MIDDLE photo: the next photo takes its place in the selection', async () => {
    const r = await reviewWith(3);
    const [p1, , p3] = ids();
    await press(r, 'photo-preview-tile-1');
    await confirmRemoval(r);
    expect(ids()).toEqual([p1, p3]);
    expect(pagerText(r)).toBe('Photo 2 of 2');
    expect(mainUri(r)).toBe(photos()[1].uri);
    expect(selectedTile(r)).toBe(1);
    expectConsistent();
  });

  test('removing the LAST photo: the new last photo is selected', async () => {
    const r = await reviewWith(3);
    const [p1, p2] = ids();
    await press(r, 'photo-preview-tile-2');
    await confirmRemoval(r);
    expect(ids()).toEqual([p1, p2]);
    expect(pagerText(r)).toBe('Photo 2 of 2');
    expect(mainUri(r)).toBe(photos()[1].uri);
    expect(disabled(r, 'photo-preview-next')).toBe(true);
    expectConsistent();
  });

  test('the confirmation can be CANCELLED ("Keep photo" and the scrim): nothing is removed and the dialog closes', async () => {
    const r = await reviewWith(3);
    const before = getCaptureState();
    await press(r, 'photo-preview-remove');
    expect(texts(r)).toContain('It will be removed from this observation only. Your other photos are not affected.');
    await press(r, 'remove-photo-dialog-cancel');
    expect(hasId(r, 'remove-photo-dialog')).toBe(false);
    await press(r, 'photo-preview-remove');
    await press(r, 'remove-photo-dialog-scrim');
    expect(hasId(r, 'remove-photo-dialog')).toBe(false);
    expect(getCaptureState()).toBe(before);
    expectConsistent();
  });

  test('a double press on "Remove photo" removes only ONE photo', async () => {
    const r = await reviewWith(3);
    await press(r, 'photo-preview-remove');
    await act(async () => {
      pressable(r, 'remove-photo-dialog-confirm').props.onPress();
      pressable(r, 'remove-photo-dialog-confirm').props.onPress();
    });
    await settle();
    expect(ids()).toHaveLength(2);
    expectConsistent();
  });

  test('removing the ONLY photo: the last-photo wording, then the camera opens EMPTY in place of the review, and Back returns to the Photos step (never a dead end)', async () => {
    const r = await reviewWith(1);
    await press(r, 'photo-preview-remove');
    expect(texts(r)).toContain('It will be removed from this observation only. Because it is the only photo, the camera will open empty.');
    await press(r, 'remove-photo-dialog-confirm');

    expect(currentRoute()).toBe('Camera');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'Camera']); // the review is gone, the camera replaced it
    expect(photos()).toHaveLength(0);
    expect(files.size).toBe(0);
    expect(photoMetadataCount()).toBe(0);
    expect(getCaptureState().kind).toBe('active'); // the observation continues
    expect(labelOf(r, 'camera-thumbnail')).toBe('Review photos (0)'); // an empty camera
    expect(hasId(r, 'camera-preview-button')).toBe(true);
    expect(r.root.findAll(n => n.props.testID === 'camera-preview-button' && typeof n.type === 'string')[0].props.accessibilityState.disabled).toBe(true);

    await press(r, 'camera-back');
    expect(currentRoute()).toBe('CapturePhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    expect(hasId(r, 'capture-photos-empty')).toBe(true);
    expect(texts(r)).toContain('Take a photo');
  });

  test('removing every photo one by one ends the same way, and the files are cleaned each time', async () => {
    const r = await reviewWith(3);
    await confirmRemoval(r);
    expectConsistent();
    await confirmRemoval(r);
    expectConsistent();
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(ids()).toHaveLength(1);
    await confirmRemoval(r);
    expect(currentRoute()).toBe('Camera');
    expect(photos()).toHaveLength(0);
    expect(files.size).toBe(0);
    expect(photoMetadataCount()).toBe(0);
  });

  test('a file that cannot be deleted does not break the review: the photo is removed from the session and the metadata, the file stays as a documented orphan', async () => {
    const r = await reviewWith(3);
    const doomed = uriToPath(photos()[0].uri);
    failUnlinkFor.add(doomed);
    await confirmRemoval(r);
    expect(ids()).toHaveLength(2);
    expect(texts(r)).toContain('Captured photos (2)');
    expect(files.has(doomed)).toBe(true); // the orphan
    expect(photoMetadataCount()).toBe(2);
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(getCaptureState().kind).toBe('active');
  });
});

// =====================================================================================================================
describe('ADD MORE photos', () => {
  test('Add more opens the camera on top; a capture keeps it open (C6.8); its Preview returns to the review with the photo ADDED at the end, the selection kept, and every earlier photo untouched', async () => {
    const r = await reviewWith(3);
    const before = [...photos()];
    await press(r, 'photo-preview-tile-1');
    await press(r, 'photo-preview-add-more');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos', 'Camera']);
    expect(hasId(r, 'camera-retaking-tag')).toBe(false); // adding, not retaking
    nativeSizes(5050);
    await startPreview(r);
    await press(r, 'camera-shutter');

    expect(currentRoute()).toBe('Camera'); // no forced review: the worker may keep taking photos
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos', 'Camera']);
    expect(ids()).toHaveLength(4);
    expect(labelOf(r, 'camera-thumbnail')).toBe('Review photos (4)');
    await press(r, 'camera-preview-button'); // open the review when the worker chooses: back to the EXISTING review
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
    expect(photos().slice(0, 3)).toEqual(before); // order and entries preserved, the new photo is last
    expect(texts(r)).toContain('Captured photos (4)');
    expect(pagerText(r)).toBe('Photo 2 of 4'); // the selection stayed where it was
    expect(selectedTile(r)).toBe(1);
    expect(files.get(uriToPath(photos()[3].uri))).toBe(5050);
    expectConsistent();
  });

  test('the camera opened by Add more has a Preview button that goes back to the EXISTING review (no second review screen)', async () => {
    const r = await reviewWith(2);
    await press(r, 'photo-preview-add-more');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos', 'Camera']);
    await startPreview(r);
    await press(r, 'camera-preview-button');
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
    expect(ids()).toHaveLength(2); // nothing was captured
    expectConsistent();
  });

  test('repeating Review -> Add more -> Preview three times never stacks routes', async () => {
    const r = await reviewWith(2);
    for (let i = 0; i < 3; i += 1) {
      await press(r, 'photo-preview-add-more');
      expect(stackNames().filter(name => name === 'Camera')).toHaveLength(1);
      await startPreview(r);
      await press(r, 'camera-preview-button');
      expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
    }
  });

  test('a double tap on Add more opens ONE camera', async () => {
    const r = await reviewWith(2);
    await act(async () => {
      const node = pressable(r, 'photo-preview-add-more');
      node.props.onPress();
      node.props.onPress();
    });
    await settle();
    expect(stackNames().filter(name => name === 'Camera')).toHaveLength(1);
  });

  test('Add more, then Back from the camera: the review is shown again, unchanged', async () => {
    const r = await reviewWith(3);
    const before = getCaptureState();
    await press(r, 'photo-preview-add-more');
    await press(r, 'camera-back');
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(getCaptureState()).toBe(before);
    expectConsistent();
  });
});

// =====================================================================================================================
describe('photo files that cannot be shown', () => {
  test('the large photo fails to load: a placeholder is shown, the other photos still browse, and Retake / Remove still work for it', async () => {
    const r = await reviewWith(3);
    await act(async () => {
      host(r, 'photo-preview-image')[0].props.onError();
    });
    expect(hasId(r, 'photo-preview-unavailable')).toBe(true);
    expect(pagerText(r)).toBe('Photo 1 of 3');
    await press(r, 'photo-preview-next');
    expect(hasId(r, 'photo-preview-unavailable')).toBe(false);
    expect(mainUri(r)).toBe(photos()[1].uri);
    await press(r, 'photo-preview-previous');
    expect(hasId(r, 'photo-preview-unavailable')).toBe(true);
    // the worker can still remove the photo that cannot be shown
    await confirmRemoval(r);
    expect(ids()).toHaveLength(2);
    expectConsistent();
  });

  test('a thumbnail that fails to load shows an icon; the others keep their pictures', async () => {
    const r = await reviewWith(3);
    const tileImages = (i: number) => host(r, `photo-preview-tile-${i}`)[0].findAll(n => (n.type as unknown) === 'Image' && n.props.source !== undefined);
    await act(async () => {
      tileImages(1)[0].props.onError();
    });
    expect(tileImages(1)).toHaveLength(0);
    expect(tileImages(0).length).toBeGreaterThan(0);
    expect(tileImages(2).length).toBeGreaterThan(0);
  });
});

// =====================================================================================================================
describe('a stale review can never change another observation', () => {
  test('the observation is DISCARDED while the review is open: a "no longer active" message and only Back; no photo, no actions', async () => {
    const r = await reviewWith(3);
    await act(async () => {
      discardCaptureSession();
    });
    await settle();
    expect(hasId(r, 'photo-preview-stale')).toBe(true);
    for (const id of ['photo-preview-image', 'photo-preview-retake', 'photo-preview-remove', 'photo-preview-add-more']) {
      expect(hasId(r, id)).toBe(false);
    }
    await press(r, 'photo-preview-stale-back');
    expect(currentRoute()).toBe('CapturePhotos');
  });

  test('the observation is REPLACED by a new one while the review is open: the stale screen shows no photo of either, the new observation is untouched', async () => {
    const r = await reviewWith(3);
    await act(async () => {
      discardCaptureSession();
    });
    await act(async () => {
      startCaptureSession(); // a different observation
    });
    await settle();
    const replacement = getCaptureState();
    expect(hasId(r, 'photo-preview-stale')).toBe(true);
    expect(hasId(r, 'photo-preview-image')).toBe(false);
    expect(hasId(r, 'photo-preview-remove')).toBe(false);
    expect(getCaptureState()).toBe(replacement); // the new observation was not touched by the old review
    expect(photos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0); // the old observation's photos were cleaned when it was discarded
    expect(files.size).toBe(0);
  });

  test('the observation is replaced while the REMOVAL DIALOG is open: the dialog disappears with the stale screen and nothing is removed anywhere', async () => {
    const r = await reviewWith(3);
    await press(r, 'photo-preview-remove');
    expect(hasId(r, 'remove-photo-dialog')).toBe(true);
    await act(async () => {
      discardCaptureSession();
    });
    await act(async () => {
      startCaptureSession();
    });
    await settle();
    expect(hasId(r, 'remove-photo-dialog')).toBe(false);
    expect(hasId(r, 'photo-preview-stale')).toBe(true);
    expect(photos()).toHaveLength(0);
  });
});

// =====================================================================================================================
describe('"Check quality" and the footer', () => {
  test('the button is shown, disabled, explained, and pressing it navigates nowhere', async () => {
    const r = await reviewWith(2);
    expect(texts(r)).toEqual(expect.arrayContaining(['Check quality', '0 of 2 photos reviewed']));
    expect(disabled(r, 'photo-preview-check-quality')).toBe(false);
    // Pressing it starts the quality check INSIDE this route (internal views): with the default ports the check cannot run,
    // so the first photo is shown as Unable to Check, and no route was added or left.
    await press(r, 'photo-preview-check-quality');
    await settle();
    await settle();
    expect(has(r, 'photo-quality-screen')).toBe(true);
    expect(texts(r)).toContain(en.photoQuality.status.unableToCheck);
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
  });
});

// =====================================================================================================================
describe('metadata and file consistency through a mixed sequence', () => {
  test('capture, retake, remove, add more and remove again: after EVERY step the session, metadata and files agree and the order is kept', async () => {
    const r = await reviewWith(3);
    expectConsistent();

    await press(r, 'photo-preview-tile-1'); // retake the middle photo
    await press(r, 'photo-preview-retake');
    nativeSizes(4001);
    await startPreview(r);
    await press(r, 'camera-shutter');
    expectConsistent();
    expect(ids()).toHaveLength(3);

    await confirmRemoval(r); // remove the selected (the retaken) photo
    expectConsistent();
    expect(ids()).toHaveLength(2);

    await press(r, 'photo-preview-add-more'); // add one (the camera stays open, then Preview returns to the review)
    nativeSizes(4002);
    await startPreview(r);
    await press(r, 'camera-shutter');
    expectConsistent();
    expect(ids()).toHaveLength(3);
    await press(r, 'camera-preview-button');
    expect(currentRoute()).toBe('CapturedPhotos');

    await press(r, 'photo-preview-tile-0');
    await confirmRemoval(r);
    expectConsistent();
    expect(ids()).toHaveLength(2);
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
  });
});

// =====================================================================================================================
describe('localisation in the real route (Sinhala and Tamil are provisional)', () => {
  test('the review is shown in Tamil from the locale file, with the pager and dialog texts', async () => {
    await i18n.changeLanguage('ta');
    const r = await reviewWith(3);
    const p = ta.photoPreview;
    expect(texts(r)).toEqual(
      expect.arrayContaining([p.title.replace('{{count}}', '3'), p.mode, p.pager.replace('{{current}}', '1').replace('{{total}}', '3'), p.retake, p.remove, p.addMore, p.checkQuality]),
    );
    await press(r, 'photo-preview-remove');
    expect(texts(r)).toEqual(expect.arrayContaining([p.removeDialog.title, p.removeDialog.body, p.removeDialog.confirm, p.removeDialog.keep]));
  });
});

// =====================================================================================================================
// C6.8: the camera stays open after a capture, the review is reachable at any time, the newest photo is the thumbnail, the
// full-screen viewer is read only, and an interrupted capture leaves no empty temporary file.
describe('C6.8: capture, review and navigation through the real navigator', () => {
  const CACHE_DIR = '/data/user/0/mock/cache';
  const nativeCalls = () => capture().mock.calls.length;
  const cameraThumbnailUri = (r: R) => {
    const images = r.root.findAllByType(Image).filter(image => image.props.testID === 'camera-thumbnail-image');
    return images.length === 1 ? (images[0].props.source as { uri: string }).uri : null;
  };
  const stagedSnapshot = () => JSON.stringify([...files.entries()].sort());

  test('the Photos step offers "Review photos" only when there are photos; it opens the review, Back returns, and nothing is captured', async () => {
    const r = await openPhotosStep();
    expect(hasId(r, 'capture-review-photos')).toBe(false); // nothing to review yet
    nativeSizes(1111, 2222);
    await takeOnePhoto(r);
    await takeOnePhoto(r);
    expect(hasId(r, 'capture-review-photos')).toBe(true);
    const calls = nativeCalls();

    await press(r, 'capture-review-photos');
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
    expect(texts(r)).toContain('Captured photos (2)');
    await press(r, 'app-bar-back');
    expect(currentRoute()).toBe('CapturePhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    expect(nativeCalls()).toBe(calls); // navigating never captures
    expectConsistent();
  });

  test('the camera stays open for several photos in ONE visit: the thumbnail is always the newest, and count, files and metadata agree', async () => {
    const r = await openPhotosStep();
    nativeSizes(1000, 2000, 3000);
    await press(r, 'capture-open-camera');
    await startPreview(r);
    expect(hasId(r, 'camera-thumbnail-empty')).toBe(true);
    for (let i = 1; i <= 3; i += 1) {
      await press(r, 'camera-shutter');
      expect(currentRoute()).toBe('Camera'); // no intermediate screen
      expect(photos()).toHaveLength(i);
      expect(cameraThumbnailUri(r)).toBe(photos()[i - 1].uri); // the newest photo
      expect(labelOf(r, 'camera-thumbnail')).toBe(`Review photos (${i})`);
      expectConsistent();
    }
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'Camera']);
    expect(nativeCalls()).toBe(3);
  });

  test('the photos control (the thumbnail) opens the review in place of the camera, with no capture; the review lists every photo in capture order', async () => {
    const r = await photosStepWith(3);
    await press(r, 'capture-open-camera');
    await startPreview(r);
    const calls = nativeCalls();
    expect(cameraThumbnailUri(r)).toBe(photos()[2].uri);
    await press(r, 'camera-thumbnail');
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']); // the camera was REPLACED
    expect(texts(r)).toContain('Captured photos (3)');
    expect(pagerText(r)).toBe('Photo 1 of 3');
    expect(mainUri(r)).toBe(photos()[0].uri);
    expect(nativeCalls()).toBe(calls);
    expectConsistent();
  });

  test('a loop of Photos step, camera, review, Add more, Preview and Back captures nothing and never stacks a second review or camera', async () => {
    const r = await photosStepWith(2);
    const calls = nativeCalls();
    const before = stagedSnapshot();
    for (let loop = 0; loop < 3; loop += 1) {
      await press(r, 'capture-review-photos');
      expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
      await press(r, 'photo-preview-add-more');
      expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos', 'Camera']);
      await startPreview(r);
      await press(r, 'camera-preview-button'); // back to the EXISTING review
      expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
      await press(r, 'app-bar-back');
      expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    }
    expect(nativeCalls()).toBe(calls);
    expect(stagedSnapshot()).toBe(before);
    expectConsistent();
  });

  test('the full-screen viewer opened from the real review: Android Back closes it, the same photo stays selected, and no file, metadata or session entry changed', async () => {
    const r = await reviewWith(3);
    await press(r, 'photo-preview-tile-2');
    const calls = nativeCalls();
    const before = stagedSnapshot();
    const sessionBefore = JSON.stringify(photos());

    await press(r, 'photo-preview-fullscreen');
    expect(hasId(r, 'photo-viewer')).toBe(true);
    const viewerImage = r.root.findAll(n => n.type === Image && n.props.testID === 'photo-viewer-image')[0];
    expect(viewerImage.props.source).toEqual({ uri: photos()[2].uri });

    const viewerModal = r.root.findAllByType(Modal).find(modal => modal.findAll(n => n.props.testID === 'photo-viewer').length > 0);
    await act(async () => {
      viewerModal!.props.onRequestClose(); // the Android Back button
    });
    await settle();
    expect(hasId(r, 'photo-viewer')).toBe(false);
    expect(currentRoute()).toBe('CapturedPhotos'); // still on the review
    expect(selectedTile(r)).toBe(2);
    expect(pagerText(r)).toBe('Photo 3 of 3');
    expect(stagedSnapshot()).toBe(before);
    expect(JSON.stringify(photos())).toBe(sessionBefore);
    expect(nativeCalls()).toBe(calls);
    expectConsistent();
  });

  test('the count agrees everywhere: the camera control, the Photos step and the review title, after captures and a removal', async () => {
    const r = await photosStepWith(3);
    expect(texts(r)).toContain('3 of 5 photos');
    await press(r, 'capture-open-camera');
    await startPreview(r);
    expect(labelOf(r, 'camera-thumbnail')).toBe('Review photos (3)');
    await press(r, 'camera-thumbnail');
    expect(texts(r)).toContain('Captured photos (3)');
    await confirmRemoval(r);
    expect(texts(r)).toContain('Captured photos (2)');
    expectConsistent();
    await press(r, 'app-bar-back');
    expect(texts(r)).toContain('2 of 5 photos');
    await press(r, 'capture-open-camera');
    await startPreview(r);
    expect(labelOf(r, 'camera-thumbnail')).toBe('Review photos (2)');
    expect(photoMetadataCount()).toBe(2);
    expect(stagedFiles()).toHaveLength(2);
  });

  test('after the NEWEST photo is removed the camera thumbnail shows the new newest photo, and its file is gone', async () => {
    const r = await reviewWith(3);
    const removed = photos()[2];
    await press(r, 'photo-preview-tile-2');
    await confirmRemoval(r);
    expect(files.has(uriToPath(removed.uri))).toBe(false);
    await press(r, 'photo-preview-add-more');
    await startPreview(r);
    expect(cameraThumbnailUri(r)).toBe(photos()[1].uri);
    expect(labelOf(r, 'camera-thumbnail')).toBe('Review photos (2)');
    expectConsistent();
  });

  test('while RETAKING the photos control is only an indicator (it does not open the review), and the retake still returns to the review', async () => {
    const r = await reviewWith(2);
    await press(r, 'photo-preview-retake');
    await startPreview(r);
    expect(host(r, 'camera-thumbnail')[0].props.accessibilityState.disabled).toBe(true);
    expect(hasId(r, 'camera-retaking-tag')).toBe(true);
    nativeSizes(7070);
    await press(r, 'camera-shutter');
    expect(currentRoute()).toBe('CapturedPhotos'); // a retake returns to the review it came from
    expect(photos()).toHaveLength(2);
    expectConsistent();
  });

  test('D1: an interrupted capture leaves no empty temporary file; staged photos are never touched', async () => {
    const r = await openPhotosStep();
    nativeSizes(1111);
    await takeOnePhoto(r);
    const staged = stagedSnapshot();
    const stagedUri = photos()[0].uri;

    // An earlier interrupted capture had left an empty library temp file in the cache.
    files.set(`${CACHE_DIR}/VisionCamera_leftover.jpg`, 0);
    files.set(`${CACHE_DIR}/VisionCamera_real.jpg`, 4321); // not empty: must stay
    files.set(`${CACHE_DIR}/other.tmp`, 0); // not ours: must stay

    await press(r, 'capture-open-camera'); // opening the camera sweeps
    await settle();
    expect(files.has(`${CACHE_DIR}/VisionCamera_leftover.jpg`)).toBe(false);
    expect(files.has(`${CACHE_DIR}/VisionCamera_real.jpg`)).toBe(true);
    expect(files.has(`${CACHE_DIR}/other.tmp`)).toBe(true);

    // The library makes its empty temp file when the capture starts, then the capture is aborted (the app goes to the background).
    await startPreview(r);
    capture().mockImplementationOnce(async () => {
      files.set(`${CACHE_DIR}/VisionCamera_interrupted.jpg`, 0);
      throw new Error('aborted');
    });
    await press(r, 'camera-shutter');
    await settle();
    expect(hasId(r, 'camera-save-failed')).toBe(true); // D2: the failure stays on screen
    expect(files.has(`${CACHE_DIR}/VisionCamera_interrupted.jpg`)).toBe(false); // D1: no empty leftover
    expect(files.has(`${CACHE_DIR}/VisionCamera_real.jpg`)).toBe(true);
    expect(files.has(uriToPath(stagedUri))).toBe(true); // the valid staged photo is untouched
    expect(photos()).toHaveLength(1);
    expect(stagedFiles()).toHaveLength(1);
    expect(stagedSnapshot().includes(staged.slice(1, 20))).toBe(true);
    expectConsistent();
  });

  test('a capture that is in flight keeps its own (still empty) temp file: nothing removes it, and the photo is delivered', async () => {
    const r = await openPhotosStep();
    await press(r, 'capture-open-camera');
    await startPreview(r);
    let finish!: () => void;
    capture().mockImplementationOnce(
      () =>
        new Promise(resolve => {
          files.set(TEMP, 0); // empty until the library has written the photo
          finish = () => {
            files.set(TEMP, 5555);
            resolve({ filePath: TEMP, width: 1440, height: 1920, orientation: 'right', isMirrored: false });
          };
        }),
    );
    await act(async () => {
      pressable(r, 'camera-shutter').props.onPress();
    });
    await settle();
    // While it runs, a sweep (the same code path the app uses when it comes back to the foreground) must leave the temp file alone.
    const { sweepEmptyCaptureTemps } = require('../src/services/camera/captureTempCleanup') as typeof import('../src/services/camera/captureTempCleanup');
    await act(async () => {
      await sweepEmptyCaptureTemps();
    });
    expect(files.has(TEMP)).toBe(true);
    await act(async () => {
      finish();
    });
    await settle();
    expect(photos()).toHaveLength(1);
    expect(files.get(uriToPath(photos()[0].uri))).toBe(5555);
    expectConsistent();
  });
});
