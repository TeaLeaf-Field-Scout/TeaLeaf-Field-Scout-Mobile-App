/**
 * @format
 *
 * Phase 3.1: the development-only authentication debug panel. It simulates the
 * connection, the sign-in result and the recovery results, and previews screen
 * states. It must not exist in a release build and must never sign anyone in.
 */

import React from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { setAuthAdapter } from '../src/features/auth/authPort';
import { useAuthStore } from '../src/features/auth/authStore';
import {
  requestRecoveryCode,
  setRecoveryAdapter,
} from '../src/features/auth/recoveryPort';
import { SPLASH_DEMO_DELAY_MS } from '../src/features/auth/screens/SplashScreen';
import { RootNavigator } from '../src/navigation/RootNavigator';
import type { RootStackParamList } from '../src/navigation/types';
import { getConnectivityState, setConnectivitySource } from '../src/services/connectivity';
import { DEBUG_PANEL_MARKER } from '../src/dev/auth/AuthDebugPanel';
import { getDemoSignInOutcome, resetDemoSignInOutcome } from '../src/dev/auth/demoAuthAdapter';
import { resetDemoConnectivity } from '../src/dev/auth/demoConnectivity';
import {
  DEMO_RECOVERY_DEFAULTS,
  getDemoRecoveryOutcomes,
  resetDemoRecoveryOutcomes,
} from '../src/dev/auth/demoRecovery';
import { installAuthDemo } from '../src/dev/auth/installAuthDemo';
import { byTestId } from '../test-utils/render';
import {
  hasTestId,
  inputById,
  leafTexts,
  pressableById,
  tr,
} from '../test-utils/authScreens';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const nodeFs = require('fs');
const nodePath = require('path');

type R = ReactTestRenderer.ReactTestRenderer;
const en = tr('en');
const ref = createNavigationContainerRef<RootStackParamList>();
const mounted: R[] = [];

function Harness() {
  return (
    <SafeAreaProvider>
      <NavigationContainer ref={ref}>
        <RootNavigator />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

const flush = async () => {
  for (let i = 0; i < 4; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};

async function render(): Promise<R> {
  let renderer!: R;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Harness />);
  });
  mounted.push(renderer);
  await flush();
  return renderer;
}

const press = async (r: R, testID: string) => {
  await ReactTestRenderer.act(async () => {
    pressableById(r, testID).props.onPress({});
  });
  await flush();
};

const type = async (r: R, testID: string, text: string) => {
  await ReactTestRenderer.act(() => {
    inputById(r, testID).props.onChangeText(text);
  });
};

/** Texts, and test ids, inside the full-screen preview only (the screen under it is also mounted). */
const inPreview = (r: R) => byTestId(r, 'dev-preview');
const previewTexts = (r: R) =>
  inPreview(r)
    .findAll(n => (n.type as unknown) === 'Text' && n.children.every(c => typeof c === 'string'))
    .map(n => n.children.join(''));
const previewHas = (r: R, testID: string) =>
  inPreview(r).findAll(n => n.props.testID === testID && typeof n.type === 'string').length > 0;
const previewOpen = (r: R) => hasTestId(r, 'dev-preview');
const panelOpen = (r: R) => hasTestId(r, 'dev-panel');

const rootRoutes = () => (ref.getRootState()?.routes ?? []).map(route => route.name);
const authStack = () =>
  (ref.getRootState()?.routes.find(route => route.name === 'Auth')?.state?.routes ?? []).map(
    route => route.name,
  );

const openPanel = (r: R) => press(r, 'dev-panel-pill');
const choose = (r: R, group: string, value: string) => press(r, `${group}-${value}`);

async function toLogin(): Promise<R> {
  const r = await render();
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(SPLASH_DEMO_DELAY_MS + 50);
  });
  await flush();
  expect(hasTestId(r, 'login-sign-in')).toBe(true);
  return r;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  setAuthAdapter(null);
  setRecoveryAdapter(null);
  setConnectivitySource(null);
  resetDemoConnectivity();
  resetDemoSignInOutcome();
  resetDemoRecoveryOutcomes();
  installAuthDemo();
  useAuthStore.getState().reset();
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    while (mounted.length) {
      mounted.pop()!.unmount();
    }
  });
  jest.useRealTimers();
  jest.restoreAllMocks();
  setAuthAdapter(null);
  setRecoveryAdapter(null);
  setConnectivitySource(null);
  useAuthStore.getState().reset();
});

