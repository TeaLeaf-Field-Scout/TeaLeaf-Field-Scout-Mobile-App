/**
 * The seam between sign-in / sign-out and the local workspace (DB-2 step 8).
 *
 * - Sign-in succeeds -> `unlockWorkspaceSession()`: opens the workspace of this worker, points the photo folder and the draft
 *   stores at it. A DIFFERENT workspace than the first one opened in this process answers `restartRequired` (D2-2) and the
 *   sign-in is refused with a message; nothing is changed.
 * - Sign-out -> `lockWorkspaceSession()`: the draft stores become unavailable and the database is locked (never closed). It
 *   deletes nothing and keeps drafts, photos and the key (rule R4).
 *
 * The real handlers are registered by the debug installer only (`src/dev/db/installPersistence.ts`). A release build registers
 * none, so both functions answer "unavailable" / do nothing and the app behaves exactly as it did before persistence existed.
 * Neither function ever throws.
 */
export type UnlockOutcome = { status: 'ready' } | { status: 'unavailable' } | { status: 'restartRequired' };

export interface WorkspaceSessionHandlers {
  unlock(): Promise<UnlockOutcome>;
  lock(): Promise<void>;
}

let handlers: WorkspaceSessionHandlers | null = null;

/** Registers the handlers, or removes them with `null`. Only the debug installer (or a test) calls this. */
export function setWorkspaceSession(next: WorkspaceSessionHandlers | null): void {
  handlers = next;
}

export async function unlockWorkspaceSession(): Promise<UnlockOutcome> {
  try {
    return handlers ? await handlers.unlock() : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function lockWorkspaceSession(): Promise<void> {
  try {
    await handlers?.lock();
  } catch {
    // A lock that fails leaves the stores unavailable (the handler clears them first); nothing else can be done here.
  }
}
