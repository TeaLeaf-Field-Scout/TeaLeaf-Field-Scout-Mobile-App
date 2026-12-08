import { useSyncExternalStore } from 'react';
import { photoRequirementFor } from '../../../app/config/photoPolicy';
import { createSessionPhotoCleanupWatcher } from '../../../services/camera/photoCleanup';
import { getReviseDraft, keptOriginals, newPhotoRemoved, photoDelivered, photoRetaken } from '../../corrections/reviseDraft';
import { activeCaptureSessionId, createCameraCaptureSink, createCapturedPhotoRemover, createCapturedPhotoReplacer } from './cameraCaptureSink';
import type { CaptureSinkDeps } from './cameraCaptureSink';
import type { CaptureTarget } from './useCameraCapture';
import { applyCaptureAction, initialCaptureState } from '../capture/captureReducer';
import type { CaptureAction, CaptureTransition } from '../capture/captureReducer';
import type { CaptureState } from '../capture/session';

/**
 * The NEW photos of the revision in progress (Batch 8). IN MEMORY ONLY.
 *
 * It is a THIRD, separate instance of the capture reducer, next to the observation's and the Task's, so the camera's delivery,
 * retake, removal and cleanup rules are the same and neither of the others is ever touched. Nothing here records a location or
 * runs a quality check. The autosave is subscribed to the observation's instance only (`draftPersistence.ts`), so these photos
 * are never saved as a draft (test: `revisionIsolation`).
 *
 * The cap is "the photo maximum minus the original photos that stay" (plus the one about to be replaced), so the whole resulting set can never pass the maximum.
 */
let state: CaptureState = initialCaptureState;
let counter = 0;
const listeners = new Set<() => void>();

const getState = () => state;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function dispatch(action: CaptureAction): CaptureTransition {
  const result = applyCaptureAction(state, action);
  if (result.state !== state) {
    state = result.state;
    listeners.forEach(listener => listener());
  }
  return result;
}

const cap = (): number => {
  const draft = getReviseDraft();
  if (draft === null) return photoRequirementFor().max;
  // The original about to be replaced frees its place for the photo being delivered.
  const freed = draft.pendingReplace !== null && keptOriginals(draft).includes(draft.pendingReplace) ? 1 : 0;
  return Math.max(0, photoRequirementFor().max - keptOriginals(draft).length + freed);
};

const deps: CaptureSinkDeps = { getState, dispatch, now: Date.now, maxPhotos: cap };

const cleanup = createSessionPhotoCleanupWatcher({
  subscribe,
  snapshot: () =>
    state.kind === 'active'
      ? { sessionId: state.session.id, photos: state.session.photos.items.map(item => ({ id: item.id, uri: item.uri })) }
      : { sessionId: null, photos: [] },
});

const deliver = createCameraCaptureSink(deps);
const replace = createCapturedPhotoReplacer(deps);

export const revisionPhotoTarget: CaptureTarget = {
  activeSessionId: () => activeCaptureSessionId(deps),
  deliver: (photo, owner) => {
    deliver(photo, owner); // throws when delivery is refused: then nothing is associated
    photoDelivered(photo.id);
  },
  replace: async (photo, owner, replaceId) => {
    const outcome = await replace(photo, owner, replaceId); // rejects when refused: then nothing is re-pointed
    photoRetaken(replaceId, photo.id);
    return outcome;
  },
  startCleanup: () => cleanup.start(),
};

const removePhoto = createCapturedPhotoRemover(deps);

/** Removes one NEW photo (and its file). The original it replaced is kept again. */
export async function removeRevisionPhoto(photoId: string): Promise<void> {
  newPhotoRemoved(photoId);
  await removePhoto(photoId);
}

export const revisionPhotoCap = cap;
export const getRevisionPhotoState = getState;

export function useRevisionPhotos(): CaptureState {
  return useSyncExternalStore(subscribe, getState, getState);
}

/** The new photos, oldest first. */
export const revisionPhotoItems = (): readonly { id: string; uri: string }[] =>
  state.kind === 'active' ? state.session.photos.items.map(item => ({ id: item.id, uri: item.uri })) : [];

/** Starts an empty set of new photos. The files of an earlier set are cleaned up. */
export function startRevisionPhotos(): void {
  cleanup.start();
  dispatch({ type: 'reset' });
  counter += 1;
  dispatch({ type: 'start', sessionId: `revision-photos-${counter}`, now: Date.now() });
}

/** Throws the new photos away AND their files. */
/** Resolves when the file cleanup of every ended revision photo set has finished. */
export const revisionPhotosSettled = (): Promise<void> => cleanup.settled();

export function discardRevisionPhotos(): void {
  dispatch({ type: 'reset' });
}

/** Ends the set but KEEPS the files: a queued revision refers to them now. */
export function releaseRevisionPhotos(): void {
  // Taking the references out first leaves the cleanup watcher with nothing to delete when the session ends.
  while (state.kind === 'active' && state.session.photos.items.length > 0) {
    dispatch({ type: 'photoRemoved', photoId: state.session.photos.items[0].id, now: Date.now() });
  }
  dispatch({ type: 'reset' });
}
