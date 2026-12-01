import React, { useEffect, useRef, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../../navigation/types';
import { useAuthStore } from '../authStore';
import {
  requestRecoveryCode,
  resendRecoveryCode,
  resetRecoveredPassword,
  verifyRecoveryCode,
} from '../recoveryPort';
import { ForgotWorkerIdScreen } from '../screens/ForgotWorkerIdScreen';
import type { ForgotWorkerIdStatus } from '../screens/ForgotWorkerIdScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { ResetSuccessScreen } from '../screens/ResetSuccessScreen';
import { SetNewPasswordScreen } from '../screens/SetNewPasswordScreen';
import { SplashScreen } from '../screens/SplashScreen';
import type { SplashStatus } from '../screens/SplashScreen';
import { VerifyCodeScreen } from '../screens/VerifyCodeScreen';
import type { VerifyCodeState } from '../screens/VerifyCodeScreen';

/**
 * Route components of the authentication stack. Each one only connects a
 * finished screen to the navigator through that screen's own callbacks; the
 * screens themselves are unchanged.
 *
 * What makes these steps work is NOT here:
 * - Signing in goes through the auth port inside `LoginScreen`. When it
 *   succeeds the auth store flips `signedIn`, and the ROOT navigator swaps this
 *   whole stack for the signed-in screens. Nothing in this file can sign anyone in.
 * - Sending, verifying, resending and resetting go through the recovery port.
 *   Its release default answers "unavailable", so in a release build the flow
 *   can never reach "Set new password" or "Reset success".
 *
 * Navigation rules: moving forward uses `navigate` (repeating a tap on the same
 * target does not stack a duplicate), "Back to sign in" pops back to the
 * existing Login instead of adding a new one, and the end of the flow resets
 * the stack so it cannot be walked back into.
 */

type Props<K extends keyof AuthStackParamList> = NativeStackScreenProps<AuthStackParamList, K>;

/** True while the route is mounted, so a late answer never updates a removed screen. */
function useIsMounted() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}

export function SplashRoute({ navigation }: Props<'Splash'>) {
  // The initialisation-error state exists on the screen. Nothing starts a real
  // initialisation, so nothing sets it here yet.
  const [status, setStatus] = useState<SplashStatus>('loading');
  return (
    <SplashScreen
      status={status}
      // Replace, so Back from Login never returns to the Splash.
      onFinished={() => navigation.replace('Login')}
      onRetry={() => setStatus('loading')}
    />
  );
}

export function LoginRoute({ navigation }: Props<'Login'>) {
  return <LoginScreen onForgotPassword={() => navigation.navigate('ForgotWorkerId')} />;
}

export function ForgotWorkerIdRoute({ navigation }: Props<'ForgotWorkerId'>) {
  const mounted = useIsMounted();
  const remembered = useAuthStore(s => s.rememberedWorkerId);
  const [status, setStatus] = useState<ForgotWorkerIdStatus>('idle');

  const send = async (workerId: string) => {
    setStatus('sending');
    const result = await requestRecoveryCode(workerId);
    if (!mounted.current) {
      return;
    }
    setStatus('idle');
    navigation.navigate(
      'VerifyCode',
      result.kind === 'sent' ? undefined : { requestFailed: true },
    );
  };

  return (
    <ForgotWorkerIdScreen
      status={status}
      initialWorkerId={remembered}
      onSend={send}
      onBackToSignIn={() => navigation.popTo('Login')}
      onBack={() => navigation.goBack()}
    />
  );
}

export function VerifyCodeRoute({ navigation, route }: Props<'VerifyCode'>) {
  const mounted = useIsMounted();
  const requestFailed = route.params?.requestFailed === true;
  const [state, setState] = useState<VerifyCodeState>(requestFailed ? 'unavailable' : 'default');

  const verify = async (code: string) => {
    const result = await verifyRecoveryCode(code);
    if (!mounted.current) {
      return;
    }
    if (result.kind === 'accepted') {
      navigation.navigate('SetNewPassword');
    } else {
      setState(result.kind);
    }
  };

  const resend = async () => {
    const result = await resendRecoveryCode();
    if (!mounted.current) {
      return;
    }
    setState(result.kind === 'sent' ? 'default' : result.kind === 'wait' ? 'resendWait' : 'unavailable');
  };

  return (
    <VerifyCodeScreen
      state={state}
      onVerify={verify}
      onResend={resend}
      // If the code could not even be requested, "Try again" asks again.
      onTryAgain={() => (requestFailed ? navigation.goBack() : setState('default'))}
      onBackToSignIn={() => navigation.popTo('Login')}
      onBack={() => navigation.goBack()}
    />
  );
}

export function SetNewPasswordRoute({ navigation }: Props<'SetNewPassword'>) {
  const mounted = useIsMounted();
  const [unavailable, setUnavailable] = useState(false);
  const busy = useRef(false);

  /** Resolves to `false` when the reset did not happen, so the screen keeps what was typed. */
  const submit = async () => {
    if (busy.current) {
      return false;
    }
    busy.current = true;
    setUnavailable(false);
    // No password is passed on: nothing is reset, this only moves the demonstration on.
    const result = await resetRecoveredPassword();
    busy.current = false;
    if (!mounted.current) {
      return true;
    }
    if (result.kind === 'done') {
      // Login below the success screen: Back leaves the flow, it does not return to this form.
      navigation.reset({
        index: 1,
        routes: [{ name: 'Login' }, { name: 'ResetSuccess' }],
      });
      return true;
    }
    // The reset could not be completed: stay on this form, say so, and keep what was typed.
    // No retry rule or timer exists; pressing "Reset password" again is the only action.
    setUnavailable(true);
    return false;
  };

  return (
    <SetNewPasswordScreen
      unavailable={unavailable}
      onSubmit={submit}
      onBack={() => navigation.goBack()}
    />
  );
}

export function ResetSuccessRoute({ navigation }: Props<'ResetSuccess'>) {
  const toLogin = () => navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
  return <ResetSuccessScreen onBackToSignIn={toLogin} onBack={toLogin} />;
}
