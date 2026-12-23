/**
 * @format
 *
 * F3.2 and F3.2-R2: the Capture tab Start content and the six-step capture wizard, rendered with
 * navigation mocked so every navigation call is visible. Nothing here uses a real
 * camera, location, storage or backend: capability status comes from the F3.1
 * defaults and from test-local fakes.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { CaptureScreen } from '../../capture/screens/CaptureScreen';
import {
  CaptureDetailsScreen,
  CaptureLocationScreen,
  CapturePhotosScreen,
  CaptureReviewScreen,
} from '../screens/CaptureStepScreens';
import { setCapturePorts } from '../capture/ports';
import type { CameraAvailability } from '../capture/ports';
import { CAPTURE_STEPS } from '../capture/session';
import type { CaptureStep } from '../capture/session';
import {
  dispatchCapture,
  getCaptureState,
  resetCaptureSession,
  startCaptureSession,
} from '../capture/useCaptureSession';
import { FLOW_ROUTE_NAMES } from '../../../navigation/routes';
import { useAppStore } from '../../../store';
import { hostElements } from '../../../../test-utils/render';
import { createDisclosedRenderer } from '../../../../test-utils/openDisclosures';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockPopTo = jest.fn();
const mockAddListener = jest.fn(() => () => {});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, popTo: mockPopTo, addListener: mockAddListener }),
}));

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const srcFile = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', '..', '..', ...parts), 'utf8');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createDisclosedRenderer('capture-purpose-info', 'capture-how-it-works', 'capture-not-saved-info', 'capture-review-all', 'details-form-more');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const render = async (element: React.ReactElement): Promise<Renderer> => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const pressable = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  return found[found.length - 1];
};
const press = async (r: Renderer, id: string) => {
  await ReactTestRenderer.act(async () => {
    pressable(r, id).props.onPress({});
  });
  await flush();
};
const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};
const sessionStep = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.step : state.kind;
};
/** Starts a session and moves it to a step, one neighbour at a time (the reducer's rule). */
const sessionAt = async (step: CaptureStep) => {
  await ReactTestRenderer.act(async () => {
    startCaptureSession();
    for (const next of CAPTURE_STEPS.slice(1, CAPTURE_STEPS.indexOf(step) + 1)) {
      dispatchCapture({ type: 'goToStep', step: next, now: 1 });
    }
  });
};

const SCREENS = {
  location: CaptureLocationScreen,
  photos: CapturePhotosScreen,
  details: CaptureDetailsScreen,
  // Validation and Review & Submit are two views of the one CaptureReview screen.
  validation: CaptureReviewScreen,
  review: CaptureReviewScreen,
} as const;
const ROUTES = { location: 'CaptureLocation', photos: 'CapturePhotos', details: 'CaptureDetails', review: 'CaptureReview' } as const;
const TITLES = { location: 'Location', photos: 'Photos', details: 'Disease & Symptoms', validation: 'Review Observation', review: 'Review Observation' } as const;
const STEP_NAMES = {
  start: 'Start',
  location: 'Location',
  photos: 'Photos',
  details: 'Disease & Symptoms',
  validation: 'Validation',
  review: 'Review & Submit',
} as const;
const TOTAL = CAPTURE_STEPS.length;

/** The listeners the screens registered on the mocked navigation, by event name. */
type Listener = (event: unknown) => void;
const listeners: Record<string, Listener[]> = {};
const removed: Listener[] = [];
mockAddListener.mockImplementation(((event: string, listener: Listener) => {
  (listeners[event] ??= []).push(listener);
  return () => {
    removed.push(listener);
    listeners[event] = (listeners[event] ?? []).filter(l => l !== listener);
  };
}) as never);
const listenersFor = (event: string) => listeners[event] ?? [];
/** A Back press as React Navigation reports it to `beforeRemove`. Returns whether a listener cancelled it. */
const pressSystemBack = async (actionType = 'GO_BACK') => {
  let prevented = false;
  await ReactTestRenderer.act(async () => {
    for (const listener of [...listenersFor('beforeRemove')]) {
      listener({ data: { action: { type: actionType } }, preventDefault: () => (prevented = true) });
    }
  });
  return prevented;
};

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockPopTo.mockClear();
  mockAddListener.mockClear();
  for (const key of Object.keys(listeners)) delete listeners[key];
  removed.length = 0;
  resetCaptureSession();
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  setCapturePorts(null);
  resetCaptureSession();
  await setLanguage('en');
});

