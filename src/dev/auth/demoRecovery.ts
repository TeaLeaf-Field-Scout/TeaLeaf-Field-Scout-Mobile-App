// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see RootNavigator).
import { setRecoveryAdapter } from '../../features/auth/recoveryPort';
import type {
  RecoveryAdapter,
  RequestCodeResult,
  ResendCodeResult,
  ResetPasswordResult,
  VerifyCodeResult,
} from '../../features/auth/recoveryPort';

/**
 * The simulated password recovery used while developing. It checks nothing: no
 * email is sent, no code is compared, no timer runs, no attempts are counted
 * and no password is changed. Each step answers with the outcome that was last
 * selected, so every presentation state can be reached. It is NOT recovery.
 */
export type DemoRequestOutcome = RequestCodeResult['kind'];
export type DemoVerifyOutcome = VerifyCodeResult['kind'];
export type DemoResendOutcome = ResendCodeResult['kind'];
export type DemoResetOutcome = ResetPasswordResult['kind'];

/** The demo happy path. The debug panel compares against this to show that a simulation is active. */
export const DEMO_RECOVERY_DEFAULTS = {
  request: 'sent' as DemoRequestOutcome,
  verify: 'accepted' as DemoVerifyOutcome,
  // Figma: "Resend code" leads to the "please wait" state.
  resend: 'wait' as DemoResendOutcome,
  reset: 'done' as DemoResetOutcome,
};

let outcomes = { ...DEMO_RECOVERY_DEFAULTS };

export const demoRecoveryAdapter: RecoveryAdapter = {
  requestCode: async () => ({ kind: outcomes.request }),
  verifyCode: async () => ({ kind: outcomes.verify }),
  resendCode: async () => ({ kind: outcomes.resend }),
  resetPassword: async () => ({ kind: outcomes.reset }),
};

export function setDemoRecoveryOutcomes(next: Partial<typeof DEMO_RECOVERY_DEFAULTS>): void {
  outcomes = { ...outcomes, ...next };
}

export function getDemoRecoveryOutcomes(): Readonly<typeof DEMO_RECOVERY_DEFAULTS> {
  return outcomes;
}

/** Back to the demo defaults (the happy path). */
export function resetDemoRecoveryOutcomes(): void {
  outcomes = { ...DEMO_RECOVERY_DEFAULTS };
}

/** Registers the simulated adapter with the recovery port. */
export function installDemoRecovery(): void {
  setRecoveryAdapter(demoRecoveryAdapter);
}
