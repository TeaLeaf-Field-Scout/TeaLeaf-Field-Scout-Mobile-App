/**
 * @format
 *
 * Batch 4: Worker ID honesty (BUG-16), approved copy (BUG-18, BUG-19), Capture start layout (BUG-20), and the language
 * preference as it is today (BUG-17 is NOT implemented: no suitable storage is installed, so the preference is in memory only).
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { useAuthStore } from '../src/features/auth/authStore';
import { ProfileScreen } from '../src/features/profile/screens/ProfileScreen';
import { CaptureScreen } from '../src/features/capture/screens/CaptureScreen';
import { getCaptureState, resetCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { setHomeSource } from '../src/features/home/homeSource';
import { useAppStore } from '../src/store';
import { DEFAULT_LANGUAGE } from '../src/types';
import { hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), addListener: () => () => {} }),
}));

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const nodeFs = require('fs');
const nodePath = require('path');

const t = createDisclosedRenderer('capture-purpose-info', 'capture-how-it-works');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const wrap = (el: React.ReactElement) => <SafeAreaProvider>{el}</SafeAreaProvider>;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
/** Position of the first host element with this testID in render order (top to bottom). */
const order = (r: Renderer, id: string) => {
  const all = r.root.findAll(n => typeof n.type === 'string' && typeof n.props.testID === 'string');
  return all.findIndex(n => n.props.testID === id);
};

beforeEach(async () => {
  mockNavigate.mockClear();
  resetCaptureSession();
  useAuthStore.setState({ signedIn: true, rememberMe: false, rememberedWorkerId: '' });
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setHomeSource(null);
  resetCaptureSession();
  useAuthStore.setState({ signedIn: false, rememberMe: false, rememberedWorkerId: '' });
});

describe('Worker ID is not presented as a verified identity (BUG-16)', () => {
  test('Profile never says "Signed in as"; an entered ID is labelled as entered and not verified', async () => {
    useAuthStore.setState({ rememberMe: true, rememberedWorkerId: 'DEMO-1' });
    const r = await t.render(wrap(<ProfileScreen />));
    await flush();
    const all = texts(r);
    expect(all).toContain(en.profile.workerIdEntered);
    expect(all).toContain('DEMO-1');
    expect(all).not.toContain(en.profile.signedInAs);
    expect(en.profile.workerIdEntered).toMatch(/not verified/i);
  });

  test('with no remembered ID Profile says it is not available', async () => {
    const r = await t.render(wrap(<ProfileScreen />));
    await flush();
    expect(texts(r)).toContain(en.profile.workerUnavailable);
  });

  test('no password key or value is ever in the auth store', () => {
    expect(Object.keys(useAuthStore.getState()).some(k => /password/i.test(k))).toBe(false);
  });

  test('the Worker ID label is translated', () => {
    expect(si.profile.workerIdEntered).not.toBe(en.profile.workerIdEntered);
    expect(ta.profile.workerIdEntered).not.toBe(en.profile.workerIdEntered);
  });
});

describe('approved copy (BUG-18, BUG-19)', () => {
  test('the review route title no longer claims saving, in every language', () => {
    expect(en.routes.captureReview).toBe('Review Observation');
    expect(si.routes.captureReview).not.toBe('සමාලෝචනය සහ සුරැකීම');
    expect(ta.routes.captureReview).not.toBe('மதிப்பாய்வு & சேமி');
    expect(en.routes.captureReview).not.toMatch(/save/i);
  });

  test('no saved-work or saved-sign-in claim remains in the start error or the offline sign-in text', () => {
    for (const locale of [en, si, ta]) {
      expect(locale.auth.splash.errorBody.length).toBeGreaterThan(0);
      expect(locale.auth.login.offlineBody.length).toBeGreaterThan(0);
    }
    expect(en.auth.splash.errorBody).not.toMatch(/saved work/i);
    expect(en.auth.login.offlineBody).not.toMatch(/saved sign-in/i);
    expect(si.auth.splash.errorBody).not.toContain('සුරැකි වැඩ');
    expect(ta.auth.splash.errorBody).not.toContain('சேமித்த பணிகள்');
    expect(si.auth.login.offlineBody).not.toContain('සුරැකි පිවිසුම');
    expect(ta.auth.login.offlineBody).not.toContain('சேமித்த உள்நுழைவு');
  });

  test('Batch 3 sign-out safeguards are untouched: the dialog keeps its active-observation copy', () => {
    expect(en.profile.logoutActiveBody).toMatch(/not been saved as a draft/);
    const dialog = nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', 'features', 'profile', 'components', 'LogoutDialog.tsx'), 'utf8');
    expect(dialog).toContain('discardCaptureSession');
  });
});

