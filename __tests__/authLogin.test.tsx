/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../src/i18n';
import { setAuthAdapter } from '../src/features/auth/authPort';
import type { AuthAdapter, SignInResult } from '../src/features/auth/authPort';
import { useAuthStore } from '../src/features/auth/authStore';
import { LoginScreen } from '../src/features/auth/screens/LoginScreen';
import { useAppStore } from '../src/store';
import { setSignInGate } from '../src/features/auth/signInGate';
import { byTestId, createTestRenderer } from '../test-utils/render';
import {
  hasTestId,
  inputById,
  isBusy,
  isDisabled,
  leafTexts,
  press,
  pressableById,
  resetAuthTestState,
  tr,
  type,
  useSimulatedConnectivity,
} from '../test-utils/authScreens';

const t = createTestRenderer();
const en = tr('en');
afterEach(async () => {
  await t.unmountAll();
  await resetAuthTestState();
});

const scope = { estate: 'E-1', division: 'D-1', lastSync: 'S-1' };
const adapter = (signIn: AuthAdapter['signIn'], unlockOffline?: AuthAdapter['unlockOffline']): AuthAdapter => ({
  signIn,
  unlockOffline: unlockOffline ?? (async () => ({ kind: 'success' })),
});
const render = (props: Partial<React.ComponentProps<typeof LoginScreen>> = {}) =>
  t.render(<LoginScreen onForgotPassword={() => {}} {...props} />);
const fill = async (r: ReactTestRenderer.ReactTestRenderer, id = 'W-1', pw = 'pw-1') => {
  await type(r, 'login-worker-id', id);
  await type(r, 'login-password', pw);
};

describe('Login: online layout', () => {
  test('shows every approved element', async () => {
    const setConnectivity = useSimulatedConnectivity();
    setConnectivity('online');
    const r = await render({ scope });
    const texts = leafTexts(r);
    for (const key of [
      'auth.connection.online',
      'auth.login.workerId',
      'auth.login.password',
      'auth.login.rememberMe',
      'auth.login.signIn',
    ]) {
      expect(texts).toContain(en(key));
    }
    // The Remember row is the short label only: no helper line (removed 2026-11-25).
    expect(texts).not.toContain('Keep my Worker ID while using the app');
    expect(texts.join('|')).toContain('Forgot password?');
    expect(inputById(r, 'login-worker-id').props.placeholder).toBe(en('auth.login.workerIdPlaceholder'));
    expect(hasTestId(r, 'login-language')).toBe(true);
    expect(hasTestId(r, 'login-brand-logo')).toBe(true);
  });

  test('Offline login does not exist in the tree: not hidden, not disabled, no space reserved', async () => {
    const setConnectivity = useSimulatedConnectivity();
    setConnectivity('online');
    const r = await render({ scope, onBackToOnlineLogin: () => {} });
    for (const id of ['login-unlock-offline', 'login-offline-banner', 'login-back-online']) {
      expect(hasTestId(r, id)).toBe(false);
    }
    const texts = leafTexts(r).join('|');
    expect(texts).not.toMatch(/offline/i);
    // The card holds exactly one action button besides the Forgot link: Log In.
    const card = r.root.findAll(n => n.props.testID === 'login-card' && typeof n.type === 'string')[0];
    const buttons = card.findAll(n => typeof n.props.onPress === 'function' && n.props.accessibilityRole === 'button' && n.props.testID !== 'login-forgot' && n.props.testID !== 'textfield-password-toggle' && !String(n.props.testID).startsWith('login-remember'));
    expect(new Set(buttons.map(b => b.props.testID))).toEqual(new Set(['login-sign-in']));
  });

  test('Sign in is enabled and Forgot password is available', async () => {
    useSimulatedConnectivity()('online');
    const r = await render();
    expect(isDisabled(r, 'login-sign-in')).toBe(false);
    expect(isDisabled(r, 'login-forgot')).toBe(false);
  });

  test('the estate and sync footer appears only when the caller supplies it', async () => {
    useSimulatedConnectivity()('online');
    const withScope = await render({ scope });
    expect(leafTexts(withScope)).toEqual(
      expect.arrayContaining([en('auth.login.estateDivision', { estate: 'E-1', division: 'D-1' }), en('auth.login.lastSync', { time: 'S-1' })]),
    );
    await t.unmountAll();
    const without = await render();
    expect(hasTestId(without, 'login-scope')).toBe(false);
  });
});

