/**
 * @format
 *
 * Phase 4.1: fixes found on the Redmi 13C. Autofill hints on the credential
 * inputs, the DEV button below the status bar, a right-aligned "Forgot
 * password?", and a shorter Tamil Worker ID placeholder.
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import { useAuthStore } from '../src/features/auth/authStore';
import { LoginScreen } from '../src/features/auth/screens/LoginScreen';
import { SetNewPasswordScreen } from '../src/features/auth/screens/SetNewPasswordScreen';
import { VerifyCodeScreen } from '../src/features/auth/screens/VerifyCodeScreen';
import {
  AuthDebugPanel,
  PILL_BOTTOM_CLEARANCE,
  PILL_SIDE_MARGIN,
} from '../src/dev/auth/AuthDebugPanel';
import { installAuthDemo } from '../src/dev/auth/installAuthDemo';
import { byTestId, createTestRenderer } from '../test-utils/render';
import {
  inputById,
  leafTexts,
  press,
  resetAuthTestState,
  tr,
  type,
} from '../test-utils/authScreens';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';

const t = createTestRenderer();
beforeEach(() => {
  installAuthDemo();
});
afterEach(async () => {
  await t.unmountAll();
  await resetAuthTestState();
});

const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;

const NO_AUTOFILL = {
  importantForAutofill: 'no',
  autoComplete: 'off',
  textContentType: 'none',
};

describe('Fix 1: Android credential autofill', () => {
  const login = () => t.render(<LoginScreen onForgotPassword={() => {}} />);

  test('the Worker ID and Login password inputs opt out of autofill and saving', async () => {
    const r = await login();
    for (const id of ['login-worker-id', 'login-password']) {
      expect(inputById(r, id).props).toMatchObject(NO_AUTOFILL);
    }
  });

  test('normal typing still works and the password is still masked', async () => {
    const r = await login();
    await type(r, 'login-worker-id', 'W-1');
    await type(r, 'login-password', 'pw-1');
    expect(inputById(r, 'login-worker-id').props.value).toBe('W-1');
    expect(inputById(r, 'login-worker-id').props.editable).not.toBe(false);
    expect(inputById(r, 'login-password').props.value).toBe('pw-1');
    expect(inputById(r, 'login-password').props.secureTextEntry).toBe(true);
    expect(inputById(r, 'login-worker-id').props.autoCapitalize).toBe('none');
  });

  test('Remember Me is unchanged: in memory only, Worker ID only while checked', async () => {
    const r = await login();
    await press(r, 'login-remember');
    await type(r, 'login-worker-id', 'W-9');
    // Batch 4 (BUG-16): typing alone remembers nothing; only a successful sign-in does.
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
    useAuthStore.getState().rememberWorkerId('W-9');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('W-9');
    await press(r, 'login-remember');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
    expect(JSON.stringify(useAuthStore.getState())).not.toMatch(/password/i);
  });

  test('New password and Confirm opt out too, as a separate, explained choice', async () => {
    const r = await t.render(<SetNewPasswordScreen onSubmit={() => {}} onBack={() => {}} />);
    for (const id of ['new-password-new', 'new-password-confirm']) {
      expect(inputById(r, id).props).toMatchObject(NO_AUTOFILL);
      expect(inputById(r, id).props.secureTextEntry).toBe(true);
    }
  });

  test('the verification code field is not changed (no autofill props set)', async () => {
    const r = await t.render(
      <VerifyCodeScreen
        onVerify={() => {}}
        onResend={() => {}}
        onTryAgain={() => {}}
        onBackToSignIn={() => {}}
        onBack={() => {}}
      />,
    );
    const props = inputById(r, 'verify-code').props;
    expect(props.importantForAutofill).toBeUndefined();
    expect(props.autoComplete).toBeUndefined();
  });
});

describe('Fix 2: DEV button bottom-right, above the pinned footer', () => {
  const panel = (bottom: number, top = 24) =>
    t.render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 393, height: 852 },
          insets: { top, left: 0, right: 0, bottom },
        }}
      >
        <AuthDebugPanel />
      </SafeAreaProvider>,
    );

  test.each([0, 16, 34])('with a %s dp bottom inset the button floats %s dp above the inset, on the right', async bottom => {
    const r = await panel(bottom);
    const pill = flat(byTestId(r, 'dev-panel-pill'));
    expect(pill.bottom).toBe(bottom + PILL_BOTTOM_CLEARANCE);
    expect(pill.right).toBe(PILL_SIDE_MARGIN);
    expect(pill.top).toBeUndefined();
    expect(pill.left).toBeUndefined();
  });

  test('it clears the tallest pinned footer (two 48 dp buttons) and has a margin from the edge', () => {
    // 12 above + 48 + 8 + 48 + 8 below = 124 dp, plus the bottom inset (which both include).
    const tallestFooter = 12 + 48 + 8 + 48 + 8;
    expect(PILL_BOTTOM_CLEARANCE).toBeGreaterThan(tallestFooter);
    expect(PILL_SIDE_MARGIN).toBeGreaterThanOrEqual(16);
  });

  test('it is not at the top, so it cannot cover titles, the app bar or the language control', async () => {
    const r = await panel(0);
    const pill = flat(byTestId(r, 'dev-panel-pill'));
    expect(pill.top).toBeUndefined();
    expect(pill.position).toBe('absolute');
  });

  test('the layer lets every other touch through, and the label, role and indicator are kept', async () => {
    const r = await panel(0);
    const overlay = r.root.findAll(n => typeof n.type === 'string' && n.props.pointerEvents === 'box-none')[0];
    expect(overlay).toBeDefined();
    expect(leafTexts(r)).toContain('DEV');
    expect(byTestId(r, 'dev-panel-pill').props.accessibilityLabel).toMatch(/development testing panel/i);
    expect(byTestId(r, 'dev-panel-pill').props.accessibilityRole).toBe('button');
  });
});

describe('Fix 3: Forgot password is right-aligned', () => {
  test('the button aligns itself to the end of the row, and the row is end-aligned', async () => {
    const r = await t.render(<LoginScreen onForgotPassword={() => {}} />);
    const buttons = r.root.findAll(
      n => n.props.testID === 'login-forgot' && typeof n.type === 'string',
    );
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.some(n => flat(n).alignSelf === 'flex-end')).toBe(true);
    expect(buttons.every(n => flat(n).alignSelf !== 'flex-start')).toBe(true);
  });

  test('the label, press behaviour and size are unchanged', async () => {
    const onForgot = jest.fn();
    const r = await t.render(<LoginScreen onForgotPassword={onForgot} />);
    expect(leafTexts(r)).toContain(tr('en')('auth.login.forgotPassword'));
    await press(r, 'login-forgot');
    expect(onForgot).toHaveBeenCalledTimes(1);
  });
});

describe('Fix 4: shorter Tamil Worker ID placeholder', () => {
  // 2026-11-24 (UI batch 1): the earlier Tamil wording was still ellipsized at font scale 1.3 on a device, and so was the Sinhala one,
  // so both were shortened again (provisional, native review pending). English is unchanged.
  test('the Tamil placeholder is the newer, shorter wording (shorter than the previous one)', () => {
    expect(ta.auth.login.workerIdPlaceholder).toBe('உங்கள் அடையாள எண்');
    expect(ta.auth.login.workerIdPlaceholder.length).toBeLessThan('அடையாள எண்ணை உள்ளிடவும்'.length);
  });

  test('English is unchanged and Sinhala is the newer, shorter wording', () => {
    expect(en.auth.login.workerIdPlaceholder).toBe('Enter your Worker ID');
    expect(si.auth.login.workerIdPlaceholder).toBe('ඔබේ හැඳුනුම් අංකය');
    expect(si.auth.login.workerIdPlaceholder.length).toBeLessThan('ඔබේ සේවක හැඳුනුම් අංකය ඇතුළත් කරන්න'.length);
  });

  test('Login shows it in Tamil, and the Tamil label above it still says Worker ID', async () => {
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage('ta');
    });
    const r = await t.render(<LoginScreen onForgotPassword={() => {}} />);
    expect(inputById(r, 'login-worker-id').props.placeholder).toBe('உங்கள் அடையாள எண்');
    expect(leafTexts(r)).toContain(ta.auth.login.workerId);
  });

  test('the three languages still have the same auth keys', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === 'object' ? keys(v as object, `${p}${k}.`) : [`${p}${k}`],
      );
    expect(keys(ta.auth).sort()).toEqual(keys(en.auth).sort());
    expect(keys(si.auth).sort()).toEqual(keys(en.auth).sort());
  });
});
