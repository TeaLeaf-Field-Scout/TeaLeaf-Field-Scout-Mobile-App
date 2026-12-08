/**
 * Authentication port (Milestone 1).
 *
 * Real authentication belongs to the Identity/Auth service, and its contract
 * is not approved, so nothing here defines an endpoint, DTO, token or error
 * code. This is only the boundary the screens call.
 *
 * FAIL CLOSED: the default adapter answers `unavailable` to everything. The
 * only code that can answer `success` is the development-only demo adapter in
 * `src/dev/auth/`, which a release bundle never loads. Production code has no
 * route to a successful sign-in until a real, approved Identity adapter is
 * registered here.
 *
 * Passwords pass through `signIn` and are never stored, logged or returned.
 */
export interface SignInRequest {
  workerId: string;
  password: string;
}

export type SignInResult =
  /** The adapter accepted the sign-in. */
  | { kind: 'success' }
  /** The adapter rejected the Worker ID or password. */
  | { kind: 'failed' }
  /** No authentication is available in this build. */
  | { kind: 'unavailable' }
  /**
   * The sign-in was accepted but this phone is already set up for another worker in this process (DB-2 ruling D2-2): the app
   * must be closed and opened again. Produced by the auth store, never by an adapter. The worker is NOT signed in.
   */
  | { kind: 'restartRequired' };

export interface AuthAdapter {
  signIn(request: SignInRequest): Promise<SignInResult>;
  /** The offline-login demonstration. Not a real offline credential check. */
  unlockOffline(): Promise<SignInResult>;
}

/** The release default. It can never succeed. */
export const unavailableAuthAdapter: AuthAdapter = {
  signIn: async () => ({ kind: 'unavailable' }),
  unlockOffline: async () => ({ kind: 'unavailable' }),
};

let adapter: AuthAdapter = unavailableAuthAdapter;

/**
 * Registers the adapter that answers authentication requests, or restores the
 * `unavailable` default when given `null`. Only a development-only installer
 * (or a test) calls this.
 */
export function setAuthAdapter(next: AuthAdapter | null): void {
  adapter = next ?? unavailableAuthAdapter;
}

export function requestSignIn(request: SignInRequest): Promise<SignInResult> {
  return adapter.signIn(request);
}

export function requestOfflineUnlock(): Promise<SignInResult> {
  return adapter.unlockOffline();
}
