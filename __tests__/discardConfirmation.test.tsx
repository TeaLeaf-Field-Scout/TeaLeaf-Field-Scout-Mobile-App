/**
 * @format
 *
 * BUG-04: every observation-discard entry point (the Capture tab and the Review step) asks first, through one shared dialog.
 * Keep, the scrim and the Android Back button leave the session untouched; Discard runs only after explicit confirmation and
 * only once, however often the button is pressed.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { CaptureScreen } from '../src/features/capture/screens/CaptureScreen';
import { CaptureReviewScreen } from '../src/features/observations/screens/CaptureStepScreens';
import { DiscardObservationDialog } from '../src/features/observations/screens/DiscardObservationDialog';
import { CAPTURE_STEPS } from '../src/features/observations/capture/session';
import type { CaptureStep } from '../src/features/observations/capture/session';
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { createTestRenderer, hostElements } from '../test-utils/render';

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), popTo: mockPopTo, addListener: () => () => {} }),
}));

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
const render = async (element: React.ReactElement): Promise<Renderer> => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
const sessionAt = async (step: CaptureStep) => {
  await ReactTestRenderer.act(async () => {
    startCaptureSession();
    for (const next of CAPTURE_STEPS.slice(1, CAPTURE_STEPS.indexOf(step) + 1)) {
      dispatchCapture({ type: 'goToStep', step: next, now: 1 });
    }
  });
};

beforeEach(async () => {
  mockNavigate.mockClear();
  mockPopTo.mockClear();
  resetCaptureSession();
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  resetCaptureSession();
});

describe('Capture tab discard', () => {
  test('the button only opens the dialog: nothing is discarded', async () => {
    await sessionAt('photos');
    const before = getCaptureState();
    const r = await render(<CaptureScreen />);
    expect(has(r, 'discard-dialog')).toBe(false);
    await press(r, 'capture-discard');
    expect(has(r, 'discard-dialog')).toBe(true);
    expect(getCaptureState()).toBe(before);
  });

  test('Keep and the scrim close the dialog and leave the very same session', async () => {
    await sessionAt('photos');
    const before = getCaptureState();
    const r = await render(<CaptureScreen />);
    await press(r, 'capture-discard');
    await press(r, 'discard-dialog-cancel');
    expect(has(r, 'discard-dialog')).toBe(false);
    expect(getCaptureState()).toBe(before);
    expect(has(r, 'capture-continue')).toBe(true);
    await press(r, 'capture-discard');
    await press(r, 'discard-dialog-scrim');
    expect(has(r, 'discard-dialog')).toBe(false);
    expect(getCaptureState()).toBe(before);
  });

  test('the Android Back button (Modal onRequestClose) cancels', async () => {
    await sessionAt('photos');
    const before = getCaptureState();
    const r = await render(<CaptureScreen />);
    await press(r, 'capture-discard');
    // The open one: the screen also holds closed information sheets.
    const modal = r.root.findAll(n => typeof n.props.onRequestClose === 'function' && n.props.visible === true)[0];
    await ReactTestRenderer.act(async () => {
      modal.props.onRequestClose();
    });
    await flush();
    expect(has(r, 'discard-dialog')).toBe(false);
    expect(getCaptureState()).toBe(before);
  });

  test('Discard confirmed throws the session away and offers Start again', async () => {
    await sessionAt('location');
    const r = await render(<CaptureScreen />);
    await press(r, 'capture-discard');
    await press(r, 'discard-dialog-confirm');
    expect(getCaptureState().kind).toBe('discarded');
    expect(has(r, 'capture-start')).toBe(true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('Review step discard', () => {
  test('the button only opens the dialog; Keep leaves the session and does not navigate', async () => {
    await sessionAt('review');
    const before = getCaptureState();
    const r = await render(<CaptureReviewScreen />);
    await press(r, 'capture-discard');
    expect(has(r, 'discard-dialog')).toBe(true);
    expect(getCaptureState()).toBe(before);
    await press(r, 'discard-dialog-cancel');
    expect(has(r, 'discard-dialog')).toBe(false);
    expect(getCaptureState()).toBe(before);
    expect(mockPopTo).not.toHaveBeenCalled();
  });

  test('Discard confirmed discards, then returns to the Capture tab', async () => {
    await sessionAt('review');
    const r = await render(<CaptureReviewScreen />);
    await press(r, 'capture-discard');
    await press(r, 'discard-dialog-confirm');
    expect(getCaptureState().kind).toBe('discarded');
    expect(mockPopTo).toHaveBeenCalledTimes(1);
    expect(mockPopTo).toHaveBeenCalledWith('MainTabs', { screen: 'Capture' });
  });
});

describe('DiscardObservationDialog', () => {
  test('repeated taps on Discard confirm only once', async () => {
    const onConfirm = jest.fn();
    const r = await render(<DiscardObservationDialog visible onConfirm={onConfirm} onCancel={jest.fn()} />);
    await press(r, 'discard-dialog-confirm');
    await press(r, 'discard-dialog-confirm');
    await press(r, 'discard-dialog-confirm');
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  test('opened again, it confirms again (it starts clean)', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    const r = await render(<DiscardObservationDialog visible onConfirm={onConfirm} onCancel={onCancel} />);
    await press(r, 'discard-dialog-confirm');
    await ReactTestRenderer.act(async () => {
      r.update(
        <SafeAreaProvider>
          <DiscardObservationDialog visible={false} onConfirm={onConfirm} onCancel={onCancel} />
        </SafeAreaProvider>,
      );
    });
    await ReactTestRenderer.act(async () => {
      r.update(
        <SafeAreaProvider>
          <DiscardObservationDialog visible onConfirm={onConfirm} onCancel={onCancel} />
        </SafeAreaProvider>,
      );
    });
    await press(r, 'discard-dialog-confirm');
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  test('the dialog asks the question and names both actions, in English, Sinhala and Tamil', async () => {
    for (const [language, locale] of [['en', en], ['si', si], ['ta', ta]] as const) {
      await ReactTestRenderer.act(async () => {
        await i18n.changeLanguage(language);
      });
      const r = await render(<DiscardObservationDialog visible onConfirm={jest.fn()} onCancel={jest.fn()} />);
      const shown = hostElements(r, 'Text').map(n => n.children.join(''));
      expect(shown).toEqual(
        expect.arrayContaining([locale.capture.discardDialog.title, locale.capture.discardDialog.body, locale.capture.discardDialog.confirm, locale.capture.discardDialog.keep]),
      );
      await t.unmountAll();
    }
  });
});
