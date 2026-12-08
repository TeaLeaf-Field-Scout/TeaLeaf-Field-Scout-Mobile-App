/**
 * The step between "the adapter accepted the sign-in" and "the worker is signed in" (DB-2 step 8).
 *
 * The auth feature knows nothing of storage or workspaces: it only asks this gate. A debug build registers a gate that opens the
 * worker's local workspace (`src/dev/db/installPersistence.ts`); a release build registers none, so every accepted sign-in is
 * allowed and nothing else happens.
 *
 * `restartRequired` means this process already opened another worker's workspace (ruling D2-2): the worker is NOT signed in and
 * is told to restart the app. Any other trouble (the database cannot be opened) must NOT block the sign-in: the gate answers
 * `allow` and drafts are simply unavailable. The gate never throws.
 */
export type SignInGateResult = 'allow' | 'restartRequired';

let gate: (() => Promise<SignInGateResult>) | null = null;

/** Registers the gate, or removes it with `null`. Only the debug installer (or a test) calls this. */
export function setSignInGate(next: (() => Promise<SignInGateResult>) | null): void {
  gate = next;
}

export async function runSignInGate(): Promise<SignInGateResult> {
  try {
    return gate ? await gate() : 'allow';
  } catch {
    return 'allow';
  }
}
