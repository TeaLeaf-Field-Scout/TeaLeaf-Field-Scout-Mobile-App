import { useSyncExternalStore } from 'react';
import { TASK_PHOTO_CAP } from '../../../app/config/photoPolicy';
import { createSessionPhotoCleanupWatcher } from '../../../services/camera/photoCleanup';
import { activeCaptureSessionId, createCameraCaptureSink, createCapturedPhotoRemover, createCapturedPhotoReplacer } from './cameraCaptureSink';
import type { CaptureSinkDeps } from './cameraCaptureSink';
import type { CaptureTarget } from './useCameraCapture';
import { applyCaptureAction, initialCaptureState } from '../capture/captureReducer';
import type { CaptureAction, CaptureTransition } from '../capture/captureReducer';
import type { CaptureState } from '../capture/session';

/**
 * The photos of the Task completion in progress. IN MEMORY ONLY.
 *
 * It is a SECOND, separate instance of the capture reducer, so the camera's delivery, retake, removal and cleanup rules are
 * the same as for an observation, and an observation in progress is never touched. A Task photo has no quality check
 * (contract 4.23), and nothing here records a location.
 */
let state: CaptureState = initialCaptureState;
let counter = 0;
let cap = TASK_PHOTO_CAP;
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

const deps: CaptureSinkDeps = { getState, dispatch, now: Date.now, maxPhotos: () => cap };

const cleanup = createSessionPhotoCleanupWatcher({
  subscribe,
  snapshot: () =>
    state.kind === 'active'
      ? { sessionId: state.session.id, photos: state.session.photos.items.map(item => ({ id: item.id, uri: item.uri })) }
      : { sessionId: null, photos: [] },
});

export const taskPhotoTarget: CaptureTarget = {
  activeSessionId: () => activeCaptureSessionId(deps),
  deliver: createCameraCaptureSink(deps),
  replace: createCapturedPhotoReplacer(deps),
  startCleanup: () => cleanup.start(),
};

export const removeTaskPhoto = createCapturedPhotoRemover(deps);

export const taskPhotoCap = () => cap;

export const getTaskPhotoState = getState;

/** Resolves when the file cleanup of every ended Task photo set has finished. */
export const taskPhotosSettled = (): Promise<void> => cleanup.settled();

export function useTaskPhotos(): CaptureState {
  return useSyncExternalStore(subscribe, getState, getState);
}

/** Starts an empty photo set holding at most `maximum` photos. The files of an earlier set are cleaned up. */
export function startTaskPhotos(maximum: number): void {
  cleanup.start();
  dispatch({ type: 'reset' });
  cap = maximum;
  counter += 1;
  dispatch({ type: 'start', sessionId: `task-photos-${counter}`, now: Date.now() });
}

/** Throws the photo set away AND its files. */
export function discardTaskPhotos(): void {
  dispatch({ type: 'reset' });
}

/** Ends the photo set but KEEPS the files: a queued submission refers to them now. */
export function releaseTaskPhotos(): void {
  // Taking the references out first leaves the cleanup watcher with nothing to delete when the session ends.
  while (state.kind === 'active' && state.session.photos.items.length > 0) {
    dispatch({ type: 'photoRemoved', photoId: state.session.photos.items[0].id, now: Date.now() });
  }
  dispatch({ type: 'reset' });
}
