/**
 * Password-recovery port (Milestone 1, Phase 3).
 *
 * Password recovery (send a code, verify it, set a new password) belongs to the
 * Identity/Auth service and its contract is NOT approved. Nothing here defines
 * an endpoint, DTO, OTP format, expiry, attempt limit or resend interval. This
 * is only the boundary the recovery screens call, so the navigation can move
 * between them without any real behaviour behind it.
 *
 * FAIL CLOSED: the default adapter answers `unavailable` to every request. The
 * only code that can answer anything else is the development-only demo adapter
 * in `src/dev/auth/`, which a release bundle never loads. So in a release build
 * no recovery step can succeed and "Reset password" is never reached.
 *
 * The OTP code is passed through `verifyCode` and never stored or logged. No
 * password is passed at all: the demonstration does not reset anything.
 */
export type RequestCodeResult = { kind: 'sent' } | { kind: 'unavailable' };

export type VerifyCodeResult =
  | { kind: 'accepted' }
  | { kind: 'notAccepted' }
  | { kind: 'paused' }
  | { kind: 'unavailable' };

export type ResendCodeResult =
  | { kind: 'sent' }
  /** The caller should show the "please wait" state. No timer or duration exists here. */
  | { kind: 'wait' }
  | { kind: 'unavailable' };

export type ResetPasswordResult = { kind: 'done' } | { kind: 'unavailable' };

export interface RecoveryAdapter {
  requestCode(workerId: string): Promise<RequestCodeResult>;
  verifyCode(code: string): Promise<VerifyCodeResult>;
  resendCode(): Promise<ResendCodeResult>;
  resetPassword(): Promise<ResetPasswordResult>;
}

/** The release default. It can never succeed. */
export const unavailableRecoveryAdapter: RecoveryAdapter = {
  requestCode: async () => ({ kind: 'unavailable' }),
  verifyCode: async () => ({ kind: 'unavailable' }),
  resendCode: async () => ({ kind: 'unavailable' }),
  resetPassword: async () => ({ kind: 'unavailable' }),
};

let adapter: RecoveryAdapter = unavailableRecoveryAdapter;

/**
 * Registers the adapter that answers recovery requests, or restores the
 * `unavailable` default when given `null`. Only a development-only installer
 * (or a test) calls this.
 */
export function setRecoveryAdapter(next: RecoveryAdapter | null): void {
  adapter = next ?? unavailableRecoveryAdapter;
}

export const requestRecoveryCode = (workerId: string) => adapter.requestCode(workerId);
export const verifyRecoveryCode = (code: string) => adapter.verifyCode(code);
export const resendRecoveryCode = () => adapter.resendCode();
export const resetRecoveredPassword = () => adapter.resetPassword();
