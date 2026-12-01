/**
 * @format
 * Step 3, Image Quality Check, phase 3: the whole quality-review FLOW through the REAL root navigator, with the real route, session
 * store, check runner, camera sink, pipeline and metadata store. Only the native libraries are stand-ins (the VisionCamera Jest mock,
 * an in-memory file system behind the RNFS Jest mock) and the photo-check PORT, whose answers each test scripts.
 *
 *   Photo review -> Check quality -> Checking photos -> Manual review (per photo) -> Photos reviewed -> Continue to Step 4
 *
 * Sinhala and Tamil texts are provisional drafts (native-speaker review pending); only structure is asserted for them.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import { useAuthStore } from '../src/features/auth/authStore';
import { RootNavigator } from '../src/navigation/RootNavigator';
import type { RootStackParamList } from '../src/navigation/types';
import { setCapturePorts } from '../src/features/observations/capture/ports';
import type { PhotoCheckResult } from '../src/features/observations/capture/ports';
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { stopSessionPhotoCleanupForTests } from '../src/features/observations/camera/cameraCaptureSink';
import { resetCaptureControllerForTests } from '../src/services/camera/captureControllerRegistry';
import { resetCameraFsLoaderForTests } from '../src/services/camera/loadCameraFs';
import { resetCameraNativeLoadersForTests } from '../src/services/camera/loadCameraNative';
import { resetPhotoMetadataStoreForTests } from '../src/services/camera/photoMetadataStore';
import { registerNativeCameraPort } from '../src/services/camera/registerNativeCameraPort';
import type { QualityOutcome } from '../src/features/observations/camera/quality/photoQualityTypes';
import { realisticReport } from '../test-utils/photoCheckFixtures';
import { PHOTO_DISCLOSURES, openDisclosures } from '../test-utils/openDisclosures';

const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;
const { __mock } = require('react-native-vision-camera') as {
  __mock: {
    reset(): void;
    lastCamera(): { onStarted(): void };
    state: { cameras: unknown[]; photoOutput: { capturePhotoToFile: jest.Mock } };
  };
};

jest.setTimeout(90000);

type R = ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const ref = createNavigationContainerRef<RootStackParamList>();
const mounted: R[] = [];

// ---- harness (the same one the photo review tests use) ------------------------------------------------------------------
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
    for (let i = 0; i < 10; i += 1) {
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
const host = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
const has = (r: R, id: string) => host(r, id).length > 0;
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
const disabled = (r: R, id: string) => host(r, id)[0].props.accessibilityState?.disabled === true;

// ---- the in-memory file system behind RNFS ------------------------------------------------------------------------------
const TEMP = '/data/user/0/mock/cache/VisionCamera_1.jpg';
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
  (RNFS.readDir as jest.Mock).mockImplementation(async (dir: string) =>
    [...files.entries()]
      .filter(([path]) => path.startsWith(`${dir}/`) && !path.slice(dir.length + 1).includes('/'))
      .map(([path, size]) => ({ name: path.slice(dir.length + 1), path, size, isFile: () => true })),
  );
  (RNFS.unlink as jest.Mock).mockImplementation(async (p: string) => {
    files.delete(p);
  });
}
const capture = () => __mock.state.photoOutput.capturePhotoToFile;
function nativeSizes(...sizes: number[]) {
  let call = 0;
  capture().mockImplementation(async () => {
    const size = sizes[Math.min(call, sizes.length - 1)];
    call += 1;
    files.set(TEMP, size);
    return { filePath: TEMP, width: 1440, height: 1920, orientation: 'right', isMirrored: false };
  });
}

// ---- the session -------------------------------------------------------------------------------------------------------
const sessionNow = () => {
  const state = getCaptureState();
  if (state.kind !== 'active') throw new Error('no active session');
  return state.session;
};
const photoIds = () => sessionNow().photos.items.map(p => p.id);
const reviewsNow = () => sessionNow().reviews;
const stepNow = () => sessionNow().step;

// ---- the scripted photo check port ---------------------------------------------------------------------------------------
type Answer = PhotoCheckResult | 'reject';
interface Call {
  id: string;
  uri: string;
}
let calls: Call[] = [];
let script: (n: number, id: string) => Answer | Promise<Answer> = () => completed('passed');
const completed = (outcome: QualityOutcome): PhotoCheckResult => ({ kind: 'completed', report: realisticReport(outcome) });
/** Answers by call number: `answers[n]`, else passed. */
function answers(...list: (QualityOutcome | Answer)[]) {
  script = n => {
    const answer = list[n] ?? 'passed';
    return typeof answer === 'string' && ['passed', 'needsImprovement', 'failed', 'unableToCheck'].includes(answer) ? completed(answer as QualityOutcome) : (answer as Answer);
  };
}
function installCheckPort() {
  calls = [];
  script = () => completed('passed');
  setCapturePorts({
    photoCheck: {
      checkPhoto: async (id, uri) => {
        const n = calls.length;
        calls.push({ id, uri });
        const answer = await script(n, id);
        if (answer === 'reject') throw new Error('native failure');
        return answer;
      },
    },
  });
}
function deferredScript() {
  const waiting: { resolve: (a: Answer) => void }[] = [];
  script = () => new Promise<Answer>(resolve => waiting.push({ resolve }));
  return waiting;
}

