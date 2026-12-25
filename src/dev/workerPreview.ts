// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see RootNavigator, MoreScreen, VerifyCodeScreen, ResetSuccessScreen and
// CaptureReviewScreen); a release bundle never contains it.
import { useSyncExternalStore } from 'react';

/**
 * WORKER PREVIEW (debug builds only). One in-memory switch. While it is ON, no developer UI is drawn anywhere: not the DEV pill and its
 * panel, not the harness actions on Review & Submit, not the developer rows in More, not the "developer only" notices on the
 * password-recovery screens. It exists so a debug build can be shown, photographed or handed to a tester as the worker will see it.
 *
 * - Default OFF in every debug build, and always OFF after the app restarts: nothing is stored (no preference, no database, no file).
 * - It changes no app behaviour: it is read only by developer components, and only to decide whether to draw themselves.
 * - It can be switched off again only on the Developer tools screen while that screen is open, or by restarting the app (the More row
 *   that opens that screen is itself hidden while the switch is on).
 */
let preview = false;
const listeners = new Set<() => void>();

export const isWorkerPreview = (): boolean => preview;

export function setWorkerPreview(next: boolean): void {
  // Release bundles never contain this module; the check also keeps a stray call a no-op.
  if (!__DEV__ || next === preview) {
    return;
  }
  preview = next;
  listeners.forEach(listener => listener());
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** True while the worker preview is on. Re-renders the caller when the switch changes. */
export const useWorkerPreview = (): boolean => useSyncExternalStore(subscribe, isWorkerPreview, isWorkerPreview);
