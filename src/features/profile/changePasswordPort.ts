/**
 * Change-password port (F2.5).
 *
 * A UI-LEVEL port, NOT an authentication API contract. It names no endpoint,
 * request format, token, header or response structure, and it does no network,
 * storage or logging. It exists so the Change Password screen can show the three
 * outcomes the approved Figma designs show, driven ONLY by what a real adapter
 * reports, once an authentication service exists:
 *
 * - `changed`: the service updated the password (Figma "Success").
 * - `currentRejected`: the service did not accept the CURRENT password (Figma
 *   "Current Password Not Accepted"). The screen cannot know this by itself, and
 *   there is no local password check anywhere.
 * - `unavailable`: no service could be reached or none is connected.
 *
 * The DEFAULT adapter is `unavailable` for every request, in every build. It
 * sends nothing, compares nothing and never succeeds, so today the success and
 * rejection states are designed but cannot be reached.
 *
 * Not decided here (do not infer it from this file): whether other sessions or
 * tokens are revoked after a password change (Figma note AUTH-REC-08 says it is
 * undecided), and the real password policy (the five rules in `passwordRules.ts`
 * are a UI checklist only; the Identity service must enforce its own).
 *
 * Passwords are passed to the adapter for one call and never stored or logged by
 * this module.
 */
export type ChangePasswordResult =
  | { kind: 'changed' }
  | { kind: 'currentRejected' }
  | { kind: 'unavailable' };

export interface ChangePasswordAdapter {
  changePassword(currentPassword: string, newPassword: string): Promise<ChangePasswordResult>;
}

/** The release default: nothing is connected, so nothing is sent and nothing can succeed. */
export const unavailableChangePasswordAdapter: ChangePasswordAdapter = {
  changePassword: async () => ({ kind: 'unavailable' }),
};

let adapter: ChangePasswordAdapter = unavailableChangePasswordAdapter;

/**
 * Registers the adapter that talks to the authentication service, or restores the
 * `unavailable` default when given `null`. Only an approved adapter or a test
 * calls this.
 */
export function setChangePasswordAdapter(next: ChangePasswordAdapter | null): void {
  adapter = next ?? unavailableChangePasswordAdapter;
}

/** True only when a real adapter has been registered. */
export function isPasswordChangeConnected(): boolean {
  return adapter !== unavailableChangePasswordAdapter;
}

export function requestPasswordChange(
  currentPassword: string,
  newPassword: string,
): Promise<ChangePasswordResult> {
  return adapter.changePassword(currentPassword, newPassword);
}