// ---- reaching the review ---------------------------------------------------------------------------------------------------
async function startPreview(r: R) {
  await act(async () => {
    __mock.lastCamera().onStarted();
  });
  expect(host(r, 'camera-shutter')[0].props.accessibilityState.disabled).toBe(false);
}
async function openPhotosStep(): Promise<R> {
  startCaptureSession();
  // The wizard reaches the Photos step through Start and Location: advance the session the same way.
  dispatchCapture({ type: 'goToStep', step: 'location', now: Date.now() });
  dispatchCapture({ type: 'goToStep', step: 'photos', now: Date.now() });
  registerNativeCameraPort(setCapturePorts);
  installCheckPort();
  const r = await render();
  await act(async () => {
    ref.navigate('CapturePhotos');
  });
  await settle();
  return r;
}
async function takeOnePhoto(r: R) {
  await press(r, 'capture-open-camera');
  await startPreview(r);
  await press(r, 'camera-shutter');
  await press(r, 'camera-back');
}
async function photosStepWith(count: number): Promise<R> {
  const r = await openPhotosStep();
  nativeSizes(...Array.from({ length: count }, (_, i) => (i + 1) * 1111));
  for (let i = 0; i < count; i += 1) await takeOnePhoto(r);
  expect(photoIds()).toHaveLength(count);
  return r;
}
async function reachGallery(r: R) {
  await press(r, 'capture-review-photos');
  expect(currentRoute()).toBe('CapturedPhotos');
  expect(has(r, 'photo-preview-screen')).toBe(true);
}
async function galleryWith(count: number): Promise<R> {
  const r = await photosStepWith(count);
  await reachGallery(r);
  return r;
}
/** Gallery -> Check quality -> (the check runs) -> the first photo's review. */
async function startReview(r: R) {
  await press(r, 'photo-preview-check-quality');
}
const heading = (r: R) => host(r, 'photo-quality-heading')[0]?.props.children as string | undefined;
const pagerLabel = (r: R) => texts(r).find(text => /^Photo \d+ of \d+$/.test(text));
const action = (r: R, name: string) => press(r, `photo-quality-action-${name}`);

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
describe('Check quality and the checking view', () => {
  test('pressing Check quality shows the checking view with the number of photos and the photo in progress, inside the same route', async () => {
    const r = await galleryWith(3);
    const waiting = deferredScript();
    await act(async () => {
      pressable(r, 'photo-preview-check-quality').props.onPress();
    });
    await settle();
    expect(has(r, 'photo-check-screen')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining(['Photo check', 'Checking 3 photos', 'Checking photo 1 of 3']));
    expect(texts(r).filter(text => text === 'Checking')).toHaveLength(1);
    expect(texts(r).filter(text => text === 'Waiting')).toHaveLength(2);
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']); // no route was added
    expect(calls).toHaveLength(1);
    // Nothing is shown as passed while the photo is still being checked.
    expect(texts(r)).not.toContain('Passed');
    waiting[0].resolve(completed('passed'));
    await settle();
    expect(texts(r)).toContain('Checking photo 2 of 3'); // progress follows the run
    await act(async () => {
      waiting[1].resolve(completed('passed'));
    });
    await settle();
    await act(async () => {
      waiting[2].resolve(completed('passed'));
    });
    await settle();
    expect(has(r, 'photo-quality-screen')).toBe(true);
  });

  test('every photo is checked once, in order, with its own reference; the review then opens on the first photo', async () => {
    const r = await galleryWith(3);
    await startReview(r);
    expect(calls.map(c => c.id)).toEqual(photoIds());
    expect(calls.map(c => c.uri)).toEqual(sessionNow().photos.items.map(p => p.uri));
    expect(has(r, 'photo-quality-screen')).toBe(true);
    expect(pagerLabel(r)).toBe('Photo 1 of 3');
    expect(heading(r)).toBe('Photo check passed');
  });

  test('a second press while the check is running does not start a second run', async () => {
    const r = await galleryWith(2);
    const waiting = deferredScript();
    await act(async () => {
      pressable(r, 'photo-preview-check-quality').props.onPress();
      pressable(r, 'photo-preview-check-quality').props.onPress();
    });
    await settle();
    expect(calls).toHaveLength(1);
    waiting[0].resolve(completed('passed'));
    await settle();
    expect(calls).toHaveLength(2);
    waiting[1].resolve(completed('passed'));
    await settle();
  });

  test('Cancel check returns to the photos, cancels the run, and a late answer never updates the session', async () => {
    const r = await galleryWith(2);
    const waiting = deferredScript();
    await act(async () => {
      pressable(r, 'photo-preview-check-quality').props.onPress();
    });
    await settle();
    await press(r, 'photo-check-cancel');
    expect(has(r, 'photo-preview-screen')).toBe(true);
    expect(has(r, 'photo-check-screen')).toBe(false);
    expect(sessionNow().checks).toEqual({}); // the in-flight state was cleared
    await act(async () => {
      waiting[0].resolve(completed('failed')); // the late answer
    });
    await settle();
    expect(sessionNow().checks).toEqual({});
    expect(calls).toHaveLength(1); // the second photo was never started
    expect(photoIds()).toHaveLength(2); // nothing was deleted
  });

  test('Back from the checking view (the App Bar and the system button) does the same: back to the photos, not out of the route', async () => {
    const r = await galleryWith(2);
    deferredScript();
    await act(async () => {
      pressable(r, 'photo-preview-check-quality').props.onPress();
    });
    await settle();
    await press(r, 'app-bar-back');
    expect(has(r, 'photo-preview-screen')).toBe(true);
    expect(currentRoute()).toBe('CapturedPhotos');

    await act(async () => {
      pressable(r, 'photo-preview-check-quality').props.onPress();
    });
    await settle();
    await act(async () => {
      ref.goBack(); // the system Back button
    });
    await settle();
    expect(has(r, 'photo-preview-screen')).toBe(true);
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CapturedPhotos']);
  });

  test('a check that cannot run is never shown as passed: the review says Unable to check', async () => {
    const r = await galleryWith(1);
    answers('reject');
    await startReview(r);
    expect(heading(r)).toBe('The check did not run');
    expect(texts(r)).toContain('Unable to check');
    expect(texts(r)).not.toContain('Photo check passed');
  });

  test('with the default (unavailable) port every photo is Unable to check and none is a pass', async () => {
    const r = await photosStepWith(2);
    setCapturePorts({ photoCheck: { checkPhoto: async () => ({ kind: 'unavailable' }) } });
    await reachGallery(r);
    await startReview(r);
    expect(heading(r)).toBe('The check did not run');
    expect(Object.values(sessionNow().checks).every(check => check.kind === 'unavailable')).toBe(true);
  });
});

