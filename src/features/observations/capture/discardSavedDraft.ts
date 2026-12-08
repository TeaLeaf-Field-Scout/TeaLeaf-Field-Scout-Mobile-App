import { loadCameraFs } from '../../../services/camera/loadCameraFs';
import type { CameraFs } from '../../../services/camera/cameraFs';
import type { NativeLoad } from '../../../services/camera/loadCameraNative';
import { releaseRemovedFiles } from '../../../services/camera/photoFiles';
import { areDraftStoresAvailable, getDraftStore } from '../../../services/drafts/draftStoreHolder';
import type { DraftStore } from '../../../services/drafts/draftTypes';
import type { CaptureState } from './session';
import { discardCaptureSession, getCaptureState } from './useCaptureSession';

/**
 * The explicit "Discard draft" of the Drafts screens (DB-2 step 9). It is the ONLY way (besides the Discard of the observation in
 * progress) that removes a saved draft, and it runs only after the worker confirmed.
 *
 * ORDER (rules R1 to R3): the draft row and its photo rows go FIRST, in one transaction; only after that commit are the files
 * released, each through the draft-aware choke point (a file another row references is kept). If the row change does not commit
 * (`unavailable`, `storageFull`, `failed`) nothing is deleted and the draft is still there.
 *
 * AVAILABILITY IS CHECKED AT THE TAP: with no database (release build, locked workspace, signed out) the answer is `unavailable`
 * and nothing is touched, the observation in progress included. The answer is the REAL result of the database: `discarded` only
 * after the row change committed, so a failed discard never looks like a success.
 *
 * If the draft is the observation currently open in memory (it was resumed), that session is discarded as well, AFTER the row
 * is gone, so the draft cannot be saved again by the autosave and a refused discard leaves the session exactly as it was.
 * Never throws.
 */
export type DiscardDraftResult = 'discarded' | 'unavailable' | 'storageFull' | 'failed';

export interface DiscardDraftDeps {
  draftStore?: () => DraftStore;
  loadFs?: () => NativeLoad<CameraFs>;
  getState?: () => CaptureState;
  discardSession?: () => unknown;
}

export async function discardSavedDraft(id: string, deps: DiscardDraftDeps = {}): Promise<DiscardDraftResult> {
  try {
    if (!deps.draftStore && !areDraftStoresAvailable()) {
      return 'unavailable';
    }
    const outcome = await (deps.draftStore ?? getDraftStore)().discard(id);
    if (outcome.status !== 'saved') {
      return outcome.status;
    }
    const state = (deps.getState ?? getCaptureState)();
    if (state.kind === 'active' && state.session.id === id) {
      (deps.discardSession ?? discardCaptureSession)();
    }
    const fs = (deps.loadFs ?? loadCameraFs)();
    if (fs.ok) {
      await releaseRemovedFiles(fs.value, outcome);
    }
    return 'discarded';
  } catch {
    return 'failed';
  }
}
