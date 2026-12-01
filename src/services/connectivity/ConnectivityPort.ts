import { useSyncExternalStore } from 'react';

/**
 * The ConnectivityPort: the app's one view of "online or offline".
 *
 * Screens read the connection state ONLY through this port (`useConnectivity`), so they never depend on a demo control or on a native
 * module. The consumers are: Login (the Offline Login button is drawn ONLY while `offline`, and the offline banner), Forgot password,
 * Home, Sync Center, the Capture-step map, and the Map tab and Tasks tab offline messages.
 *
 * ADAPTERS. A port is any object with `getState`, `subscribe` and (optionally) `refresh`. The app registers the real one at start
 * (`netInfoConnectivityPort.ts`, see `docs/CONNECTIVITY.md`). Until one is registered the safe default is `unknown`: the app must not
 * claim it is online or offline when it cannot know.
 *
 * DEV OVERRIDE. The DEV panel (debug builds only) may hide the real state behind a simulated one (`setConnectivityOverride`). It does
 * nothing in a release build, and with no override chosen every screen sees the real adapter.
 *
 * `unknown` is NOT `offline`: no screen shows an offline notice, and Login hides the Offline Login button, for `unknown`.
 */
export type ConnectivityState = 'online' | 'offline' | 'unknown';

export interface ConnectivityPort {
  getState(): ConnectivityState;
  /** Calls `listener` whenever the state may have changed. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /**
   * Optional: read the real network state again right now (a Retry button uses it). A real adapter queries the platform; the
   * simulated one just answers with its current state. A rejection is treated as "no new information".
   */
  refresh?(): Promise<ConnectivityState>;
}

/** The old name of the port, kept so existing imports and the DEV-panel adapter keep working. */
export type ConnectivitySource = ConnectivityPort;

/** The release default: nothing is known, nothing is claimed. */
const unknownSource: ConnectivityPort = {
  getState: () => 'unknown',
  subscribe: () => () => {},
};

let source: ConnectivityPort = unknownSource;
let unsubscribeSource: () => void = () => {};
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach(listener => listener());
}

let override: ConnectivityState | null = null;

/** Debug builds only: show `next` instead of the real state; `null` follows the real adapter again. Ignored in a release build. */
export function setConnectivityOverride(next: ConnectivityState | null): void {
  if (!__DEV__) {
    return;
  }
  override = next;
  emit();
}

export function getConnectivityOverride(): ConnectivityState | null {
  return override;
}

/**
 * Registers the source that supplies the connection state, or restores the
 * `unknown` default when given `null`.
 *
 * Only the real adapter's registration (or a test) calls this. Production code
 * must not register a source that reports online or offline without real
 * detection.
 */
export function setConnectivityPort(next: ConnectivityPort | null): void {
  unsubscribeSource();
  source = next ?? unknownSource;
  unsubscribeSource = source.subscribe(emit);
  emit();
}

/** The old name of `setConnectivityPort`. */
export const setConnectivitySource = setConnectivityPort;

/**
 * Asks the registered port to read the network again and returns the state afterwards. It never throws: a missing `refresh`, or one
 * that fails, just returns the current state. Listeners are told, so a screen that shows an offline notice updates at once.
 */
export async function recheckConnectivity(): Promise<ConnectivityState> {
  try {
    await source.refresh?.();
  } catch {
    // No new information: keep the state we have.
  }
  emit();
  return getConnectivityState();
}

export function getConnectivityState(): ConnectivityState {
  return override ?? source.getState();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The current connection state, re-rendering when it changes. */
export function useConnectivity(): ConnectivityState {
  return useSyncExternalStore(subscribe, getConnectivityState, getConnectivityState);
}