// =====================================================================================================================
describe('reviewing each photo and the completion screen', () => {
  test('Passed photos: Use photo for each, then "Photos reviewed" and Continue to Step 4', async () => {
    const r = await galleryWith(3);
    await startReview(r);
    for (const expected of ['Photo 1 of 3', 'Photo 2 of 3', 'Photo 3 of 3']) {
      expect(pagerLabel(r)).toBe(expected);
      await action(r, 'usePhoto');
    }
    expect(has(r, 'photos-reviewed-screen')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining(['3 photos reviewed', 'Passed: 3', 'Continue']));
    expect(Object.values(reviewsNow()).every(review => review.kind === 'used')).toBe(true);
    expect(Object.keys(reviewsNow())).toEqual(photoIds());

    await press(r, 'photos-reviewed-continue');
    expect(currentRoute()).toBe('CaptureDetails');
    expect(stepNow()).toBe('details');
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos', 'CaptureDetails']); // this route was replaced: Back returns to the Photos step
  });

  test('all four outcomes in one review, each handled by its own rule, and the summary tells the truth about them', async () => {
    const r = await galleryWith(4);
    answers('passed', 'needsImprovement', 'failed', 'unableToCheck');
    await startReview(r);

    expect(heading(r)).toBe('Photo check passed');
    await action(r, 'usePhoto');

    expect(pagerLabel(r)).toBe('Photo 2 of 4');
    expect(heading(r)).toBe('This photo could be clearer');
    await action(r, 'usePhotoAnyway'); // no dialog

    expect(pagerLabel(r)).toBe('Photo 3 of 4');
    expect(heading(r)).toBe('This photo may not be usable');
    await action(r, 'keepAnyway');
    expect(has(r, 'photo-quality-confirm')).toBe(true); // an explicit override is asked for
    expect(Object.keys(reviewsNow())).toHaveLength(2);
    await press(r, 'photo-quality-confirm-confirm');

    expect(pagerLabel(r)).toBe('Photo 4 of 4');
    expect(heading(r)).toBe('The check did not run');
    await action(r, 'continueWithout');
    expect(has(r, 'photo-quality-confirm')).toBe(true); // an explicit acknowledgement is asked for
    await press(r, 'photo-quality-confirm-confirm');

    expect(has(r, 'photos-reviewed-screen')).toBe(true);
    expect(Object.values(reviewsNow()).map(review => review.kind)).toEqual(['used', 'used', 'overridden', 'acknowledged']);
    expect(texts(r)).toEqual(
      expect.arrayContaining(['4 photos reviewed', 'Passed: 1', 'Needs improvement: 1', 'Failed: 1', 'Unable to check: 1', 'Kept after a failed check: 1', 'Continued without a check: 1']),
    );
    expect(photoIds()).toHaveLength(4); // never silently deleted
  });

  test('declining the override or the acknowledgement keeps the photo unreviewed and the worker on the same photo', async () => {
    const r = await galleryWith(2);
    answers('failed', 'unableToCheck');
    await startReview(r);
    await action(r, 'keepAnyway');
    await press(r, 'photo-quality-confirm-cancel');
    expect(pagerLabel(r)).toBe('Photo 1 of 2');
    expect(reviewsNow()).toEqual({});
    expect(photoIds()).toHaveLength(2);
  });

  test('Unable to check: Check again re-runs the check and, when it works, the real result replaces it', async () => {
    const r = await galleryWith(1);
    answers('unableToCheck', 'needsImprovement');
    await startReview(r);
    expect(heading(r)).toBe('The check did not run');
    await action(r, 'retry');
    expect(calls).toHaveLength(2);
    expect(heading(r)).toBe('This photo could be clearer');
    expect(reviewsNow()).toEqual({});
  });

  test('Retry while the retry is running shows the checking state and offers no actions until it finishes', async () => {
    const r = await galleryWith(1);
    answers('unableToCheck');
    await startReview(r);
    const waiting = deferredScript();
    await act(async () => {
      pressable(r, 'photo-quality-action-retry').props.onPress();
    });
    await settle();
    expect(has(r, 'photo-quality-checking')).toBe(true);
    expect(has(r, 'photo-quality-action-retry')).toBe(false);
    expect(has(r, 'photo-quality-action-continueWithout')).toBe(false);
    await act(async () => {
      waiting[0].resolve(completed('passed'));
    });
    await settle();
    expect(heading(r)).toBe('Photo check passed');
  });

  test('the criteria card shows the four approved criteria for the photo being reviewed (and nothing about leaf coverage or disease)', async () => {
    const r = await galleryWith(1);
    answers('failed');
    await startReview(r);
    expect(texts(r)).toEqual(expect.arrayContaining(['Sharpness & focus', 'Lighting & exposure', 'Resolution', 'File validity', 'Blurry. Hold the phone steady and retake.', 'Smaller side: 1440 px']));
    expect(texts(r).join('|')).not.toMatch(/coverage|visibility/i);
  });

  test('Back from a review view goes to the photos (the system button too); results and decisions made so far are kept', async () => {
    const r = await galleryWith(3);
    await startReview(r);
    await action(r, 'usePhoto');
    expect(pagerLabel(r)).toBe('Photo 2 of 3');
    await press(r, 'app-bar-back');
    expect(has(r, 'photo-preview-screen')).toBe(true);
    expect(texts(r)).toContain('1 of 3 photos reviewed');
    expect(Object.keys(sessionNow().checks)).toHaveLength(3);
    expect(Object.keys(reviewsNow())).toHaveLength(1);
    // Checking again resumes at the first photo that is not reviewed, without re-running any check.
    const before = calls.length;
    await startReview(r);
    expect(calls.length).toBe(before);
    expect(pagerLabel(r)).toBe('Photo 2 of 3');
    await act(async () => {
      ref.goBack();
    });
    await settle();
    expect(has(r, 'photo-preview-screen')).toBe(true);
    expect(currentRoute()).toBe('CapturedPhotos');
  });

  test('when everything is already reviewed, Check quality goes straight to the completion screen without checking again', async () => {
    const r = await galleryWith(2);
    await startReview(r);
    await action(r, 'usePhoto');
    await action(r, 'usePhoto');
    await press(r, 'app-bar-back'); // from "Photos reviewed" back to the photos
    expect(has(r, 'photo-preview-screen')).toBe(true);
    const before = calls.length;
    await startReview(r);
    expect(has(r, 'photos-reviewed-screen')).toBe(true);
    expect(calls.length).toBe(before);
  });
});

