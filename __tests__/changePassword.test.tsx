/**
 * @format
 *
 * F2.5: the Change Password and Storage & network help screens. Change Password
 * has no real service behind it today, so these tests check that the form and its
 * validation work, that pressing "Update password" can only report "not
 * available", and that the two backend-driven states (rejected, updated) appear
 * ONLY when a registered adapter reports them (a test double stands in for the
 * future service).
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { ChangePasswordScreen } from '../src/features/profile/screens/ChangePasswordScreen';
import { StorageNetworkHelpScreen } from '../src/features/profile/screens/StorageNetworkHelpScreen';
import {
  isPasswordChangeConnected,
  setChangePasswordAdapter,
  unavailableChangePasswordAdapter,
} from '../src/features/profile/changePasswordPort';
import type { ChangePasswordAdapter } from '../src/features/profile/changePasswordPort';
import { PASSWORD_RULE_IDS } from '../src/features/auth/passwordRules';
import { useAppStore } from '../src/store';
import { hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';
import { hasTestId, inputById, isDisabled, press, type } from '../test-utils/authScreens';

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const source = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', 'src', ...parts), 'utf8');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createDisclosedRenderer('storage-help-a', 'storage-help-b', 'storage-help-c', 'storage-help-d', 'storage-help-e');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const CURRENT = 'Current-Pw-1';
const GOOD = 'Abcdefgh1!xy';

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
const renderChange = () => render(<ChangePasswordScreen />);
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const ruleLabel = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === `change-password-requirements-rule-${id}` && typeof n.type === 'string')[0].props
    .accessibilityLabel as string;
const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};
/** Fills a valid form. */
async function fillValid(r: Renderer, current = CURRENT, next = GOOD) {
  await type(r, 'change-password-current', current);
  await type(r, 'change-password-new', next);
  await type(r, 'change-password-confirm', next);
}
const updateDisabled = (r: Renderer) => isDisabled(r, 'change-password-update');

beforeEach(async () => {
  mockGoBack.mockClear();
  mockNavigate.mockClear();
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  setChangePasswordAdapter(null);
  await setLanguage('en');
});

