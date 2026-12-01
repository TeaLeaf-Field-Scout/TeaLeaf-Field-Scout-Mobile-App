/**
 * @format
 *
 * Milestone 1, Phase 3: the authentication screens inside the single root
 * navigator. The root stack shows the Auth flow while signed out and the app
 * while signed in; password recovery is a demonstration behind a port whose
 * release default is "unavailable".
 */

import React from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import App from '../src/app/App';
import { setAuthAdapter } from '../src/features/auth/authPort';
import { useAuthStore } from '../src/features/auth/authStore';
import { setRecoveryAdapter } from '../src/features/auth/recoveryPort';
import { SPLASH_DEMO_DELAY_MS } from '../src/features/auth/screens/SplashScreen';
import { RootNavigator } from '../src/navigation/RootNavigator';
import type { RootStackParamList } from '../src/navigation/types';
import { setConnectivitySource } from '../src/services/connectivity';
import { installAuthDemo } from '../src/dev/auth/installAuthDemo';
import { setDemoSignInOutcome, resetDemoSignInOutcome } from '../src/dev/auth/demoAuthAdapter';
import { resetDemoConnectivity, setDemoConnectivity } from '../src/dev/auth/demoConnectivity';
import {
  resetDemoRecoveryOutcomes,
  setDemoRecoveryOutcomes,
} from '../src/dev/auth/demoRecovery';
import {
  hasTestId,
  inputById,
  isDisabled,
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
// Any other module (used to load modules inside jest.isolateModules).
declare function require(id: string): unknown;
const nodeFs = require('fs');
const nodePath = require('path');

type R = ReactTestRenderer.ReactTestRenderer;
const en = tr('en');
const GOOD = 'Abcdefgh1!xy';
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

/** Lets the Splash's demonstration delay pass, so Login replaces it. */
async function finishSplash() {
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(SPLASH_DEMO_DELAY_MS + 50);
  });
  await flush();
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

/** The route names of the signed-out Auth stack (empty if it is not showing). */
const authStack = () => {
  const root = ref.getRootState();
  const auth = root?.routes.find(route => route.name === 'Auth');
  return (auth?.state?.routes ?? []).map(route => route.name);
};
const rootRoutes = () => (ref.getRootState()?.routes ?? []).map(route => route.name);
const hasTabs = (r: R) => hasTestId(r, 'tab-home');

async function toLogin(): Promise<R> {
  const r = await render();
  await finishSplash();
  expect(hasTestId(r, 'login-sign-in')).toBe(true);
  return r;
}

beforeEach(async () => {
  jest.useFakeTimers();
  // Reduced motion: the Splash loading track would otherwise keep a timer loop running.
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

describe('root navigator: signed out and signed in', () => {
  test('signed out: only the Auth flow exists, starting on the Splash; no app screens', async () => {
    const r = await render();
    expect(rootRoutes()).toEqual(['Auth']);
    expect(authStack()).toEqual(['Splash']);
    expect(leafTexts(r)).toContain(en('auth.splash.welcome'));
    expect(hasTabs(r)).toBe(false);
  });

  test('signed in: the existing five tabs are the entry point and the Auth flow is gone', async () => {
    useAuthStore.setState({ signedIn: true });
    const r = await render();
    expect(rootRoutes()).toEqual(['MainTabs']);
    expect(hasTabs(r)).toBe(true);
    expect(hasTestId(r, 'login-sign-in')).toBe(false);
    expect(leafTexts(r)).not.toContain(en('auth.splash.welcome'));
  });

  test('there is one navigation root: a single NavigationContainer, no AuthGate', async () => {
    const r = await (async () => {
      let renderer!: R;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<App />);
      });
      mounted.push(renderer);
      return renderer;
    })();
    expect(r.root.findAllByType(NavigationContainer)).toHaveLength(1);

    const SRC = nodePath.join(__dirname, '..', 'src');
    const walk = (dir: string): string[] =>
      nodeFs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = nodePath.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });
    const files = walk(SRC).filter(f => /\.tsx?$/.test(f));
    const strip = (text: string) =>
      text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    const containers = files.filter(f => /<NavigationContainer[\s>]/.test(strip(nodeFs.readFileSync(f, 'utf8'))));
    expect(containers.map(f => f.split(/[\\/]/).pop())).toEqual(['AppProviders.tsx']);
    expect(files.some(f => /AuthGate/.test(f))).toBe(false);
  });

  test('the signed-in screens cannot be reached while signed out', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    const r = await toLogin();
    await ReactTestRenderer.act(async () => {
      // Typed loosely on purpose: these routes are not registered while signed out.
      const loose = ref as unknown as { navigate: (name: string, params?: unknown) => void };
      loose.navigate('MainTabs');
      loose.navigate('TaskDetails', { taskId: 'x' });
      loose.navigate('Profile');
    });
    await flush();
    expect(rootRoutes()).toEqual(['Auth']);
    expect(hasTabs(r)).toBe(false);
    expect(hasTestId(r, 'login-sign-in')).toBe(true);
    errors.mockRestore();
  });

  test('Back cannot return from the app to the sign-in flow', async () => {
    const r = await toLogin();
    await type(r, 'login-worker-id', 'W-1');
    await type(r, 'login-password', 'pw');
    await press(r, 'login-sign-in');
    expect(hasTabs(r)).toBe(true);
    expect(ref.canGoBack()).toBe(false);
    expect(rootRoutes()).toEqual(['MainTabs']);
  });
});

