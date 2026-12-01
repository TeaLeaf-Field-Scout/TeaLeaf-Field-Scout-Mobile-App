import { OBSERVATION_MAX_PHOTOS } from '../../../app/config/photoPolicy';
import { cleanupPhotoArtifacts, createSessionPhotoCleanupWatcher } from '../../../services/camera/photoCleanup';
import type {
  PhotoArtifactsCleanup,
  PhotoRef,
  SessionCleanupWatcher,
  SessionPhotoSnapshot,
} from '../../../services/camera/photoCleanup';
import type { StagedPhotoMetadata } from '../../../services/camera/photoMetadata';
import { hasPhotoMetadata, removePhotoMetadata, setPhotoMetadata } from '../../../services/camera/photoMetadataStore';
import type { CaptureAction, CaptureTransition } from '../capture/captureReducer';
import type { CaptureState } from '../capture/session';
import { dispatchCapture, getCaptureState, subscribeCaptureState } from '../capture/useCaptureSession';

/**
 * The capture sink (Camera module, phase C6.1): where a staged photo is DELIVERED. It is the function the
 * capture handler's `onPhotoCaptured` receives (C5.4), and it does two things, atomically:
 *
 * 1. adds the photo to the observation capture session (`photoAdded`, as `{ id, uri }` ONLY: the session never
 *    sees the dimensions, the path or any other detail), and
 * 2. keeps the full C5 metadata in the camera module's in-memory store, keyed by the photo id.
 *
 * IT THROWS when delivery is not possible, and that is the contract with the C5 handler: a sink that throws makes
 * the handler remove the staged file again and report the capture as failed ("Photo couldn't be saved"). So a
 * delivery that fails leaves NOTHING behind: no session entry, no stored metadata (and, through the handler,
 * no staged file). It refuses:
 * - `noActiveSession`: there is no capture session in progress (idle or discarded);
 * - `sessionChanged`: the capture belongs to a DIFFERENT session than the one active now (see below);
 * - `photoMissing`: a RETAKE's original photo is no longer in the session (C6.6, see `createCapturedPhotoReplacer`);
 * - `duplicatePhotoId`: a photo with this id is already in the session or already has metadata;
 * - `limitReached`: the observation already holds the maximum number of photos (a retake is not an addition);
 * - `rejected`: the session refused the photo for any other reason.
 *
 * SESSION OWNERSHIP (C6.5.1). A capture takes time, and the observation can be discarded and a new one started while
 * it runs. A photo must never land in a session it was not taken for. So the caller records `activeCaptureSessionId()`
 * WHEN THE CAPTURE STARTS and passes it as `expectedSessionId`; the sink compares it with the session active at
 * DELIVERY and throws `sessionChanged` on a mismatch (a capture that started with no session, `null`, also never
 * matches an active session). Session ids are unique within an app run (the counter only goes up). When
 * `expectedSessionId` is omitted the sink only requires an active session (the earlier behaviour).
 *
 * The error message never contains the photo's URI or any path. Retake (replacement), removal and the cleanup when a
 * session is discarded are in the C6.6 section at the end of this file; the cleanup itself is `photoCleanup.ts`.
 */
export type CaptureDeliveryFailure =
  | 'noActiveSession'
  | 'sessionChanged'
  | 'photoMissing'
  | 'duplicatePhotoId'
  | 'limitReached'
  | 'rejected';

export class CaptureDeliveryError extends Error {
  readonly reason: CaptureDeliveryFailure;

  constructor(reason: CaptureDeliveryFailure) {
    super(`Photo delivery failed: ${reason}`);
    this.name = 'CaptureDeliveryError';
    this.reason = reason;
  }
}

/** What the sink needs from the session. Defaults to the real in-memory capture session. */
export interface CaptureSinkDeps {
  getState: () => CaptureState;
  dispatch: (action: CaptureAction) => CaptureTransition;
  now: () => number;
  /** The most photos this target may hold (default: the observation maximum). */
  maxPhotos?: () => number;
}

const defaultDeps: CaptureSinkDeps = { getState: getCaptureState, dispatch: dispatchCapture, now: Date.now };

/** The id of the session active right now, or null when there is none (record it when a capture STARTS). */
export function activeCaptureSessionId(deps: Pick<CaptureSinkDeps, 'getState'> = defaultDeps): string | null {
  const state = deps.getState();
  return state.kind === 'active' ? state.session.id : null;
}

