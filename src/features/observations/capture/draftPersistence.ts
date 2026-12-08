import { useSyncExternalStore } from 'react';
import { loadCameraFs } from '../../../services/camera/loadCameraFs';
import { getPhotoMetadata } from '../../../services/camera/photoMetadataStore';
import { areDraftStoresAvailable, getDraftStore } from '../../../services/drafts/draftStoreHolder';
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
/** Told when the autosave is created or removed, so a screen that subscribed BEFORE that moment re-subscribes (`useDraftSaveStatus`). */
const lifecycleListeners = new Set<() => void>();
const announce = () => lifecycleListeners.forEach(listener => listener());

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
    announce();
  }
  autosave.start();
  return autosave;
}

/** True while a draft can really be saved: persistence is on and a workspace is open (real stores registered). */
export const canKeepDraftOnSignOut = (): boolean => isPersistenceEnabled() && areDraftStoresAvailable();

/**
 * Saves the observation in progress NOW and reports whether it is safe to leave it: `true` when it is saved (committed) or
 * there is nothing to save; `false` when persistence is off, the database is unavailable, the disk is full or the save failed.
 * Used by sign-out: nothing is signed out unless this is `true`, so a draft is never lost silently.
 */
export async function saveActiveDraftNow(): Promise<boolean> {
  const current = autosave;
  if (current === null || !isPersistenceEnabled() || !areDraftStoresAvailable()) {
    return false;
  }
  try {
    await current.flush();
  } catch {
    return false;
  }
  const status = current.status();
  return status.kind === 'saved' || status.kind === 'none';
}

/** Tests only. */
export function stopDraftAutosaveForTests(): void {
  autosave?.stop();
  autosave = null;
  announce();
}

const OFF: SaveStatus = { kind: 'off' };

/**
 * What a screen may say about saving. `saved` appears only after a committed save; `unavailable`, `storageFull` and `failed`
 * mean the draft is NOT safely saved. Used by the Drafts screens in step 9.
 */
export function useDraftSaveStatus(): SaveStatus {
  return useSyncExternalStore(subscribeToSaveStatus, () => autosave?.status() ?? OFF, () => OFF);
}

/**
 * Follows the autosave that exists NOW and, when the autosave is created or replaced later, follows the new one (a screen can mount
 * before `startDraftAutosave()` ran). The listener is called at that moment so the screen re-reads the status.
 */
function subscribeToSaveStatus(listener: () => void): () => void {
  let stop = autosave?.subscribeStatus(listener) ?? (() => undefined);
  const onLifecycle = () => {
    stop();
    stop = autosave?.subscribeStatus(listener) ?? (() => undefined);
    listener();
  };
  lifecycleListeners.add(onLifecycle);
  return () => {
    lifecycleListeners.delete(onLifecycle);
    stop();
  };
}
