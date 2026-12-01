// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see RootNavigator).
import { setAuthAdapter } from '../../features/auth/authPort';
import type { AuthAdapter, SignInResult } from '../../features/auth/authPort';

/**
 * Marker string. A release bundle must NOT contain it: the release-security
 * check searches the bundle for this exact text.
 */
export const DEMO_AUTH_MARKER = 'TEALEAF_DEMO_AUTH_DEV_ONLY';

/**
 * `unavailable` simulates a build with no authentication available (what a
 * release build always answers), so that state can be previewed too.
 */
export type DemoSignInOutcome = 'success' | 'failed' | 'unavailable';

/**
 * The simulated authentication used while developing. It checks nothing: it
 * answers with the outcome the debug control selected, and it never reads,
 * stores or logs the Worker ID or password. It is NOT authentication and NOT
 * offline credential verification.
 */
let outcome: DemoSignInOutcome = 'success';

function answer(): SignInResult {
  return { kind: outcome };
}

export const demoAuthAdapter: AuthAdapter = {
  signIn: async () => answer(),
  unlockOffline: async () => answer(),
};

export function setDemoSignInOutcome(next: DemoSignInOutcome): void {
  outcome = next;
}

export function getDemoSignInOutcome(): DemoSignInOutcome {
  return outcome;
}

/** Back to the demo default (success). */
export function resetDemoSignInOutcome(): void {
  outcome = 'success';
}

/** Registers the simulated adapter with the auth port. */
export function installDemoAuth(): void {
  setAuthAdapter(demoAuthAdapter);
}
