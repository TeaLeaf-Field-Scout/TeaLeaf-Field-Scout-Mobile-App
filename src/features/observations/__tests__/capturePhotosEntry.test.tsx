/**
 * @format
 * C6.4: the Photos step's ENTRY to the camera. Same harness style as `captureWizard.test.tsx` (navigation is a
 * stand-in object, so only the screen's own behaviour is under test); the real navigator, the camera route and a
 * capture are covered in `__tests__/cameraRoute.test.tsx`.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import type { CameraAvailability } from '../capture/ports';
import { setCapturePorts } from '../capture/ports';
import {
  dispatchCapture,
  getCaptureState,
  resetCaptureSession,
  startCaptureSession,
} from '../capture/useCaptureSession';
import { CapturePhotosScreen } from '../screens/CaptureStepScreens';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockAddListener = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, popTo: jest.fn(), addListener: mockAddListener }),
}));

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

jest.setTimeout(30000);

type R = ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const mounted: R[] = [];

async function render(): Promise<R> {
  let renderer!: R;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <CapturePhotosScreen />
      </SafeAreaProvider>,
    );
  });
  // let the availability check settle
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
  mounted.push(renderer);
  return renderer;
}

const host = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
const has = (r: R, id: string) => host(r, id).length > 0;
const texts = (r: R) =>
  r.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
const pressable = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const button = (r: R) => host(r, 'capture-open-camera')[0];
const disabled = (r: R) => button(r).props.accessibilityState?.disabled === true;
const press = async (r: R) => {
  await act(async () => {
    r.root.findAll(n => n.props.testID === 'capture-open-camera' && typeof n.props.onPress === 'function')[0].props.onPress();
  });
};

const cameraAnswering = (kind: CameraAvailability['kind']) =>
  setCapturePorts({ camera: { checkAvailability: async () => ({ kind }) as CameraAvailability, capturePhoto: async () => ({ kind: 'unavailable' }) } });

async function sessionAtPhotos() {
  startCaptureSession();
  await act(async () => {
    dispatchCapture({ type: 'goToStep', step: 'location', now: 1 });
    dispatchCapture({ type: 'goToStep', step: 'photos', now: 2 });
  });
}

beforeEach(async () => {
  mockNavigate.mockReset();
  mockGoBack.mockReset();
  mockAddListener.mockReset();
  setCapturePorts(null);
  resetCaptureSession();
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  await act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
  });
  setCapturePorts(null);
  resetCaptureSession();
  await i18n.changeLanguage('en');
});

describe('the camera entry button', () => {
  test('appears on the Photos step with its label, accessibility role, hint and a stable test id', async () => {
    cameraAnswering('ready');
    await sessionAtPhotos();
    const r = await render();
    expect(has(r, 'capture-open-camera')).toBe(true);
    expect(texts(r)).toContain(en.capture.takePhoto);
    expect(button(r).props.accessibilityRole).toBe('button');
    expect(button(r).props.accessibilityLabel).toBe(en.capture.takePhoto);
    expect(button(r).props.accessibilityHint).toBe(en.capture.takePhotoHint);
  });

  test('is enabled only when the camera check answered ready, and opens the camera in Specialized mode (what an observation opens)', async () => {
    cameraAnswering('ready');
    await sessionAtPhotos();
    const r = await render();
    expect(disabled(r)).toBe(false);
    await press(r);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('Camera', { mode: 'specialized' });
  });

  test.each([
    ['unavailable', 'capture-camera-notice-unavailable'],
    ['permissionDenied', 'capture-camera-notice-permissionDenied'],
    ['deviceUnavailable', 'capture-camera-notice-deviceUnavailable'],
    ['failed', 'capture-camera-notice-failed'],
  ] as const)('camera %s: the button is disabled, the notice explains why, and pressing does NOT open the camera', async (kind, notice) => {
    cameraAnswering(kind);
    await sessionAtPhotos();
    const r = await render();
    expect(disabled(r)).toBe(true);
    expect(has(r, notice)).toBe(true);
    await press(r);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test('with the default ports (nothing registered) the camera is unavailable: disabled, with the existing notice', async () => {
    await sessionAtPhotos();
    const r = await render();
    expect(disabled(r)).toBe(true);
    expect(has(r, 'capture-camera-notice-unavailable')).toBe(true);
    await press(r);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test('a camera check that throws is "failed": disabled, never ready', async () => {
    setCapturePorts({
      camera: {
        checkAvailability: () => {
          throw new Error('boom');
        },
        capturePhoto: async () => ({ kind: 'unavailable' }),
      },
    });
    await sessionAtPhotos();
    const r = await render();
    expect(disabled(r)).toBe(true);
    expect(has(r, 'capture-camera-notice-failed')).toBe(true);
  });

  test('a double tap opens the camera ONCE; when the screen regains focus the lock is released and it can open again', async () => {
    cameraAnswering('ready');
    await sessionAtPhotos();
    const r = await render();
    // The wizard layout registers its own focus listeners too; a real focus event calls every one of them.
    const focusListeners = mockAddListener.mock.calls.filter(([type]) => type === 'focus').map(([, listener]) => listener as () => void);
    expect(focusListeners.length).toBeGreaterThan(0);
    await act(async () => {
      const node = r.root.findAll(n => n.props.testID === 'capture-open-camera' && typeof n.props.onPress === 'function')[0];
      node.props.onPress();
      node.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    await act(async () => focusListeners.forEach(listener => listener())); // back from the camera
    await press(r);
    expect(mockNavigate).toHaveBeenCalledTimes(2);
  });

  test('the focus subscription is removed when the screen goes away', async () => {
    const unsubscribe = jest.fn();
    mockAddListener.mockReturnValue(unsubscribe);
    cameraAnswering('ready');
    await sessionAtPhotos();
    const r = await render();
    await act(async () => r.unmount());
    mounted.pop();
    expect(unsubscribe).toHaveBeenCalled();
  });

  test('opening the camera changes nothing in the session (it is the camera module that adds photos)', async () => {
    cameraAnswering('ready');
    await sessionAtPhotos();
    const r = await render();
    const before = getCaptureState();
    await press(r);
    expect(getCaptureState()).toBe(before);
  });

  test('without a session there is no button (the existing "no observation in progress" view)', async () => {
    cameraAnswering('ready');
    const r = await render();
    expect(has(r, 'capture-no-session')).toBe(true);
    expect(has(r, 'capture-open-camera')).toBe(false);
  });
});

describe('photo count and labels follow the session', () => {
  test('no photos: the existing empty state, the counter at "0 of 5", label "Take a photo"', async () => {
    cameraAnswering('ready');
    await sessionAtPhotos();
    const r = await render();
    expect(has(r, 'capture-photos-empty')).toBe(true);
    expect(texts(r)).toContain('0 of 5 photos');
    expect(texts(r)).toContain(en.capture.takePhoto);
  });

  test.each([
    [1, '1 of 5 photos'],
    [2, '2 of 5 photos'],
    [5, '5 photos (maximum 10)'],
  ])('%i photo(s) in the session: the count reads "%s", the empty state is gone and the label is "Take another photo"', async (n, expected) => {
    cameraAnswering('ready');
    await sessionAtPhotos();
    await act(async () => {
      for (let i = 1; i <= n; i += 1) dispatchCapture({ type: 'photoAdded', photo: { id: `p${i}`, uri: `file:///x/p${i}.jpg` }, now: 10 + i });
    });
    const r = await render();
    expect(has(r, 'capture-photos-empty')).toBe(false);
    expect(texts(r)).toContain(expected);
    expect(texts(r)).toContain(en.capture.takeAnotherPhoto);
    expect(texts(r)).not.toContain(en.capture.takePhoto);
  });

  test('the count updates when a photo arrives while the screen is open', async () => {
    cameraAnswering('ready');
    await sessionAtPhotos();
    const r = await render();
    expect(texts(r)).toContain('0 of 5 photos');
    await act(async () => {
      dispatchCapture({ type: 'photoAdded', photo: { id: 'p1', uri: 'file:///x/p1.jpg' }, now: 20 });
    });
    expect(texts(r)).toContain('1 of 5 photos');
    await act(async () => {
      dispatchCapture({ type: 'photoAdded', photo: { id: 'p2', uri: 'file:///x/p2.jpg' }, now: 21 });
    });
    expect(texts(r)).toContain('2 of 5 photos');
  });

  test('the screen never claims a photo was captured, passed or checked (existing rule), even with the new texts', async () => {
    cameraAnswering('ready');
    await sessionAtPhotos();
    await act(async () => {
      dispatchCapture({ type: 'photoAdded', photo: { id: 'p1', uri: 'ref' }, now: 3 });
    });
    const r = await render();
    // The "Not saved" notice is scanned separately: since C6.4.1 it says photos CAN be captured (a capability, not a claim
    // about any photo), so the keyword scan covers everything else on the screen.
    const rest = texts(r).filter(text => text !== en.capture.notSavedBody);
    // (An instruction to check photo quality before continuing is allowed; a claim that a photo was captured, passed or checked is not.)
    expect(rest.join('|')).not.toMatch(/captured|passed|checked/i);
    expect(en.capture.notSavedBody).not.toMatch(/passed|quality|checked|has been captured|was captured|have been captured/i);
  });
});

describe('the existing Photos step is intact', () => {
  test('the camera notice, the empty state, the not-saved notice, the stepper and Next / Back are all still there', async () => {
    await sessionAtPhotos();
    const r = await render();
    expect(has(r, 'capture-camera-notice-unavailable')).toBe(true);
    expect(has(r, 'capture-photos-empty')).toBe(true);
    expect(has(r, 'capture-not-saved')).toBe(true);
    expect(has(r, 'capture-stepper')).toBe(true);
    expect(has(r, 'capture-next')).toBe(true);
    expect(has(r, 'capture-back')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.capture.photosEmptyTitle, en.capture.photosEmptyBody]));
  });

  test('Next still moves to the Disease step and Back still goes back; the camera button is not in the way', async () => {
    cameraAnswering('ready');
    await sessionAtPhotos();
    const r = await render();
    await act(async () => {
      pressable(r, 'capture-next').props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith('CaptureDetails');
    expect(mockNavigate).not.toHaveBeenCalledWith('Camera', expect.anything());
    await act(async () => {
      pressable(r, 'capture-back').props.onPress();
    });
    expect(mockGoBack).toHaveBeenCalled();
  });

  test('the camera button is secondary (the design system allows ONE primary button per screen, and Next is it)', async () => {
    cameraAnswering('ready');
    await sessionAtPhotos();
    const source = fs.readFileSync(path.join(__dirname, '..', 'screens', 'CaptureStepScreens.tsx'), 'utf8');
    expect(source).toMatch(/testID="capture-open-camera"\s+variant="secondary"/);
  });
});

describe('localisation', () => {
  const keys = ['takePhoto', 'takeAnotherPhoto', 'takePhotoHint'] as const;

  test('English, Sinhala and Tamil all have the three new keys, non-empty', () => {
    for (const locale of [en, si, ta]) {
      for (const key of keys) {
        expect(typeof locale.capture[key]).toBe('string');
        expect(locale.capture[key].trim().length).toBeGreaterThan(0);
      }
    }
  });

  test('Sinhala and Tamil are translations, not copies of the English text, and the three labels differ from each other', () => {
    for (const locale of [si, ta]) {
      for (const key of keys) {
        expect(locale.capture[key]).not.toBe(en.capture[key]);
      }
      expect(new Set([locale.capture.takePhoto, locale.capture.takeAnotherPhoto, locale.capture.takePhotoHint]).size).toBe(3);
    }
    expect(new Set([en.capture.takePhoto, en.capture.takeAnotherPhoto]).size).toBe(2);
  });

  test('the new keys exist in every capture namespace with the same key set (parity)', () => {
    expect(Object.keys(si.capture).sort()).toEqual(Object.keys(en.capture).sort());
    expect(Object.keys(ta.capture).sort()).toEqual(Object.keys(en.capture).sort());
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('the Photos step shows the %s label, hint and count (the strings come from the locale, never hard-coded)', async (lang, locale) => {
    await i18n.changeLanguage(lang);
    cameraAnswering('ready');
    await sessionAtPhotos();
    const r = await render();
    expect(texts(r)).toContain(locale.capture.takePhoto);
    expect(button(r).props.accessibilityHint).toBe(locale.capture.takePhotoHint);
    await act(async () => {
      dispatchCapture({ type: 'photoAdded', photo: { id: 'p1', uri: 'file:///x/p1.jpg' }, now: 30 });
    });
    expect(texts(r)).toContain(locale.capture.takeAnotherPhoto);
    expect(texts(r)).toContain(locale.capture.photoCounter.replace('{{count}}', '1').replace('{{min}}', '5'));
  });

  test('the component uses translation keys, not literals, for the new texts', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'screens', 'CaptureStepScreens.tsx'), 'utf8');
    expect(source).toMatch(/t\(photos\.length === 0 \? 'capture\.takePhoto' : 'capture\.takeAnotherPhoto'\)/);
    expect(source).toMatch(/t\('capture\.takePhotoHint'\)/);
    expect(source).not.toMatch(/label="Take/);
  });
});

describe('the "Not saved" notice no longer says the camera is unavailable (C6.4.1)', () => {
  const NEW_EN = 'Photos can be captured during this observation. Saving and submitting are not available yet.';

  test('English: the stale sentence is gone, the new one is there, and the true "not saved / discarded" sentences are kept', () => {
    const body = en.capture.notSavedBody;
    expect(body).toContain(NEW_EN);
    expect(body).not.toMatch(/Camera, saving and submitting/i);
    expect(body).not.toMatch(/camera[^.]*not available/i);
    expect(body).toContain('This observation exists only while the app is open.');
    expect(body).toContain('It is not saved or submitted, and closing the app discards it.');
  });

  test('Sinhala and Tamil: the old "camera ... not available" sentence is gone and each notice is still a non-empty translation', () => {
    expect(si.capture.notSavedBody).not.toContain('කැමරාව, සුරැකීම');
    expect(ta.capture.notSavedBody).not.toContain('கேமரா, சேமித்தல்');
    for (const locale of [si, ta]) {
      expect(locale.capture.notSavedBody).not.toBe(en.capture.notSavedBody);
      expect(locale.capture.notSavedBody.trim().length).toBeGreaterThan(en.capture.notSavedTitle.length);
    }
    // the new sentence is about photos (the locale's own word for photos, as used by the Photos step)
    expect(si.capture.notSavedBody).toContain('ඡායාරූප');
    expect(ta.capture.notSavedBody).toContain('புகைப்படங்கள');
  });

  test.each([
    ['en', en],
    ['si', si],
    ['ta', ta],
  ] as const)('the Photos step shows the %s notice text (title and corrected body)', async (lang, locale) => {
    await i18n.changeLanguage(lang);
    cameraAnswering('ready');
    await sessionAtPhotos();
    const r = await render();
    expect(has(r, 'capture-not-saved')).toBe(true);
    expect(texts(r)).toContain(locale.capture.notSavedShort);
    // The full text is one tap away.
    await act(async () => {
      pressable(r, 'capture-not-saved-info-trigger').props.onPress();
    });
    expect(texts(r)).toContain(locale.capture.notSavedTitle);
    expect(texts(r)).toContain(locale.capture.notSavedBody);
  });

  test('the key set is unchanged: the three languages still have identical capture keys', () => {
    expect(Object.keys(si.capture).sort()).toEqual(Object.keys(en.capture).sort());
    expect(Object.keys(ta.capture).sort()).toEqual(Object.keys(en.capture).sort());
  });
});
