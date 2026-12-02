// DEBUG ONLY. Loaded through `require` inside `__DEV__` in `index.js`; a release bundle drops it.
// Turns local draft persistence on for debug builds (decision D-6: debug builds only, synthetic references, until Identity exists).
import { startDraftAutosave } from '../../features/observations/capture/draftPersistence';
import { setDraftStores } from '../../services/drafts/draftStoreHolder';
import { setPersistenceEnabled } from '../../services/drafts/persistenceFlag';
import { SqlDraftStores } from '../../services/drafts/SqlDraftStores';
import { DEBUG_REFS, getDebugRuntime } from './debugRuntime';

export type InstallResult = 'ready' | 'unavailable';

/**
 * 1. FIRST and synchronously: turn the persistence flag on. From this line on, a photo file is deleted only if the database
 *    says no draft references it, and if the database cannot answer (it is still opening) nothing is deleted. Rows from an
 *    earlier run can already be on disk, so there must be no moment when the flag is off and a delete can run.
 * 2. Start the autosave (it saves nothing until a draft store is registered).
 * 3. Open the synthetic debug workspace (create it the first time), register the draft stores over it, and report.
 * Nothing here ever creates a workspace for anything but the synthetic references, and a failure leaves the stores
 * unavailable (nothing is saved, nothing is deleted).
 */
export async function installDebugPersistence(): Promise<InstallResult> {
  if (!__DEV__) {
    return 'unavailable';
  }
  setPersistenceEnabled(true);
  startDraftAutosave();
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
      return 'unavailable';
    }
    const stores = new SqlDraftStores(() => manager.activeDatabase());
    setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
    return 'ready';
  } catch {
    return 'unavailable';
  }
}
