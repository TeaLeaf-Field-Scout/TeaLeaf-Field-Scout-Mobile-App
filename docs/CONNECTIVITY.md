# Connectivity

The app reads "online or offline" through ONE port: `ConnectivityPort` in `src/services/connectivity/ConnectivityPort.ts` (`getState`, `subscribe`, optional `refresh`).
Screens never read the network themselves. State is `online`, `offline` or `unknown`; **`unknown` is not `offline`** (no offline notice, and no Offline Login button).

## Consumers

| Consumer | Uses the port for |
|---|---|
| Login | The Offline Login button is drawn ONLY while `offline` (PDF v1.9 s6, hidden online); the offline banner |
| Forgot password | "Recovery needs a connection" notice |
| Home, Sync Center | Offline banners |
| Capture-step map | Offline message instead of a map request |
| Map tab (Batch 2 item 5) | "Map needs an internet connection" with Retry |
| Tasks tab (Batch 2 item 6) | Offline notice that does not hide a loaded list |

## Adapters

| Adapter | Where | State |
|---|---|---|
| **Real adapter (NetInfo)** | `src/services/connectivity/netInfoConnectivityPort.ts`, registered once in `index.js` | Present, every build |
| DEV-panel override | `src/dev/auth/demoConnectivity.ts` (`setConnectivityOverride`) | Debug builds only |
| Fake port for tests | `test-utils/fakeConnectivity.ts` | Present |

`online` means NetInfo reports a connection, `offline` means it reports none. `unknown` lasts only until the first answer.

**DEV override.** The DEV panel starts on "Device (real)". Choosing Online, Offline or Unknown hides the real state until it is set back. In a release build the panel does not exist and `setConnectivityOverride` does nothing, so the real adapter cannot be masked.

## The installed library

| | |
|---|---|
| Package | `@react-native-community/netinfo` **12.0.1** (exact pin) |
| Licence | MIT (Copyright Facebook, Inc. and its affiliates; see `node_modules/@react-native-community/netinfo/LICENSE`) |
| Peer range | `react-native >= 0.59`, `react *` (installed: React Native 0.88.1); no dependencies of its own |
| Android permissions it merges in | `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE` |

The repository keeps no list of npm third-party licences (only the font licences in `assets/fonts/licenses`), so this table is the record.

## The reachability probe is OFF

Privacy/network rule: the app contacts no host except the approved map tile host (`docs/MAP_HOSTS.md`).

By default NetInfo tests "internet reachability" with a `HEAD` request to `https://clients3.google.com/generate_204`, repeated for as long as the app runs. The adapter calls, before the first subscription:

```ts
NetInfo.configure({ reachabilityShouldRun: () => false, shouldFetchWiFiSSID: false });
```

In the 12.0.1 source (`src/internal/internetReachability.ts`) the only `fetch` is reached through `reachabilityShouldRun()`, so with `false` it is never called. The native Android code only reads `ConnectivityManager`.
`isInternetReachable` is never read. `__tests__/netInfoConnectivity.test.tsx` runs the library's real JavaScript with a fake native module: without the configuration it calls the Google address, with it nothing is requested.
**Re-check this on every version change.** Also never call `NetInfo.useNetInfo(config)` or `configure` elsewhere: it would replace the configuration.

NetInfo also returns Wi-Fi details (network name, addresses) to JavaScript. The adapter reads only `isConnected` and keeps or logs nothing else.

## Limitation

**"Connected" does not guarantee internet.** A Wi-Fi network with no internet, a captive portal or a dead mobile link still reads as `online`. Screens that depend on a request must handle its failure (the Map tab shows "Map is taking longer than usual" with Retry).

## Native build

A new native module is not picked up by a JavaScript reload.

1. Android: `cd android && gradlew clean`, then rebuild and reinstall (the `C:\TLB` test app needs `scripts/sync-to-tlb.ps1` and `npm ci` in `C:\TLB` first: the sync does not copy `node_modules`).
2. iOS: **not done.** `pod install` cannot run on the Windows build machine and the repository has no `Podfile.lock`; run `cd ios && pod install` on a Mac, then rebuild.
3. Restart Metro after the install.
