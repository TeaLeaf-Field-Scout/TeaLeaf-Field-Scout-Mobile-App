// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see RootNavigator -> installAuthDemo).
import { setAuthAdapter } from '../../features/auth/authPort';
import type { AuthAdapter, SignInRequest, SignInResult } from '../../features/auth/authPort';
import { clearSession, setSession } from '../../features/auth/sessionPort';
import { apiClient } from '../../services/api/apiClient';
import type { ApiClient } from '../../services/api/apiClient';
import { demoAuthAdapter } from './demoAuthAdapter';

/**
 * The development sign-in against the Capture development harness (mobile P0, slice 2). NOT authentication: the harness issues a
 * token to a fixed SYNTHETIC user and ignores the password. It exists only so a debug build can talk to the harness.
 *
 * - The Worker ID is the harness user label (`dev-user-1`, `dev-user-2`, `dev-user-device-revoked`, `dev-user-session-ended`).
 *   Any other Worker ID is answered by the existing demo adapter, exactly as before.
 * - The password is never read, sent, stored or logged. The token goes straight into the in-memory session and nowhere else.
 * - Results use the existing sign-in states: `success`; `failed` (the harness does not know the user, or refuses the request);
 *   `unavailable` (the harness cannot be reached, answered something unusable, or timed out). No new state.
 * - Estate and division come from the token answer only.
 */
export const HARNESS_USER_PREFIX = 'dev-user-';
export const DEV_TOKEN_PATH = '/dev/token';

export const isHarnessUser = (workerId: string): boolean => workerId.startsWith(HARNESS_USER_PREFIX);

interface TokenAnswer {
  accessToken?: unknown;
  expiresAt?: unknown;
  subject?: unknown;
  estateId?: unknown;
  divisionId?: unknown;
}

export function createHarnessAuthAdapter(client: ApiClient = apiClient, fallback: AuthAdapter = demoAuthAdapter): AuthAdapter {
  async function signIn(request: SignInRequest): Promise<SignInResult> {
    if (!isHarnessUser(request.workerId)) {
      return fallback.signIn(request);
    }
    clearSession();
    const result = await client.request<TokenAnswer>({
      method: 'POST',
      path: DEV_TOKEN_PATH,
      body: { user: request.workerId },
      auth: false,
    });
    if (!result.ok) {
      // The harness answers an unknown user with 404 and a bad request with 400; its body is `{error}`, not `{code}`, so only the
      // status is looked at here, for this development call alone.
      const status = result.failure.status;
      return { kind: status === 404 || status === 400 ? 'failed' : 'unavailable' };
    }
    const answer = result.data ?? {};
    const expiresAt = typeof answer.expiresAt === 'string' ? Date.parse(answer.expiresAt) : NaN;
    try {
      setSession({
        accessToken: answer.accessToken as string,
        expiresAt,
        estateId: answer.estateId as string,
        divisionId: answer.divisionId as string,
        userLabel: typeof answer.subject === 'string' ? answer.subject : request.workerId,
        // The token subject is the outbox owner. A missing subject is refused (the session is not held), never replaced by the label.
        subject: answer.subject as string,
      });
    } catch {
      return { kind: 'unavailable' };
    }
    return { kind: 'success' };
  }

  return {
    signIn,
    // The offline demonstration has no session to offer: it never reaches the harness.
    unlockOffline: () => fallback.unlockOffline(),
  };
}

export function installHarnessAuth(): void {
  setAuthAdapter(createHarnessAuthAdapter());
}