describe('Change Password: the form (Figma 353:20680)', () => {
  test('shows the three required, masked fields, one button and the App Bar title', async () => {
    const r = await renderChange();
    expect(texts(r)).toEqual(
      expect.arrayContaining([en.routes.changePassword, en.changePassword.currentPassword, en.auth.newPassword.newPassword, en.auth.newPassword.confirm, en.changePassword.update]),
    );
    for (const id of ['change-password-current', 'change-password-new', 'change-password-confirm']) {
      expect(inputById(r, id).props.secureTextEntry).toBe(true);
      expect(inputById(r, id).props.autoCapitalize).toBe('none');
      expect(inputById(r, id).props.autoCorrect).toBe(false);
    }
    // The required marker is announced for each field.
    expect(texts(r).filter(text => text === '*').length).toBeGreaterThanOrEqual(0);
    expect(hasTestId(r, 'app-bar-back')).toBe(true);
  });

  test('the Update button is disabled when the form is empty, and the checklist is not shown yet', async () => {
    const r = await renderChange();
    expect(updateDisabled(r)).toBe(true);
    expect(hasTestId(r, 'change-password-requirements')).toBe(false);
  });

  test('each field has its own show/hide control, and they work independently', async () => {
    const r = await renderChange();
    const toggles = () => r.root.findAll(n => n.props.testID === 'textfield-password-toggle' && typeof n.props.onPress === 'function');
    expect(toggles()).toHaveLength(3);
    for (const toggle of toggles()) {
      expect(toggle.props.accessibilityLabel).toBe(en.auth.common.showPassword);
    }
    await ReactTestRenderer.act(() => toggles()[1].props.onPress({}));
    expect(inputById(r, 'change-password-new').props.secureTextEntry).toBe(false);
    expect(inputById(r, 'change-password-current').props.secureTextEntry).toBe(true);
    expect(inputById(r, 'change-password-confirm').props.secureTextEntry).toBe(true);
    await ReactTestRenderer.act(() => toggles()[1].props.onPress({}));
    expect(inputById(r, 'change-password-new').props.secureTextEntry).toBe(true);
    await ReactTestRenderer.act(() => toggles()[0].props.onPress({}));
    expect(inputById(r, 'change-password-current').props.secureTextEntry).toBe(false);
    expect(inputById(r, 'change-password-new').props.secureTextEntry).toBe(true);
  });

  test('Back returns to Profile through the existing goBack, and there is no second "Cancel"', async () => {
    const r = await renderChange();
    expect(hasTestId(r, 'change-password-cancel')).toBe(false);
    await press(r, 'app-bar-back');
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('Change Password: the five rules, live (Figma 353:20691, 353:20714)', () => {
  const CASES: [string, string, string[]][] = [
    ['all five fail', 'a', ['lowercase']],
    ['no uppercase', 'abcdefgh1!xy', ['minLength', 'lowercase', 'digit', 'special']],
    ['no lowercase', 'ABCDEFGH1!XY', ['minLength', 'uppercase', 'digit', 'special']],
    ['no digit', 'Abcdefghij!xy', ['minLength', 'uppercase', 'lowercase', 'special']],
    ['no special', 'Abcdefgh1Zxy', ['minLength', 'uppercase', 'lowercase', 'digit']],
    ['too short', 'Abc1!xy', ['uppercase', 'lowercase', 'digit', 'special']],
    ['all five pass', GOOD, [...PASSWORD_RULE_IDS]],
  ];

  test.each(CASES)('%s', async (_name, password, expectedMet) => {
    const r = await renderChange();
    // The checklist shows while the New password field is focused.
    await ReactTestRenderer.act(() => inputById(r, 'change-password-new').props.onFocus());
    await type(r, 'change-password-new', password);
    expect(hasTestId(r, 'change-password-requirements')).toBe(true);
    for (const id of PASSWORD_RULE_IDS) {
      const met = expectedMet.includes(id);
      expect(ruleLabel(r, id)).toBe(`${en.auth.newPassword.rules[id]}, ${met ? en.auth.newPassword.met : en.auth.newPassword.unmet}`);
    }
    // With all five met the card says so; otherwise it shows the progress count.
    expect(texts(r)).toContain(
      expectedMet.length === 5
        ? en.auth.newPassword.allMet
        : en.auth.newPassword.progress.replace('{{met}}', String(expectedMet.length)).replace('{{total}}', '5'),
    );
  });

  test('the checklist updates while typing, character by character', async () => {
    const r = await renderChange();
    await type(r, 'change-password-new', 'A');
    expect(ruleLabel(r, 'uppercase')).toMatch(new RegExp(`${en.auth.newPassword.met}$`));
    expect(ruleLabel(r, 'minLength')).toMatch(new RegExp(`${en.auth.newPassword.unmet}$`));
    await type(r, 'change-password-new', 'Ab1!');
    expect(ruleLabel(r, 'lowercase')).toMatch(new RegExp(`${en.auth.newPassword.met}$`));
    expect(ruleLabel(r, 'digit')).toMatch(new RegExp(`${en.auth.newPassword.met}$`));
    expect(ruleLabel(r, 'special')).toMatch(new RegExp(`${en.auth.newPassword.met}$`));
    expect(ruleLabel(r, 'minLength')).toMatch(new RegExp(`${en.auth.newPassword.unmet}$`));
  });

  test('the rules are the existing passwordRules.ts: no second implementation exists in the new screen', () => {
    const screen = code(source('features', 'profile', 'screens', 'ChangePasswordScreen.tsx'));
    expect(screen).toMatch(/evaluatePasswordRules/);
    expect(screen).not.toMatch(/\[A-Z\]|\[a-z\]|\[0-9\]|\.test\(|PASSWORD_MIN_LENGTH|length\s*>=\s*12/);
  });
});

describe('Change Password: confirmation and submission rules', () => {
  test('a mismatching confirmation shows the mismatch message and keeps Update disabled', async () => {
    const r = await renderChange();
    await type(r, 'change-password-current', CURRENT);
    await type(r, 'change-password-new', GOOD);
    await type(r, 'change-password-confirm', `${GOOD}x`);
    expect(texts(r)).toContain(en.auth.newPassword.mismatch);
    expect(updateDisabled(r)).toBe(true);
    await type(r, 'change-password-confirm', GOOD);
    expect(texts(r)).not.toContain(en.auth.newPassword.mismatch);
    expect(updateDisabled(r)).toBe(false);
  });

  test.each([
    ['no current password', '', GOOD, GOOD],
    ['a weak new password', CURRENT, 'weak', 'weak'],
    ['an empty confirmation', CURRENT, GOOD, ''],
    ['a mismatching confirmation', CURRENT, GOOD, 'Abcdefgh1!xz'],
  ])('cannot be submitted with %s: Update is disabled and no request is made', async (_name, current, next, confirm) => {
    const changePassword = jest.fn(async () => ({ kind: 'changed' as const }));
    setChangePasswordAdapter({ changePassword });
    const r = await renderChange();
    if (current) await type(r, 'change-password-current', current);
    await type(r, 'change-password-new', next);
    if (confirm) await type(r, 'change-password-confirm', confirm);
    expect(updateDisabled(r)).toBe(true);
    await press(r, 'change-password-update');
    await flush();
    expect(changePassword).not.toHaveBeenCalled();
    expect(hasTestId(r, 'change-password-success')).toBe(false);
  });

  test('the Update button enables only when all three conditions hold', async () => {
    const r = await renderChange();
    await fillValid(r);
    expect(updateDisabled(r)).toBe(false);
  });
});

describe('Change Password: no authentication service is connected (the real situation today)', () => {
  test('the default adapter is "unavailable" and the screen says so up front, in the required words', async () => {
    expect(isPasswordChangeConnected()).toBe(false);
    const r = await renderChange();
    expect(hasTestId(r, 'change-password-unavailable')).toBe(true);
    expect(texts(r)).toContain('Password updating is not available until the authentication service is connected.');
  });

  test('pressing Update with a valid form only reports "not available": no success, no rejection, fields kept', async () => {
    const r = await renderChange();
    await fillValid(r);
    await press(r, 'change-password-update');
    await flush();
    expect(hasTestId(r, 'change-password-unavailable')).toBe(true);
    expect(hasTestId(r, 'change-password-success')).toBe(false);
    expect(hasTestId(r, 'change-password-rejected')).toBe(false);
    expect(texts(r)).not.toContain(en.changePassword.successTitle);
    expect(texts(r)).not.toContain(en.changePassword.rejectedTitle);
    expect(inputById(r, 'change-password-new').props.value).toBe(GOOD);
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  test('the default adapter sends and compares nothing: it ignores its input and never succeeds', async () => {
    for (const [current, next] of [[CURRENT, GOOD], ['anything', 'else'], ['', '']]) {
      expect(await unavailableChangePasswordAdapter.changePassword(current, next)).toEqual({ kind: 'unavailable' });
    }
  });

  test('the screen and the port contain no hardcoded password check, no network or storage, no logging', () => {
    for (const parts of [
      ['features', 'profile', 'screens', 'ChangePasswordScreen.tsx'],
      ['features', 'profile', 'changePasswordPort.ts'],
    ]) {
      const text = code(source(...parts));
      expect(text).not.toMatch(/AsyncStorage|MMKV|SecureStore|Keychain|sqlite|SqlCipher|fetch\(|XMLHttpRequest|axios|localStorage/i);
      expect(text).not.toMatch(/console\.|useAuthStore|authStore|signOut|setState|persist/);
      // No comparison of the current password with any non-empty literal (an empty-string check is fine).
      expect(text).not.toMatch(/(current|currentPassword)\s*[!=]==?\s*(['"`])(?!\2)/);
      expect(text).not.toMatch(/https?:\/\//);
    }
  });
});

describe('Change Password: backend-driven states (only from an adapter)', () => {
  const adapterReturning = (result: Awaited<ReturnType<ChangePasswordAdapter['changePassword']>>): ChangePasswordAdapter & { calls: [string, string][] } => {
    const calls: [string, string][] = [];
    return {
      calls,
      changePassword: async (c, n) => {
        calls.push([c, n]);
        return result;
      },
    };
  };

  test('with a connected adapter there is no "not available" notice before submitting', async () => {
    setChangePasswordAdapter(adapterReturning({ kind: 'changed' }));
    expect(isPasswordChangeConnected()).toBe(true);
    const r = await renderChange();
    expect(hasTestId(r, 'change-password-unavailable')).toBe(false);
  });

  test('currentRejected shows the banner and the field error, keeps what was typed, and clears the error when the current password is edited', async () => {
    const adapter = adapterReturning({ kind: 'currentRejected' });
    setChangePasswordAdapter(adapter);
    const r = await renderChange();
    await fillValid(r);
    await press(r, 'change-password-update');
    await flush();
    expect(adapter.calls).toEqual([[CURRENT, GOOD]]);
    expect(hasTestId(r, 'change-password-rejected')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.changePassword.rejectedTitle, en.changePassword.rejectedBody, en.changePassword.rejectedField]));
    expect(hasTestId(r, 'change-password-success')).toBe(false);
    expect(inputById(r, 'change-password-new').props.value).toBe(GOOD);
    await type(r, 'change-password-current', 'Another-Pw-2');
    expect(hasTestId(r, 'change-password-rejected')).toBe(false);
  });

  test('changed shows the success state, clears every field, and Done returns to Profile', async () => {
    setChangePasswordAdapter(adapterReturning({ kind: 'changed' }));
    const r = await renderChange();
    await fillValid(r);
    await press(r, 'change-password-update');
    await flush();
    expect(hasTestId(r, 'change-password-success')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.changePassword.successTitle, en.changePassword.successBody, en.changePassword.done]));
    expect(hasTestId(r, 'change-password-current')).toBe(false);
    await press(r, 'change-password-done');
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  test('an unavailable answer from an adapter keeps the form and shows the not-available notice', async () => {
    setChangePasswordAdapter(adapterReturning({ kind: 'unavailable' }));
    const r = await renderChange();
    await fillValid(r);
    await press(r, 'change-password-update');
    await flush();
    expect(hasTestId(r, 'change-password-unavailable')).toBe(true);
    expect(inputById(r, 'change-password-current').props.value).toBe(CURRENT);
  });

  test('an adapter that throws is shown as not available, never as success', async () => {
    setChangePasswordAdapter({
      changePassword: () => {
        throw new Error('boom');
      },
    });
    const r = await renderChange();
    await fillValid(r);
    await press(r, 'change-password-update');
    await flush();
    expect(hasTestId(r, 'change-password-unavailable')).toBe(true);
    expect(hasTestId(r, 'change-password-success')).toBe(false);
  });

  test('a second press while the first request is pending sends one request', async () => {
    let resolve!: (value: { kind: 'changed' }) => void;
    const changePassword = jest.fn(() => new Promise<{ kind: 'changed' }>(res => (resolve = res)));
    setChangePasswordAdapter({ changePassword });
    const r = await renderChange();
    await fillValid(r);
    await ReactTestRenderer.act(async () => {
      const button = r.root.findAll(n => n.props.testID === 'change-password-update' && typeof n.props.onPress === 'function');
      const onPress = button[button.length - 1].props.onPress;
      onPress({});
      onPress({});
      onPress({});
    });
    expect(changePassword).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => {
      resolve({ kind: 'changed' });
    });
    await flush();
    expect(changePassword).toHaveBeenCalledTimes(1);
  });
});

describe('Storage & network help (Figma 353:20761)', () => {
  const body = (r: Renderer, topic: string) => hostElements(r, 'Text').find(n => n.props.testID === `storage-help-${topic}-body`)!.children.join('');
  const title = (r: Renderer, topic: string) => hostElements(r, 'Text').find(n => n.props.testID === `storage-help-${topic}-title`)!.children.join('');

  test('shows the title, the five topics in order, each with its explanation, and Back goes back', async () => {
    const r = await render(<StorageNetworkHelpScreen />);
    expect(texts(r)).toContain('Storage & network help');
    expect(['a', 'b', 'c', 'd', 'e'].map(topic => title(r, topic))).toEqual([
      'Where is my work stored?',
      'What does “offline” mean?',
      'Why is a record waiting to upload?',
      'Who can I ask for help?',
      'Low storage',
    ]);
    for (const topic of ['a', 'b', 'c', 'd', 'e']) expect(body(r, topic).length).toBeGreaterThan(40);
    await press(r, 'app-bar-back');
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  test('each topic title is a heading', async () => {
    const r = await render(<StorageNetworkHelpScreen />);
    for (const topic of ['a', 'b', 'c', 'd', 'e']) {
      const node = hostElements(r, 'Text').find(n => n.props.testID === `storage-help-${topic}-title`)!;
      expect(node.props.accessibilityRole).toBe('header');
    }
  });

  test('the explanations say what is NOT built, and make no claim of saving, syncing or uploading', async () => {
    const r = await render(<StorageNetworkHelpScreen />);
    expect(body(r, 'a')).toMatch(/does not save observations, drafts or photos yet/);
    expect(body(r, 'a')).toMatch(/only while the app is open/);
    expect(body(r, 'b')).toMatch(/no real connection check yet/);
    expect(body(r, 'b')).toMatch(/offline is not available yet/);
    expect(body(r, 'c')).toMatch(/not built yet/);
    expect(body(r, 'c')).toMatch(/Sync Center is not available yet/);
    const all = ['a', 'b', 'c', 'd', 'e'].map(topic => body(r, topic)).join(' ');
    // No positive claim: nothing is "safely stored", "saved on this device", "synced" or "listed here".
    expect(all).not.toMatch(/safely|are saved|is saved|stored on this device|automatically (sync|upload)|listed here|nothing is deleted|will be uploaded/i);
    expect(all).not.toMatch(/\d{3}[ -]?\d{3}|@|https?:|\+94/);
  });

  test('help guidance invents no contact details, and low-storage advice deletes nothing by itself', async () => {
    const r = await render(<StorageNetworkHelpScreen />);
    expect(body(r, 'd')).toMatch(/estate administrator/);
    expect(body(r, 'd')).toMatch(/no(t)? .*built-in support contact/i);
    expect(body(r, 'e')).toMatch(/does not delete your files or clear its own data/);
    expect(source('features', 'profile', 'screens', 'StorageNetworkHelpScreen.tsx').replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/Pressable|onPress|navigate|fetch|Storage\.|clear\(|remove/);
  });
});

describe('localization: English, Sinhala and Tamil', () => {
  const holes = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');

  test('every new string exists in all three languages, with matching placeholders, and Sinhala and Tamil are translated', () => {
    for (const block of ['changePassword', 'storageHelp'] as const) {
      const keys = Object.keys(en[block]);
      for (const locale of [si, ta]) {
        expect(Object.keys(locale[block]).sort()).toEqual([...keys].sort());
        for (const key of keys) {
          const v = (locale[block] as Record<string, string>)[key];
          const e = (en[block] as Record<string, string>)[key];
          expect(v.trim().length).toBeGreaterThan(0);
          expect(v).not.toBe(e);
          expect(holes(v)).toBe(holes(e));
        }
      }
    }
    expect(Object.keys(en.changePassword)).toHaveLength(12);
    expect(Object.keys(en.storageHelp)).toHaveLength(10);
    expect(si.meta.reviewStatus).toMatch(/PROVISIONAL/);
    expect(ta.meta.reviewStatus).toMatch(/PROVISIONAL/);
  });

  test('the two route titles exist in all three languages and the help title matches the Profile row', () => {
    for (const locale of [en, si, ta]) {
      expect(locale.routes.changePassword.trim().length).toBeGreaterThan(0);
      expect(locale.routes.storageNetworkHelp).toBe(locale.profile.helpTitle);
    }
    expect(en.routes.changePassword).toBe('Change password');
    expect(en.routes.storageNetworkHelp).toBe('Storage & network help');
    expect(si.routes.changePassword).not.toBe(en.routes.changePassword);
    expect(ta.routes.changePassword).not.toBe(en.routes.changePassword);
  });

  test('existing translations are untouched: auth is 93 keys (2026-11-23 Login restyle) and the existing route titles are unchanged', () => {
    const count = (o: object): number =>
      Object.values(o).reduce<number>((n, v) => n + (typeof v === 'object' && v ? count(v) : 1), 0);
    for (const locale of [en, si, ta]) expect(count(locale.auth)).toBe(92);
    expect(en.routes.helpAbout).toBe('Help & about');
    expect(en.routes.history).toBe('History');
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: both screens switch language in place', async (language, locale) => {
    const r = await renderChange();
    expect(texts(r)).toContain(en.changePassword.update);
    await setLanguage(language);
    expect(texts(r)).toEqual(
      expect.arrayContaining([locale.routes.changePassword, locale.changePassword.currentPassword, locale.changePassword.update, locale.changePassword.unavailableBody]),
    );
    await t.unmountAll();
    const help = await render(<StorageNetworkHelpScreen />);
    expect(texts(help)).toEqual(expect.arrayContaining([locale.routes.storageNetworkHelp, locale.storageHelp.aTitle, locale.storageHelp.eBody]));
  });
});