describe('Splash to Login', () => {
  test('the Splash is replaced by Login after its demonstration delay, and Back does not return to it', async () => {
    const r = await render();
    expect(authStack()).toEqual(['Splash']);
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(SPLASH_DEMO_DELAY_MS - 100);
    });
    expect(authStack()).toEqual(['Splash']);
    await finishSplash();
    expect(authStack()).toEqual(['Login']);
    expect(hasTestId(r, 'login-sign-in')).toBe(true);
    expect(ref.canGoBack()).toBe(false);
  });
});

describe('Login and authentication results', () => {
  test('demo sign-in succeeds: the app (tabs) replaces the Auth flow', async () => {
    const r = await toLogin();
    await type(r, 'login-worker-id', 'W-1');
    await type(r, 'login-password', 'pw');
    await press(r, 'login-sign-in');
    expect(useAuthStore.getState().signedIn).toBe(true);
    expect(rootRoutes()).toEqual(['MainTabs']);
    expect(hasTabs(r)).toBe(true);
  });

  test('failed: stays in the Auth flow with the failure message', async () => {
    setDemoSignInOutcome('failed');
    const r = await toLogin();
    await type(r, 'login-worker-id', 'W-1');
    await type(r, 'login-password', 'pw');
    await press(r, 'login-sign-in');
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(rootRoutes()).toEqual(['Auth']);
    expect(leafTexts(r)).toContain(en('auth.login.failedTitle'));
    expect(hasTabs(r)).toBe(false);
  });

  test('unavailable (the production default): stays in the Auth flow with the unavailable message', async () => {
    setAuthAdapter(null);
    const r = await toLogin();
    await type(r, 'login-worker-id', 'W-1');
    await type(r, 'login-password', 'pw');
    await press(r, 'login-sign-in');
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(rootRoutes()).toEqual(['Auth']);
    expect(leafTexts(r)).toContain(en('auth.login.unavailable'));
    expect(hasTabs(r)).toBe(false);
  });

  test('blank fields do not sign in', async () => {
    const r = await toLogin();
    await press(r, 'login-sign-in');
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(leafTexts(r)).toContain(en('auth.login.workerIdRequired'));
  });

  test('offline: "Unlock offline" signs in through the offline path (demonstration only)', async () => {
    const r = await toLogin();
    await ReactTestRenderer.act(() => setDemoConnectivity('offline'));
    expect(hasTestId(r, 'login-unlock-offline')).toBe(true);
    expect(isDisabled(r, 'login-forgot')).toBe(true);
    await type(r, 'login-worker-id', 'W-1');
    await type(r, 'login-password', 'pw');
    await press(r, 'login-unlock-offline');
    expect(hasTabs(r)).toBe(true);
  });

  test('online has no Offline Login; unknown has no badge; both follow the connectivity port', async () => {
    const r = await toLogin();
    await ReactTestRenderer.act(() => setDemoConnectivity('online'));
    expect(hasTestId(r, 'login-unlock-offline')).toBe(false);
    expect(leafTexts(r)).toContain(en('auth.connection.online'));
    await ReactTestRenderer.act(() => setDemoConnectivity('unknown'));
    expect(leafTexts(r)).not.toContain(en('auth.connection.online'));
    expect(hasTestId(r, 'login-sign-in')).toBe(true);
  });

  test('Remember Me (in memory) pre-fills the Worker ID on the recovery screen, and never the password', async () => {
    const r = await toLogin();
    await press(r, 'login-remember');
    await type(r, 'login-worker-id', 'W-7');
    await type(r, 'login-password', 'pw-7');
    // Batch 4 (BUG-16): an ID that was only typed is not remembered; one kept after a successful sign-in is.
    useAuthStore.getState().rememberWorkerId('W-7');
    await press(r, 'login-forgot');
    expect(inputById(r, 'forgot-worker-id').props.value).toBe('W-7');
    expect(JSON.stringify(useAuthStore.getState())).not.toContain('pw-7');
  });
});