describe('availability: development builds only', () => {
  test('in a development build the panel button is on the signed-out flow, labelled DEV', async () => {
    const r = await render();
    const pill = pressableById(r, 'dev-panel-pill');
    expect(pill.props.accessibilityRole).toBe('button');
    expect(pill.props.accessibilityLabel).toMatch(/development testing panel/i);
    expect(leafTexts(r)).toContain('DEV');
    expect(panelOpen(r)).toBe(false);
  });

  test('it is not drawn once signed in', async () => {
    useAuthStore.setState({ signedIn: true });
    const r = await render();
    expect(hasTestId(r, 'dev-panel-pill')).toBe(false);
    expect(hasTestId(r, 'tab-home')).toBe(true);
  });

  /**
   * Loads the root navigator in a fresh module registry with `__DEV__` set, and reports
   * which development modules it pulled in. (A release bundle is checked separately,
   * on the real bundle.)
   */
  const devModulesLoaded = (dev: boolean) => {
    const globals = globalThis as unknown as { __DEV__: boolean };
    const original = globals.__DEV__;
    globals.__DEV__ = dev;
    const loaded = { panel: false, installer: false, preview: false };
    try {
      jest.isolateModules(() => {
        jest.doMock('../src/dev/auth/AuthDebugPanel', () => {
          loaded.panel = true;
          return { AuthDebugPanel: () => null };
        });
        jest.doMock('../src/dev/auth/AuthDebugPreview', () => {
          loaded.preview = true;
          return { AuthDebugPreview: () => null };
        });
        jest.doMock('../src/dev/auth/installAuthDemo', () => {
          loaded.installer = true;
          return { installAuthDemo: () => undefined };
        });
        require('../src/navigation/RootNavigator');
      });
    } finally {
      globals.__DEV__ = original;
    }
    return loaded;
  };

  test('a development build loads the panel and the installer (so this check can fail)', () => {
    const loaded = devModulesLoaded(true);
    expect(loaded.panel).toBe(true);
    expect(loaded.installer).toBe(true);
  });

  test('a release build (__DEV__ false) never loads the panel, its preview or the installer', () => {
    expect(devModulesLoaded(false)).toEqual({ panel: false, installer: false, preview: false });
  });

  test('the panel is only loaded through a guarded require; nothing in production imports src/dev', () => {
    const SRC = nodePath.join(__dirname, '..', 'src');
    const walk = (dir: string): string[] =>
      nodeFs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = nodePath.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });
    const strip = (text: string) =>
      text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    const files = walk(SRC).filter(f => /\.tsx?$/.test(f));
    const production = files.filter(f => !f.includes(nodePath.join('src', 'dev')));
    for (const file of production) {
      const text = strip(nodeFs.readFileSync(file, 'utf8'));
      expect(text).not.toMatch(/from\s+['"][^'"]*\/dev\//);
      // Only the root navigator names the panel, and only through the guarded load checked below.
      if (!file.endsWith('RootNavigator.tsx')) {
        expect(text).not.toMatch(/AuthDebugPanel|AuthDebugPreview/);
      }
    }
    const root = strip(
      nodeFs.readFileSync(nodePath.join(SRC, 'navigation', 'RootNavigator.tsx'), 'utf8'),
    );
    expect(root).toMatch(
      /AuthDebugPanel\s*=\s*__DEV__\s*\n?\s*\?\s*\(require\(['"]\.\.\/dev\/auth\/AuthDebugPanel['"]\)/,
    );
    expect(root).toMatch(/:\s*null;/);
    expect(root).toMatch(/AuthDebugPanel && !signedIn/);
  });
});

describe('opening and closing the panel', () => {
  test('opens from the button with the development-only header, warning and marker', async () => {
    const r = await render();
    await openPanel(r);
    expect(panelOpen(r)).toBe(true);
    const texts = leafTexts(r);
    expect(texts).toContain('DEVELOPMENT ONLY');
    expect(texts).toContain(DEBUG_PANEL_MARKER);
    expect(texts).toContain('Simulated states for testing');
  });

  test.each(['dev-panel-close', 'dev-panel-done', 'dev-panel-scrim'])(
    'closes with %s, without navigating or changing the auth state',
    async control => {
      const r = await toLogin();
      const routesBefore = authStack();
      await openPanel(r);
      await press(r, control);
      expect(panelOpen(r)).toBe(false);
      expect(rootRoutes()).toEqual(['Auth']);
      expect(authStack()).toEqual(routesBefore);
      expect(useAuthStore.getState().signedIn).toBe(false);
      expect(hasTestId(r, 'login-sign-in')).toBe(true);
    },
  );

  test('every control has an accessible name and the choice groups are labelled', async () => {
    const r = await render();
    await openPanel(r);
    for (const id of ['dev-panel-close', 'dev-panel-scrim']) {
      expect(typeof pressableById(r, id).props.accessibilityLabel).toBe('string');
    }
    const texts = leafTexts(r);
    for (const label of [
      'Connection (simulated)',
      'Sign-in result (simulated)',
      'Send verification code',
      'Verify code',
      'Resend code',
      'Reset password',
      'Verify code state',
    ]) {
      expect(texts).toContain(label);
    }
    expect(pressableById(r, 'dev-connection-offline').props.accessibilityRole).toBe('radio');
  });
});

describe('A. connection simulation', () => {
  test('online, offline and unknown change the connection port and the Login screen', async () => {
    const r = await toLogin();
    expect(getConnectivityState()).toBe('unknown'); // nothing chosen: the real state (none registered in Jest)

    await openPanel(r);
    await choose(r, 'dev-connection', 'online');
    expect(getConnectivityState()).toBe('online');
    expect(hasTestId(r, 'login-connection')).toBe(true);

    await choose(r, 'dev-connection', 'offline');
    expect(getConnectivityState()).toBe('offline');
    expect(hasTestId(r, 'login-unlock-offline')).toBe(true);
    expect(hasTestId(r, 'login-connection')).toBe(true);

    await choose(r, 'dev-connection', 'unknown');
    expect(getConnectivityState()).toBe('unknown');
    // (The open panel has its own Online/Offline chips, so look for the badge itself.)
    expect(hasTestId(r, 'login-connection')).toBe(false);
    expect(hasTestId(r, 'login-sign-in')).toBe(true);

    await choose(r, 'dev-connection', 'online');
    expect(getConnectivityState()).toBe('online');
    expect(hasTestId(r, 'login-unlock-offline')).toBe(false);
  });

  test('offline makes Forgot Worker ID unavailable on that screen', async () => {
    const r = await toLogin();
    await press(r, 'login-forgot');
    await openPanel(r);
    await choose(r, 'dev-connection', 'offline');
    expect(hasTestId(r, 'forgot-offline-banner')).toBe(true);
    expect(pressableById(r, 'forgot-send').props.accessibilityState.disabled).toBe(true);
  });

  test('an active simulation is shown on the button and in the panel', async () => {
    const r = await render();
    await openPanel(r);
    expect(hasTestId(r, 'dev-panel-active')).toBe(false);
    await choose(r, 'dev-connection', 'offline');
    expect(hasTestId(r, 'dev-panel-active')).toBe(true);
    expect(leafTexts(r)).toContain('DEV · SIMULATING');
    expect(pressableById(r, 'dev-panel-pill').props.accessibilityLabel).toMatch(/connection offline/);
  });
});

describe('B. sign-in simulation (the real port and store are still used)', () => {
  const signIn = async (r: R) => {
    await type(r, 'login-worker-id', 'W-1');
    await type(r, 'login-password', 'pw');
    await press(r, 'login-sign-in');
  };

  test('failed: stays signed out, with the failure message', async () => {
    const r = await toLogin();
    await openPanel(r);
    await choose(r, 'dev-sign-in', 'failed');
    expect(getDemoSignInOutcome()).toBe('failed');
    await press(r, 'dev-panel-done');
    await signIn(r);
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(leafTexts(r)).toContain(en('auth.login.failedTitle'));
  });

  test('unavailable: stays signed out, with the unavailable message', async () => {
    const r = await toLogin();
    await openPanel(r);
    await choose(r, 'dev-sign-in', 'unavailable');
    await press(r, 'dev-panel-done');
    await signIn(r);
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(leafTexts(r)).toContain(en('auth.login.unavailable'));
    expect(hasTestId(r, 'tab-home')).toBe(false);
  });

  test('success: the store flips through the port, the app replaces the flow, the panel goes away', async () => {
    const r = await toLogin();
    await signIn(r);
    expect(useAuthStore.getState().signedIn).toBe(true);
    expect(hasTestId(r, 'tab-home')).toBe(true);
    expect(hasTestId(r, 'dev-panel-pill')).toBe(false);
  });

  test('selecting an outcome alone never signs anyone in', async () => {
    const r = await toLogin();
    await openPanel(r);
    await choose(r, 'dev-sign-in', 'success');
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(rootRoutes()).toEqual(['Auth']);
  });
});

describe('C. recovery simulation and the five Verify code states', () => {
  const toVerify = async (r: R) => {
    await press(r, 'login-forgot');
    await type(r, 'forgot-worker-id', 'W-1');
    await press(r, 'forgot-send');
  };

  test.each([
    ['notAccepted', 'auth.verify.notAcceptedTitle'],
    ['paused', 'auth.verify.pausedTitle'],
    ['unavailable', 'auth.verify.unavailableTitle'],
  ])('the Verify result "%s" shows its state in the real flow', async (outcome, titleKey) => {
    const r = await toLogin();
    await openPanel(r);
    await choose(r, 'dev-recovery-verify', outcome);
    await press(r, 'dev-panel-done');
    await toVerify(r);
    await type(r, 'verify-code', '123');
    await press(r, 'verify-verify');
    expect(leafTexts(r)).toContain(en(titleKey));
    expect(authStack().slice(-1)).toEqual(['VerifyCode']);
  });

  test('the Resend result "wait" shows the "please wait" state, with no timer', async () => {
    const r = await toLogin();
    await toVerify(r);
    await press(r, 'verify-resend');
    expect(leafTexts(r)).toContain(en('auth.verify.waitTitle'));
    expect(pressableById(r, 'verify-resend').props.accessibilityState.disabled).toBe(true);
  });

  test('the Send result "unavailable" opens Verify in its unavailable state', async () => {
    const r = await toLogin();
    await openPanel(r);
    await choose(r, 'dev-recovery-request', 'unavailable');
    await press(r, 'dev-panel-done');
    await toVerify(r);
    expect(leafTexts(r)).toContain(en('auth.verify.unavailableTitle'));
  });

  test('the Reset result "unavailable" does not reach the success screen', async () => {
    const r = await toLogin();
    await openPanel(r);
    await choose(r, 'dev-recovery-reset', 'unavailable');
    await press(r, 'dev-panel-done');
    await toVerify(r);
    await type(r, 'verify-code', '123');
    await press(r, 'verify-verify');
    await type(r, 'new-password-new', 'Abcdefgh1!xy');
    await type(r, 'new-password-confirm', 'Abcdefgh1!xy');
    await press(r, 'new-password-reset');
    expect(authStack()).not.toContain('ResetSuccess');
  });

  test.each([
    ['default', 'auth.verify.intro'],
    ['notAccepted', 'auth.verify.notAcceptedTitle'],
    ['paused', 'auth.verify.pausedTitle'],
    ['resendWait', 'auth.verify.waitTitle'],
    ['unavailable', 'auth.verify.unavailableTitle'],
  ])('preview of the Verify code state "%s"', async (state, key) => {
    const r = await toLogin();
    const routesBefore = authStack();
    await openPanel(r);
    await choose(r, 'dev-preview-verify-state', state);
    await press(r, 'dev-preview-verify');
    expect(previewOpen(r)).toBe(true);
    expect(panelOpen(r)).toBe(false);
    expect(previewTexts(r)).toContain(en(key));
    expect(previewTexts(r)).toContain(en('auth.verify.demoNotice'));
    // Close returns to the panel; the route and the auth state are untouched.
    await press(r, 'dev-preview-close');
    expect(previewOpen(r)).toBe(false);
    expect(panelOpen(r)).toBe(true);
    expect(authStack()).toEqual(routesBefore);
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('a preview can send nothing: Verify, Resend and Try again do nothing', async () => {
    const r = await toLogin();
    const calls = jest.fn();
    setRecoveryAdapter({
      requestCode: async () => {
        calls();
        return { kind: 'sent' };
      },
      verifyCode: async () => {
        calls();
        return { kind: 'accepted' };
      },
      resendCode: async () => {
        calls();
        return { kind: 'sent' };
      },
      resetPassword: async () => {
        calls();
        return { kind: 'done' };
      },
    });
    await openPanel(r);
    await choose(r, 'dev-preview-verify-state', 'unavailable');
    await press(r, 'dev-preview-verify');
    await ReactTestRenderer.act(async () => {
      inPreview(r)
        .findAll(n => n.props.testID === 'verify-try-again' && typeof n.props.onPress === 'function')
        .pop()!
        .props.onPress({});
    });
    expect(calls).not.toHaveBeenCalled();
  });
});

describe('D. Splash initialization error preview', () => {
  test('shows the error state, "Try again" shows loading again, and Close returns', async () => {
    const r = await toLogin();
    await openPanel(r);
    await press(r, 'dev-preview-splash-error');
    expect(previewHas(r, 'splash-error')).toBe(true);
    expect(previewTexts(r)).toContain(en('auth.splash.errorTitle'));
    expect(previewHas(r, 'splash-loading')).toBe(false);

    await ReactTestRenderer.act(async () => {
      inPreview(r)
        .findAll(n => n.props.testID === 'splash-retry' && typeof n.props.onPress === 'function')
        .pop()!
        .props.onPress({});
    });
    expect(previewHas(r, 'splash-loading')).toBe(true);
    expect(previewHas(r, 'splash-error')).toBe(false);

    await press(r, 'dev-preview-close');
    expect(previewOpen(r)).toBe(false);
    expect(hasTestId(r, 'login-sign-in')).toBe(true);
  });

  test('the preview never moves on by itself (no real initialisation)', async () => {
    const r = await toLogin();
    await openPanel(r);
    await press(r, 'dev-preview-splash-error');
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(10 * SPLASH_DEMO_DELAY_MS);
    });
    expect(previewOpen(r)).toBe(true);
    expect(authStack()).toEqual(['Login']);
  });
});

describe('E. Forgot Worker ID offline preview', () => {
  test('shows the offline state, then restores the previous simulated connection on close', async () => {
    const r = await toLogin();
    await openPanel(r);
    await choose(r, 'dev-connection', 'online');
    await press(r, 'dev-preview-forgot-offline');
    expect(getConnectivityState()).toBe('offline');
    expect(previewHas(r, 'forgot-offline-banner')).toBe(true);
    expect(previewTexts(r)).toContain(en('auth.forgot.offlineTitle'));
    await press(r, 'dev-preview-close');
    expect(getConnectivityState()).toBe('online');
  });

  test('a previous "unknown" is restored too, and nothing is requested', async () => {
    const r = await toLogin();
    await openPanel(r);
    await choose(r, 'dev-connection', 'unknown');
    await press(r, 'dev-preview-forgot-offline');
    expect(getConnectivityState()).toBe('offline');
    await press(r, 'dev-preview-close');
    expect(getConnectivityState()).toBe('unknown');
  });
});

describe('E2. Forgot Worker ID offline preview is inert', () => {
  test('Send is disabled, pressing it requests nothing, and no route changes', async () => {
    const requestCode = jest.fn(async () => ({ kind: 'sent' as const }));
    setRecoveryAdapter({
      requestCode,
      verifyCode: async () => ({ kind: 'accepted' }),
      resendCode: async () => ({ kind: 'wait' }),
      resetPassword: async () => ({ kind: 'done' }),
    });
    const r = await toLogin();
    const before = authStack();
    await openPanel(r);
    await press(r, 'dev-preview-forgot-offline');
    expect(previewHas(r, 'forgot-send')).toBe(true);
    const send = inPreview(r).findAll(
      n => n.props.testID === 'forgot-send' && n.props.accessibilityState !== undefined,
    )[0];
    expect(send.props.accessibilityState.disabled).toBe(true);
    await ReactTestRenderer.act(async () => {
      const pressables = inPreview(r).findAll(
        n => n.props.testID === 'forgot-send' && typeof n.props.onPress === 'function',
      );
      pressables[pressables.length - 1].props.onPress({});
    });
    expect(requestCode).not.toHaveBeenCalled();
    await press(r, 'dev-preview-close');
    expect(authStack()).toEqual(before);
    setRecoveryAdapter(null);
  });
});

describe('F. Reset success demonstration preview', () => {
  test('shows the approved confirmation with the demonstration-only notice and changes nothing', async () => {
    const r = await toLogin();
    await openPanel(r);
    await press(r, 'dev-preview-reset-success');
    const texts = previewTexts(r);
    expect(texts).toContain(en('auth.success.bannerTitle'));
    expect(texts).toContain(en('auth.success.demoNotice'));
    await press(r, 'dev-preview-close');
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(authStack()).toEqual(['Login']);
  });
});

describe('safe state', () => {
  test('"Restore simulation defaults" puts every simulation back through the demo interfaces', async () => {
    const r = await toLogin();
    await openPanel(r);
    await choose(r, 'dev-connection', 'offline');
    await choose(r, 'dev-sign-in', 'failed');
    await choose(r, 'dev-recovery-verify', 'paused');
    await choose(r, 'dev-recovery-resend', 'unavailable');
    await press(r, 'dev-restore-defaults');
    expect(getConnectivityState()).toBe('unknown'); // back to the real state
    expect(getDemoSignInOutcome()).toBe('success');
    expect(getDemoRecoveryOutcomes()).toEqual(DEMO_RECOVERY_DEFAULTS);
    expect(hasTestId(r, 'dev-panel-active')).toBe(false);
    expect(leafTexts(r)).toContain('DEV');
  });

  test('debug state does not leak into the production auth state', async () => {
    const r = await toLogin();
    await openPanel(r);
    await choose(r, 'dev-connection', 'offline');
    await choose(r, 'dev-sign-in', 'failed');
    const state = useAuthStore.getState();
    expect(Object.keys(state).sort()).toEqual(
      [
        'signedIn',
        'rememberMe',
        'rememberedWorkerId',
        'setRememberMe',
        'rememberWorkerId',
        'hydrateRememberedWorkerId',
        'signIn',
        'unlockOffline',
        'signOut',
        'reset',
      ].sort(),
    );
    const dump = JSON.stringify(state);
    expect(dump).not.toMatch(/offline|failed|simulat|dev/i);
  });

  test('the panel holds no credential or code, and has no storage', () => {
    const dir = nodePath.join(__dirname, '..', 'src', 'dev', 'auth');
    for (const file of ['AuthDebugPanel.tsx', 'AuthDebugPreview.tsx']) {
      const text = nodeFs
        .readFileSync(nodePath.join(dir, file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
      expect(text).not.toMatch(
        /keychain|op-sqlite|sqlcipher|AsyncStorage|MMKV|localStorage|services\/(storage|workspace)/i,
      );
      // No state named for a password, code or OTP.
      expect(text).not.toMatch(/\[\s*(password|code|otp|verificationCode)\w*\s*,\s*set/i);
      expect(text).not.toMatch(/setAuthAdapter|useAuthStore|signedIn/);
    }
  });

  test('the production recovery default stays unavailable', async () => {
    setRecoveryAdapter(null);
    await expect(requestRecoveryCode('W-1')).resolves.toEqual({ kind: 'unavailable' });
  });
});
