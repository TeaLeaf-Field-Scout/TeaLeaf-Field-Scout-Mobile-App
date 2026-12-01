/**
 * @format
 *
 * Dashboard D6: Profile and Logout. The Profile shows only what the app really
 * has; Sign out uses the existing auth store's `signOut` and nothing else, so no
 * draft or unsent record can be deleted by it.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import App from '../src/app/App';
import { useAuthStore } from '../src/features/auth/authStore';
import { getHomeSource, setHomeSource } from '../src/features/home/homeSource';
import type { HomeSource } from '../src/features/home/homeSource';
import { HomeScreen } from '../src/features/home/screens/HomeScreen';
import { scopeFromHome, unsentFromHome } from '../src/features/profile/profileInfo';
import { ProfileScreen } from '../src/features/profile/screens/ProfileScreen';
import type { HomeSourceResult, HomeSummary } from '../src/features/home/types';
import { installHomeSample } from '../src/dev/home/installHomeSample';
import { useAppStore } from '../src/store';
import { hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const nodeFs = require('fs');
const nodePath = require('path');
const source = (...parts: string[]) => nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', ...parts), 'utf8');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createDisclosedRenderer('home-sample-banner-info', 'profile-sample-banner-info', 'home-scope-info', 'home-disclaimer-info', 'profile-device-details');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const SUMMARY: HomeSummary = {
  scope: { estate: 'E-1', division: 'D-1' },
  counters: { drafts: 4, pendingSync: 5, failed: 6 },
  recent: [],
};
const fixed = (result: HomeSourceResult): HomeSource => ({ getHomeSummary: async () => result });
const loadedSource = () => fixed({ kind: 'loaded', summary: SUMMARY });

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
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
const dialogOpen = (r: Renderer, id: string) => has(r, id);

async function renderProfile(src: HomeSource | null = loadedSource()): Promise<Renderer> {
  setHomeSource(src);
  const r = await t.render(
    <SafeAreaProvider>
      <ProfileScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
}
async function renderHome(src: HomeSource = loadedSource()): Promise<Renderer> {
  setHomeSource(src);
  const r = await t.render(
    <SafeAreaProvider>
      <HomeScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
}

const realSignOut = useAuthStore.getState().signOut;
beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  useAuthStore.setState({ signedIn: true, rememberMe: false, rememberedWorkerId: '', signOut: realSignOut });
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setHomeSource(null);
  useAuthStore.setState({ signedIn: false, rememberMe: false, rememberedWorkerId: '', signOut: realSignOut });
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});

describe('Profile: what it shows (Figma 353:20660)', () => {
  test('shows the read-only banner, both cards, the help row, Sign out and the tokens note', async () => {
    const r = await renderProfile();
    for (const id of ['profile-readonly-banner', 'profile-account', 'profile-device', 'profile-help', 'profile-sign-out', 'profile-tokens-note']) {
      expect(has(r, id)).toBe(true);
    }
    expect(texts(r)).toEqual(
      expect.arrayContaining([
        en.profile.readOnlyShort,
        en.profile.accountTitle,
        en.profile.deviceTitle,
        en.profile.workerIdEntered,
        en.profile.role,
        en.profile.scope,
        en.profile.session,
        en.profile.offlineUnlock,
        en.profile.unsent,
        en.profile.helpTitle,
        en.profile.signOut,
        en.profile.tokensNote,
      ]),
    );
  });

  test('the scope and the unsent count come from the Home source', async () => {
    const r = await renderProfile();
    // A real source's count is shown plainly: no "stored" claim, no sample or saved-data label.
    expect(texts(r)).toEqual(expect.arrayContaining(['Estate E-1 · Division D-1', '15']));
  });

  test('unavailable information says "Not available" and is never invented: no source, no scope, no count, no role', async () => {
    const r = await renderProfile(null);
    const values = ['profile-worker', 'profile-role', 'profile-scope', 'profile-offline-unlock', 'profile-unsent'].map(id =>
      hostElements(r, 'Text').find(n => n.props.testID === `${id}-value`)?.children.join(''),
    );
    expect(values).toEqual([en.profile.workerUnavailable, ...Array(4).fill(en.profile.notAvailable)]);
    expect(texts(r).join('|')).not.toMatch(/Estate|Division|sample\.worker|EST-001|DIV-001|08:12/);
  });

  test('error and loading also leave scope and unsent unknown, not zero', async () => {
    const r = await renderProfile(fixed({ kind: 'error' }));
    expect(texts(r)).not.toContain('0');
    expect(unsentFromHome({ kind: 'loading' })).toEqual({ kind: 'unavailable' });
    expect(unsentFromHome({ kind: 'error' })).toEqual({ kind: 'unavailable' });
    expect(unsentFromHome({ kind: 'unavailable' })).toEqual({ kind: 'unavailable' });
    expect(scopeFromHome({ kind: 'loading' })).toBeUndefined();
    expect(scopeFromHome({ kind: 'cached', summary: SUMMARY, lastRefreshed: 'R' })).toEqual(SUMMARY.scope);
  });

  test('a real zero is shown as 0, not as unavailable', async () => {
    const r = await renderProfile(
      fixed({ kind: 'loaded', summary: { ...SUMMARY, counters: { drafts: 0, pendingSync: 0, failed: 0 } } }),
    );
    expect(texts(r)).toContain('0');
  });

  test('the Worker ID is shown only when the sign-in kept it (Remember Me)', async () => {
    useAuthStore.setState({ rememberMe: true, rememberedWorkerId: 'W-123' });
    const r = await renderProfile();
    expect(texts(r)).toContain('W-123');
  });

  test('the Division is read-only: plain text, no control, no input', async () => {
    const r = await renderProfile();
    expect(r.root.findAll(n => n.props.testID === 'profile-scope' && typeof n.props.onPress === 'function')).toHaveLength(0);
    expect(r.root.findAll(n => (n.type as unknown) === 'TextInput')).toHaveLength(0);
    expect(code(source('features', 'profile', 'screens', 'ProfileScreen.tsx'))).not.toMatch(/ScopeSelect|SelectField|TextField/);
  });

  test('the session row says active on this device and claims no time', async () => {
    const r = await renderProfile();
    expect(texts(r)).toContain(en.profile.sessionActive);
    expect(texts(r).join('|')).not.toMatch(/verified \d/);
  });

  test('the sample banner shows when the Home data is the labelled sample', async () => {
    setHomeSource(null);
    installHomeSample();
    const r = await t.render(
      <SafeAreaProvider>
        <ProfileScreen />
      </SafeAreaProvider>,
    );
    await flush();
    expect(has(r, 'profile-sample-banner')).toBe(true);
    const plain = await renderProfile();
    expect(has(plain, 'profile-sample-banner')).toBe(false);
  });
});

describe('Profile: navigation', () => {
  test('Home opens the existing Profile route', async () => {
    const r = await renderHome();
    await press(r, 'home-app-bar-profile');
    expect(mockNavigate).toHaveBeenCalledWith('Profile');
  });

  test('the Storage & network help row opens StorageNetworkHelp (not HelpAbout), and Back goes back', async () => {
    const r = await renderProfile();
    await press(r, 'profile-help');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('StorageNetworkHelp');
    await press(r, 'app-bar-back');
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  test('the Change password row opens ChangePassword; the device card and the help row follow under "Device and storage"', async () => {
    const r = await renderProfile();
    await press(r, 'profile-change-password');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('ChangePassword');
    const all = r.root.findAll(() => true);
    const at = (id: string) => all.indexOf(r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0]);
    expect(at('profile-change-password')).toBeLessThan(at('profile-device'));
    expect(at('profile-device')).toBeLessThan(at('profile-help'));
    expect(at('profile-help')).toBeLessThan(at('profile-sign-out'));
  });

  test('the Profile itself still shows no password and no editable field', async () => {
    const r = await renderProfile();
    expect(r.root.findAll(n => (n.type as unknown) === 'TextInput')).toHaveLength(0);
    // Only the entry row mentions a password; no account value does.
    const withPassword = texts(r).filter(text => /password/i.test(text));
    expect(withPassword).toEqual([en.changePassword.rowTitle, en.changePassword.rowSubtitle]);
  });
});

describe('Logout confirmation (Figma 353:12463)', () => {
  test.each([
    ['Home', 'home-app-bar-logout', 'home-logout-dialog', renderHome],
    ['Profile', 'profile-sign-out', 'profile-logout-dialog', renderProfile],
  ] as const)('%s: opens the dialog, and "Stay signed in" closes it without signing out', async (_n, trigger, dialog, render) => {
    const r = await render();
    expect(dialogOpen(r, dialog)).toBe(false);
    await press(r, trigger);
    expect(dialogOpen(r, dialog)).toBe(true);
    expect(texts(r)).toEqual(
      expect.arrayContaining([en.profile.logoutTitle, en.profile.logoutBody, 'Unsent records: 15.', en.profile.logoutStay]),
    );
    await press(r, `${dialog}-cancel`);
    expect(dialogOpen(r, dialog)).toBe(false);
    expect(useAuthStore.getState().signedIn).toBe(true);
  });

  test('the scrim and the Android back button also cancel', async () => {
    const r = await renderProfile();
    await press(r, 'profile-sign-out');
    await press(r, 'profile-logout-dialog-scrim');
    expect(useAuthStore.getState().signedIn).toBe(true);
    expect(dialogOpen(r, 'profile-logout-dialog')).toBe(false);
    await press(r, 'profile-sign-out');
    const modal = r.root.findAll(n => (n.type as unknown) === 'Modal')[0];
    await ReactTestRenderer.act(async () => {
      modal.props.onRequestClose();
    });
    expect(useAuthStore.getState().signedIn).toBe(true);
    expect(dialogOpen(r, 'profile-logout-dialog')).toBe(false);
  });

  test('Sign out calls the existing signOut action, once', async () => {
    const signOut = jest.fn();
    useAuthStore.setState({ signOut });
    const r = await renderProfile();
    await press(r, 'profile-sign-out');
    await press(r, 'profile-logout-dialog-confirm');
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('a double press signs out once', async () => {
    const signOut = jest.fn();
    useAuthStore.setState({ signOut });
    const r = await renderProfile();
    await press(r, 'profile-sign-out');
    await ReactTestRenderer.act(async () => {
      const confirm = pressable(r, 'profile-logout-dialog-confirm').props.onPress;
      confirm({});
      confirm({});
      confirm({});
    });
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('if signOut throws the dialog stays open with a message, the worker stays signed in, and can try again', async () => {
    const signOut = jest.fn().mockImplementationOnce(() => {
      throw new Error('boom');
    });
    useAuthStore.setState({ signOut });
    const r = await renderProfile();
    await press(r, 'profile-sign-out');
    await press(r, 'profile-logout-dialog-confirm');
    expect(has(r, 'profile-logout-dialog-failed')).toBe(true);
    expect(texts(r)).toContain(en.profile.logoutFailed);
    expect(useAuthStore.getState().signedIn).toBe(true);
    await press(r, 'profile-logout-dialog-confirm');
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  test('when the unsent count is not known the dialog shows no count and no guess', async () => {
    const r = await renderProfile(fixed({ kind: 'unavailable' }));
    await press(r, 'profile-sign-out');
    expect(has(r, 'profile-logout-dialog-unsent')).toBe(false);
    expect(texts(r)).toContain(en.profile.logoutBody);
  });

  test('the dialog is an accessible modal with a labelled scrim and two buttons', async () => {
    const r = await renderProfile();
    await press(r, 'profile-sign-out');
    expect(r.root.findAll(n => n.props.accessibilityViewIsModal === true).length).toBeGreaterThan(0);
    expect(pressable(r, 'profile-logout-dialog-scrim').props.accessibilityLabel).toBe(en.profile.logoutStay);
    expect(pressable(r, 'profile-logout-dialog-confirm').props.accessibilityRole).toBe('button');
    expect(pressable(r, 'profile-logout-dialog-cancel').props.accessibilityRole).toBe('button');
  });
});

describe('unsent work is protected', () => {
  test('signOut changes only signedIn: the remembered Worker ID and Remember Me stay, nothing else is touched', () => {
    useAuthStore.setState({ rememberMe: true, rememberedWorkerId: 'W-9' });
    const before = { ...useAuthStore.getState() };
    useAuthStore.getState().signOut();
    const after = useAuthStore.getState();
    expect(after.signedIn).toBe(false);
    const beforeRest: Record<string, unknown> = { ...before };
    delete beforeRest.signedIn;
    const afterRest: Record<string, unknown> = { ...after };
    delete afterRest.signedIn;
    expect(afterRest).toEqual(beforeRest);
  });

  test('confirming sign-out does not touch the Home data source or ask it for anything', async () => {
    const getHomeSummary = jest.fn(async (): Promise<HomeSourceResult> => ({ kind: 'loaded', summary: SUMMARY }));
    const own: HomeSource = { getHomeSummary };
    const r = await renderProfile(own);
    const callsBefore = getHomeSummary.mock.calls.length;
    await press(r, 'profile-sign-out');
    await press(r, 'profile-logout-dialog-confirm');
    expect(getHomeSource()).toBe(own);
    expect(getHomeSummary.mock.calls.length).toBe(callsBefore);
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('the Profile and Logout code contains no storage, file, database or delete operation', () => {
    for (const parts of [
      ['features', 'profile', 'components', 'LogoutDialog.tsx'],
      ['features', 'profile', 'screens', 'ProfileScreen.tsx'],
      ['features', 'profile', 'profileInfo.ts'],
      ['features', 'profile', 'components', 'ProfileCard.tsx'],
    ]) {
      expect(code(source(...parts))).not.toMatch(
        /AsyncStorage|MMKV|SecureStore|Keychain|sqlite|SqlCipher|LocalDatabase|services\/|RNFS|fs\.|unlink|\.clear\(|\.delete|removeItem|reset\(|DROP |DELETE /i,
      );
    }
  });

  test('the auth store still signs out by changing one flag only', () => {
    expect(code(source('features', 'auth', 'authStore.ts'))).toMatch(/signOut: \(\) => set\(\{ signedIn: false \}\)/);
  });
});

describe('successful logout: the existing navigation shows the signed-out flow', () => {
  const tabIds = ['tab-home', 'tab-capture', 'tab-tasks', 'tab-map', 'tab-more'];

  test('confirming from Home removes the signed-in app (tabs, Home) and shows the sign-in flow', async () => {
    setHomeSource(loadedSource());
    let r!: Renderer;
    await ReactTestRenderer.act(async () => {
      r = ReactTestRenderer.create(<App />);
    });
    await flush();
    try {
      expect(has(r, 'home-app-bar')).toBe(true);
      expect(tabIds.every(id => has(r, id))).toBe(true);
      await press(r, 'home-app-bar-logout');
      await press(r, 'home-logout-dialog-confirm');
      await flush();
      expect(useAuthStore.getState().signedIn).toBe(false);
      expect(has(r, 'home-app-bar')).toBe(false);
      expect(tabIds.some(id => has(r, id))).toBe(false);
      expect(has(r, 'home-logout-dialog')).toBe(false);
    } finally {
      await ReactTestRenderer.act(async () => {
        r.unmount();
        await new Promise<void>(resolve => setTimeout(resolve, 100));
      });
    }
  });

  test('Back cannot reopen the app: the signed-in routes are not registered while signed out', () => {
    const nav = code(source('navigation', 'RootNavigator.tsx'));
    expect(nav).toMatch(/signedIn \? \(/);
    expect(nav).toMatch(/<Stack\.Screen name="Auth"/);
  });
});

describe('localization', () => {
  const KEYS = Object.keys(en.profile);
  test('every Profile string exists in all three languages, with matching placeholders and real translations', () => {
    const holes = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');
    expect(KEYS).toHaveLength(41);
    for (const locale of [si, ta]) {
      expect(Object.keys(locale.profile).sort()).toEqual([...KEYS].sort());
      for (const key of KEYS) {
        const v = (locale.profile as Record<string, string>)[key];
        const e = (en.profile as Record<string, string>)[key];
        expect(v.trim().length).toBeGreaterThan(0);
        // A string that is only a placeholder (the plain count) has nothing to translate.
        if (e.replace(/\{\{\w+\}\}/g, '').trim() !== '') expect(v).not.toBe(e);
        expect(holes(v)).toBe(holes(e));
      }
    }
    expect(si.meta.reviewStatus).toMatch(/PROVISIONAL/);
    expect(ta.meta.reviewStatus).toMatch(/PROVISIONAL/);
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the Profile and the dialog are translated', async (language, locale) => {
    await ReactTestRenderer.act(async () => {
      useAppStore.getState().setLanguage(language);
      await i18n.changeLanguage(language);
    });
    const r = await renderProfile();
    expect(texts(r)).toEqual(
      expect.arrayContaining([locale.profile.readOnlyShort, locale.profile.accountTitle, locale.profile.deviceTitle, locale.profile.signOut]),
    );
    await press(r, 'profile-sign-out');
    expect(texts(r)).toEqual(expect.arrayContaining([locale.profile.logoutTitle, locale.profile.logoutBody, locale.profile.logoutStay]));
  });

  test('the authentication strings are untouched', () => {
    const count = (o: object): number =>
      Object.values(o).reduce<number>((n, v) => n + (typeof v === 'object' && v ? count(v) : 1), 0);
    for (const locale of [en, si, ta]) {
      expect(count(locale.auth)).toBe(92);
    }
  });
});