// =====================================================================================================================
describe('Continue and the Photos step gate', () => {
  test('the Photos step cannot be left while photos are unreviewed: Next is disabled with the reason, and the review button says what to do', async () => {
    const r = await photosStepWith(2);
    expect(disabled(r, 'capture-next')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining(['Check the quality of your photos before you continue.', 'Check photo quality']));
    expect(host(r, 'capture-quality-required')[0].props.accessibilityLiveRegion).toBe('polite');
    await press(r, 'capture-next'); // a press on a disabled control does nothing
    expect(currentRoute()).toBe('CapturePhotos');
    expect(stepNow()).toBe('photos');
  });

  test('with NO photos Next stays available: there is no minimum photo count', async () => {
    const r = await openPhotosStep();
    expect(photoIds()).toHaveLength(0);
    expect(disabled(r, 'capture-next')).toBe(false);
    expect(has(r, 'capture-quality-required')).toBe(false);
    await press(r, 'capture-next');
    expect(currentRoute()).toBe('CaptureDetails');
  });

  test('after every photo is reviewed, going back to the Photos step enables Next and removes the reason', async () => {
    const r = await galleryWith(2);
    await startReview(r);
    await action(r, 'usePhoto');
    await action(r, 'usePhoto');
    await press(r, 'app-bar-back'); // to the photos
    await press(r, 'app-bar-back'); // to the Photos step
    expect(currentRoute()).toBe('CapturePhotos');
    expect(disabled(r, 'capture-next')).toBe(false);
    expect(has(r, 'capture-quality-required')).toBe(false);
    await press(r, 'capture-next');
    expect(currentRoute()).toBe('CaptureDetails');
    expect(stepNow()).toBe('details');
  });

  test('Continue cannot be pressed twice, and the wizard moves to Step 4 exactly once', async () => {
    const r = await galleryWith(1);
    await startReview(r);
    await action(r, 'usePhoto');
    await act(async () => {
      pressable(r, 'photos-reviewed-continue').props.onPress();
      pressable(r, 'photos-reviewed-continue').props.onPress();
    });
    await settle();
    expect(stackNames().filter(name => name === 'CaptureDetails')).toHaveLength(1);
    expect(currentRoute()).toBe('CaptureDetails');
  });

  test('Back from Step 4 returns to the Photos step (the review route was replaced), where Next is enabled', async () => {
    const r = await galleryWith(1);
    await startReview(r);
    await action(r, 'usePhoto');
    await press(r, 'photos-reviewed-continue');
    await act(async () => {
      ref.goBack();
    });
    await settle();
    expect(currentRoute()).toBe('CapturePhotos');
    expect(disabled(r, 'capture-next')).toBe(false);
  });
});