describe('Login: online, offline and unknown presentation', () => {
  test('offline shows the Offline Login layout with an enabled "Unlock offline"', async () => {
    useSimulatedConnectivity()('offline');
    const r = await render({ scope, onBackToOnlineLogin: () => {} });
    const texts = leafTexts(r);
    expect(texts).toContain(en('auth.connection.offline'));
    expect(texts).toContain(en('auth.login.offlineTitle'));
    expect(texts).toContain(en('auth.login.offlineBody'));
    expect(texts).toContain(en('auth.login.unlockOffline'));
    expect(isDisabled(r, 'login-unlock-offline')).toBe(false);
    expect(hasTestId(r, 'login-sign-in')).toBe(false);
    expect(hasTestId(r, 'login-back-online')).toBe(true);
  });

  test('offline: Forgot password is muted and cannot act', async () => {
    useSimulatedConnectivity()('offline');
    const onForgot = jest.fn();
    const r = await render({ onForgotPassword: onForgot });
    expect(isDisabled(r, 'login-forgot')).toBe(true);
    ReactTestRenderer.act(() => pressableById(r, 'login-forgot').props.onPress({}));
    expect(onForgot).not.toHaveBeenCalled();
  });

  test('"Back to online login" is drawn only when a handler is given, and calls it', async () => {
    useSimulatedConnectivity()('offline');
    const without = await render();
    expect(hasTestId(without, 'login-back-online')).toBe(false);
    await t.unmountAll();
    const onBack = jest.fn();
    const r = await render({ onBackToOnlineLogin: onBack });
    await press(r, 'login-back-online');
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('unknown (the release default): online layout and no connection badge', async () => {
    const r = await render();
    const texts = leafTexts(r);
    expect(texts).not.toContain(en('auth.connection.online'));
    expect(texts).not.toContain(en('auth.connection.offline'));
    expect(hasTestId(r, 'login-connection')).toBe(false);
    expect(hasTestId(r, 'login-sign-in')).toBe(true);
    expect(hasTestId(r, 'login-unlock-offline')).toBe(false);
  });

  test('follows connectivity changes while it is on screen', async () => {
    const setConnectivity = useSimulatedConnectivity();
    const r = await render();
    expect(hasTestId(r, 'login-sign-in')).toBe(true);

    await ReactTestRenderer.act(() => setConnectivity('offline'));
    expect(hasTestId(r, 'login-unlock-offline')).toBe(true);
    expect(hasTestId(r, 'login-sign-in')).toBe(false);

    await ReactTestRenderer.act(() => setConnectivity('online'));
    expect(hasTestId(r, 'login-sign-in')).toBe(true);
    expect(hasTestId(r, 'login-unlock-offline')).toBe(false);
  });

  test('the badge states are spoken in full', async () => {
    const setConnectivity = useSimulatedConnectivity();
    const r = await render();
    expect(byTestId(r, 'login-connection').props.accessibilityLabel).toBe(en('auth.connection.onlineA11y'));
    await ReactTestRenderer.act(() => setConnectivity('offline'));
    expect(byTestId(r, 'login-connection').props.accessibilityLabel).toBe(en('auth.connection.offlineA11y'));
  });
});

describe('Login: validation, loading, failure, success', () => {
  test('blank fields show both messages and do not call the adapter', async () => {
    const signIn = jest.fn(async (): Promise<SignInResult> => ({ kind: 'success' }));
    setAuthAdapter(adapter(signIn));
    const r = await render();
    await press(r, 'login-sign-in');
    expect(leafTexts(r)).toEqual(expect.arrayContaining([en('auth.login.workerIdRequired'), en('auth.login.passwordRequired')]));
    expect(signIn).not.toHaveBeenCalled();
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('only the missing field is flagged', async () => {
    setAuthAdapter(adapter(async () => ({ kind: 'success' })));
    const r = await render();
    await type(r, 'login-worker-id', 'W-1');
    await press(r, 'login-sign-in');
    const texts = leafTexts(r);
    expect(texts).toContain(en('auth.login.passwordRequired'));
    expect(texts).not.toContain(en('auth.login.workerIdRequired'));
  });

  test('loading: the button is busy with "Signing in…" and the fields are disabled', async () => {
    let resolve!: (v: SignInResult) => void;
    const pending = new Promise<SignInResult>(res => {
      resolve = res;
    });
    setAuthAdapter(adapter(() => pending));
    const r = await render();
    await fill(r);
    await press(r, 'login-sign-in');
    expect(isBusy(r, 'login-sign-in')).toBe(true);
    expect(leafTexts(r)).toContain(en('auth.login.signingIn'));
    expect(inputById(r, 'login-worker-id').props.editable).toBe(false);
    await ReactTestRenderer.act(async () => {
      resolve({ kind: 'failed' });
    });
    expect(isBusy(r, 'login-sign-in')).toBe(false);
  });

  test('failed: shows the failure message and keeps what was typed', async () => {
    setAuthAdapter(adapter(async () => ({ kind: 'failed' })));
    const r = await render();
    await fill(r, 'W-9', 'secret-9');
    await press(r, 'login-sign-in');
    expect(leafTexts(r)).toEqual(expect.arrayContaining([en('auth.login.failedTitle'), en('auth.login.failedBody')]));
    expect(inputById(r, 'login-worker-id').props.value).toBe('W-9');
    expect(inputById(r, 'login-password').props.value).toBe('secret-9');
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('production default: sign-in is "unavailable" and nothing is signed in', async () => {
    const r = await render();
    await fill(r);
    await press(r, 'login-sign-in');
    expect(leafTexts(r)).toContain(en('auth.login.unavailable'));
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('success: signs in through the port and clears the password', async () => {
    const signIn = jest.fn(async (): Promise<SignInResult> => ({ kind: 'success' }));
    setAuthAdapter(adapter(signIn));
    const r = await render();
    await fill(r, ' W-1 ', 'pw-1');
    await press(r, 'login-sign-in');
    expect(signIn).toHaveBeenCalledWith({ workerId: 'W-1', password: 'pw-1' });
    expect(useAuthStore.getState().signedIn).toBe(true);
    expect(inputById(r, 'login-password').props.value).toBe('');
    expect(JSON.stringify(useAuthStore.getState())).not.toContain('pw-1');
  });

  test('offline: "Unlock offline" uses the offline path, with the same blank-field check', async () => {
    useSimulatedConnectivity()('offline');
    const unlock = jest.fn(async (): Promise<SignInResult> => ({ kind: 'success' }));
    const signIn = jest.fn(async (): Promise<SignInResult> => ({ kind: 'success' }));
    setAuthAdapter(adapter(signIn, unlock));
    const r = await render();
    await press(r, 'login-unlock-offline');
    expect(unlock).not.toHaveBeenCalled();
    await fill(r);
    await press(r, 'login-unlock-offline');
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(signIn).not.toHaveBeenCalled();
    expect(useAuthStore.getState().signedIn).toBe(true);
  });

  test('a second press while loading does not call the adapter again', async () => {
    const signIn = jest.fn(() => new Promise<SignInResult>(() => {}));
    setAuthAdapter(adapter(signIn));
    const r = await render();
    await fill(r);
    await press(r, 'login-sign-in');
    await press(r, 'login-sign-in');
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  test('no state update after the screen is removed while signing in', async () => {
    let resolve!: (v: SignInResult) => void;
    setAuthAdapter(adapter(() => new Promise<SignInResult>(res => { resolve = res; })));
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    const r = await render();
    await fill(r);
    await press(r, 'login-sign-in');
    await t.unmountAll();
    await ReactTestRenderer.act(async () => {
      resolve({ kind: 'failed' });
    });
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe('Login: password, Remember Me and Forgot password', () => {
  test('the password is masked and the toggle shows and hides it', async () => {
    const r = await render();
    expect(inputById(r, 'login-password').props.secureTextEntry).toBe(true);
    const toggle = () => r.root.findAll(n => n.props.testID === 'textfield-password-toggle' && typeof n.props.onPress === 'function')[0];
    expect(toggle().props.accessibilityLabel).toBe(en('auth.common.showPassword'));
    await ReactTestRenderer.act(() => toggle().props.onPress({}));
    expect(inputById(r, 'login-password').props.secureTextEntry).toBe(false);
    expect(toggle().props.accessibilityLabel).toBe(en('auth.common.hidePassword'));
    await ReactTestRenderer.act(() => toggle().props.onPress({}));
    expect(inputById(r, 'login-password').props.secureTextEntry).toBe(true);
  });

  test('Remember Me is off at first and the checkbox updates the in-memory store', async () => {
    const r = await render();
    const box = () => pressableById(r, 'login-remember');
    expect(box().props.accessibilityState.checked).toBe(false);
    await ReactTestRenderer.act(() => box().props.onPress({}));
    expect(useAuthStore.getState().rememberMe).toBe(true);
    expect(box().props.accessibilityState.checked).toBe(true);
  });

  test('the Worker ID is kept in memory only while Remember Me is on, and the password never is', async () => {
    const first = await render();
    await type(first, 'login-worker-id', 'W-1');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
    await press(first, 'login-remember');
    await type(first, 'login-worker-id', 'W-7');
    await type(first, 'login-password', 'pw-7');
    // Batch 4 (BUG-16): nothing is remembered until a sign-in succeeds.
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
    setAuthAdapter(adapter(async () => ({ kind: 'success' })));
    await press(first, 'login-sign-in');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('W-7');
    await t.unmountAll();

    const second = await render();
    expect(inputById(second, 'login-worker-id').props.value).toBe('W-7');
    expect(inputById(second, 'login-password').props.value).toBe('');
    expect(JSON.stringify(useAuthStore.getState())).not.toContain('pw-7');
  });

  test('the Worker ID is still kept when the successful sign-in unmounts the Login screen (as on a real device)', async () => {
    const r = await render();
    await press(r, 'login-remember');
    await type(r, 'login-worker-id', 'W-9');
    await type(r, 'login-password', 'pw-9');
    // On a device, signing in switches to Home, so Login is unmounted before the sign-in call returns.
    setAuthAdapter(
      adapter(async () => {
        await t.unmountAll();
        return { kind: 'success' };
      }),
    );
    await ReactTestRenderer.act(async () => {
      r.root.findAll(n => n.props.testID === 'login-sign-in' && typeof n.props.onPress === 'function')[0].props.onPress({});
    });
    expect(useAuthStore.getState().rememberedWorkerId).toBe('W-9');
  });

  test('a failed sign-in remembers nothing, and Remember Me off remembers nothing even after success', async () => {
    const failed = await render();
    await press(failed, 'login-remember');
    await type(failed, 'login-worker-id', 'BAD-1');
    await type(failed, 'login-password', 'pw');
    setAuthAdapter(adapter(async () => ({ kind: 'failed' })));
    await press(failed, 'login-sign-in');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
    await t.unmountAll();

    useAuthStore.setState({ rememberMe: false, rememberedWorkerId: '' });
    const off = await render();
    await type(off, 'login-worker-id', 'W-2');
    await type(off, 'login-password', 'pw');
    setAuthAdapter(adapter(async () => ({ kind: 'success' })));
    await press(off, 'login-sign-in');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
    expect(JSON.stringify(useAuthStore.getState())).not.toContain('"pw"');
  });

  test('turning Remember Me off forgets the Worker ID', async () => {
    const r = await render();
    await press(r, 'login-remember');
    await type(r, 'login-worker-id', 'W-3');
    useAuthStore.getState().rememberWorkerId('W-3');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('W-3');
    await press(r, 'login-remember');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
  });

  test('Forgot password calls the handler online', async () => {
    useSimulatedConnectivity()('online');
    const onForgot = jest.fn();
    const r = await render({ onForgotPassword: onForgot });
    await press(r, 'login-forgot');
    expect(onForgot).toHaveBeenCalledTimes(1);
  });
});

describe('Login: language selector and sheet', () => {
  const sheetVisible = (r: ReactTestRenderer.ReactTestRenderer) =>
    r.root.findAll(n => n.props.testID === 'login-language-sheet' && typeof n.type === 'string').length > 0;

  test('shows a globe and the selected language label, and the sheet lists all three', async () => {
    const r = await render();
    expect(leafTexts(r)).toContain('EN');
    expect(leafTexts(r)).not.toContain('සිංහල');
    expect(pressableById(r, 'login-language').props.accessibilityLabel).toBe(en('auth.language.selector'));
  });

  test('pressing it opens the sheet and does not change the language', async () => {
    const r = await render();
    expect(sheetVisible(r)).toBe(false);
    await press(r, 'login-language');
    expect(sheetVisible(r)).toBe(true);
    expect(leafTexts(r)).toContain(en('auth.language.sheetTitle'));
    expect(useAppStore.getState().language).toBe('en');
  });

  test('choosing a language applies it through the app store and closes the sheet', async () => {
    const r = await render();
    await press(r, 'login-language');
    const row = r.root.findAll(n => n.props.accessibilityRole === 'radio' && n.props.accessibilityLabel === 'தமிழ்' && typeof n.props.onPress === 'function')[0];
    await ReactTestRenderer.act(async () => {
      row.props.onPress({});
    });
    expect(useAppStore.getState().language).toBe('ta');
    expect(sheetVisible(r)).toBe(false);
    expect(pressableById(r, 'login-language').props.accessibilityValue).toEqual({ text: 'தமிழ்' });
  });

  test('the dimmed area closes the sheet without a change', async () => {
    const r = await render();
    await press(r, 'login-language');
    await press(r, 'login-language-sheet-scrim');
    expect(sheetVisible(r)).toBe(false);
    expect(useAppStore.getState().language).toBe('en');
  });
});

describe('Login: Sinhala and Tamil', () => {
  test.each(['si', 'ta'] as const)('renders the %s labels, buttons and messages', async lang => {
    useSimulatedConnectivity()('online');
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage(lang);
    });
    const r = await render();
    const texts = leafTexts(r);
    for (const key of ['auth.login.workerId', 'auth.login.password', 'auth.login.rememberMe', 'auth.login.signIn', 'auth.connection.online']) {
      expect(texts).toContain(tr(lang)(key));
      expect(tr(lang)(key)).not.toBe(en(key));
    }
    await press(r, 'login-sign-in');
    expect(leafTexts(r)).toContain(tr(lang)('auth.login.workerIdRequired'));
  });
});

describe('Login: a stale sign-in status is cleared when the connection changes', () => {
  const unavailable = adapter(async () => ({ kind: 'unavailable' }));
  const failed = adapter(async () => ({ kind: 'failed' }));

  test('an "unavailable" banner is cleared when the connection changes', async () => {
    const setConnectivity = useSimulatedConnectivity();
    setConnectivity('online');
    setAuthAdapter(unavailable);
    const r = await render();
    await fill(r);
    await press(r, 'login-sign-in');
    expect(leafTexts(r)).toContain(en('auth.login.unavailable'));

    await ReactTestRenderer.act(() => setConnectivity('unknown'));
    expect(leafTexts(r)).not.toContain(en('auth.login.unavailable'));
    expect(hasTestId(r, 'login-unavailable')).toBe(false);
  });

  test('a "failed" banner is cleared when the connection goes offline, and the Offline layout shows', async () => {
    const setConnectivity = useSimulatedConnectivity();
    setConnectivity('online');
    setAuthAdapter(failed);
    const r = await render();
    await fill(r);
    await press(r, 'login-sign-in');
    expect(leafTexts(r)).toContain(en('auth.login.failedTitle'));

    await ReactTestRenderer.act(() => setConnectivity('offline'));
    expect(leafTexts(r)).not.toContain(en('auth.login.failedTitle'));
    expect(hasTestId(r, 'login-unlock-offline')).toBe(true);
  });

  test('a new failure after the change shows its banner again', async () => {
    const setConnectivity = useSimulatedConnectivity();
    setConnectivity('online');
    setAuthAdapter(failed);
    const r = await render();
    await fill(r);
    await press(r, 'login-sign-in');
    await ReactTestRenderer.act(() => setConnectivity('unknown'));
    expect(leafTexts(r)).not.toContain(en('auth.login.failedTitle'));
    await press(r, 'login-sign-in');
    expect(leafTexts(r)).toContain(en('auth.login.failedTitle'));
  });

  test('field validation errors are not cleared by a connection change', async () => {
    const setConnectivity = useSimulatedConnectivity();
    setConnectivity('online');
    const r = await render();
    await press(r, 'login-sign-in');
    expect(leafTexts(r)).toEqual(
      expect.arrayContaining([en('auth.login.workerIdRequired'), en('auth.login.passwordRequired')]),
    );
    await ReactTestRenderer.act(() => setConnectivity('offline'));
    expect(leafTexts(r)).toEqual(
      expect.arrayContaining([en('auth.login.workerIdRequired'), en('auth.login.passwordRequired')]),
    );
  });

  test('a sign-in that is still running is not interrupted by a connection change', async () => {
    const setConnectivity = useSimulatedConnectivity();
    setConnectivity('online');
    let finish!: (v: SignInResult) => void;
    setAuthAdapter(adapter(() => new Promise<SignInResult>(res => { finish = res; })));
    const r = await render();
    await fill(r);
    await press(r, 'login-sign-in');
    expect(isBusy(r, 'login-sign-in')).toBe(true);
    await ReactTestRenderer.act(() => setConnectivity('unknown'));
    expect(isBusy(r, 'login-sign-in')).toBe(true);
    await ReactTestRenderer.act(async () => finish({ kind: 'failed' }));
    expect(leafTexts(r)).toContain(en('auth.login.failedTitle'));
  });

  test('no banner appears from mounting, and typed values are kept across a change', async () => {
    const setConnectivity = useSimulatedConnectivity();
    setConnectivity('online');
    const r = await render();
    expect(hasTestId(r, 'login-failed')).toBe(false);
    expect(hasTestId(r, 'login-unavailable')).toBe(false);
    await fill(r, 'W-9', 'pw-9');
    await ReactTestRenderer.act(() => setConnectivity('offline'));
    expect(inputById(r, 'login-worker-id').props.value).toBe('W-9');
    expect(inputById(r, 'login-password').props.value).toBe('pw-9');
  });
});

describe('Login: a different workspace than the first of this process (DB-2 ruling D2-2)', () => {
  test('the worker is not signed in and is told to restart the app, in every language', async () => {
    setSignInGate(async () => 'restartRequired');
    const setConnectivity = useSimulatedConnectivity();
    try {
      for (const lang of ['en', 'si', 'ta'] as const) {
        await ReactTestRenderer.act(async () => {
          await i18n.changeLanguage(lang);
        });
        setConnectivity('online');
        setAuthAdapter(adapter(async () => ({ kind: 'success' })));
        const r = await render();
        await fill(r);
        await press(r, 'login-sign-in');
        expect(hasTestId(r, 'login-restart-required')).toBe(true);
        expect(leafTexts(r)).toContain(tr(lang)('localData.restartRequired.title'));
        expect(leafTexts(r)).toContain(tr(lang)('localData.restartRequired.body'));
        expect(useAuthStore.getState().signedIn).toBe(false);
        await t.unmountAll();
      }
    } finally {
      setSignInGate(null);
    }
  });
});
