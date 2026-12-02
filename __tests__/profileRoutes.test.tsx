/**
 * @format
 *
 * F2.5: the two approved routes, `ChangePassword` and `StorageNetworkHelp`,
 * exercised through the real navigator. Also shows that `HelpAbout` is unchanged
 * and that no other route was added.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../src/app/App';
import en from '../src/i18n/locales/en.json';
import i18n from '../src/i18n';
import { useAuthStore } from '../src/features/auth/authStore';
import { useAppStore } from '../src/store';
import { FLOW_ROUTE_NAMES, FLOW_ROUTES } from '../src/navigation/routes';
import { setChangePasswordAdapter } from '../src/features/profile/changePasswordPort';
import { openDisclosures } from '../test-utils/openDisclosures';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const src = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', 'src', ...parts), 'utf8');

const ORIGINAL_ROUTES = [
  'ScopeSelect', 'CaptureLocation', 'CapturePhotos', 'CaptureDetails', 'CaptureReview', 'Drafts', 'DraftDetails',
  'SyncCenter', 'History', 'ObservationDetails', 'TaskDetails', 'Profile', 'Settings', 'Security', 'HelpAbout',
];

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
type Renderer = ReactTestRenderer.ReactTestRenderer;
const mounted: Renderer[] = [];
async function renderApp() {
  let r!: Renderer;
  await ReactTestRenderer.act(async () => {
    r = ReactTestRenderer.create(<App />);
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
const openProfile = async (r: Renderer) => {
  await press(r, 'tab-more');
  await press(r, 'more-profile');
};

beforeEach(async () => {
  // The app shows the sign-in flow until the user is signed in; start signed in (the auth store, in memory).
  useAuthStore.setState({ signedIn: true });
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
  setChangePasswordAdapter(null);
  useAuthStore.setState({ signedIn: false });
});

describe('route registration', () => {
  test('exactly ChangePassword, StorageNetworkHelp, CompleteTask and the three Review Requests routes were added to the 15 original routes, and nothing else', () => {
    const added = FLOW_ROUTE_NAMES.filter(name => !ORIGINAL_ROUTES.includes(name));
    expect(added.sort()).toEqual(['ChangePassword', 'CompleteTask', 'CorrectionDetails', 'ReviewRequests', 'ReviseObservation', 'StorageNetworkHelp']);
    expect(FLOW_ROUTE_NAMES).toHaveLength(21); // 18 + the three Review Requests routes (Batch 8)
    for (const original of ORIGINAL_ROUTES) expect(FLOW_ROUTE_NAMES).toContain(original as never);
  });

  test('both new routes take no parameters, and their title keys are the approved ones', () => {
    const types = src('navigation', 'types.ts');
    expect(types).toMatch(/ChangePassword:\s*undefined;/);
    expect(types).toMatch(/StorageNetworkHelp:\s*undefined;/);
    expect(FLOW_ROUTES.ChangePassword).toBe('routes.changePassword');
    expect(FLOW_ROUTES.StorageNetworkHelp).toBe('routes.storageNetworkHelp');
    expect(en.routes.changePassword).toBe('Change password');
    expect(en.routes.storageNetworkHelp).toBe('Storage & network help');
  });

  test('every flow route now has its own screen (the UI completion), and no authentication route was added', () => {
    const root = src('navigation', 'RootNavigator.tsx');
    // Routes with a real screen, in the BUILT_SCREENS table.
    const built = (root.match(/BUILT_SCREENS[^=]*=\s*\{([\s\S]*?)\n\};/) ?? [])[1] ?? '';
    const keys = [...built.matchAll(/^\s*(\w+):/gm)].map(m => m[1]).sort();
    expect(keys).toEqual([
      'CaptureDetails', 'CaptureLocation', 'CapturePhotos', 'CaptureReview',
      'ChangePassword', 'CompleteTask', 'CorrectionDetails', 'DraftDetails', 'Drafts', 'HelpAbout', 'History', 'ObservationDetails', 'Profile', 'ReviewRequests', 'ReviseObservation',
      'ScopeSelect', 'Security', 'Settings', 'StorageNetworkHelp', 'SyncCenter', 'TaskDetails',
    ]);
    expect(keys).toContain('Settings');
    expect(keys).toContain('Security');
    expect(src('navigation', 'AuthNavigator.tsx')).not.toMatch(/ChangePassword|StorageNetworkHelp/);
    expect(src('navigation', 'MainTabNavigator.tsx')).not.toMatch(/ChangePassword|StorageNetworkHelp/);
  });

  test('the auth store, session and auth ports were not touched by this feature', () => {
    for (const file of ['features/auth/authStore.ts', 'features/auth/authPort.ts', 'features/auth/recoveryPort.ts']) {
      expect(src(...file.split('/'))).not.toMatch(/changePassword|ChangePassword|requestPasswordChange/);
    }
  });
});

describe('Profile entries through the real navigator', () => {
  test('Profile > Change password opens the Change password screen, and Back returns to Profile', async () => {
    const r = await renderApp();
    await openProfile(r);
    expect(has(r, 'profile-change-password')).toBe(true);
    await press(r, 'profile-change-password');
    expect(texts(r)).toContain(en.routes.changePassword);
    expect(has(r, 'change-password-current')).toBe(true);
    expect(has(r, 'change-password-unavailable')).toBe(true);
    await press(r, 'app-bar-back');
    expect(has(r, 'profile-change-password')).toBe(true);
    expect(has(r, 'change-password-current')).toBe(false);
  });

  test('Change password: the Back button also returns to Profile', async () => {
    const r = await renderApp();
    await openProfile(r);
    await press(r, 'profile-change-password');
    await press(r, 'app-bar-back');
    expect(has(r, 'profile-sign-out')).toBe(true);
  });

  test('Profile > Storage & network help opens the help screen with its five topics, and Back returns', async () => {
    const r = await renderApp();
    await openProfile(r);
    await openDisclosures(r, 'profile-device-details');
    await press(r, 'profile-help');
    expect(texts(r)).toContain(en.routes.storageNetworkHelp);
    for (const topic of ['a', 'b', 'c', 'd', 'e']) expect(has(r, `storage-help-${topic}`)).toBe(true);
    await press(r, 'app-bar-back');
    expect(has(r, 'profile-help')).toBe(true);
  });

  test('a successful update (from an adapter) returns to Profile with Done', async () => {
    setChangePasswordAdapter({ changePassword: async () => ({ kind: 'changed' }) });
    const r = await renderApp();
    await openProfile(r);
    await press(r, 'profile-change-password');
    const set = async (id: string, value: string) => {
      const input = r.root.findAll(n => n.props.testID === `${id}-input` && typeof n.props.onChangeText === 'function');
      await ReactTestRenderer.act(async () => {
        input[input.length - 1].props.onChangeText(value);
      });
    };
    await set('change-password-current', 'Current-Pw-1');
    await set('change-password-new', 'Abcdefgh1!xy');
    await set('change-password-confirm', 'Abcdefgh1!xy');
    await press(r, 'change-password-update');
    expect(has(r, 'change-password-success')).toBe(true);
    await press(r, 'change-password-done');
    expect(has(r, 'profile-change-password')).toBe(true);
  });

  test('without an adapter the same flow never shows success', async () => {
    const r = await renderApp();
    await openProfile(r);
    await press(r, 'profile-change-password');
    expect(has(r, 'change-password-success')).toBe(false);
    expect(texts(r)).not.toContain(en.changePassword.successTitle);
  });
});

describe('More and HelpAbout are unchanged', () => {
  test('More > Help & about opens the Help & about screen (not the storage help, which is one row away)', async () => {
    const r = await renderApp();
    await press(r, 'tab-more');
    await press(r, 'more-help');
    expect(texts(r)).toContain(en.routes.helpAbout);
    expect(has(r, 'help-about')).toBe(true);
    expect(texts(r)).not.toContain(en.placeholder.notice);
    expect(has(r, 'storage-help-a')).toBe(false);
    await press(r, 'app-bar-back');
    expect(has(r, 'more-help')).toBe(true);
  });

  test('More still lists its rows and the other destinations still open their screens', async () => {
    const r = await renderApp();
    await press(r, 'tab-more');
    for (const id of ['more-history', 'more-sync', 'more-profile', 'more-settings', 'more-security', 'more-help']) {
      expect(has(r, id)).toBe(true);
    }
    await press(r, 'more-history');
    expect(texts(r)).toContain(en.observationHistory.title);
    await press(r, 'app-bar-back');
    await press(r, 'more-security');
    expect(texts(r)).toContain(en.security.noteTitle);
    expect(texts(r)).not.toContain(en.placeholder.notice);
  });
});