// =====================================================================================================================
describe('retake, removal and added photos', () => {
  test('Retake from the review replaces ONLY that photo, clears its result, and the new picture is checked automatically', async () => {
    const r = await galleryWith(3);
    answers('passed', 'failed', 'passed');
    await startReview(r);
    await action(r, 'usePhoto'); // photo 1 reviewed
    expect(pagerLabel(r)).toBe('Photo 2 of 3');
    const before = sessionNow().photos.items.map(p => ({ ...p }));
    const failedId = before[1].id;

    answers('needsImprovement'); // what the retaken photo will be checked as (call 4)
    script = () => completed('needsImprovement');
    nativeSizes(7777);
    await action(r, 'retake');
    expect(currentRoute()).toBe('Camera');
    await startPreview(r);
    await press(r, 'camera-shutter');
    await settle();

    expect(currentRoute()).toBe('CapturedPhotos');
    const after = sessionNow().photos.items;
    expect(after).toHaveLength(3);
    expect(after[0]).toEqual(before[0]); // the other photos and their order are untouched
    expect(after[2]).toEqual(before[2]);
    expect(after[1].uri).not.toBe(before[1].uri); // only the selected one was replaced
    expect(reviewsNow()[before[0].id]).toEqual({ kind: 'used' }); // photo 1 keeps its decision
    // The old result is gone and the NEW picture was checked, under its own reference.
    const lastCall = calls[calls.length - 1];
    expect(lastCall.uri).toBe(after[1].uri);
    expect(pagerLabel(r)).toBe('Photo 2 of 3');
    expect(heading(r)).toBe('This photo could be clearer');
    // The replacement picture has its OWN check state; nothing is left under the old photo's id, and no decision exists for either.
    expect(sessionNow().checks[after[1].id]).toBeDefined();
    if (after[1].id !== failedId) {
      expect(sessionNow().checks[failedId]).toBeUndefined();
    }
    expect(reviewsNow()[failedId]).toBeUndefined();
    expect(reviewsNow()[after[1].id]).toBeUndefined();
  });

  test('an answer for the OLD picture that arrives after a retake never overwrites the new picture\'s result', async () => {
    const r = await galleryWith(1);
    answers('unableToCheck');
    await startReview(r);
    expect(heading(r)).toBe('The check did not run');
    const old = sessionNow().photos.items[0];
    // Start a slow retry for the old picture, then retake before it answers.
    const waiting = deferredScript();
    await act(async () => {
      pressable(r, 'photo-quality-action-retry').props.onPress();
    });
    await settle();
    expect(waiting).toHaveLength(1);
    script = () => completed('passed');
    nativeSizes(8888);
    await act(async () => {
      // The retake is started from the (hidden) review controls: simulate it through the camera route.
      ref.navigate('Camera', { mode: 'specialized', retakePhotoId: old.id });
    });
    await settle();
    await startPreview(r);
    await press(r, 'camera-shutter');
    await settle();
    await act(async () => {
      waiting[0].resolve(completed('failed')); // the late, stale answer for the old picture
    });
    await settle();
    const now = sessionNow();
    expect(now.photos.items[0].uri).not.toBe(old.uri);
    const check = now.checks[old.id];
    expect(check && check.kind === 'completed' && check.report.outcome).not.toBe('failed');
  });

  test('removing a photo from the gallery removes its result and decision only; the others keep theirs', async () => {
    const r = await galleryWith(3);
    answers('passed', 'passed', 'passed');
    await startReview(r);
    await action(r, 'usePhoto');
    await press(r, 'app-bar-back');
    const [first, second, third] = photoIds();
    expect(reviewsNow()[first]).toBeDefined();
    await press(r, 'photo-preview-tile-1');
    await press(r, 'photo-preview-remove');
    await press(r, 'remove-photo-dialog-confirm');
    expect(photoIds()).toEqual([first, third]);
    expect(sessionNow().checks[second]).toBeUndefined();
    expect(Object.keys(sessionNow().checks).sort()).toEqual([first, third].sort());
    expect(reviewsNow()[first]).toEqual({ kind: 'used' });
    expect(texts(r)).toContain('1 of 2 photos reviewed');
  });

  test('a photo added AFTER the review is checked on its own, and the worker reviews only that one before completing', async () => {
    const r = await galleryWith(2);
    await startReview(r);
    await action(r, 'usePhoto');
    await action(r, 'usePhoto');
    expect(has(r, 'photos-reviewed-screen')).toBe(true);
    await press(r, 'app-bar-back'); // to the photos
    const checked = calls.length;
    nativeSizes(5555);
    await press(r, 'photo-preview-add-more');
    await startPreview(r);
    await press(r, 'camera-shutter');
    await press(r, 'camera-back');
    expect(photoIds()).toHaveLength(3);
    expect(texts(r)).toContain('2 of 3 photos reviewed');
    await startReview(r);
    expect(calls.length).toBe(checked + 1); // only the new photo was checked
    expect(calls[calls.length - 1].id).toBe(photoIds()[2]);
    expect(pagerLabel(r)).toBe('Photo 3 of 3');
    await action(r, 'usePhoto');
    expect(has(r, 'photos-reviewed-screen')).toBe(true);
    expect(texts(r)).toContain('3 photos reviewed');
  });

  test('the maximum of 10 photos are all checked, reviewed and counted', async () => {
    const r = await galleryWith(10);
    await startReview(r);
    for (let i = 0; i < 10; i += 1) {
      expect(pagerLabel(r)).toBe(`Photo ${i + 1} of 10`);
      await action(r, 'usePhoto');
    }
    expect(texts(r)).toContain('10 photos reviewed');
    expect(Object.keys(reviewsNow())).toHaveLength(10);
  });

  test('removing every photo while a review view is open falls back to the empty gallery state', async () => {
    const r = await galleryWith(1);
    await startReview(r);
    expect(has(r, 'photo-quality-screen')).toBe(true);
    await act(async () => {
      dispatchCapture({ type: 'photoRemoved', photoId: photoIds()[0], now: Date.now() });
    });
    await settle();
    expect(has(r, 'photo-quality-screen')).toBe(false);
    expect(has(r, 'photo-preview-empty')).toBe(true);
  });
});

