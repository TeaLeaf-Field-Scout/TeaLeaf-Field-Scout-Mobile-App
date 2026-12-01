# Map preview: pilot sign-off

Recorded 2026-11-23 on the project owner's instruction. This document is the reason `MAP_PREVIEW_ENABLED` is `true` in `src/services/map/mapConfig.ts`. The code constant `MAP_PILOT_SIGNOFF` and `mapGate.test.tsx` check that this document exists and says what it must.

## Scope: development and pilot only
- **Approved:** the existing MapLibre map preview, with OpenFreeMap (Liberty style) as the tile provider, **for development and pilot use only**.
- **Not approved:** production use, offline maps, a manual pin outside Inspections (approved for Inspections only on 2026-12-01, below), typed coordinates, routes, boundaries, task targets, live tracking, any other provider. Self-hosted tiles (for example Protomaps PMTiles) are planned for production and offline use and need their own approval.
- **Provider:** OpenFreeMap's public instance is free "as is", has no SLA and may change or be rate limited at any time. The map UI keeps working without it (loading, slow, failed and offline states).

## Decisions
| Item | Decision |
|---|---|
| D-A provider | MapLibre + OpenFreeMap for development and pilot only |
| Legal | Attribution "(c) OpenStreetMap contributors / OpenMapTiles" stays visible with links; the effects of the ODbL licence are accepted for this pilot |
| Privacy and Security | Approved for the pilot on three conditions: a worker-facing privacy notice, HTTPS only, and a pinned (bundled) style |
| D-F manual pin | Not in this batch. **Approved 2026-12-01 for Inspections only** (see "Changes after the first sign-off") |
| Map loading | **Changed 2026-11-23 (owner):** the map loads automatically on both the Capture step and the Map tab as soon as a recorded location exists; with no recorded location there is no map. (Originally: Capture step opt-in with a "Show map" button, Map tab automatic.) |
| Privacy notice placement | **Changed 2026-11-23 (owner):** the long paragraph left the screen. A compact "(i) Map privacy" link under the map opens a bottom sheet with the full notice. Condition changed from "inline notice before the map loads" to "accessible notice" (see "Changes after the first sign-off"). |
| URL allow-list | Kept as defence in depth: by host only (`tiles.openfreemap.org`), not by path |
| Device test | Not run. A real device test that makes map requests needs separate authorisation (D-G) |

## What the code does to meet the conditions
1. **Privacy notice, now on demand** (`capture.location.map.privacy`, English, Sinhala, Tamil): shown in a bottom sheet opened by the compact "Map privacy" link (`capture.location.map.privacyLink`, at least 48 dp high, with an accessibility label) on the Capture step and the Map tab. The text names the provider and its content-delivery network (Cloudflare), says they can see the phone's IP address and the area being viewed, and that the worker's name, Worker ID, photos and GPS coordinates are not sent. The provider and CDN names come from the provider configuration (`MAP_PROVIDER.name` and `.cdn`), so the notice stays correct if the provider changes. Sinhala and Tamil text is provisional and **needs native-speaker review**.
2. **HTTPS only and host allow-list:** the style is bundled (`libertyStyle.json`, copied 2026-11-23) so the provider cannot name other hosts; a request policy (`mapHostPolicy.ts`) rewrites every request that is not `https://tiles.openfreemap.org/...` to a harmless path on that host. If the policy cannot be installed the map does not start (it shows the failure state). A test checks that every address in the bundled style is https on the allowed host. The policy is tested with mocks and regular expressions only; it has not run against the real MapLibre on a device until the device test (D-G) is authorised.
3. **Read-only preview:** the preview maps have no press, long-press or region handler, so they never change a recorded location; GPS, accuracy and capture code never import the map (provider-independence tests). The one exception is the separate Inspection pin picker (2026-12-01).
4. **Markers (Figma):** device GPS evidence is the blue ring and dot; manual-selection evidence is the green pin.
5. **No API key**, no new dependency, no native change.
6. **No coordinate logging:** the map and location code has no console output (a test checks it).