export function createCameraCaptureSink(
  deps: CaptureSinkDeps = defaultDeps,
): (photo: StagedPhotoMetadata, expectedSessionId?: string | null) => void {
  return (photo, expectedSessionId) => {
    const state = deps.getState();
    if (state.kind !== 'active') {
      throw new CaptureDeliveryError('noActiveSession');
    }
    if (expectedSessionId !== undefined && state.session.id !== expectedSessionId) {
      // The observation the photo was taken for is gone and another one is active: refuse, deliver nothing.
      throw new CaptureDeliveryError('sessionChanged');
    }
    if (hasPhotoMetadata(photo.id) || state.session.photos.items.some(item => item.id === photo.id)) {
      throw new CaptureDeliveryError('duplicatePhotoId');
    }

    if (state.session.photos.items.length >= (deps.maxPhotos?.() ?? OBSERVATION_MAX_PHOTOS)) {
      throw new CaptureDeliveryError('limitReached');
    }

    // The session gets the opaque reference only.
    const transition = deps.dispatch({ type: 'photoAdded', photo: { id: photo.id, uri: photo.uri }, now: deps.now() });
    if (!transition.accepted) {
      const { reason } = transition;
      throw new CaptureDeliveryError(reason === 'duplicatePhotoId' || reason === 'noActiveSession' ? reason : 'rejected');
    }

    if (!setPhotoMetadata(photo)) {
      // Cannot happen after the checks above, but delivery must be all or nothing: take the photo back out.
      deps.dispatch({ type: 'photoRemoved', photoId: photo.id, now: deps.now() });
      removePhotoMetadata(photo.id);
      throw new CaptureDeliveryError('duplicatePhotoId');
    }
  };
}

/** The sink bound to the real capture session. */
export const deliverCapturedPhoto = createCameraCaptureSink();

// ---------------------------------------------------------------------------------------------------------------------
// C6.6: replacement (retake), removal and discard cleanup
// ---------------------------------------------------------------------------------------------------------------------

function failureFor(reason: string): CaptureDeliveryFailure {
  if (reason === 'duplicatePhotoId' || reason === 'noActiveSession') {
    return reason;
  }
  if (reason === 'unknownPhoto') {
    return 'photoMissing';
  }
  return 'rejected';
}

/** Cleans one photo's metadata and staged file. Injectable so tests can make the cleanup fail. */
export type PhotoCleanup = (photo: PhotoRef) => Promise<PhotoArtifactsCleanup>;

const NOT_CLEANED: PhotoArtifactsCleanup = { metadataRemoved: false, fileRemoved: false };

/** Starts a cleanup and always answers: a cleanup that throws or rejects is "not cleaned", never an error. */
function startCleanup(cleanup: PhotoCleanup, photo: PhotoRef): Promise<PhotoArtifactsCleanup> {
  try {
    return Promise.resolve(cleanup(photo)).catch(() => NOT_CLEANED);
  } catch {
    return Promise.resolve(NOT_CLEANED);
  }
}

export interface ReplacementOutcome {
  replaced: true;
  /**
   * Settles when the ORIGINAL photo's metadata and staged file have been cleaned (best-effort, never rejects). It starts
   * only AFTER the replacement succeeded, and delivery does not wait for it: a slow delete cannot hold the capture screen.
   */
  cleanup: Promise<PhotoArtifactsCleanup>;
}

/**
 * RETAKE (C6.6): delivers a replacement photo in place of an existing one, ALL OR NOTHING until it has succeeded.
 *
 * Steps, in this order, all synchronous (nothing can change between them):
 * 1. the active session must be the one the capture started in (the C6.5.1 ownership check: `noActiveSession`,
 *    `sessionChanged`);
 * 2. the ORIGINAL photo must still be in the session (`photoMissing`);
 * 3. the replacement id must be new: not the original's, not in the session, not already holding metadata
 *    (`duplicatePhotoId`);
 * 4. the replacement's metadata is stored;
 * 5. `photoReplaced` is dispatched: the replacement takes the original's POSITION, so the count and the order do not
 *    change. If the session refuses it, the replacement metadata is removed again and the error is thrown (so the capture
 *    handler removes the replacement's staged file).
 * Only after step 5 succeeded is the original cleaned up (its metadata and its staged file). Until then the original is
 * completely intact, and any throw leaves the session, the store and the original untouched.
 *
 * A cleanup that fails after the replacement succeeded never turns it into a failure: the original's file may remain as an
 * orphan (see `photoCleanup.ts`), and `outcome.cleanup` says what happened.
 */
export function createCapturedPhotoReplacer(deps: CaptureSinkDeps = defaultDeps, cleanup: PhotoCleanup = cleanupPhotoArtifacts) {
  return async (
    photo: StagedPhotoMetadata,
    expectedSessionId: string | null | undefined,
    replacePhotoId: string,
  ): Promise<ReplacementOutcome> => {
    const state = deps.getState();
    if (state.kind !== 'active') {
      throw new CaptureDeliveryError('noActiveSession');
    }
    if (expectedSessionId !== undefined && state.session.id !== expectedSessionId) {
      throw new CaptureDeliveryError('sessionChanged');
    }
    const original = state.session.photos.items.find(item => item.id === replacePhotoId);
    if (original === undefined) {
      throw new CaptureDeliveryError('photoMissing');
    }
    if (photo.id === replacePhotoId || hasPhotoMetadata(photo.id) || state.session.photos.items.some(item => item.id === photo.id)) {
      throw new CaptureDeliveryError('duplicatePhotoId');
    }
    if (!setPhotoMetadata(photo)) {
      throw new CaptureDeliveryError('duplicatePhotoId');
    }

    const transition = deps.dispatch({
      type: 'photoReplaced',
      photoId: replacePhotoId,
      photo: { id: photo.id, uri: photo.uri },
      now: deps.now(),
    });
    if (!transition.accepted) {
      removePhotoMetadata(photo.id); // the replacement never took the original's place
      throw new CaptureDeliveryError(failureFor(transition.reason));
    }

    // The replacement is in place: only now is the original's metadata and file removed.
    return { replaced: true, cleanup: startCleanup(cleanup, { id: original.id, uri: original.uri }) };
  };
}

