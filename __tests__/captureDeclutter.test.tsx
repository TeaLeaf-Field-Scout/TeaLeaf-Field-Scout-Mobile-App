/**
 * @format
 *
 * Batch 4: the shorter Inspection wizard. What is collapsed by default, what stays visible, the photo counter, the missing
 * photo message and the 10-photo maximum. Synthetic data only.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import { OBSERVATION_MAX_PHOTOS, missingPhotos } from '../src/app/config/photoPolicy';
import { createCameraCaptureSink } from '../src/features/observations/camera/cameraCaptureSink';
import { setCapturePorts } from '../src/features/observations/capture/ports';
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { CAPTURE_STEPS } from '../src/features/observations/capture/session';
import type { CaptureStep } from '../src/features/observations/capture/session';
import { CaptureLocationScreen, CapturePhotosScreen, CaptureReviewScreen } from '../src/features/observations/screens/CaptureStepScreens';
import { CaptureScreen } from '../src/features/capture/screens/CaptureScreen';
import { createTestRenderer, hostElements } from '../test-utils/render';
import { openDisclosures } from '../test-utils/openDisclosures';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), addListener: () => () => {} }),
}));

const t = createTestRenderer();
type R = ReactTestRenderer.ReactTestRenderer;
const flush = async () => {
  for (let i = 0; i < 8; i += 1) await ReactTestRenderer.act(async () => Promise.resolve());
};
const render = async (element: React.ReactElement) => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const texts = (r: R) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const disabled = (r: R, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0].props.accessibilityState?.disabled === true;

const sessionAt = async (step: CaptureStep) => {
  await ReactTestRenderer.act(async () => {
    startCaptureSession();
    for (const next of CAPTURE_STEPS.slice(1, CAPTURE_STEPS.indexOf(step) + 1)) dispatchCapture({ type: 'goToStep', step: next, now: 1 });
  });
};
const addPhotos = async (count: number) => {
  await ReactTestRenderer.act(async () => {
    for (let i = 1; i <= count; i += 1) dispatchCapture({ type: 'photoAdded', photo: { id: `p${i}`, uri: `file:///x/p${i}.jpg` }, now: 2 });
  });
};

beforeEach(async () => {
  await i18n.changeLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  setCapturePorts(null);
  resetCaptureSession();
});

describe('collapsed by default', () => {
  test('Start: the steps and the longer explanations are one tap away', async () => {
    const r = await render(<CaptureScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.capture.purpose, en.capture.notSavedShort, en.capture.start, en.capture.howItWorks]));
    for (const hidden of [en.capture.purposeDetail, en.capture.notSavedBody, en.capture.whatYoullDo]) expect(texts(r)).not.toContain(hidden);
    await openDisclosures(r, 'capture-how-it-works', 'capture-purpose-info', 'capture-not-saved-info');
    expect(texts(r)).toEqual(expect.arrayContaining([en.capture.purposeDetail, en.capture.notSavedBody, en.capture.whatYoullDo]));
  });

  test('Location: warnings and the status line are visible, the figures are under Details', async () => {
    await sessionAt('location');
    await ReactTestRenderer.act(async () => {
      dispatchCapture({ type: 'locationAttemptStarted', attemptId: 'a', now: 2 });
      dispatchCapture({
        type: 'locationAttemptResolved',
        attemptId: 'a',
        now: 3,
        result: { kind: 'located', evidence: { latitude: 1.5, longitude: 2.5, accuracyMeters: 35, obtainedAt: 3, source: 'device' } },
      });
    });
    const r = await render(<CaptureLocationScreen />);
    expect(has(r, 'capture-location-accuracy-notice-fair')).toBe(true);
    expect(texts(r)).toContain(`${en.capture.location.attempt.located.title} · ${en.map.accuracyWords.fair} · ${en.capture.location.source.device}`);
    expect(has(r, 'capture-location-evidence')).toBe(false);
    expect(texts(r).join('|')).not.toContain('1.5');
    await openDisclosures(r, 'capture-location-details');
    expect(has(r, 'capture-location-evidence')).toBe(true);
    expect(texts(r)).toContain(en.capture.location.explanation);
  });
});

describe('photo counter, minimum and maximum', () => {
  test('missingPhotos counts down to 0 at the minimum', () => {
    expect([0, 2, 5, 9].map(missingPhotos)).toEqual([5, 3, 0, 0]);
  });

  test('Validation counts the photos and says how many are missing', async () => {
    await sessionAt('validation');
    await addPhotos(2);
    const r = await render(<CaptureReviewScreen />);
    expect(texts(r)).toContain('2 of 5 photos');
    expect(texts(r).join('|')).toContain('Photos: add 3 more. At least 5 are needed.');
    expect(has(r, 'capture-next')).toBe(true);
    expect(disabled(r, 'capture-next')).toBe(false);
  });

  test('Review: one summary sentence; "All entries" opens by itself while something is missing', async () => {
    await sessionAt('review');
    const r = await render(<CaptureReviewScreen />);
    expect(texts(r)).toContain('Issue: Not provided · Severity: Not provided · 0 of 5 photos · No location recorded');
    expect(has(r, 'details-summary')).toBe(true);
  });

  test('Review: with everything required in place, "All entries" stays closed until tapped', async () => {
    await sessionAt('review');
    await addPhotos(5);
    await ReactTestRenderer.act(async () => {
      dispatchCapture({ type: 'detailsChanged', patch: { suspectedIssue: 'GRAY_BLIGHT', severity: 'LOW' }, now: 3 });
    });
    const r = await render(<CaptureReviewScreen />);
    expect(texts(r).join('|')).toContain('5 photos (maximum 10)');
    expect(has(r, 'details-summary')).toBe(false);
    await openDisclosures(r, 'capture-review-all');
    expect(has(r, 'details-summary')).toBe(true);
  });

  test('at the maximum the camera entry is disabled and says why', async () => {
    setCapturePorts({ camera: { checkAvailability: async () => ({ kind: 'ready' }), capturePhoto: async () => ({ kind: 'unavailable' }) } });
    await sessionAt('photos');
    await addPhotos(OBSERVATION_MAX_PHOTOS - 1);
    const r = await render(<CapturePhotosScreen />);
    expect(disabled(r, 'capture-open-camera')).toBe(false);
    expect(has(r, 'capture-photos-max')).toBe(false);
    await ReactTestRenderer.act(async () => {
      dispatchCapture({ type: 'photoAdded', photo: { id: 'last', uri: 'file:///x/last.jpg' }, now: 9 });
    });
    expect(disabled(r, 'capture-open-camera')).toBe(true);
    expect(has(r, 'capture-photos-max')).toBe(true);
  });

  test('the delivery sink refuses an eleventh photo and changes nothing', async () => {
    await ReactTestRenderer.act(async () => {
      startCaptureSession();
    });
    await addPhotos(OBSERVATION_MAX_PHOTOS);
    const sink = createCameraCaptureSink();
    expect(() => sink({ id: 'extra', uri: 'file:///x/extra.jpg' } as never)).toThrow('limitReached');
    const state = getCaptureState();
    expect(state.kind === 'active' && state.session.photos.items).toHaveLength(OBSERVATION_MAX_PHOTOS);
  });
});
