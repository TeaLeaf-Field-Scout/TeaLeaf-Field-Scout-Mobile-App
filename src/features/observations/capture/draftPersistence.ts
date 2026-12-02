import { useSyncExternalStore } from 'react';
import { loadCameraFs } from '../../../services/camera/loadCameraFs';
import { getPhotoMetadata } from '../../../services/camera/photoMetadataStore';
import { getDraftStore } from '../../../services/drafts/draftStoreHolder';
import { isPersistenceEnabled } from '../../../services/drafts/persistenceFlag';
import { createDraftAutosave } from './draftAutosave';
import type { DraftAutosave, SaveStatus } from './draftAutosave';
import { getCaptureState, subscribeCaptureState } from './useCaptureSession';

/**
 * The app's one autosave, bound to the real capture store, the registered draft store and the real file system. It does
 * nothing until `startDraftAutosave()` runs, and even then saves nothing while persistence is off (release builds, and
 * debug builds until the debug installer turned it on).
 */
let autosave: DraftAutosave | null = null;

function backgroundSubscription(listener: (background: boolean) => void): () => void {
  // Loaded here, not at the top, so this file stays importable without React Native's AppState in plain tests.
  const { AppState } = require('react-native') as typeof import('react-native');
  const subscription = AppState.addEventListener('change', next => listener(next !== 'active'));
  return () => subscription.remove();
}

export function getDraftAutosave(): DraftAutosave | null {
  return autosave;
}

/** Creates (once) and starts the app's autosave. Safe to call again. */
export function startDraftAutosave(): DraftAutosave {
  if (autosave === null) {
    autosave = createDraftAutosave({
      getState: getCaptureState,
      subscribe: subscribeCaptureState,
      getDraftStore,
      loadFs: loadCameraFs,
      persistenceEnabled: isPersistenceEnabled,
      metadataOf: getPhotoMetadata,
      now: Date.now,
      setTimer: (run, ms) => setTimeout(run, ms),
      clearTimer: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
      subscribeBackground: backgroundSubscription,
    });
  }
  autosave.start();
  return autosave;
}

/** Tests only. */
export function stopDraftAutosaveForTests(): void {
  autosave?.stop();
  autosave = null;
}

const OFF: SaveStatus = { kind: 'off' };

/**
 * What a screen may say about saving. `saved` appears only after a committed save; `unavailable`, `storageFull` and `failed`
 * mean the draft is NOT safely saved. Used by the Drafts screens in step 9.
 */
export function useDraftSaveStatus(): SaveStatus {
  return useSyncExternalStore(
    listener => autosave?.subscribeStatus(listener) ?? (() => undefined),
    () => autosave?.status() ?? OFF,
    () => OFF,
  );
}