describe('Capture tab: Start content (Figma "Observation / Start")', () => {
  test('shows the six-step stepper at step 1, the approved purpose, the six-step "What you\'ll do" card, a Not saved notice and Start observation', async () => {
    const r = await render(<CaptureScreen />);
    expect(texts(r)).toEqual(
      expect.arrayContaining([
        'Step 1 of 6 · Start',
        'Record a suspected tea-leaf disease observation.',
        en.capture.purposeDetail,
        en.capture.whatYoullDo,
        en.capture.notSavedTitle,
        en.capture.notSavedBody,
        en.capture.start,
      ]),
    );
    for (const step of CAPTURE_STEPS) {
      expect(has(r, `capture-step-${step}`)).toBe(true);
    }
    expect(texts(r)).toEqual(
      expect.arrayContaining(['1. Start', '2. Location', '3. Photos', '4. Disease & Symptoms', '5. Validation', '6. Review & Submit']),
    );
    expect(has(r, 'capture-start')).toBe(true);
    expect(has(r, 'capture-continue')).toBe(false);
  });

  test('the purpose is the approved wording, with the detail saying: independent, Specialized capture, no mode choice, no task link', async () => {
    const r = await render(<CaptureScreen />);
    const purpose = hostElements(r, 'Text').find(n => n.props.testID === 'capture-purpose')!;
    expect(purpose.children.join('')).toBe('Record a suspected tea-leaf disease observation.');
    expect(en.capture.purpose).toBe('Record a suspected tea-leaf disease observation.');
    const detail = en.capture.purposeDetail;
    expect(detail).toMatch(/independent disease observation/);
    expect(detail).toMatch(/Specialized Tea Leaf Capture/);
    expect(detail).toMatch(/don’t choose a capture mode/);
    expect(detail).toMatch(/isn’t linked to a task/);
    // A suspected observation, never a diagnosis.
    expect(texts(r).join('|')).not.toMatch(/diagnos|confirmed disease/i);
  });

  test('there is no capture-mode selector: no choice control, and no Normal Capture or General Field Observation wording', async () => {
    const r = await render(<CaptureScreen />);
    expect(r.root.findAll(n => n.props.accessibilityRole === 'radio' || n.props.accessibilityRole === 'radiogroup')).toHaveLength(0);
    expect(r.root.findAll(n => n.props.accessibilityRole === 'switch' || n.props.accessibilityRole === 'tab')).toHaveLength(0);
    const all = texts(r).join('|');
    expect(all).not.toMatch(/Normal|General Field|field observation|choose a mode/i);
    // "Specialized" appears only in the explanation that the worker does not choose a mode.
    expect(all.match(/Specialized/g)?.length).toBe(1);
  });

  test('the Start content makes no unsupported claim: nothing is saved, synced or submitted', async () => {
    const r = await render(<CaptureScreen />);
    const all = texts(r).join('|');
    expect(all).not.toMatch(/saved as you go|are saved|is saved to|synced|uploaded|GPS|obtained/i);
    expect(all).toMatch(/not saved or submitted/);
  });

  test('Start observation begins an in-memory session at Location and opens the existing CaptureLocation route, once', async () => {
    const r = await render(<CaptureScreen />);
    expect(getCaptureState().kind).toBe('idle');
    await press(r, 'capture-start');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('CaptureLocation');
    const state = getCaptureState();
    expect(state.kind).toBe('active');
    if (state.kind === 'active') {
      expect(state.session.step).toBe('location');
      // An in-memory identity, not a backend or idempotency identity.
      expect(state.session.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });

  test('with a session in progress the tab offers Continue and Discard instead of a second Start', async () => {
    await sessionAt('photos');
    const r = await render(<CaptureScreen />);
    expect(has(r, 'capture-start')).toBe(false);
    expect(has(r, 'capture-continue')).toBe(true);
    expect(has(r, 'capture-discard')).toBe(true);
    await press(r, 'capture-continue');
    expect(mockNavigate).toHaveBeenCalledWith('CapturePhotos');
    expect(sessionStep()).toBe('photos');
  });

  test('Continue from a session at Validation or Review & Submit opens the one CaptureReview route', async () => {
    for (const step of ['validation', 'review'] as const) {
      mockNavigate.mockClear();
      await sessionAt(step);
      const r = await render(<CaptureScreen />);
      await press(r, 'capture-continue');
      expect(mockNavigate).toHaveBeenCalledWith('CaptureReview');
      await t.unmountAll();
      resetCaptureSession();
    }
  });

  test('Discard throws the in-memory session away and the tab offers Start again', async () => {
    await sessionAt('location');
    const r = await render(<CaptureScreen />);
    await press(r, 'capture-discard');
    await press(r, 'discard-dialog-confirm');
    expect(getCaptureState().kind).toBe('discarded');
    expect(has(r, 'capture-start')).toBe(true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test('on arriving back at the Capture tab the session step returns to Start (a Back press never leaves it out of step)', async () => {
    await sessionAt('location');
    await render(<CaptureScreen />);
    expect(sessionStep()).toBe('start');
  });
});

describe('the six-step stepper', () => {
  test('there are exactly six steps in order, with Validation between Disease & Symptoms and Review & Submit', () => {
    expect([...CAPTURE_STEPS]).toEqual(['start', 'location', 'photos', 'details', 'validation', 'review']);
    expect(TOTAL).toBe(6);
  });

  test.each(CAPTURE_STEPS.map((step, index) => [step, index + 1] as const))('%s shows "Step %i of 6" with six segments and the right ones filled', async (step, number) => {
    await sessionAt(step === 'start' ? 'location' : step);
    const r = step === 'start' ? await render(<CaptureScreen />) : await render(React.createElement(SCREENS[step]));
    expect(texts(r)).toContain(`Step ${number} of 6 · ${STEP_NAMES[step]}`);
    const segments = CAPTURE_STEPS.map(name => r.root.findAll(n => n.props.testID === `capture-stepper-segment-${name}` && typeof n.type === 'string')[0]);
    expect(segments.every(Boolean)).toBe(true);
    const style = (index: number) => JSON.stringify(segments[index].props.style);
    CAPTURE_STEPS.forEach((_name, index) => {
      expect(style(index) === style(0)).toBe(index <= number - 1);
    });
    const node = r.root.findAll(n => n.props.testID === 'capture-stepper' && typeof n.type === 'string')[0];
    expect(node.props.accessibilityValue).toMatchObject({ min: 1, max: 6, now: number });
    expect(texts(r).join('|')).not.toMatch(/Step \d of 5/);
  });

  test('the step count comes from the step list: no hardcoded number in the wizard or the Capture tab', () => {
    for (const file of [
      ['features', 'observations', 'screens', 'captureWizard.tsx'],
      ['features', 'capture', 'screens', 'CaptureScreen.tsx'],
    ]) {
      expect(code(srcFile(...file))).not.toMatch(/\b(of 5|of 6|total: [56]|=== [56]\b)/);
    }
  });

  test('every step name fits as a progress label in all three languages (no horizontal-overflow assumptions: the label wraps)', () => {
    for (const locale of [en, si, ta]) {
      for (const step of CAPTURE_STEPS) {
        const label = (locale.capture.steps as Record<string, string>)[step];
        expect(label.trim().length).toBeGreaterThan(0);
        expect(label.length).toBeLessThanOrEqual(40);
      }
    }
  });
});

describe.each(['location', 'photos', 'details', 'validation', 'review'] as const)('wizard step: %s', step => {
  const Screen = SCREENS[step];
  const number = CAPTURE_STEPS.indexOf(step) + 1;

  test('shows its existing route title and the right current-step text', async () => {
    await sessionAt(step);
    const r = await render(<Screen />);
    expect(texts(r)).toContain(TITLES[step]);
    expect(texts(r)).toContain(`Step ${number} of 6 · ${STEP_NAMES[step]}`);
  });

  test('without a session it says so, shows no stepper or footer, and offers a way to the Capture tab', async () => {
    const r = await render(<Screen />);
    expect(has(r, 'capture-no-session')).toBe(true);
    expect(texts(r)).toContain(en.capture.noSessionTitle);
    expect(has(r, 'capture-stepper')).toBe(false);
    expect(has(r, 'capture-next')).toBe(false);
    expect(has(r, 'capture-back')).toBe(false);
    await press(r, 'capture-go-to-capture');
    // Back to the existing Capture tab by popping the stack, so no second MainTabs is pushed.
    expect(mockPopTo).toHaveBeenCalledWith('MainTabs', { screen: 'Capture' });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(getCaptureState().kind).toBe('idle');
  });

  test('it brings the session to its step on arrival when that is a neighbour, and listens for focus', async () => {
    if (step === 'review') return; // the review view is reached from Validation inside the screen
    const neighbour = CAPTURE_STEPS[CAPTURE_STEPS.indexOf(step) - 1];
    await sessionAt(neighbour);
    await render(<Screen />);
    expect(sessionStep()).toBe(step);
    expect(mockAddListener).toHaveBeenCalledWith('focus', expect.any(Function));
  });

  test('a screen reached out of order never corrupts the session: a non-neighbouring step is ignored', async () => {
    if (step === 'location') return; // location is a neighbour of start by design
    await ReactTestRenderer.act(async () => {
      startCaptureSession();
    });
    await render(<Screen />);
    expect(sessionStep()).toBe('start');
  });
});

describe('Back, Next and the views of CaptureReview', () => {
  test('Back from Location, Photos and Disease & Symptoms goes back through the navigator', async () => {
    for (const step of ['location', 'photos', 'details'] as const) {
      mockGoBack.mockClear();
      await sessionAt(step);
      const r = await render(React.createElement(SCREENS[step]));
      await press(r, 'capture-back');
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      // One Back on screen: no second arrow in the App Bar.
      expect(has(r, 'app-bar-back')).toBe(false);
      expect(mockNavigate).not.toHaveBeenCalled();
      await t.unmountAll();
      resetCaptureSession();
    }
  });

  test.each([
    ['location', 'photos', 'CapturePhotos'],
    ['photos', 'details', 'CaptureDetails'],
    ['details', 'validation', 'CaptureReview'],
  ] as const)('on %s, Next moves the session to %s and opens the existing %s route', async (from, to, route) => {
    await sessionAt(from);
    const r = await render(React.createElement(SCREENS[from]));
    await press(r, 'capture-next');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(route);
    expect(sessionStep()).toBe(to);
  });

  test('Next never requires anything: no location, photo or field is needed to move on', async () => {
    await sessionAt('location');
    const r = await render(<CaptureLocationScreen />);
    expect(pressable(r, 'capture-next').props.accessibilityState?.disabled).not.toBe(true);
  });

  test('Validation shows step 5 of 6 and its own title, with Continue and Back', async () => {
    await sessionAt('validation');
    const r = await render(<CaptureReviewScreen />);
    expect(texts(r)).toContain('Step 5 of 6 · Validation');
    const heading = hostElements(r, 'Text').find(n => n.props.testID === 'capture-view-title')!;
    expect(heading.children.join('')).toBe('Validation');
    expect(has(r, 'details-validation')).toBe(true);
    expect(has(r, 'capture-review-notice')).toBe(false);
    expect(has(r, 'capture-next')).toBe(true);
    expect(has(r, 'capture-back')).toBe(true);
  });

  test('Validation says what was NOT checked, claims nothing is valid, complete or duplicate-free, and nothing blocks Continue', async () => {
    await sessionAt('validation');
    const r = await render(<CaptureReviewScreen />);
    expect(texts(r)).toContain(en.details.validation.notCheckedBody);
    // No positive claim (the text only says it is NOT checked and NOT marked valid or complete).
    expect(texts(r).join('|')).not.toMatch(/\bpassed\b|all checks|no duplicates|duplicates? found|observation is valid|looks complete|ready to submit/i);
    expect(pressable(r, 'capture-next').props.accessibilityState?.disabled).not.toBe(true);
  });

  test('Continue from Validation opens Review & Submit in the SAME route: no navigation, same session, only the step changes', async () => {
    await sessionAt('validation');
    const idBefore = (getCaptureState() as { session: { id: string } }).session.id;
    const r = await render(<CaptureReviewScreen />);
    await press(r, 'capture-next');
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(sessionStep()).toBe('review');
    expect(texts(r)).toContain('Step 6 of 6 · Review & Submit');
    const heading = hostElements(r, 'Text').find(n => n.props.testID === 'capture-view-title')!;
    expect(heading.children.join('')).toBe('Review & Submit');
    expect(has(r, 'capture-review-notice')).toBe(true);
    expect(has(r, 'details-validation')).toBe(false);
    expect((getCaptureState() as { session: { id: string } }).session.id).toBe(idBefore);
  });

  test('Validation and Review & Submit are never shown together as one combined step', async () => {
    for (const step of ['validation', 'review'] as const) {
      await sessionAt(step);
      const r = await render(<CaptureReviewScreen />);
      const stepper = texts(r).filter(text => /^Step \d of 6/.test(text));
      expect(stepper).toHaveLength(1);
      expect(has(r, 'details-validation') && has(r, 'capture-review-notice')).toBe(false);
      await t.unmountAll();
      resetCaptureSession();
    }
  });

  test('Review & Submit has no Next, says nothing is saved or submitted, and offers no submit, save or draft action', async () => {
    await sessionAt('review');
    const r = await render(<CaptureReviewScreen />);
    expect(has(r, 'capture-next')).toBe(false);
    expect(texts(r)).toEqual(expect.arrayContaining([en.capture.reviewShort, en.capture.reviewBody, en.capture.notSavedTitle]));
    expect(en.capture.reviewBody).toMatch(/Draft saving and submitting aren’t available/);
    expect(has(r, 'capture-submit') || has(r, 'capture-save') || has(r, 'capture-save-draft')).toBe(false);
    expect(texts(r).join('|')).not.toMatch(/Submit observation|Save draft|saved successfully|submitted successfully|added to the sync queue|ready to submit/i);
  });

  test('footer Back from Review & Submit returns to Validation inside the route (no navigation)', async () => {
    await sessionAt('review');
    const r = await render(<CaptureReviewScreen />);
    await press(r, 'capture-back');
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(sessionStep()).toBe('validation');
    expect(texts(r)).toContain('Step 5 of 6 · Validation');
  });

  test('Review & Submit has no second Back in the App Bar; its footer Back returns to Validation, not out of the route', async () => {
    await sessionAt('review');
    const r = await render(<CaptureReviewScreen />);
    expect(has(r, 'app-bar-back')).toBe(false);
    await press(r, 'capture-back');
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(sessionStep()).toBe('validation');
  });

  test('Back from Validation leaves the route for Disease & Symptoms, through the navigator', async () => {
    await sessionAt('validation');
    const r = await render(<CaptureReviewScreen />);
    await press(r, 'capture-back');
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(has(r, 'app-bar-back')).toBe(false);
  });

  test('Discard on Review & Submit returns to the Capture tab with the session discarded', async () => {
    await sessionAt('review');
    const r = await render(<CaptureReviewScreen />);
    await press(r, 'capture-discard');
    await press(r, 'discard-dialog-confirm');
    expect(getCaptureState().kind).toBe('discarded');
    // Back to the existing Capture tab by popping the stack, so no second MainTabs is pushed.
    expect(mockPopTo).toHaveBeenCalledWith('MainTabs', { screen: 'Capture' });
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('Android system Back (beforeRemove)', () => {
  test('on Review & Submit a Back press is cancelled and moves to Validation, once, without leaving the route', async () => {
    await sessionAt('review');
    await render(<CaptureReviewScreen />);
    expect(listenersFor('beforeRemove')).toHaveLength(1);
    expect(await pressSystemBack('GO_BACK')).toBe(true);
    expect(sessionStep()).toBe('validation');
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test('on Validation system Back is NOT intercepted: it leaves the route for Disease & Symptoms', async () => {
    await sessionAt('validation');
    await render(<CaptureReviewScreen />);
    // No listener is registered on a view whose previous step is on another route.
    expect(listenersFor('beforeRemove')).toHaveLength(0);
    expect(await pressSystemBack('GO_BACK')).toBe(false);
    expect(sessionStep()).toBe('validation');
  });

  test('a swipe or POP is treated like Back; any other removal (for example Discard to the tab) is left alone', async () => {
    await sessionAt('review');
    await render(<CaptureReviewScreen />);
    expect(await pressSystemBack('NAVIGATE')).toBe(false);
    expect(await pressSystemBack('RESET')).toBe(false);
    expect(sessionStep()).toBe('review');
    expect(await pressSystemBack('POP')).toBe(true);
    expect(sessionStep()).toBe('validation');
  });

  test('two Back presses from Review & Submit: the first returns to Validation, the second is not consumed', async () => {
    await sessionAt('review');
    await render(<CaptureReviewScreen />);
    expect(await pressSystemBack()).toBe(true);
    expect(sessionStep()).toBe('validation');
    expect(await pressSystemBack()).toBe(false);
    expect(sessionStep()).toBe('validation');
  });

  test('exactly one handler consumes a Back press: the listener count stays one across view changes (no leak, no double handling)', async () => {
    await sessionAt('validation');
    const r = await render(<CaptureReviewScreen />);
    expect(listenersFor('beforeRemove')).toHaveLength(0);
    await press(r, 'capture-next'); // Validation -> Review & Submit
    expect(listenersFor('beforeRemove')).toHaveLength(1);
    await press(r, 'capture-back'); // Review & Submit -> Validation
    expect(listenersFor('beforeRemove')).toHaveLength(0);
    await press(r, 'capture-next');
    expect(listenersFor('beforeRemove')).toHaveLength(1);
    expect(await pressSystemBack()).toBe(true);
    expect(sessionStep()).toBe('validation');
  });

  test('unmounting removes every listener, and a Back press afterwards changes nothing', async () => {
    await sessionAt('review');
    await render(<CaptureReviewScreen />);
    expect(listenersFor('beforeRemove')).toHaveLength(1);
    await t.unmountAll();
    expect(listenersFor('beforeRemove')).toHaveLength(0);
    expect(listenersFor('focus')).toHaveLength(0);
    expect(removed.length).toBeGreaterThanOrEqual(2);
    // The session is unchanged by a Back press with no screen on view.
    expect(await pressSystemBack()).toBe(false);
    expect(sessionStep()).toBe('review');
  });

  test('a screen that is not the capture session\'s current view does not consume Back (the session decides, not a stale closure)', async () => {
    await sessionAt('review');
    await render(<CaptureReviewScreen />);
    // The session moves on elsewhere (for example the tab discards it): the review view must not consume Back.
    await ReactTestRenderer.act(async () => {
      dispatchCapture({ type: 'goToStep', step: 'validation', now: 3 });
    });
    expect(await pressSystemBack()).toBe(false);
  });

  test('with no session in progress nothing intercepts Back', async () => {
    await render(<CaptureReviewScreen />);
    expect(await pressSystemBack()).toBe(false);
  });

  test('no state update happens after unmount: a late Back event after unmount raises no React warning', async () => {
    const errors: unknown[][] = [];
    const spy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args);
    });
    try {
      await sessionAt('review');
      await render(<CaptureReviewScreen />);
      const [listener] = listenersFor('beforeRemove');
      await t.unmountAll();
      await ReactTestRenderer.act(async () => {
        listener({ data: { action: { type: 'GO_BACK' } }, preventDefault: () => {} });
      });
      expect(errors.map(args => String(args[0]))).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('capability states are honest', () => {
  // The Location step's own states are covered in locationStep.test.tsx (F3.3-B).

  test('"unavailable", "permission denied", "device unavailable" and "failed" have four different messages (never merged)', () => {
    const c = en.capture.capability;
    expect(new Set([c.unavailableTitle, c.deniedTitle, c.deviceTitle, c.failedTitle]).size).toBe(4);
    expect(new Set([c.unavailableBody, c.deniedBody, c.deviceBody, c.failedBody]).size).toBe(4);
  });

  test('Photos with the default ports: the camera is "not available yet" and the empty photo list is shown separately', async () => {
    await sessionAt('photos');
    const r = await render(<CapturePhotosScreen />);
    expect(has(r, 'capture-camera-notice-unavailable')).toBe(true);
    expect(texts(r)).toContain('Camera isn’t available yet');
    expect(has(r, 'capture-photos-empty')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.capture.photosEmptyTitle, en.capture.photosEmptyBody]));
    const state = getCaptureState();
    expect(state.kind === 'active' && state.session.photos.camera).toEqual({ kind: 'unavailable' });
  });

  test.each([
    ['permissionDenied', 'Camera access was refused'],
    ['deviceUnavailable', 'Camera can’t be used right now'],
    ['failed', 'Camera didn’t work'],
  ] as const)('Photos with a camera answering %s shows that, not "unavailable"', async (kind, title) => {
    setCapturePorts({
      camera: { checkAvailability: async () => ({ kind }) as CameraAvailability, capturePhoto: async () => ({ kind: 'unavailable' }) },
    });
    await sessionAt('photos');
    const r = await render(<CapturePhotosScreen />);
    expect(texts(r)).toContain(title);
    expect(has(r, 'capture-camera-notice-unavailable')).toBe(false);
  });

  test('a ready camera shows no camera notice, and an empty photo list is still just empty', async () => {
    setCapturePorts({
      camera: { checkAvailability: async () => ({ kind: 'ready' }), capturePhoto: async () => ({ kind: 'unavailable' }) },
    });
    await sessionAt('photos');
    const r = await render(<CapturePhotosScreen />);
    expect(r.root.findAll(n => typeof n.props.testID === 'string' && n.props.testID.startsWith('capture-camera-notice'))).toHaveLength(0);
    expect(has(r, 'capture-photos-empty')).toBe(true);
  });

  test('the empty state goes away when the session holds a photo (and the screen never claims it was captured or checked)', async () => {
    await sessionAt('photos');
    await ReactTestRenderer.act(async () => {
      dispatchCapture({ type: 'photoAdded', photo: { id: 'p1', uri: 'ref' }, now: 3 });
    });
    const r = await render(<CapturePhotosScreen />);
    expect(has(r, 'capture-photos-empty')).toBe(false);
    // The generic "Not saved" notice (shown on every step) says photos CAN be captured: a capability, not a claim about
    // any photo (C6.4.1). It is excluded from the keyword scan of the screen's content and scanned on its own for claims.
    // (Step 3: the screen may now tell the worker to CHECK photo quality before continuing: an instruction, not a claim. It still must
    // never say that a photo was captured, passed or checked.)
    expect(texts(r).filter(text => text !== en.capture.notSavedBody).join('|')).not.toMatch(/captured|passed|checked/i);
    expect(en.capture.notSavedBody).not.toMatch(/passed|quality|checked|(has|have|was|were) been captured|was captured/i);
  });

  test('a camera check that throws is "failed", never success', async () => {
    setCapturePorts({
      camera: {
        checkAvailability: () => {
          throw new Error('boom');
        },
        capturePhoto: async () => ({ kind: 'unavailable' }),
      },
    });
    await sessionAt('photos');
    const r = await render(<CapturePhotosScreen />);
    expect(has(r, 'capture-camera-notice-failed')).toBe(true);
  });

  test('Details: shows the Disease & Symptoms form (the placeholder is gone), with the symptoms list pending', async () => {
    await sessionAt('details');
    const r = await render(<CaptureDetailsScreen />);
    expect(has(r, 'capture-details-unavailable')).toBe(false);
    expect(has(r, 'details-form')).toBe(true);
    expect(has(r, 'details-form-symptoms-unavailable')).toBe(true);
  });

  test('every step and view shows the Not saved notice', async () => {
    for (const step of ['location', 'photos', 'details', 'validation', 'review'] as const) {
      await sessionAt(step);
      const r = await render(React.createElement(SCREENS[step]));
      expect(has(r, 'capture-not-saved')).toBe(true);
      await t.unmountAll();
      resetCaptureSession();
    }
  });
});

describe('routes and scope', () => {
  test('no route was added: the four capture routes exist once, and the route count is the F2.5 total plus Complete task', () => {
    expect(FLOW_ROUTE_NAMES).toHaveLength(21); // 18 + the three Review Requests routes (Batch 8)
    for (const route of Object.values(ROUTES)) {
      expect(FLOW_ROUTE_NAMES.filter(name => name === route)).toHaveLength(1);
    }
    for (const bad of ['CaptureStart', 'CaptureMode', 'CaptureCamera', 'CapturePreview', 'CaptureValidation', 'CaptureSubmit']) {
      expect(FLOW_ROUTE_NAMES).not.toContain(bad as never);
    }
    expect(srcFile('navigation', 'types.ts')).toMatch(/CaptureLocation:\s*undefined;[\s\S]*CapturePhotos:\s*undefined;[\s\S]*CaptureDetails:\s*\{ showErrors\?: boolean \} \| undefined;[\s\S]*CaptureReview:\s*undefined;/);
  });

  test('both Validation and Review & Submit map to the existing CaptureReview route, and nothing else changed in the route table', () => {
    const wizard = code(srcFile('features', 'observations', 'screens', 'captureWizard.tsx'));
    expect(wizard).toMatch(/validation:\s*'CaptureReview'/);
    expect(wizard).toMatch(/review:\s*'CaptureReview'/);
    const root = srcFile('navigation', 'RootNavigator.tsx');
    expect(root.match(/CaptureReview:/g)).toHaveLength(1);
  });

  test('the new screens use no device, storage, network or global-store code, and no checklist concept', () => {
    for (const file of [
      ['features', 'observations', 'screens', 'captureWizard.tsx'],
      ['features', 'observations', 'screens', 'CaptureStepScreens.tsx'],
      ['features', 'observations', 'capture', 'useCaptureSession.ts'],
      ['features', 'capture', 'screens', 'CaptureScreen.tsx'],
    ]) {
      const text = code(srcFile(...file));
      expect(text).not.toMatch(/AsyncStorage|MMKV|SecureStore|Keychain|sqlite|SqlCipher|fetch\(|XMLHttpRequest|axios|zustand|useAppStore|useAuthStore|PermissionsAndroid|Geolocation|vision-camera|react-native-permissions|BackHandler/);
      expect(text).not.toMatch(/checklist/i);
      // Mobile P0 Submit slice: the Review screen names the guarded Submit controller, its gate and its UI type (nothing else about submitting).
      const withoutGuardedSubmit = text
        .replace(/'\.\.\/submit\/\w+'/g, '')
        .replace(/\b(SubmitHost|SubmitUi|isSubmitAvailable)\b/g, '')
        .replace(/'submit\.[\w.]+'/g, '')
        .replace(/\bsubmitGate\b|\bsubmitUi\b/g, '');
      expect(withoutGuardedSubmit).not.toMatch(/\b(draft|submit|sync)\w*/i);
    }
  });

  test('the review route holds no rules of its own: it shows the shared Step 4 validator, and nothing about duplicates', () => {
    const screens = code(srcFile('features', 'observations', 'screens', 'CaptureStepScreens.tsx'));
    // Only the Validation / Review & Submit screen (the other screens legitimately test their own lists).
    const review = screens.slice(screens.indexOf('export function CaptureReviewScreen'));
    expect(review.replace(/disabled=\{ui\?\.locked\}/g, '')).not.toMatch(/isValid|required\w*\s*[:=]|duplicate|missingField|\.length\s*[<>=]|disabled/i);
    expect(review.match(/validateDetails\(/g)).toHaveLength(1);
    expect(code(srcFile('features', 'observations', 'screens', 'captureWizard.tsx'))).not.toMatch(/isValid|validate\w*\(|duplicate|missingField/i);
  });

  test('the session lives in memory only and is supplied its identity and time by the store, not the reducer', () => {
    const store = code(srcFile('features', 'observations', 'capture', 'useCaptureSession.ts'));
    // DB-2: the session id is a random UUID (it becomes the saved draft's id); the store still has no idempotency key or observation id.
    expect(store).toMatch(/randomUuid\(\)/);
    expect(store).not.toMatch(/Math\.random|idempotency|observationId/i);
    const reducer = code(srcFile('features', 'observations', 'capture', 'captureReducer.ts'));
    expect(reducer).not.toMatch(/Date\.now|new Date/);
  });

  test('user-facing text comes from translations: no hardcoded multi-word sentences in the new screens', () => {
    for (const file of [
      ['features', 'observations', 'screens', 'captureWizard.tsx'],
      ['features', 'observations', 'screens', 'CaptureStepScreens.tsx'],
      ['features', 'capture', 'screens', 'CaptureScreen.tsx'],
    ]) {
      const text = code(srcFile(...file));
      // A quoted English sentence: a capital letter, then at least two more words.
      expect(text).not.toMatch(/(['"`])[A-Z][a-z]+(\s+[A-Za-z’']+){2,}\1/);
      // JSX text between tags.
      expect(text).not.toMatch(/>\s*[A-Z][a-z]+(\s+[a-z]+)+\s*</);
    }
  });
});

describe('localization: English, Sinhala and Tamil', () => {
  const flatten = (o: object, prefix = ''): Record<string, string> =>
    Object.entries(o).reduce<Record<string, string>>((acc, [k, v]) => {
      if (typeof v === 'object' && v) Object.assign(acc, flatten(v, `${prefix}${k}.`));
      else acc[`${prefix}${k}`] = String(v);
      return acc;
    }, {});
  const holes = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');

  test('every capture key exists in all three languages with matching placeholders, translated (except the existing Start label)', () => {
    const base = flatten(en.capture);
    expect(Object.keys(base).length).toBeGreaterThanOrEqual(40);
    for (const locale of [si, ta]) {
      const other = flatten(locale.capture);
      expect(Object.keys(other).sort()).toEqual(Object.keys(base).sort());
      for (const key of Object.keys(base)) {
        expect(other[key].trim().length).toBeGreaterThan(0);
        expect(holes(other[key])).toBe(holes(base[key]));
        expect(other[key]).not.toBe(base[key]);
      }
    }
    expect(si.meta.reviewStatus).toMatch(/PROVISIONAL/);
    expect(ta.meta.reviewStatus).toMatch(/PROVISIONAL/);
  });

  test('all six step names, hints, the purpose and the Validation text exist in all three languages', () => {
    for (const locale of [en, si, ta]) {
      for (const step of CAPTURE_STEPS) {
        expect((locale.capture.steps as Record<string, string>)[step]?.trim().length).toBeGreaterThan(0);
        expect((locale.capture.stepHints as Record<string, string>)[step]?.trim().length).toBeGreaterThan(0);
      }
      for (const key of ['purpose', 'purposeDetail', 'validationUnavailableTitle', 'validationUnavailableBody', 'reviewTitle', 'reviewBody'] as const) {
        expect(locale.capture[key].trim().length).toBeGreaterThan(0);
      }
    }
    // The old generic intro is gone, replaced by the approved purpose.
    for (const locale of [en, si, ta]) expect((locale.capture as Record<string, unknown>).introBody).toBeUndefined();
    expect(en.capture.steps.details).toBe('Disease & Symptoms');
    expect(en.capture.steps.review).toBe('Review & Submit');
  });

  test('the existing translations and route titles are unchanged', () => {
    expect(en.capture.start).toBe('Start observation');
    expect(en.routes.captureLocation).toBe('Location');
    expect(en.routes.capturePhotos).toBe('Photos');
    expect(en.routes.captureDetails).toBe('Details');
    expect(en.routes.captureReview).toBe('Review Observation');
    const count = (o: object): number => Object.values(o).reduce<number>((n, v) => n + (typeof v === 'object' && v ? count(v) : 1), 0);
    for (const locale of [en, si, ta]) expect(count(locale.auth)).toBe(92);
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the Capture tab and the Validation and Review views switch language in place', async (language, locale) => {
    const r = await render(<CaptureScreen />);
    expect(texts(r)).toContain(en.capture.whatYoullDo);
    await setLanguage(language);
    expect(texts(r)).toEqual(
      expect.arrayContaining([
        locale.capture.purpose,
        locale.capture.purposeDetail,
        locale.capture.whatYoullDo,
        locale.capture.notSavedTitle,
        locale.capture.start,
        i18n.getFixedT(language)('capture.progress', { current: 1, total: 6, name: locale.capture.steps.start }),
      ]),
    );
    await t.unmountAll();
    await sessionAt('validation');
    const validation = await render(<CaptureReviewScreen />);
    expect(texts(validation)).toEqual(
      expect.arrayContaining([
        locale.details.validation.notCheckedBody,
        locale.capture.steps.validation,
        i18n.getFixedT(language)('capture.progress', { current: 5, total: 6, name: locale.capture.steps.validation }),
      ]),
    );
    await press(validation, 'capture-next');
    expect(texts(validation)).toEqual(
      expect.arrayContaining([locale.capture.reviewShort, locale.capture.reviewBody, locale.capture.steps.review]),
    );
  });
});