## Changes after the first sign-off
- **2026-11-23, project owner, after seeing the device screenshots:**
  1. The Capture step changed from **opt-in ("Show map" button) to automatic loading**; the Map tab already loaded automatically. With no recorded location, no map is shown.
  2. The **long privacy paragraph was moved off the screen** into an on-demand **"Map privacy" bottom sheet**. The condition therefore changed from an *inline notice before the map loads* to an *accessible notice*. **Reason given: a cleaner screen.** Consequence, recorded on purpose: the worker no longer sees the notice before the first map request; the request happens as soon as a location is recorded, and the notice is one tap away.
  3. The attribution line, both attribution links and the "marker shows the recorded location" caption are kept exactly as before (licence requirement).
  4. The place card was renamed **"Nearby place"** (was "Approximate location") on both screens and now also appears on the Map tab (offline gazetteer, GeoNames and Wikidata credit, worded as a nearby place and not a verified address). Sinhala and Tamil names are provisional.
  5. The Map tab shows latitude and longitude with 5 decimals (display only; stored and recorded values are unchanged), and an optional line **"Nearby road (from map)"**, read with MapLibre's rendered-feature query from the road labels already drawn near the marker: a local query, **no extra network request, nothing sent, nothing logged, no reverse-geocoding service**. It is a label of the map, never an address, and is hidden when nothing is found. It is **tested with mocks only**; its behaviour on a device is not yet checked.
  6. Unchanged: the URL allow-list and hardening, every map state (loading, slow, failed with "Try again", offline, disabled), no new dependency, no native change.
- **2026-11-23, project owner, later task ("complete the map"):** the Map tab became a full-height map that can be panned and zoomed (rotation and tilt stay off) with a re-centre control and a collapsible details card; the accuracy circle is drawn from the reported accuracy; an OPT-IN, default-off, foreground-only "Follow my location" was added (stops on leaving the tab, backgrounding, sign-out and problems; positions stay in memory only). This is an owner-requested extension of the scope line above ("live tracking" was not approved by the first sign-off). The Capture-step preview is unchanged (not draggable). No new dependency, no native change, no provider or allow-list change. Offline packs: design only (`docs/MAP_OFFLINE_PLAN.md`).


- **2026-12-01, project owner:** a **manual pin for Inspections only** (contract 5.15, C-12). It is offered only when GPS fails, in a separate full-screen picker on the same map, provider, bundled style and host allow-list. The worker taps the map and confirms; the point is saved with source `manual` and no accuracy. Coordinates are never typed or shown for entry. The picker shows the credit and the Map privacy link; browsing it lets the provider see the area viewed, as with the preview. **Scope unchanged: development and pilot only.** No boundary check is applied to the pin (open item). No new dependency, no native change.

## OPEN ITEMS
1. **OPEN ITEM: HTTPS-only at operating-system level.** The Android **debug** build sets `usesCleartextTraffic="true"` (the React Native Gradle plugin does this so the debug app can reach Metro over http); only **release** builds set it to `false`. The JavaScript allow-list and the HTTPS-only style test above are the protection for the pilot. OS-level enforcement (a network security config, or a release build with `usesCleartextTraffic=false`) is an open item for the release-build step and needs a native change and a rebuild; it was deliberately **not** done in this change.
2. Real-device behaviour of the request policy (refused request, retry behaviour) is **not tested** until the owner authorises the device test (D-G).
3. Production and offline: self-hosted tiles, caching and offline packs are not approved.
4. Sinhala and Tamil text added or changed by these changes (the privacy notice and link, "Nearby place", "Nearby road (from map)"): native-speaker review.
5a. **Nearby road (from map)** has been checked with mocks only; whether real road labels are drawn and found near the marker at the preview zoom is to be checked on a device.
5. Re-run the host check (`docs/MAP_HOSTS.md`) before any production decision; the provider can change its style, TileJSON, sprite version or CDN without notice.
6. **Updated 2026-11-23 (factual):** the accuracy circle, the pannable Map tab with a re-centre control and an opt-in foreground "Follow my location" are now implemented (JS only; see `docs/test-reports/MAP_FINAL_AUDIT.md`). They are unit-tested with mocks only and NOT verified on a device. Background tracking, trails, a manual pin and offline packs are still not built.

## Where to look
`docs/MAP_HOSTS.md` (hosts the style loads), `src/services/map/README.md`, `src/services/map/mapConfig.ts`, `src/services/map/mapHostPolicy.ts`, `src/features/observations/__tests__/mapGate.test.tsx`.