// =====================================================================================================================
describe('stale sessions and localization', () => {
  test('a session discarded during a check: the answer reaches nobody and no result appears in the next session', async () => {
    const r = await galleryWith(1);
    const waiting = deferredScript();
    await act(async () => {
      pressable(r, 'photo-preview-check-quality').props.onPress();
    });
    await settle();
    await act(async () => {
      const { discardCaptureSession } = require('../src/features/observations/capture/useCaptureSession') as typeof import('../src/features/observations/capture/useCaptureSession');
      discardCaptureSession();
    });
    await settle();
    await act(async () => {
      waiting[0].resolve(completed('passed'));
    });
    await settle();
    startCaptureSession();
    expect(sessionNow().checks).toEqual({});
    expect(sessionNow().reviews).toEqual({});
  });

  test('Sinhala: the checking and review views render translated text and no raw key', async () => {
    const r = await galleryWith(2);
    await act(async () => {
      await i18n.changeLanguage('si');
    });
    answers('needsImprovement');
    await startReview(r);
    expect(texts(r)).toEqual(expect.arrayContaining([si.photoQuality.review.title, si.photoQuality.review.needsImprovement.heading, si.photoQuality.criteria.sharpness, si.photoQuality.actions.retake]));
    expect(texts(r).join('|')).not.toMatch(/photoQuality\.|photoPreview\./);
    expect(en.photoQuality.review.title).not.toBe(si.photoQuality.review.title);
  });
});

