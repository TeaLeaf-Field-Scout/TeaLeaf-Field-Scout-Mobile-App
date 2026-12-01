import NetInfo from '@react-native-community/netinfo';
import { setConnectivityPort } from './ConnectivityPort';
import type { ConnectivityPort, ConnectivityState } from './ConnectivityPort';

/**
 * The real ConnectivityPort, on NetInfo. It reads ONE thing: whether the phone has a network connection (`isConnected`).
 *
 * NO NETWORK REQUESTS. By default the library checks "internet reachability" by requesting a Google address, again and again. The app may
 * contact no host but the approved map tile host, so the check is switched OFF: with `reachabilityShouldRun` false the library never
 * calls `fetch` (checked against its real code in `netInfoConnectivity.test.tsx`). `isInternetReachable` is never read. The library also
 * hands back Wi-Fi details (name, addresses); they are not read, kept or logged, and the iOS Wi-Fi name lookup is off.
 *
 * LIMITATION: "connected" means a network interface is up. It does not promise that the internet, or our server, can be reached.
 */
export const NETINFO_CONFIGURATION = {
  reachabilityShouldRun: () => false,
  shouldFetchWiFiSSID: false,
};

/** `null` (not resolved yet) changes nothing: the state is `unknown` only until the first answer. */
export function createNetInfoConnectivityPort(): ConnectivityPort {
  // Must run before the first listener or fetch: the library builds its checker from the configuration on first use.
  NetInfo.configure(NETINFO_CONFIGURATION);
  let state: ConnectivityState = 'unknown';
  const listeners = new Set<() => void>();
  const apply = ({ isConnected }: { isConnected: boolean | null }) => {
    if (isConnected === null) {
      return;
    }
    const next: ConnectivityState = isConnected ? 'online' : 'offline';
    if (next !== state) {
      state = next;
      listeners.forEach(listener => listener());
    }
  };
  // One native subscription for the life of the app.
  NetInfo.addEventListener(apply);
  return {
    getState: () => state,
    subscribe: listener => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh: async () => {
      apply(await NetInfo.refresh());
      return state;
    },
  };
}

/** Called once at app start (index.js). */
export function registerNetInfoConnectivityPort(): void {
  setConnectivityPort(createNetInfoConnectivityPort());
}