/** The replacer bound to the real capture session and the real cleanup. */
export const deliverReplacementPhoto = createCapturedPhotoReplacer();

export type RemovePhotoRefusal = 'noActiveSession' | 'sessionChanged' | 'unknownPhoto' | 'rejected';

/**
 * Typed result of a removal. `removed` means the photo is gone from the session (the logical removal); `metadataRemoved`
 * and `fileRemoved` report what the cleanup then achieved (`fileRemoved: false` = not confirmed gone: a possible orphan).
 * `refused` means NOTHING was changed or deleted.
 */
export type RemovePhotoResult =
  | { kind: 'removed'; metadataRemoved: boolean; fileRemoved: boolean }
  | { kind: 'refused'; reason: RemovePhotoRefusal };

export interface RemovePhotoOptions {
  /** When given, the removal is refused (`sessionChanged`) unless this is still the active session. */
  expectedSessionId?: string | null;
}

/**
 * REMOVAL (C6.6): removes ONE photo from the active observation.
 * 1. the photo is removed from the SESSION first; if the session refuses, no metadata and no file is touched;
 * 2. then its metadata is removed (idempotent);
 * 3. then its staged file is deleted (best-effort).
 * Other photos, their metadata and their files are never touched. Removing the same photo again is `refused: unknownPhoto`
 * and changes nothing. It never throws.
 */
export function createCapturedPhotoRemover(deps: CaptureSinkDeps = defaultDeps, cleanup: PhotoCleanup = cleanupPhotoArtifacts) {
  return async (photoId: string, options: RemovePhotoOptions = {}): Promise<RemovePhotoResult> => {
    try {
      const state = deps.getState();
      if (state.kind !== 'active') {
        return { kind: 'refused', reason: 'noActiveSession' };
      }
      if (options.expectedSessionId !== undefined && state.session.id !== options.expectedSessionId) {
        return { kind: 'refused', reason: 'sessionChanged' };
      }
      const photo = state.session.photos.items.find(item => item.id === photoId);
      if (photo === undefined) {
        return { kind: 'refused', reason: 'unknownPhoto' };
      }
      const transition = deps.dispatch({ type: 'photoRemoved', photoId, now: deps.now() });
      if (!transition.accepted) {
        const reason = failureFor(transition.reason);
        return { kind: 'refused', reason: reason === 'photoMissing' ? 'unknownPhoto' : reason === 'noActiveSession' ? 'noActiveSession' : 'rejected' };
      }
      const cleaned = await startCleanup(cleanup, { id: photo.id, uri: photo.uri });
      return { kind: 'removed', metadataRemoved: cleaned.metadataRemoved, fileRemoved: cleaned.fileRemoved };
    } catch {
      return { kind: 'refused', reason: 'rejected' };
    }
  };
}

/** The remover bound to the real capture session and the real cleanup. */
export const removeCapturedPhoto = createCapturedPhotoRemover();

// ---- discard / reset cleanup -------------------------------------------------------------------------------------------

function currentSessionPhotos(): SessionPhotoSnapshot {
  const state = getCaptureState();
  if (state.kind !== 'active') {
    return { sessionId: null, photos: [] };
  }
  return { sessionId: state.session.id, photos: state.session.photos.items.map(item => ({ id: item.id, uri: item.uri })) };
}

let cleanupWatcher: SessionCleanupWatcher | null = null;

/**
 * Starts (once; later calls do nothing) the cleanup that runs when an observation session is discarded or reset, for
 * EVERY code path that ends a session: it watches the session store itself, not the screens that call discard. See
 * `createSessionPhotoCleanupWatcher` for how it gets the photos from before the session ended. The camera hook starts it
 * when the camera opens, which is before any photo can exist.
 */
export function startSessionPhotoCleanup(): void {
  if (cleanupWatcher === null) {
    cleanupWatcher = createSessionPhotoCleanupWatcher({ subscribe: subscribeCaptureState, snapshot: currentSessionPhotos });
  }
  cleanupWatcher.start();
}

/** Tests only: stops and forgets the watcher. */
export function stopSessionPhotoCleanupForTests(): void {
  cleanupWatcher?.stop();
  cleanupWatcher = null;
}
