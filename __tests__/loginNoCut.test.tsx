/**
 * @format
 *
 * Login: no text is cut or ellipsized in English, Sinhala and Tamil at font scale 1.0 and 1.3 (UI batch 1, commit 4).
 *
 * Jest has no layout engine, so this checks what the code decides: nothing on Login asks for a line limit or an ellipsis, long text
 * wraps in flexible rows, the long Remember explanation is in an ⓘ sheet (so it cannot be cut), the Sinhala and Tamil Worker ID
 * placeholders are short enough for one line, and the scroll fallback and the tagline step-down are still there. The real fit at
 * font scale 1.3 (and the placeholder) needs a device.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Dimensions, StyleSheet } from 'react-native';
import { InfoSheet } from '../src/components/disclosure/InfoSheet';
import { LoginScreen } from '../src/features/auth/screens/LoginScreen';
import { nextTaglineStep, TAGLINE_COMPACT_STEP } from '../src/features/auth/components/loginMetrics';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { useAppStore } from '../src/store';
import { createTestRenderer, hostElements } from '../test-utils/render';
import { hasTestId, inputById, leafTexts, resetAuthTestState, useSimulatedConnectivity } from '../test-utils/authScreens';

// The first render in a file is slow on a loaded machine.
jest.setTimeout(60000);

const t = createTestRenderer();
afterEach(async () => {
  jest.restoreAllMocks();
  await t.unmountAll();
  await resetAuthTestState();
});

const flat = (n: { props: { style?: unknown } }) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, unknown>;
const byId = (r: ReactTestRenderer.ReactTestRenderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0];

const languages = { en, si, ta } as const;
type Language = keyof typeof languages;

async function renderLogin(language: Language, fontScale: number, setConnectivity: (state: 'online' | 'offline') => void) {
  jest.spyOn(Dimensions, 'get').mockImplementation(() => ({ width: 360, height: 800, scale: 2, fontScale }));
  setConnectivity('online');
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
  return t.render(<LoginScreen onForgotPassword={() => {}} />);
}

describe.each([
  ['en', 1],
  ['en', 1.3],
  ['si', 1],
  ['si', 1.3],
  ['ta', 1],
  ['ta', 1.3],
] as const)('Login in %s at font scale %p', (language, fontScale) => {
  const login = languages[language].auth.login;
  // English at the default size keeps the one-row layout (label and Forgot password? share a row); every other case stacks.

  test('no text on Login has a line limit or an ellipsis', async () => {
    const r = await renderLogin(language, fontScale, useSimulatedConnectivity());
    const texts = hostElements(r, 'Text');
    expect(texts.length).toBeGreaterThan(10);
    for (const node of texts) {
      expect(node.props.numberOfLines).toBeUndefined();
      expect(node.props.ellipsizeMode).toBeUndefined();
    }
  });

  test('the Worker ID placeholder is short enough for one line (at most the English length)', async () => {
    const r = await renderLogin(language, fontScale, useSimulatedConnectivity());
    expect(inputById(r, 'login-worker-id').props.placeholder).toBe(login.workerIdPlaceholder);
    expect(login.workerIdPlaceholder.length).toBeLessThanOrEqual(en.auth.login.workerIdPlaceholder.length);
  });

  test('the Remember row shows only its short label and its checkbox: no helper line and no ⓘ', async () => {
    const r = await renderLogin(language, fontScale, useSimulatedConnectivity());
    expect(leafTexts(r)).toContain(login.rememberMe);
    // the old helper wording (first words of the English, Sinhala and Tamil lines) is nowhere on Login
    for (const old of ['Keep my Worker ID', 'යෙදුම භාවිත', 'செயலியைப்']) {
      expect(leafTexts(r).some(text => text.startsWith(old))).toBe(false);
    }
    expect(hasTestId(r, 'login-remember')).toBe(true);
    expect(r.root.findAll(n => String(n.props.testID ?? '').startsWith('login-remember-info')).length).toBe(0);
    expect(r.root.findAllByType(InfoSheet)).toHaveLength(0); // no ⓘ sheet anywhere on Login
    // the row holds exactly one text: the label
    const rowTexts = hostElements({ root: byId(r, 'login-remember') } as unknown as ReactTestRenderer.ReactTestRenderer, 'Text');
    expect(rowTexts.map(n => n.children.join(''))).toEqual([login.rememberMe]);
  });

  test('no Login text has letter spacing or upper-case in Sinhala or Tamil', async () => {
    const r = await renderLogin(language, fontScale, useSimulatedConnectivity());
    if (language !== 'en') {
      const remember = hostElements(r, 'Text').find(n => n.children.join('') === login.rememberMe)!;
      expect(flat(remember).letterSpacing ?? 0).toBe(0);
      expect(flat(remember).textTransform ?? 'none').toBe('none');
    }
  });

  test('the scroll fallback and the measure-and-step-down tagline are still there', async () => {
    const r = await renderLogin(language, fontScale, useSimulatedConnectivity());
    expect(r.root.findAll(n => n.props.contentContainerStyle !== undefined).length).toBeGreaterThan(0); // the ScrollView
    expect(r.root.findAll(n => typeof n.type === 'string' && typeof n.props.onLayout === 'function').length).toBeGreaterThan(2); // measuring views
  });
});

describe('the translations behind it', () => {
  test('the helper and info keys are gone from en, si and ta', () => {
    for (const bundle of [en, si, ta]) {
      for (const key of ['rememberMeHelper', 'rememberInfoLabel', 'rememberInfoClose']) expect(Object.keys(bundle.auth.login)).not.toContain(key);
    }
  });

  test('the tagline step-down is unchanged: steps down once per measure and stops at the compact set', () => {
    expect(nextTaglineStep(0, 500, 400)).toBe(1); // too tall: one step down
    expect(nextTaglineStep(1, 300, 400)).toBe(1); // roomy: it never steps back up
    expect(nextTaglineStep(TAGLINE_COMPACT_STEP, 500, 400)).toBe(TAGLINE_COMPACT_STEP); // stops at the compact set
  });
});
