/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../src/i18n';
import { ForgotWorkerIdScreen } from '../src/features/auth/screens/ForgotWorkerIdScreen';
import { VerifyCodeScreen } from '../src/features/auth/screens/VerifyCodeScreen';
import type { VerifyCodeState } from '../src/features/auth/screens/VerifyCodeScreen';
import { byTestId, createTestRenderer } from '../test-utils/render';
import {
  hasTestId,
  inputById,
  isBusy,
  isDisabled,
  leafTexts,
  press,
  pressableById,
  svgCount,
  resetAuthTestState,
  tr,
  type,
  useSimulatedConnectivity,
} from '../test-utils/authScreens';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
const nodeFs = require('fs');
const nodePath = require('path');

const t = createTestRenderer();
const en = tr('en');
afterEach(async () => {
  await t.unmountAll();
  await resetAuthTestState();
});

const forgot = (props: Partial<React.ComponentProps<typeof ForgotWorkerIdScreen>> = {}) =>
  t.render(
    <ForgotWorkerIdScreen
      onSend={() => {}}
      onBackToSignIn={() => {}}
      onBack={() => {}}
      {...props}
    />,
  );

describe('Forgot password: Worker ID', () => {
  test('default state: title, intro, required Worker ID, Send and Back to sign in', async () => {
    const r = await forgot();
    const texts = leafTexts(r);
    for (const key of ['auth.forgot.title', 'auth.forgot.intro', 'auth.login.workerId', 'auth.forgot.send', 'auth.forgot.backToSignIn']) {
      expect(texts).toContain(en(key));
    }
    expect(isDisabled(r, 'forgot-send')).toBe(false);
    expect(hasTestId(r, 'forgot-offline-banner')).toBe(false);
    // The required mark is spoken, not only drawn.
    expect(r.root.findAll(n => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.includes(en('auth.common.required'))).length).toBeGreaterThan(0);
  });

  test('a blank Worker ID shows the message and sends nothing', async () => {
    const onSend = jest.fn();
    const r = await forgot({ onSend });
    await press(r, 'forgot-send');
    expect(leafTexts(r)).toContain(en('auth.login.workerIdRequired'));
    expect(onSend).not.toHaveBeenCalled();
  });

  test('passes the trimmed Worker ID on, and the text never depends on the ID', async () => {
    const onSend = jest.fn();
    const r = await forgot({ onSend });
    await type(r, 'forgot-worker-id', '  W-5 ');
    await press(r, 'forgot-send');
    expect(onSend).toHaveBeenCalledWith('W-5');
    expect(leafTexts(r)).toContain(en('auth.forgot.intro'));
  });

  test('can be pre-filled', async () => {
    const r = await forgot({ initialWorkerId: 'W-2' });
    expect(inputById(r, 'forgot-worker-id').props.value).toBe('W-2');
  });

  test('the back button and "Back to sign in" call their handlers', async () => {
    const onBack = jest.fn();
    const onBackToSignIn = jest.fn();
    const r = await forgot({ onBack, onBackToSignIn });
    await press(r, 'forgot-back-to-sign-in');
    expect(onBackToSignIn).toHaveBeenCalledTimes(1);
    const back = r.root.findAll(n => n.props.accessibilityLabel === en('nav.back') && typeof n.props.onPress === 'function')[0];
    ReactTestRenderer.act(() => back.props.onPress({}));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('offline: banner, disabled field, disabled and inert Send', async () => {
    useSimulatedConnectivity()('offline');
    const onSend = jest.fn();
    const r = await forgot({ onSend, initialWorkerId: 'W-1' });
    const texts = leafTexts(r);
    expect(texts).toContain(en('auth.forgot.offlineTitle'));
    expect(texts).toContain(en('auth.forgot.offlineBody'));
    expect(texts).not.toContain(en('auth.forgot.intro'));
    expect(isDisabled(r, 'forgot-send')).toBe(true);
    expect(inputById(r, 'forgot-worker-id').props.editable).toBe(false);
    ReactTestRenderer.act(() => pressableById(r, 'forgot-send').props.onPress({}));
    expect(onSend).not.toHaveBeenCalled();
    // Going back to sign in is still possible.
    expect(isDisabled(r, 'forgot-back-to-sign-in')).toBe(false);
  });

  test('going offline during the flow shows the offline state', async () => {
    const setConnectivity = useSimulatedConnectivity();
    const r = await forgot();
    expect(hasTestId(r, 'forgot-offline-banner')).toBe(false);
    await ReactTestRenderer.act(() => setConnectivity('offline'));
    expect(hasTestId(r, 'forgot-offline-banner')).toBe(true);
    expect(isDisabled(r, 'forgot-send')).toBe(true);
    await ReactTestRenderer.act(() => setConnectivity('online'));
    expect(isDisabled(r, 'forgot-send')).toBe(false);
  });

  test('sending: neutral message, read-only field, busy "Sending…" button, no other actions', async () => {
    const r = await forgot({ status: 'sending', initialWorkerId: 'W-1' });
    expect(leafTexts(r)).toContain(en('auth.forgot.sendingIntro'));
    expect(isBusy(r, 'forgot-send')).toBe(true);
    expect(leafTexts(r)).toContain(en('auth.forgot.sending'));
    expect(hasTestId(r, 'forgot-back-to-sign-in')).toBe(false);
    expect(r.root.findAll(n => (n.type as unknown) === 'TextInput').length).toBe(0);
    expect(leafTexts(r)).toContain('W-1');
  });

  test('a second press while sending does nothing', async () => {
    const onSend = jest.fn();
    const r = await forgot({ status: 'sending', initialWorkerId: 'W-1', onSend });
    ReactTestRenderer.act(() => pressableById(r, 'forgot-send').props.onPress({}));
    expect(onSend).not.toHaveBeenCalled();
  });
});

const verify = (props: Partial<React.ComponentProps<typeof VerifyCodeScreen>> = {}) =>
  t.render(
    <VerifyCodeScreen
      onVerify={() => {}}
      onResend={() => {}}
      onTryAgain={() => {}}
      onBackToSignIn={() => {}}
      onBack={() => {}}
      {...props}
    />,
  );

describe('Verify code: presentation states', () => {
  test('default: intro, empty code field, Verify and Resend both enabled, demo notice', async () => {
    const r = await verify();
    const texts = leafTexts(r);
    expect(texts).toContain(en('auth.verify.title'));
    expect(texts).toContain(en('auth.verify.intro'));
    expect(hasTestId(r, 'verify-banner')).toBe(false);
    expect(isDisabled(r, 'verify-verify')).toBe(false);
    expect(isDisabled(r, 'verify-resend')).toBe(false);
    expect(inputById(r, 'verify-code').props.placeholder).toBe(en('auth.verify.codePlaceholder'));
    expect(texts).toContain(en('auth.verify.demoNotice'));
  });

  test('code not accepted: error banner and a field error', async () => {
    const r = await verify({ state: 'notAccepted' });
    const texts = leafTexts(r);
    expect(texts).toContain(en('auth.verify.notAcceptedTitle'));
    expect(texts).toContain(en('auth.verify.notAcceptedBody'));
    expect(texts).toContain(en('auth.verify.notAcceptedField'));
    expect(texts).not.toContain(en('auth.verify.intro'));
    expect(isDisabled(r, 'verify-verify')).toBe(false);
  });

  test('paused: warning banner, disabled field and Verify, Back to sign in instead of Resend', async () => {
    const r = await verify({ state: 'paused' });
    const texts = leafTexts(r);
    expect(texts).toContain(en('auth.verify.pausedTitle'));
    expect(texts).toContain(en('auth.verify.pausedBody'));
    expect(texts).toContain(en('auth.verify.pausedField'));
    expect(isDisabled(r, 'verify-verify')).toBe(true);
    expect(inputById(r, 'verify-code').props.editable).toBe(false);
    expect(hasTestId(r, 'verify-resend')).toBe(false);
    expect(hasTestId(r, 'verify-back-to-sign-in')).toBe(true);
  });

  test('resend wait: info banner, Resend disabled, Verify enabled', async () => {
    const r = await verify({ state: 'resendWait' });
    const texts = leafTexts(r);
    expect(texts).toContain(en('auth.verify.waitTitle'));
    expect(texts).toContain(en('auth.verify.waitBody'));
    expect(isDisabled(r, 'verify-resend')).toBe(true);
    expect(isDisabled(r, 'verify-verify')).toBe(false);
  });

  test('service unavailable: banner, Try again and Back to sign in, no Verify', async () => {
    const onTryAgain = jest.fn();
    const onBackToSignIn = jest.fn();
    const r = await verify({ state: 'unavailable', onTryAgain, onBackToSignIn });
    const texts = leafTexts(r);
    expect(texts).toContain(en('auth.verify.unavailableTitle'));
    expect(texts).toContain(en('auth.verify.unavailableBody'));
    expect(hasTestId(r, 'verify-verify')).toBe(false);
    await press(r, 'verify-try-again');
    await press(r, 'verify-back-to-sign-in');
    expect(onTryAgain).toHaveBeenCalledTimes(1);
    expect(onBackToSignIn).toHaveBeenCalledTimes(1);
  });

  test.each<[VerifyCodeState, string]>([
    ['notAccepted', 'error'],
    ['paused', 'warning'],
    ['resendWait', 'info'],
    ['unavailable', 'error'],
  ])('%s uses a banner with an icon and text (not colour alone)', async (state, _tone) => {
    const r = await verify({ state });
    const banner = byTestId(r, 'verify-banner');
    expect(banner).toBeDefined();
    expect(svgCount(banner)).toBeGreaterThan(0);
  });
});

describe('Verify code: interaction', () => {
  test('a blank code shows a message and does not call onVerify', async () => {
    const onVerify = jest.fn();
    const r = await verify({ onVerify });
    await press(r, 'verify-verify');
    expect(leafTexts(r)).toContain(en('auth.verify.codeRequired'));
    expect(onVerify).not.toHaveBeenCalled();
  });

  test('passes the trimmed code on; nothing is checked here', async () => {
    const onVerify = jest.fn();
    const r = await verify({ onVerify });
    await type(r, 'verify-code', ' 123 ');
    await press(r, 'verify-verify');
    expect(onVerify).toHaveBeenCalledWith('123');
  });

  test('imposes no length or format limit on the code (none is approved)', async () => {
    const r = await verify();
    const input = inputById(r, 'verify-code');
    expect(input.props.maxLength).toBeUndefined();
    expect(input.props.inputMode).toBeUndefined();
  });

  test('keeps what was typed when the state changes', async () => {
    const r = await verify();
    await type(r, 'verify-code', 'abc');
    await ReactTestRenderer.act(() => {
      r.update(
        <VerifyCodeScreen
          state="unavailable"
          onVerify={() => {}}
          onResend={() => {}}
          onTryAgain={() => {}}
          onBackToSignIn={() => {}}
          onBack={() => {}}
        />,
      );
    });
    await ReactTestRenderer.act(() => {
      r.update(
        <VerifyCodeScreen
          state="notAccepted"
          onVerify={() => {}}
          onResend={() => {}}
          onTryAgain={() => {}}
          onBackToSignIn={() => {}}
          onBack={() => {}}
        />,
      );
    });
    expect(inputById(r, 'verify-code').props.value).toBe('abc');
  });

  test('Resend and the back button call their handlers', async () => {
    const onResend = jest.fn();
    const onBack = jest.fn();
    const r = await verify({ onResend, onBack });
    await press(r, 'verify-resend');
    expect(onResend).toHaveBeenCalledTimes(1);
    const back = r.root.findAll(n => n.props.accessibilityLabel === en('nav.back') && typeof n.props.onPress === 'function')[0];
    ReactTestRenderer.act(() => back.props.onPress({}));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('the recovery screens contain no timer, counter, expiry or backend code', () => {
    for (const file of ['ForgotWorkerIdScreen.tsx', 'VerifyCodeScreen.tsx', 'SetNewPasswordScreen.tsx', 'ResetSuccessScreen.tsx']) {
      const source = nodeFs
        .readFileSync(nodePath.join(__dirname, '..', 'src', 'features', 'auth', 'screens', file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
      expect(source).not.toMatch(/setTimeout|setInterval|Date\.now|fetch\(|axios|expir|attempt|cooldown/i);
    }
  });
});

describe('Forgot password and Verify code: Sinhala and Tamil', () => {
  test.each(['si', 'ta'] as const)('render the %s text', async lang => {
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage(lang);
    });
    const f = await forgot();
    expect(leafTexts(f)).toEqual(expect.arrayContaining([tr(lang)('auth.forgot.title'), tr(lang)('auth.forgot.send')]));
    await t.unmountAll();
    const v = await verify({ state: 'paused' });
    expect(leafTexts(v)).toEqual(expect.arrayContaining([tr(lang)('auth.verify.pausedTitle'), tr(lang)('auth.verify.title')]));
  });
});
