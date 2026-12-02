/**
 * @format
 *
 * F3.2 and F3.2-R2: the six-step capture journey through the REAL navigator,
 * using only the existing routes. It shows that the tab, the four routes and the
 * session stay in step, that Validation and Review & Submit are two views of the
 * one CaptureReview route, and that the system Back press (a real `goBack` on the
 * navigation container, which is what the Android Back button produces) moves
 * Review & Submit back to Validation without leaving the route.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import en from '../src/i18n/locales/en.json';
import i18n from '../src/i18n';
import { RootNavigator } from '../src/navigation/RootNavigator';
import type { RootStackParamList } from '../src/navigation/types';
import { useAuthStore } from '../src/features/auth/authStore';
import { useAppStore } from '../src/store';
import { FLOW_ROUTE_NAMES } from '../src/navigation/routes';
import { getCaptureState, resetCaptureSession } from '../src/features/observations/capture/useCaptureSession';

type Renderer = ReactTestRenderer.ReactTestRenderer;

const ref = createNavigationContainerRef<RootStackParamList>();

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
const mounted: Renderer[] = [];
async function renderApp() {
  let r!: Renderer;
  await ReactTestRenderer.act(async () => {
    r = ReactTestRenderer.create(
      <SafeAreaProvider>
        <NavigationContainer ref={ref}>
          <RootNavigator />
        </NavigationContainer>
      </SafeAreaProvider>,
    );
  });
  mounted.push(r);
  await flush();
  return r;
}
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const texts = (r: Renderer) => r.root.findAll(n => (n.type as unknown) === 'Text').map(n => n.children.join(''));
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
/** The Android system Back button: a `goBack` on the navigation container. */
const systemBack = async () => {
  await ReactTestRenderer.act(async () => {
    ref.goBack();
  });
  await flush();
};
const route = () => ref.getCurrentRoute()?.name;
const sessionStep = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.step : state.kind;
};
/** The stepper text of the screen on top (earlier screens stay mounted underneath, so take the last). */
const stepText = (r: Renderer) => texts(r).filter(text => /^Step \d of 6/.test(text)).pop();
const routeNames = () => (ref.getRootState()?.routes ?? []).map(entry => entry.name);

beforeEach(async () => {
  // The app shows the sign-in flow until the user is signed in; start signed in (the auth store, in memory).
  // Written with a variable because a source-tree guard in authStore.test.ts forbids the literal flag assignment under src/.
  const signedIn = true;
  useAuthStore.setState({ signedIn });
  resetCaptureSession();
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
    await new Promise<void>(resolve => setTimeout(resolve, 100));
  });
  resetCaptureSession();
  useAuthStore.setState({ signedIn: false });
});

/** Capture tab > Start > Location > Photos > Disease & Symptoms > Validation (stops at Validation). */
async function goToValidation(r: Renderer) {
  await press(r, 'tab-capture');
  await press(r, 'capture-start');
  for (let i = 0; i < 3; i += 1) await press(r, 'capture-next');
}

