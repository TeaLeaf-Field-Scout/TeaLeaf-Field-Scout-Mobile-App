// DEBUG ONLY. Loaded through `require` inside `__DEV__` in `index.js`; a release bundle drops it.
// Turns local draft persistence on for debug builds (decision D-6: debug builds only, synthetic references, until Identity exists).
import { setSignInGate } from '../../features/auth/signInGate';
import { createPersistentDraftRepository } from '../../features/drafts/persistentDraftRepository';
import { setObservationRepositories, unavailableObservationRepositories } from '../../features/observations/repositories';
import i18n from '../../i18n';
import { runStartupStagingDryRun } from '../../features/observations/camera/startupStagingScan';
import { startDraftAutosave } from '../../features/observations/capture/draftPersistence';
import { setOutboxRepository } from '../../features/outbox/outboxStoreHolder';
import { createSqlOutboxRepository } from '../../features/outbox/sqlOutboxRepository';
import { setPhotoWorkspace } from '../../services/camera/photoFolder';
import { setDraftStores } from '../../services/drafts/draftStoreHolder';
import { setPersistenceEnabled } from '../../services/drafts/persistenceFlag';
import { SqlDraftStores } from '../../services/drafts/SqlDraftStores';
import { setWorkspaceSession, unlockWorkspaceSession } from '../../services/workspaceRuntime/workspaceSession';
import type { UnlockOutcome } from '../../services/workspaceRuntime/workspaceSession';
import { DEBUG_REFS, getDebugRuntime } from './debugRuntime';
import { startDebugOutboxRunner, stopDebugOutboxRunner } from './installOutboxRunner';

export type InstallResult = 'ready' | 'unavailable';

/**
 * 1. FIRST and synchronously: turn the persistence flag on. From this line on, a photo file is deleted only if the database
 *    says no draft references it, and if the database cannot answer (it is not open) nothing is deleted. Rows from an
 *    earlier run can already be on disk, so there must be no moment when the flag is off and a delete can run.
 * 2. Start the autosave (it saves nothing until a draft store is registered).
 * 3. Register the workspace session (DB-2 step 8). The workspace is NOT opened here: the app starts signed out, and the key
 *    must not sit in memory behind the sign-in screen. It is opened when a sign-in succeeds (`unlockDebugWorkspace`) and
 *    locked at sign-out (`lockDebugWorkspace`).
 * Nothing here ever creates a workspace for anything but the synthetic references, and a failure leaves the stores
 * unavailable (nothing is saved, nothing is deleted).
 */
export async function installDebugPersistence(): Promise<InstallResult> {
  if (!__DEV__) {
    return 'unavailable';
  }
  setPersistenceEnabled(true);
  startDraftAutosave();
  setWorkspaceSession({ unlock: unlockDebugWorkspace, lock: lockDebugWorkspace });
  // A successful sign-in opens the workspace; a different one than the first of this process is refused (D2-2).
  setSignInGate(async () => ((await unlockWorkspaceSession()).status === 'restartRequired' ? 'restartRequired' : 'allow'));
  return 'ready';
}

/**
 * Opens the synthetic debug workspace (created the first time), points new photos at `photos/<workspace_id>/` and registers
 * the draft stores over it. A different workspace than the first one opened in this process is refused (D2-2), which the
 * sign-in turns into a message. Never throws.
 */
export async function unlockDebugWorkspace(): Promise<UnlockOutcome> {
  try {
    const { manager } = getDebugRuntime();
    await manager.reconcile();
    let opened = await manager.unlock(DEBUG_REFS);
    if (!opened.ok && opened.reason === 'NO_WORKSPACE' && (opened.blockers ?? []).length === 0) {
      const created = await manager.createWorkspace(DEBUG_REFS);
      if (created.ok) {
        opened = await manager.unlock(DEBUG_REFS);
      }
    }
    if (!opened.ok) {
      return { status: opened.reason === 'RESTART_REQUIRED' ? 'restartRequired' : 'unavailable' };
    }
    // New photos go to photos/<workspace_id>/ from here on (D2-1); files in photos/staging stay and are only reported.
    setPhotoWorkspace(opened.workspaceId);
    const stores = new SqlDraftStores(() => manager.activeDatabase());
    setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
    // The owner-scoped outbox store (slice O1) lives in the same workspace database. Debug builds only; nothing calls it yet.
    const outbox = createSqlOutboxRepository(() => manager.activeDatabase());
    setOutboxRepository(outbox);
    startDebugOutboxRunner(outbox, () => manager.activeDatabase());
    // The Drafts screens read the saved drafts from here (debug builds only, while this workspace is open).
    setObservationRepositories({ drafts: createPersistentDraftRepository({ t: (key, options) => (options ? i18n.t(key, options) : i18n.t(key)) as string }) });
    // The read-only orphan dry run needs the photo rows to tell a draft's file from an orphan, so it starts (once per process)
    // after the first successful unlock. It deletes nothing and never throws.
    runStartupStagingDryRun().catch(() => undefined);
    return { status: 'ready' };
  } catch {
    return { status: 'unavailable' };
  }
}

/**
 * Sign-out: the stores become unavailable FIRST (nothing can save or delete through a locked database), then the database is
 * locked, never closed. It deletes no file and no row (rule R4). Never throws.
 */
export async function lockDebugWorkspace(): Promise<void> {
  setDraftStores(null);
  stopDebugOutboxRunner();
  setOutboxRepository(null);
  setPhotoWorkspace(null);
  setObservationRepositories({ drafts: unavailableObservationRepositories.drafts });
  try {
    await getDebugRuntime().manager.lock();
  } catch {
    // The stores are already unavailable; a failed lock leaves the connection as it was.
  }
}
