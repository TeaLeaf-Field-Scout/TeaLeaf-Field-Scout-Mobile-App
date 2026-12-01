/**
 * @format
 *
 * Batch 3: sign-out during an active observation (BUG-12), capture session lifecycle (BUG-11),
 * ScopeSelect reachability (BUG-14), and the removed task placeholder / checklist (BUG-13, BUG-15).
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { useAuthStore } from '../src/features/auth/authStore';
import { LogoutDialog } from '../src/features/profile/components/LogoutDialog';
import { ProfileScreen } from '../src/features/profile/screens/ProfileScreen';
import { SecurityScreen } from '../src/features/settings/screens/SecurityScreen';
import { HomeScreen } from '../src/features/home/screens/HomeScreen';
import { MoreScreen } from '../src/features/more/screens/MoreScreen';
import { ScopeSelectScreen } from '../src/features/scope/screens/ScopeSelectScreen';
import { setHomeSource } from '../src/features/home/homeSource';
import { beginObservation, startObservationFromHome } from '../src/features/observations/screens/captureWizard';
import {
  getCaptureState,
  resetCaptureSession,
  startCaptureSession,
} from '../src/features/observations/capture/useCaptureSession';
import { useAppStore } from '../src/store';
import { createTestRenderer, hostElements } from '../test-utils/render';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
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
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
const wrap = (el: React.ReactElement) => <SafeAreaProvider>{el}</SafeAreaProvider>;

const realSignOut = useAuthStore.getState().signOut;
beforeEach(async () => {
  mockNavigate.mockClear();
  resetCaptureSession();
  useAuthStore.setState({ signedIn: true, rememberMe: false, rememberedWorkerId: '', signOut: realSignOut });
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setHomeSource(null);
  resetCaptureSession();
  useAuthStore.setState({ signedIn: false, signOut: realSignOut });
});

describe('capture session lifecycle (BUG-11)', () => {
  test('Home "New observation" only navigates: no session is created', () => {
    startObservationFromHome({ navigate: mockNavigate });
    expect(mockNavigate).toHaveBeenCalledWith('MainTabs', { screen: 'Capture' });
    expect(getCaptureState().kind).toBe('idle');
  });

  test('Start creates exactly one session, even when pressed repeatedly', () => {
    const nav = { navigate: jest.fn() };
    beginObservation(nav);
    const first = getCaptureState();
    expect(first.kind).toBe('active');
    const id = first.kind === 'active' ? first.session.id : null;
    beginObservation(nav);
    beginObservation(nav);
    const after = getCaptureState();
    expect(after.kind === 'active' && after.session.id).toBe(id);
  });

  test('an existing session is never replaced by Start', () => {
    startCaptureSession();
    const before = getCaptureState();
    beginObservation({ navigate: jest.fn() });
    const after = getCaptureState();
    expect(before.kind === 'active' && after.kind === 'active' && after.session.id).toBe(before.kind === 'active' && before.session.id);
  });
});

describe('sign-out safety (BUG-12)', () => {
  const dialog = (onCancel = jest.fn()) => wrap(<LogoutDialog visible onCancel={onCancel} />);

  test('no active observation: the existing dialog and behaviour', async () => {
    const signOut = jest.fn();
    useAuthStore.setState({ signOut });
    const r = await t.render(dialog());
    expect(texts(r)).toContain(en.profile.logoutBody);
    expect(has(r, 'logout-dialog-discard')).toBe(false);
    await press(r, 'logout-dialog-confirm');
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(getCaptureState().kind).toBe('idle');
  });

  test('active observation: warns it is not saved, offers Continue and Discard, signs nobody out yet', async () => {
    const signOut = jest.fn();
    useAuthStore.setState({ signOut });
    startCaptureSession();
    const r = await t.render(dialog());
    const all = texts(r);
    expect(all).toContain(en.profile.logoutActiveBody);
    expect(all).toContain(en.profile.logoutContinue);
    expect(all).toContain(en.profile.logoutDiscard);
    expect(all).not.toContain(en.profile.logoutBody);
    expect(has(r, 'logout-dialog-confirm')).toBe(false);
    expect(signOut).not.toHaveBeenCalled();
  });

  test('Continue Observation and the scrim keep the session and the sign-in', async () => {
    const signOut = jest.fn();
    const onCancel = jest.fn();
    useAuthStore.setState({ signOut });
    startCaptureSession();
    const before = getCaptureState();
    const r = await t.render(dialog(onCancel));
    await press(r, 'logout-dialog-cancel');
    await press(r, 'logout-dialog-scrim');
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(signOut).not.toHaveBeenCalled();
    expect(getCaptureState()).toBe(before);
  });

  test('Discard needs a second explicit confirmation; cancelling there keeps the session', async () => {
    const signOut = jest.fn();
    const onCancel = jest.fn();
    useAuthStore.setState({ signOut });
    startCaptureSession();
    const before = getCaptureState();
    const r = await t.render(dialog(onCancel));
    await press(r, 'logout-dialog-discard');
    expect(texts(r)).toContain(en.profile.logoutDiscardBody);
    expect(signOut).not.toHaveBeenCalled();
    expect(getCaptureState()).toBe(before);
    await press(r, 'logout-dialog-cancel');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(getCaptureState()).toBe(before);
  });

  test('confirmed discard signs out and clears the session; repeated taps act once', async () => {
    const signOut = jest.fn();
    useAuthStore.setState({ signOut });
    startCaptureSession();
    const r = await t.render(dialog());
    await press(r, 'logout-dialog-discard');
    await press(r, 'logout-dialog-confirm');
    await press(r, 'logout-dialog-confirm');
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(getCaptureState().kind).not.toBe('active');
  });

  test('if sign-out fails the observation is kept', async () => {
    useAuthStore.setState({
      signOut: () => {
        throw new Error('x');
      },
    });
    startCaptureSession();
    const r = await t.render(dialog());
    await press(r, 'logout-dialog-discard');
    await press(r, 'logout-dialog-confirm');
    expect(getCaptureState().kind).toBe('active');
    expect(has(r, 'logout-dialog-failed')).toBe(true);
  });

  test.each([
    ['Home', () => <HomeScreen />, 'home-app-bar-logout', 'home-logout-dialog'],
    ['Profile', () => <ProfileScreen />, 'profile-sign-out', 'profile-logout-dialog'],
    ['Security', () => <SecurityScreen />, 'security-sign-out', 'security-logout-dialog'],
  ] as const)('%s entry point shows the active-observation warning', async (_name, screen, opener, dialogId) => {
    startCaptureSession();
    const r = await t.render(wrap(screen()));
    await flush();
    await press(r, opener);
    expect(has(r, dialogId)).toBe(true);
    expect(has(r, `${dialogId}-discard`)).toBe(true);
    expect(texts(r)).toContain(en.profile.logoutActiveBody);
  });

  test('the new strings exist in si and ta with real translations', () => {
    for (const key of ['logoutActiveTitle', 'logoutActiveBody', 'logoutContinue', 'logoutDiscard', 'logoutDiscardTitle', 'logoutDiscardBody', 'logoutDiscardConfirm'] as const) {
      expect(si.profile[key]).not.toBe(en.profile[key]);
      expect(ta.profile[key]).not.toBe(en.profile[key]);
    }
  });
});

describe('ScopeSelect reachability (BUG-14)', () => {
  test('More has a My Division row that opens the existing ScopeSelect route', async () => {
    const r = await t.render(wrap(<MoreScreen />));
    await press(r, 'more-scope');
    expect(mockNavigate).toHaveBeenCalledWith('ScopeSelect');
  });

  test('the screen says divisions are unavailable and invents no selection', async () => {
    const r = await t.render(wrap(<ScopeSelectScreen />));
    await flush();
    expect(has(r, 'scope-unavailable')).toBe(true);
    expect(texts(r)).toContain(en.scope.unavailableTitle);
    expect(r.root.findAll(n => n.props.accessibilityRole === 'radio' || n.props.accessibilityRole === 'radiogroup')).toHaveLength(0);
  });
});