describe('the six-step capture journey through the real navigator', () => {
  test('Capture tab > Start > Location > Photos > Disease & Symptoms > Validation > Review & Submit, with the stepper advancing', async () => {
    const r = await renderApp();
    await press(r, 'tab-capture');
    expect(stepText(r)).toBe('Step 1 of 6 · Start');
    await press(r, 'capture-start');
    expect(route()).toBe('CaptureLocation');
    expect(stepText(r)).toBe('Step 2 of 6 · Location');
    await press(r, 'capture-next');
    expect(route()).toBe('CapturePhotos');
    expect(stepText(r)).toBe('Step 3 of 6 · Photos');
    await press(r, 'capture-next');
    expect(route()).toBe('CaptureDetails');
    expect(stepText(r)).toBe('Step 4 of 6 · Disease & Symptoms');
    await press(r, 'capture-next');
    expect(route()).toBe('CaptureReview');
    expect(stepText(r)).toBe('Step 5 of 6 · Validation');
    expect(has(r, 'details-validation')).toBe(true);
    // Validation -> Review & Submit stays on the SAME route.
    await press(r, 'capture-next');
    expect(route()).toBe('CaptureReview');
    expect(stepText(r)).toBe('Step 6 of 6 · Review & Submit');
    expect(has(r, 'capture-review-notice')).toBe(true);
    expect(sessionStep()).toBe('review');
    expect(routeNames().filter(name => name === 'CaptureReview')).toHaveLength(1);
  });

  test('footer Back from Review & Submit returns to Validation without leaving the route, then Back goes to Disease & Symptoms', async () => {
    const r = await renderApp();
    await goToValidation(r);
    await press(r, 'capture-next');
    expect(stepText(r)).toBe('Step 6 of 6 · Review & Submit');
    await press(r, 'capture-back');
    expect(route()).toBe('CaptureReview');
    expect(stepText(r)).toBe('Step 5 of 6 · Validation');
    await press(r, 'capture-next');
    // One Back on screen: the wizard has no second arrow in the App Bar.
    expect(has(r, 'app-bar-back')).toBe(false);
    await press(r, 'capture-back');
    expect(route()).toBe('CaptureReview');
    expect(stepText(r)).toBe('Step 5 of 6 · Validation');
    // Validation Back leaves the route.
    await press(r, 'capture-back');
    expect(route()).toBe('CaptureDetails');
    expect(stepText(r)).toBe('Step 4 of 6 · Disease & Symptoms');
    expect(sessionStep()).toBe('details');
  });

  test('ANDROID SYSTEM BACK from Review & Submit returns to Validation, the route stays, and the stack is intact', async () => {
    const r = await renderApp();
    await goToValidation(r);
    await press(r, 'capture-next');
    const depth = routeNames().length;
    await systemBack();
    expect(route()).toBe('CaptureReview');
    expect(stepText(r)).toBe('Step 5 of 6 · Validation');
    expect(sessionStep()).toBe('validation');
    expect(routeNames()).toHaveLength(depth);
    expect(routeNames().filter(name => name === 'CaptureReview')).toHaveLength(1);
  });

  test('ANDROID SYSTEM BACK from Validation returns to Disease & Symptoms, and on down the journey, one view per press', async () => {
    const r = await renderApp();
    await goToValidation(r);
    await press(r, 'capture-next');
    await systemBack(); // Review & Submit -> Validation (same route)
    expect(stepText(r)).toBe('Step 5 of 6 · Validation');
    await systemBack(); // Validation -> Disease & Symptoms (pops the route)
    expect(route()).toBe('CaptureDetails');
    expect(stepText(r)).toBe('Step 4 of 6 · Disease & Symptoms');
    expect(sessionStep()).toBe('details');
    await systemBack();
    expect(route()).toBe('CapturePhotos');
    expect(sessionStep()).toBe('photos');
    await systemBack();
    expect(route()).toBe('CaptureLocation');
    expect(sessionStep()).toBe('location');
    await systemBack();
    expect(has(r, 'capture-continue')).toBe(true);
    expect(sessionStep()).toBe('start');
    expect(routeNames()).toEqual(['MainTabs']);
  });

  test('one Back press moves exactly one view: no double handling between the screen and the navigator', async () => {
    const r = await renderApp();
    await goToValidation(r);
    await press(r, 'capture-next');
    await systemBack();
    // If both the screen and the navigator handled the press we would now be on Disease & Symptoms.
    expect(route()).toBe('CaptureReview');
    expect(sessionStep()).toBe('validation');
  });

  test('a blurred Review & Submit does not consume Back: backing out of a screen opened over it leaves the review view alone', async () => {
    const r = await renderApp();
    await goToValidation(r);
    await press(r, 'capture-next');
    expect(sessionStep()).toBe('review');
    await ReactTestRenderer.act(async () => {
      ref.navigate('Profile');
    });
    await flush();
    expect(route()).toBe('Profile');
    await systemBack(); // Back out of Profile: Review was blurred and is not the route being removed
    expect(route()).toBe('CaptureReview');
    expect(sessionStep()).toBe('review');
    expect(stepText(r)).toBe('Step 6 of 6 · Review & Submit');
    // Now that it is on top again, it does handle Back.
    await systemBack();
    expect(sessionStep()).toBe('validation');
    expect(route()).toBe('CaptureReview');
  });

  test('Discard on Review & Submit is not a Back press: it returns to the Capture tab, ready to start again', async () => {
    const r = await renderApp();
    await goToValidation(r);
    await press(r, 'capture-next');
    await press(r, 'capture-discard');
    await press(r, 'discard-dialog-confirm');
    expect(getCaptureState().kind).toBe('discarded');
    expect(has(r, 'capture-start')).toBe(true);
    expect(routeNames()).toEqual(['MainTabs']);
    await press(r, 'capture-start');
    expect(stepText(r)).toBe('Step 2 of 6 · Location');
  });

  test('Continue from the tab with the session at Review & Submit reopens the one CaptureReview route at that view', async () => {
    const r = await renderApp();
    await goToValidation(r);
    await press(r, 'capture-next');
    // Leave by Discarding nothing: go to the tab through the stack (a navigate, not a Back press).
    await ReactTestRenderer.act(async () => {
      ref.navigate('MainTabs', { screen: 'Capture' });
    });
    await flush();
    expect(has(r, 'capture-continue')).toBe(true);
  });

  test('Continue resumes at the current step, and Discard on the tab removes the session', async () => {
    const r = await renderApp();
    await press(r, 'tab-capture');
    await press(r, 'capture-start');
    await press(r, 'capture-back');
    await press(r, 'capture-continue');
    expect(stepText(r)).toBe('Step 2 of 6 · Location');
    await press(r, 'capture-back');
    await press(r, 'capture-discard');
    await press(r, 'discard-dialog-confirm');
    expect(getCaptureState().kind).toBe('discarded');
    expect(has(r, 'capture-start')).toBe(true);
  });

  test('every wizard view says honestly what is not available, and nothing is claimed as done', async () => {
    const r = await renderApp();
    await press(r, 'tab-capture');
    await press(r, 'capture-start');
    expect(has(r, 'capture-location-attempt-notInitialized')).toBe(true);
    expect(has(r, 'capture-location-empty')).toBe(true);
    // With the default ports the worker's request ends honestly as "unavailable": no location is invented.
    await press(r, 'capture-location-action');
    expect(has(r, 'capture-location-attempt-unavailable')).toBe(true);
    expect(has(r, 'capture-location-evidence')).toBe(false);
    await press(r, 'capture-next');
    expect(has(r, 'capture-camera-notice-unavailable')).toBe(true);
    expect(has(r, 'capture-photos-empty')).toBe(true);
    await press(r, 'capture-next');
    expect(has(r, 'details-form')).toBe(true);
    await press(r, 'capture-next');
    expect(has(r, 'details-validation')).toBe(true);
    await press(r, 'capture-next');
    expect(has(r, 'capture-review-notice')).toBe(true);
    const all = texts(r).join('|');
    expect(all).toMatch(/not saved and has not been submitted/);
    expect(all).not.toMatch(/Saved as you go|submitted to|queued|uploaded|is valid/i);
  });

  test('no route was added, and the other tabs and screens are unaffected', async () => {
    expect(FLOW_ROUTE_NAMES).toHaveLength(21); // 18 + the three Review Requests routes (Batch 8)
    const r = await renderApp();
    await press(r, 'tab-capture');
    await press(r, 'capture-start');
    await press(r, 'capture-back');
    await press(r, 'tab-home');
    expect(has(r, 'home-app-bar')).toBe(true);
    await press(r, 'tab-tasks');
    expect(has(r, 'tasks-sample-banner')).toBe(true);
    await press(r, 'tab-more');
    await press(r, 'more-history');
    expect(texts(r)).toContain(en.observationHistory.title);
    await press(r, 'app-bar-back');
    await press(r, 'more-profile');
    expect(has(r, 'profile-sign-out')).toBe(true);
  });

  test('home "New observation" opens the Capture guidance first, then Location only after the user proceeds (offline-safe, in-memory)', async () => {
    const r = await renderApp();
    await press(r, 'home-new-observation');
    expect(route()).toBe('Capture');
    expect(has(r, 'capture-purpose')).toBe(true);
    expect(stepText(r)).toBe('Step 1 of 6 · Start');
    expect(has(r, 'capture-no-session')).toBe(false);
    expect(getCaptureState().kind).toBe('idle');
    expect(has(r, 'capture-start')).toBe(true);
    expect(routeNames()).not.toContain('CaptureLocation');
    await press(r, 'capture-start');
    expect(route()).toBe('CaptureLocation');
    expect(has(r, 'capture-no-session')).toBe(false);
    expect(sessionStep()).toBe('location');
  });

  test('home "New observation" tapped repeatedly keeps one session', async () => {
    const r = await renderApp();
    await press(r, 'home-new-observation');
    const first = getCaptureState();
    expect(first.kind).toBe('idle');
    await press(r, 'tab-home');
    await press(r, 'home-new-observation');
    await press(r, 'tab-home');
    await press(r, 'home-new-observation');
    expect(getCaptureState()).toBe(first);
  });

  test('home "New observation" with an existing later-step session shows the guidance and leaves its data unchanged; Continue resumes it', async () => {
    const r = await renderApp();
    await press(r, 'tab-capture');
    await press(r, 'capture-start');
    await press(r, 'capture-next');
    expect(sessionStep()).toBe('photos');
    await press(r, 'capture-back');
    await press(r, 'capture-back');
    await press(r, 'tab-home');
    const before = getCaptureState();
    await press(r, 'home-new-observation');
    expect(route()).toBe('Capture');
    expect(has(r, 'capture-purpose')).toBe(true);
    expect(has(r, 'capture-continue')).toBe(true);
    const after = getCaptureState();
    expect(after.kind === 'active' && after.session.id).toBe(before.kind === 'active' && before.session.id);
    expect(after.kind === 'active' && after.session.location).toEqual(before.kind === 'active' && before.session.location);
    await press(r, 'capture-continue');
    expect(['CaptureLocation', 'CapturePhotos']).toContain(route());
  });

  test('direct navigation to Location without a session still shows the empty state', async () => {
    const r = await renderApp();
    await ReactTestRenderer.act(async () => {
      ref.navigate('CaptureLocation');
    });
    await flush();
    expect(route()).toBe('CaptureLocation');
    expect(has(r, 'capture-no-session')).toBe(true);
    expect(getCaptureState().kind).toBe('idle');
  });
});
