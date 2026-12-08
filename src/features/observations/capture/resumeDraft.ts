import type { CameraFs } from '../../../services/camera/cameraFs';
import { loadCameraFs } from '../../../services/camera/loadCameraFs';
import type { NativeLoad } from '../../../services/camera/loadCameraNative';
import { hasPhotoMetadata, removePhotoMetadata, setPhotoMetadata } from '../../../services/camera/photoMetadataStore';
import { photoDirectoryName } from '../../../services/camera/photoFolder';
import { photoPathIn } from '../../../services/camera/photoNames';
import { areDraftStoresAvailable, getDraftStore, getPhotoStore } from '../../../services/drafts/draftStoreHolder';
import type { DraftStore, PhotoStore } from '../../../services/drafts/draftTypes';
import { getDraftAutosave } from './draftPersistence';
import type { DraftAutosave } from './draftAutosave';
import { restoreDraft } from './draftSessionCodec';
import type { CaptureAction, CaptureTransition } from './captureReducer';
import type { CaptureState } from './session';
import { dispatchCapture, getCaptureState } from './useCaptureSession';

/**
 * Brings a saved draft back as the active observation (DB-2 step 6). Resume is OFFERED by the Drafts screens and never
 * automatic: nothing calls this at start-up.
 *
 * ORDER. The draft is loaded and VALIDATED first (the same validators the reducer uses); only a valid draft reaches the
 * `restore` action. A draft that is damaged or was written by a newer app version is reported as `unreadable` and is left
 * exactly as it is (never repaired, never deleted). Transient states are already reset by the codec (a running location
 * attempt, the camera, running photo checks).
 *
 * MISSING FILES. A photo whose file is gone is marked `missing` in its row and listed in the result; the draft itself is not
 * changed and the photo stays in the session, so nothing is dropped silently and the count is not altered.
 */
export type ResumeResult =
  | { status: 'resumed'; sessionId: string; missingPhotoIds: readonly string[] }
  | { status: 'notFound' | 'unreadable' | 'unavailable' | 'failed' | 'sessionActive' | 'noFileSystem' };

export interface ResumeDeps {
  draftStore?: () => DraftStore;
  photoStore?: () => PhotoStore;
  loadFs?: () => NativeLoad<CameraFs>;
  autosave?: () => DraftAutosave | null;
  getState?: () => CaptureState;
  dispatch?: (action: CaptureAction) => CaptureTransition;
}

export async function resumeDraft(id: string, deps: ResumeDeps = {}): Promise<ResumeResult> {
  const getState = deps.getState ?? getCaptureState;
  const dispatch = deps.dispatch ?? dispatchCapture;
  try {
    // Checked at the moment of the tap: with no database (release build, locked workspace, signed out) nothing is read or changed.
    if (!deps.draftStore && !areDraftStoresAvailable()) {
      return { status: 'unavailable' };
    }
    if (getState().kind === 'active') {
      return { status: 'sessionActive' };
    }
    const loaded = await (deps.draftStore ?? getDraftStore)().load(id);
    if (loaded.status !== 'found') {
      return { status: loaded.status === 'failed' ? 'failed' : loaded.status };
    }
    const fs = (deps.loadFs ?? loadCameraFs)();
    if (!fs.ok) {
      return { status: 'noFileSystem' };
    }
    const root = fs.value.privateRoot.replace(/\/+$/, '');
    const folder = `${root}/${photoDirectoryName()}`;
    const restored = restoreDraft(loaded.draft, name => `file://${folder}/${name}`);
    if (!restored.ok) {
      return { status: 'unreadable' };
    }

    const missing: string[] = [];
    for (const photo of loaded.draft.photos) {
      let exists = false;
      try {
        const path = photoPathIn(folder, photo.fileName); // null for a name that is not a plain photo (cannot happen after restoreDraft)
        exists = path !== null && (await fs.value.exists(path));
      } catch {
        exists = false;
      }
      if (!exists) {
        missing.push(photo.id);
        if (photo.fileState !== 'missing') {
          await (deps.photoStore ?? getPhotoStore)().markMissing(photo.id);
        }
      }
    }

    // A session may have started while the draft was loading: never replace it.
    if (getState().kind === 'active') {
      return { status: 'sessionActive' };
    }
    const metadataAdded: string[] = [];
    for (const metadata of restored.metadata) {
      if (!hasPhotoMetadata(metadata.id) && setPhotoMetadata(metadata)) {
        metadataAdded.push(metadata.id);
      }
    }
    // Tell the autosave what is already saved BEFORE the restore, so the restore itself writes nothing.
    const autosave = (deps.autosave ?? getDraftAutosave)();
    autosave?.adopt(restored.session, missing);
    const transition = dispatch({ type: 'restore', session: restored.session });
    if (!transition.accepted) {
      metadataAdded.forEach(removePhotoMetadata);
      return { status: transition.reason === 'sessionAlreadyActive' ? 'sessionActive' : 'unreadable' };
    }
    return { status: 'resumed', sessionId: restored.session.id, missingPhotoIds: missing };
  } catch {
    return { status: 'failed' };
  }
}
