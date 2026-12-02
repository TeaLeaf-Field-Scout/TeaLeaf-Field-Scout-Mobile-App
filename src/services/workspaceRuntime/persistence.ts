import type { WorkspaceManager } from '../workspace/WorkspaceManager';

/**
 * The single switch for local persistence (D-6): until Identity exists, a
 * workspace is created and unlocked in DEBUG builds only, with synthetic
 * references. A release build gets no manager, so every feature that needs one
 * reports "unavailable" and nothing is persisted.
 *
 * The debug wiring is loaded with `require` inside the `__DEV__` check, so a
 * release bundle contains no synthetic reference, gate or migration. A test
 * scans for any other way of reaching `dev/db`.
 */
export function persistenceEnabled(): boolean {
  return __DEV__;
}

const debugRuntime = __DEV__ ? (require('../../dev/db/debugRuntime') as typeof import('../../dev/db/debugRuntime')) : null;

export function getWorkspaceManager(): WorkspaceManager | null {
  return debugRuntime ? debugRuntime.getDebugRuntime().manager : null;
}
