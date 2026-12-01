// DEBUG ONLY. Used by the DEV panel, which a release bundle does not contain.
import { getConnectivityOverride, setConnectivityOverride } from '../../services/connectivity';
import type { ConnectivityState } from '../../services/connectivity';

/**
 * Simulated connection state for development, so the Online and Offline layouts can be tested. It is NOT a connectivity detector and
 * must never be described as real network detection. It only OVERRIDES the real adapter while a value is chosen; `null` (the default)
 * shows the real device state.
 */
export function setDemoConnectivity(next: ConnectivityState | null): void {
  setConnectivityOverride(next);
}

export function getDemoConnectivity(): ConnectivityState | null {
  return getConnectivityOverride();
}

/** Back to the default: follow the real device state. */
export function resetDemoConnectivity(): void {
  setConnectivityOverride(null);
}