// =====================================================================================================================
describe('the Photos step: the quality review is the primary action, with its progress', () => {
  const reviewButton = (r: R) => pressable(r, 'capture-review-photos');
  const progress = (r: R) => (has(r, 'capture-quality-progress') ? (host(r, 'capture-quality-progress')[0].props.children as string) : null);

  test('while photos are unreviewed it is a PRIMARY button saying what to do, with "N of M photos reviewed" and the reason Next is disabled', async () => {
    const r = await photosStepWith(2);
    expect(reviewButton(r).props.variant).toBe('primary');
    expect(texts(r)).toContain('Check photo quality');
    expect(progress(r)).toBe('0 of 2 photos reviewed');
    expect(host(r, 'capture-quality-progress')[0].props.accessibilityLiveRegion).toBe('polite');
    expect(disabled(r, 'capture-next')).toBe(true);
    expect(texts(r)).toContain('Check the quality of your photos before you continue.');
    expect(host(r, 'capture-review-photos')[0].props.accessibilityHint).toBe(en.photoQuality.gate.hint);
  });

  test('the progress follows the review: 1 of 2 after one decision, and the button goes back to a quiet "Review photos" once all are settled', async () => {
    const r = await galleryWith(2);
    await startReview(r);
    await action(r, 'usePhoto');
    await press(r, 'app-bar-back'); // review -> photos
    await press(r, 'app-bar-back'); // photos -> Photos step
    expect(currentRoute()).toBe('CapturePhotos');
    expect(progress(r)).toBe('1 of 2 photos reviewed');
    expect(reviewButton(r).props.variant).toBe('primary');
    await press(r, 'capture-review-photos');
    await startReview(r);
    await action(r, 'usePhoto');
    await press(r, 'app-bar-back');
    await press(r, 'app-bar-back');
    expect(progress(r)).toBeNull();
    expect(reviewButton(r).props.variant).toBe('tertiary');
    expect(texts(r)).toContain('Review photos');
    expect(disabled(r, 'capture-next')).toBe(false);
  });

  test('with no photos there is no review button, no progress and no gate', async () => {
    const r = await openPhotosStep();
    expect(has(r, 'capture-review-photos')).toBe(false);
    expect(progress(r)).toBeNull();
    expect(disabled(r, 'capture-next')).toBe(false);
  });

  test('ADDING a photo after the review makes the step require a review again (N-1 of N), and Next is disabled again', async () => {
    const r = await galleryWith(2);
    await startReview(r);
    await action(r, 'usePhoto');
    await action(r, 'usePhoto');
    await press(r, 'app-bar-back');
    await press(r, 'app-bar-back');
    expect(disabled(r, 'capture-next')).toBe(false);
    nativeSizes(9191);
    await takeOnePhoto(r); // a third photo, taken from the Photos step
    expect(photoIds()).toHaveLength(3);
    expect(progress(r)).toBe('2 of 3 photos reviewed');
    expect(reviewButton(r).props.variant).toBe('primary');
    expect(disabled(r, 'capture-next')).toBe(true);
  });

  test('RETAKING a photo after the review invalidates only that photo\'s review: N-1 of N, Next disabled again', async () => {
    const r = await galleryWith(3);
    await startReview(r);
    await action(r, 'usePhoto');
    await action(r, 'usePhoto');
    await action(r, 'usePhoto');
    await press(r, 'app-bar-back'); // to the photos
    await press(r, 'photo-preview-tile-1');
    nativeSizes(6161);
    await press(r, 'photo-preview-retake');
    await startPreview(r);
    await press(r, 'camera-shutter');
    await settle();
    expect(currentRoute()).toBe('CapturedPhotos');
    expect(Object.keys(reviewsNow())).toHaveLength(2); // the two other photos keep their decisions
    await press(r, 'app-bar-back'); // to the Photos step
    expect(progress(r)).toBe('2 of 3 photos reviewed');
    expect(disabled(r, 'capture-next')).toBe(true);
    expect(reviewButton(r).props.variant).toBe('primary');
  });

  test('Sinhala: the primary button, the progress and the reason are translated', async () => {
    const r = await photosStepWith(2);
    await act(async () => {
      await i18n.changeLanguage('si');
    });
    expect(texts(r)).toEqual(
      expect.arrayContaining([si.photoQuality.gate.action, si.photoQuality.gate.required, si.photoQuality.gallery.progress.replace('{{reviewed}}', '0').replace('{{total}}', '2')]),
    );
  });
});
