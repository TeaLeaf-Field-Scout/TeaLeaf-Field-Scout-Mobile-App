import { applyCaptureAction, initialCaptureState } from '../src/features/observations/capture/captureReducer';
import type { CaptureAction } from '../src/features/observations/capture/captureReducer';
import type { CaptureSession, CaptureState } from '../src/features/observations/capture/session';
import type { StagedPhotoMetadata } from '../src/services/camera/photoMetadata';
import { FakeCameraFs } from './fakeCameraFs';

/** Synthetic capture sessions and a tiny in-memory capture store, for the autosave, resume and crash tests. */
export const SESSION_ID = '11111111-2222-4333-8444-555555555555';

/** An obviously made-up point in the open sea. */
export const SEA_EVIDENCE = { latitude: 0.25, longitude: -30.5, accuracyMeters: 12, obtainedAt: 1_800_000_000_100, deviceFixTime: 1_800_000_000_050, source: 'device' as const };

export const photoFileOf = (n: number) => `ph_s_${n}.jpg`;
export const photoIdOf = (n: number) => `ph_s_${n}`;

export function metaFor(fs: FakeCameraFs, n: number): StagedPhotoMetadata {
  return {
    id: photoIdOf(n),
    uri: fs.uriOf(photoFileOf(n)),
    width: 1600,
    height: 1200,
    sizeBytes: 200_000 + n,
    mimeType: 'image/jpeg',
    capturedAt: new Date(1_800_000_001_000 + n * 1000).toISOString(),
    orientation: 'up',
    isMirrored: false,
    flash: 'off',
  };
}

/** A mini capture store with the REAL reducer: getState, dispatch, subscribe. */
export function createCaptureStore() {
  let state: CaptureState = initialCaptureState;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch(action: CaptureAction) {
      const result = applyCaptureAction(state, action);
      if (result.state !== state) {
        state = result.state;
        listeners.forEach(listener => listener());
      }
      return result;
    },
    session(): CaptureSession {
      if (state.kind !== 'active') throw new Error('no active session');
      return state.session;
    },
  };
}

export type CaptureStore = ReturnType<typeof createCaptureStore>;

let clock = 1_800_000_000_000;
/** An increasing clock so every action has its own time. */
export const tick = () => (clock += 10);

export function startSession(store: CaptureStore, assignmentId?: string): void {
  store.dispatch({ type: 'start', sessionId: SESSION_ID, assignmentId, now: tick() });
}

export function addPhoto(store: CaptureStore, fs: FakeCameraFs, n: number): void {
  fs.stage(photoFileOf(n));
  store.dispatch({ type: 'photoAdded', photo: { id: photoIdOf(n), uri: fs.uriOf(photoFileOf(n)) }, now: tick() });
}
