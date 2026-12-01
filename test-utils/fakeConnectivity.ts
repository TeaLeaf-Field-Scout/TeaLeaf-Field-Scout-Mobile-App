import { setConnectivityPort } from '../src/services/connectivity';
import type { ConnectivityPort, ConnectivityState } from '../src/services/connectivity';

/**
 * A fake ConnectivityPort for tests: it starts in `initial`, `set` changes the state and tells every subscriber (like a real network
 * adapter would), and `refresh` counts its calls and answers `refreshTo` (or the current state). Register it with `install()`;
 * `setConnectivityPort(null)` restores the `unknown` default.
 */
export function createFakeConnectivityPort(initial: ConnectivityState = 'online') {
  let state = initial;
  const listeners = new Set<() => void>();
  const fake = {
    refreshCalls: 0,
    /** What the next `refresh()` reports (and switches to). Leave undefined to keep the current state. */
    refreshTo: undefined as ConnectivityState | undefined,
    /** Make `refresh()` reject, to check that callers survive it. */
    refreshFails: false,
    get state() {
      return state;
    },
    set(next: ConnectivityState) {
      state = next;
      listeners.forEach(listener => listener());
    },
    port: null as unknown as ConnectivityPort,
    install() {
      setConnectivityPort(fake.port);
    },
  };
  fake.port = {
    getState: () => state,
    subscribe: listener => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh: async () => {
      fake.refreshCalls += 1;
      if (fake.refreshFails) {
        throw new Error('network read failed');
      }
      if (fake.refreshTo !== undefined) {
        fake.set(fake.refreshTo);
      }
      return state;
    },
  };
  return fake;
}