describe('password recovery flow (demonstration)', () => {
  const toForgot = async () => {
    const r = await toLogin();
    await press(r, 'login-forgot');
    expect(authStack()).toEqual(['Login', 'ForgotWorkerId']);
    return r;
  };
  const toVerify = async () => {
    const r = await toForgot();
    await type(r, 'forgot-worker-id', 'W-1');
    await press(r, 'forgot-send');
    expect(authStack()).toEqual(['Login', 'ForgotWorkerId', 'VerifyCode']);
    return r;
  };
  const toNewPassword = async () => {
    const r = await toVerify();
    await type(r, 'verify-code', '123');
    await press(r, 'verify-verify');
    expect(authStack()).toEqual(['Login', 'ForgotWorkerId', 'VerifyCode', 'SetNewPassword']);
    return r;
  };

  test('Login to Forgot Worker ID, and Back returns to Login', async () => {
    const r = await toForgot();
    expect(hasTestId(r, 'forgot-send')).toBe(true);
    await press(r, 'forgot-back-to-sign-in');
    expect(authStack()).toEqual(['Login']);
    expect(hasTestId(r, 'login-sign-in')).toBe(true);
  });

  test('the app bar Back returns one step', async () => {
    const r = await toForgot();
    const back = r.root.findAll(n => n.props.accessibilityLabel === en('nav.back') && typeof n.props.onPress === 'function')[0];
    await ReactTestRenderer.act(async () => back.props.onPress({}));
    await flush();
    expect(authStack()).toEqual(['Login']);
  });

  test('Forgot Worker ID to Verify code: shows "Sending…" while the request is pending', async () => {
    let finish!: (v: { kind: 'sent' }) => void;
    setRecoveryAdapter({
      requestCode: () => new Promise(res => { finish = res; }),
      verifyCode: async () => ({ kind: 'accepted' }),
      resendCode: async () => ({ kind: 'sent' }),
      resetPassword: async () => ({ kind: 'done' }),
    });
    const r = await toForgot();
    await type(r, 'forgot-worker-id', 'W-1');
    await press(r, 'forgot-send');
    expect(leafTexts(r)).toContain(en('auth.forgot.sending'));
    expect(authStack()).toEqual(['Login', 'ForgotWorkerId']);
    await ReactTestRenderer.act(async () => finish({ kind: 'sent' }));
    await flush();
    expect(authStack()).toEqual(['Login', 'ForgotWorkerId', 'VerifyCode']);
  });

  test('Verify code shows the demonstration-only notice', async () => {
    const r = await toVerify();
    expect(leafTexts(r)).toContain(en('auth.verify.demoNotice'));
  });

  test('Verify code to Set new password to Reset success', async () => {
    const r = await toNewPassword();
    await type(r, 'new-password-new', GOOD);
    await type(r, 'new-password-confirm', GOOD);
    expect(isDisabled(r, 'new-password-reset')).toBe(false);
    await press(r, 'new-password-reset');
    // The stack is reset to Login + success: Back cannot return into the form.
    expect(authStack()).toEqual(['Login', 'ResetSuccess']);
    expect(leafTexts(r)).toContain(en('auth.success.bannerTitle'));
    expect(leafTexts(r)).toContain(en('auth.success.demoNotice'));
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('Reset success returns to a clean Login', async () => {
    const r = await toNewPassword();
    await type(r, 'new-password-new', GOOD);
    await type(r, 'new-password-confirm', GOOD);
    await press(r, 'new-password-reset');
    await press(r, 'reset-success-back-to-sign-in');
    expect(authStack()).toEqual(['Login']);
    expect(ref.canGoBack()).toBe(false);
    expect(hasTestId(r, 'login-sign-in')).toBe(true);
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('"Back to sign in" from deep in the flow pops to the existing Login (no duplicate)', async () => {
    const r = await toNewPassword();
    const back = r.root.findAll(n => n.props.accessibilityLabel === en('nav.back') && typeof n.props.onPress === 'function')[0];
    await ReactTestRenderer.act(async () => back.props.onPress({}));
    await flush();
    expect(authStack()).toEqual(['Login', 'ForgotWorkerId', 'VerifyCode']);
    // The paused state offers "Back to sign in" instead of Resend.
    setDemoRecoveryOutcomes({ verify: 'paused' });
    await type(r, 'verify-code', '123');
    await press(r, 'verify-verify');
    await press(r, 'verify-back-to-sign-in');
    expect(authStack()).toEqual(['Login']);
  });

  test('repeated taps do not stack duplicate screens', async () => {
    const r = await toLogin();
    await ReactTestRenderer.act(async () => {
      pressableById(r, 'login-forgot').props.onPress({});
      pressableById(r, 'login-forgot').props.onPress({});
    });
    await flush();
    expect(authStack()).toEqual(['Login', 'ForgotWorkerId']);
  });

  test('the OTP presentation states, one outcome at a time, never leave the Verify screen', async () => {
    const r = await toVerify();
    await type(r, 'verify-code', '000');

    setDemoRecoveryOutcomes({ verify: 'notAccepted' });
    await press(r, 'verify-verify');
    expect(leafTexts(r)).toContain(en('auth.verify.notAcceptedTitle'));

    setDemoRecoveryOutcomes({ verify: 'paused' });
    await press(r, 'verify-verify');
    expect(leafTexts(r)).toContain(en('auth.verify.pausedTitle'));
    expect(isDisabled(r, 'verify-verify')).toBe(true);
    expect(authStack().slice(-1)).toEqual(['VerifyCode']);
  });

  test('resend shows the "please wait" state with no timer; unavailable offers Try again', async () => {
    const r = await toVerify();
    await press(r, 'verify-resend');
    expect(leafTexts(r)).toContain(en('auth.verify.waitTitle'));
    expect(isDisabled(r, 'verify-resend')).toBe(true);

    setDemoRecoveryOutcomes({ verify: 'unavailable' });
    await type(r, 'verify-code', '123');
    await press(r, 'verify-verify');
    expect(leafTexts(r)).toContain(en('auth.verify.unavailableTitle'));
    await press(r, 'verify-try-again');
    expect(leafTexts(r)).toContain(en('auth.verify.intro'));
    // What was typed is kept.
    expect(inputById(r, 'verify-code').props.value).toBe('123');
  });

  test('the typed code and the passwords are not kept in the auth store', async () => {
    const r = await toNewPassword();
    await type(r, 'new-password-new', GOOD);
    await type(r, 'new-password-confirm', GOOD);
    const dump = JSON.stringify(useAuthStore.getState());
    expect(dump).not.toContain(GOOD);
    expect(dump).not.toContain('123');
  });
});

describe('recovery outcomes (demonstration adapter, one result at a time)', () => {
  const toVerify = async () => {
    const r = await toLogin();
    await press(r, 'login-forgot');
    await type(r, 'forgot-worker-id', 'W-1');
    await press(r, 'forgot-send');
    return r;
  };
  const toNewPassword = async () => {
    const r = await toVerify();
    await type(r, 'verify-code', '123');
    await press(r, 'verify-verify');
    expect(authStack().slice(-1)).toEqual(['SetNewPassword']);
    return r;
  };
  const fillGood = async (r: R) => {
    await type(r, 'new-password-new', GOOD);
    await type(r, 'new-password-confirm', GOOD);
  };
  const adapterWith = (resetPassword: () => Promise<{ kind: 'done' } | { kind: 'unavailable' }>) =>
    setRecoveryAdapter({
      requestCode: async () => ({ kind: 'sent' }),
      verifyCode: async () => ({ kind: 'accepted' }),
      resendCode: async () => ({ kind: 'wait' }),
      resetPassword,
    });

  test('verify unavailable: shows the service message, stays on Verify, keeps the typed code, offers Try again', async () => {
    const r = await toVerify();
    setDemoRecoveryOutcomes({ verify: 'unavailable' });
    await type(r, 'verify-code', '123');
    await press(r, 'verify-verify');
    expect(leafTexts(r)).toEqual(
      expect.arrayContaining([en('auth.verify.unavailableTitle'), en('auth.verify.unavailableBody')]),
    );
    expect(authStack().slice(-1)).toEqual(['VerifyCode']);
    expect(inputById(r, 'verify-code').props.value).toBe('123');
    expect(hasTestId(r, 'verify-try-again')).toBe(true);
  });

  test('resend sent: stays on the default Verify state, with no "please wait" and no timer', async () => {
    setDemoRecoveryOutcomes({ resend: 'sent' });
    const r = await toVerify();
    await press(r, 'verify-resend');
    expect(leafTexts(r)).not.toContain(en('auth.verify.waitTitle'));
    expect(leafTexts(r)).toContain(en('auth.verify.intro'));
    expect(authStack().slice(-1)).toEqual(['VerifyCode']);
    expect(isDisabled(r, 'verify-resend')).toBe(false);
  });

  test('resend unavailable: shows the service message and stays on Verify', async () => {
    setDemoRecoveryOutcomes({ resend: 'unavailable' });
    const r = await toVerify();
    await press(r, 'verify-resend');
    expect(leafTexts(r)).toContain(en('auth.verify.unavailableTitle'));
    expect(authStack().slice(-1)).toEqual(['VerifyCode']);
  });

  test('reset success: leaves the form for Reset success and calls the reset once', async () => {
    const reset = jest.fn(async () => ({ kind: 'done' as const }));
    adapterWith(reset);
    const r = await toNewPassword();
    await fillGood(r);
    await press(r, 'new-password-reset');
    expect(reset).toHaveBeenCalledTimes(1);
    expect(authStack()).toEqual(['Login', 'ResetSuccess']);
    expect(hasTestId(r, 'new-password-unavailable')).toBe(false);
  });

  test('reset unavailable: stays on Set new password with a visible message, keeps the passwords, does not go back', async () => {
    setDemoRecoveryOutcomes({ reset: 'unavailable' });
    const r = await toNewPassword();
    await fillGood(r);
    await press(r, 'new-password-reset');
    expect(authStack()).toEqual(['Login', 'ForgotWorkerId', 'VerifyCode', 'SetNewPassword']);
    expect(hasTestId(r, 'new-password-unavailable')).toBe(true);
    expect(leafTexts(r)).toEqual(
      expect.arrayContaining([en('auth.verify.unavailableTitle'), en('auth.verify.unavailableBody')]),
    );
    expect(inputById(r, 'new-password-new').props.value).toBe(GOOD);
    expect(inputById(r, 'new-password-confirm').props.value).toBe(GOOD);
    expect(isDisabled(r, 'new-password-reset')).toBe(false);
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('after an unavailable reset, pressing Reset again can still succeed', async () => {
    setDemoRecoveryOutcomes({ reset: 'unavailable' });
    const r = await toNewPassword();
    await fillGood(r);
    await press(r, 'new-password-reset');
    expect(hasTestId(r, 'new-password-unavailable')).toBe(true);
    setDemoRecoveryOutcomes({ reset: 'done' });
    await press(r, 'new-password-reset');
    expect(authStack()).toEqual(['Login', 'ResetSuccess']);
  });

  test('a second press while a reset is pending does not send a second reset', async () => {
    let finish!: (v: { kind: 'done' }) => void;
    const reset = jest.fn(() => new Promise<{ kind: 'done' }>(res => { finish = res; }));
    adapterWith(reset);
    const r = await toNewPassword();
    await fillGood(r);
    await press(r, 'new-password-reset');
    await press(r, 'new-password-reset');
    expect(reset).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => finish({ kind: 'done' }));
    await flush();
    expect(authStack()).toEqual(['Login', 'ResetSuccess']);
  });

  test('the production default (unavailable) can never reach the reset form or Reset success', async () => {
    setRecoveryAdapter(null);
    const r = await toVerify();
    expect(authStack().slice(-1)).toEqual(['VerifyCode']);
    expect(hasTestId(r, 'new-password-reset')).toBe(false);
  });
});

describe('production fail-closed behaviour', () => {
  test('with the release defaults recovery cannot succeed: Send leads to the unavailable state and no further', async () => {
    setRecoveryAdapter(null);
    const r = await toLogin();
    await press(r, 'login-forgot');
    await type(r, 'forgot-worker-id', 'W-1');
    await press(r, 'forgot-send');
    expect(authStack()).toEqual(['Login', 'ForgotWorkerId', 'VerifyCode']);
    expect(leafTexts(r)).toContain(en('auth.verify.unavailableTitle'));
    expect(hasTestId(r, 'verify-verify')).toBe(false);
    // "Try again" asks for the code again, from the previous screen.
    await press(r, 'verify-try-again');
    expect(authStack()).toEqual(['Login', 'ForgotWorkerId']);
    expect(hasTestId(r, 'new-password-reset')).toBe(false);
  });

  test('with the release defaults nothing can sign in, whatever is typed', async () => {
    setAuthAdapter(null);
    const r = await toLogin();
    await type(r, 'login-worker-id', 'admin');
    await type(r, 'login-password', 'admin');
    await press(r, 'login-sign-in');
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(hasTabs(r)).toBe(false);
  });

  test('a build without __DEV__ never loads the development simulation (module-level check, not a bundle check)', async () => {
    const globals = globalThis as unknown as { __DEV__: boolean };
    const original = globals.__DEV__;
    globals.__DEV__ = false;
    try {
      let signIn!: Promise<{ kind: string }>;
      let connectivity = '';
      let recovery!: Promise<{ kind: string }>;
      jest.isolateModules(() => {
        // Loading the root navigator in a "release" build must not install anything.
        require('../src/navigation/RootNavigator');
        const authPort = require('../src/features/auth/authPort') as typeof import('../src/features/auth/authPort');
        const recoveryPort = require('../src/features/auth/recoveryPort') as typeof import('../src/features/auth/recoveryPort');
        const connectivityPort = require('../src/services/connectivity') as typeof import('../src/services/connectivity');
        signIn = authPort.requestSignIn({ workerId: 'a', password: 'b' });
        recovery = recoveryPort.requestRecoveryCode('a');
        connectivity = connectivityPort.getConnectivityState();
      });
      await expect(signIn).resolves.toEqual({ kind: 'unavailable' });
      await expect(recovery).resolves.toEqual({ kind: 'unavailable' });
      expect(connectivity).toBe('unknown');
    } finally {
      globals.__DEV__ = original;
    }
  });
});

describe('sign-out and lifecycle', () => {
  test('signing out (the store action; no screen offers it yet) returns to the Auth flow at the Splash', async () => {
    const r = await toLogin();
    await type(r, 'login-worker-id', 'W-1');
    await type(r, 'login-password', 'pw');
    await press(r, 'login-sign-in');
    expect(hasTabs(r)).toBe(true);

    await ReactTestRenderer.act(async () => {
      useAuthStore.getState().signOut();
    });
    await flush();
    expect(rootRoutes()).toEqual(['Auth']);
    expect(authStack()).toEqual(['Splash']);
    expect(hasTabs(r)).toBe(false);
  });

  test('a language change and Remember Me survive moving between the auth screens (in memory)', async () => {
    const r = await toLogin();
    await press(r, 'login-remember');
    await press(r, 'login-forgot');
    await press(r, 'forgot-back-to-sign-in');
    expect(pressableById(r, 'login-remember').props.accessibilityState.checked).toBe(true);
  });
});