describe('Capture start layout (BUG-20)', () => {
  test('the Start action comes before the long steps card and after the Not-saved notice', async () => {
    const r = await t.render(wrap(<CaptureScreen />));
    await flush();
    const start = order(r, 'capture-start');
    const steps = order(r, 'capture-what-youll-do');
    const notice = order(r, 'capture-not-saved');
    expect(start).toBeGreaterThan(-1);
    expect(notice).toBeGreaterThan(-1);
    expect(steps).toBeGreaterThan(start);
    expect(start).toBeGreaterThan(notice);
  });

  test('every step and the Not-saved notice are still shown', async () => {
    const r = await t.render(wrap(<CaptureScreen />));
    await flush();
    for (const id of ['capture-step-start', 'capture-step-location', 'capture-step-photos', 'capture-step-details', 'capture-step-validation', 'capture-step-review', 'capture-not-saved', 'capture-purpose']) {
      expect(order(r, id)).toBeGreaterThan(-1);
    }
  });

  test('opening the screen creates no session; only tapping Start does, once', async () => {
    const r = await t.render(wrap(<CaptureScreen />));
    await flush();
    expect(getCaptureState().kind).toBe('idle');
    await press(r, 'capture-start');
    expect(getCaptureState().kind).toBe('active');
    expect(mockNavigate).toHaveBeenCalledWith('CaptureLocation');
  });
});

describe('language switching and the preference store (persistence itself is in languagePersistence.test.tsx)', () => {
  test('first launch with no stored preference defaults to English', () => {
    expect(DEFAULT_LANGUAGE).toBe('en');
    const text = nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', 'i18n', 'index.ts'), 'utf8');
    expect(text).toContain('lng: DEFAULT_LANGUAGE');
  });

  test('switching language updates the UI with no network or backend involved', async () => {
    const r = await t.render(wrap(<CaptureScreen />));
    await flush();
    expect(texts(r)).toContain(en.capture.start);
    await ReactTestRenderer.act(async () => {
      useAppStore.getState().setLanguage('si');
      await i18n.changeLanguage('si');
    });
    await flush();
    expect(texts(r)).toContain(si.capture.start);
    await ReactTestRenderer.act(async () => {
      useAppStore.getState().setLanguage('ta');
      await i18n.changeLanguage('ta');
    });
    await flush();
    expect(texts(r)).toContain(ta.capture.start);
  });

  test('the preference holds no password or authentication data', () => {
    expect(Object.keys(useAppStore.getState()).sort()).toEqual(['language', 'setLanguage']);
  });
});

describe('offline and sign-out copy no longer claims storage, a sync queue or offline unlock that do not exist', () => {
  test('English', () => {
    expect(en.home.offlineBody).not.toMatch(/still work|sync queue/i);
    expect(en.sync.offlineBody).not.toMatch(/stay on this device/i);
    expect(en.profile.logoutBody).not.toMatch(/does not delete|drafts|unsent/i);
    expect(en.auth.login.unlockOffline).not.toMatch(/unlock/i);
    expect(en.auth.login.unlocking).not.toMatch(/unlock/i);
  });

  test('Sinhala and Tamil changed too, and the offline button reads like the sign-in button', () => {
    for (const [locale, orig] of [
      [si, { home: 'සමමුහුර්ත පෝලිමේ', sync: 'මෙම උපාංගයේ පවතී', logout: 'මැකෙන්නේ නැත' }],
      [ta, { home: 'ஒத்திசைவு வரிசையில்', sync: 'இந்தச் சாதனத்திலேயே இருக்கும்', logout: 'அழிக்கப்படாது' }],
    ] as const) {
      expect(locale.home.offlineBody).not.toContain(orig.home);
      expect(locale.sync.offlineBody).not.toContain(orig.sync);
      expect(locale.profile.logoutBody).not.toContain(orig.logout);
      expect(locale.auth.login.unlockOffline).toBe(locale.auth.login.signIn);
      expect(locale.auth.login.unlocking).toBe(locale.auth.login.signingIn);
    }
  });
});
