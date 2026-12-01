# Map feature: final audit (2026-11-23)

Branch `map/complete-phase2-3` (from `ui/splash-login-launcher-icon`). JS only: no dependency, no native change, no rebuild or install. No push.
Prepared by the developer assistant. **Nothing in this report was verified on a device by the assistant**; "Mocked" and "unit-tested" are not
"verified". Synthetic coordinates and place names only (a point in the sea south-west of Sri Lanka).

Status words: **Implemented** (built and unit-tested), **Mocked** (tested only against a fake map or fake port), **Deferred**, **Blocked**,
**NOT verified on device**.

Sources used (all in the repo): `docs/MAP_SIGNOFF.md`, `docs/MAP_HOSTS.md`, `docs/MAP_DEVICE_TEST_PROCEDURE.md`, `docs/DEVIATIONS.md`, `CLAUDE.md`,
`src/services/map/README.md`, `FRONTEND_SCREEN_IMPLEMENTATION_PLAN.md` (requirement summary, section "Documented requirements"),
`docs/test-reports/BATCH_6_MAP_PREVIEW_INVESTIGATION.md`, `docs/test-reports/MAP_PREVIEW_INVESTIGATION_PLAN.md`,
`docs/test-reports/BATCH_5_IMPLEMENTATION_REPORT.md`, `docs/test-reports/BATCH_5_1_CRASH_INVESTIGATION.md`,
`docs/test-reports/BATCH_4_FINAL_VERIFICATION_REPORT.md`. These were copied into the repo in commit `b4b40ad` (the physical-device E2E report was
left out because it shows real coordinates). **Figma:** the Map frames were not opened for this task; I followed the existing screens (the
Map tab, Permission Denied, GPS Unavailable and Retry states already implemented from Figma in earlier batches). Figma fidelity of the new
full-height layout is therefore **NOT checked**.

## Commits on this branch

| Hash | What |
| --- | --- |
| `b4b40ad` | docs: batch reports copied into `docs/test-reports/` |
| `78283e5` | accuracy circle geometry (pure) |
| `f8c46a3` | accuracy circle layers in `MapPreview`, `interactive` prop, `LocationPort.watchLocation`, adapter watch + throttle |
| `32a06ab` | **not mine**: a Login commit (author Fernando P.W.K.S.K.) that landed on this branch while I worked; I did not review it here, the full Jest runs below include it |
| `59073cf` | `OfflineMapService` seam (unavailable by default) |
| `c01f24b` | Map tab: full-height map, re-centre, collapsible details card, Follow my location, new strings |
| `96df9e5` | Map tab wording (`map.tab.*`) |
| `c14e523` | docs: offline plan, device checklist, native-review list, sign-off/README/deviations updates |
| (this report) | `docs/test-reports/MAP_FINAL_AUDIT.md` |

---

## 1. Gate, sign-off and hardening

- **Requirement / source:** `docs/MAP_SIGNOFF.md` (pilot sign-off, three conditions: privacy notice, HTTPS only, pinned style); `docs/MAP_HOSTS.md`;
  `src/services/map/mapConfig.ts`.
- **Implemented (earlier batches, unchanged by this task):** `MAP_PREVIEW_ENABLED = true` only because of `MAP_PILOT_SIGNOFF`; host allow-list
  `['tiles.openfreemap.org']` (`mapConfig.ts`, `mapHostPolicy.ts`, installed with `TransformRequestManager.addUrlTransform` before any map is drawn, failing
  closed); bundled style `libertyStyle.json` (the provider cannot name other hosts); HTTPS enforced by the policy and the style.
  `MAP_PROVIDER`, the allow-list and the sign-off decisions were **not changed**; `docs/MAP_SIGNOFF.md` got only factual additions (section 11 below).
- **Tests:** `src/features/observations/__tests__/mapGate.test.tsx`, `mapFailureHandling`, `__tests__/mapPilot.test.tsx` (gate on/off, host policy, fail-closed).
  One assertion in `mapGate.test.tsx` was changed (see section 10).
- **Evidence:** device run D-G of 2026-11-23 (`docs/MAP_DEVICE_TEST_PROCEDURE.md` section 7): exactly one remote endpoint (Cloudflare address of
  `tiles.openfreemap.org`) observed, map loaded on the Capture step and the Map tab.
- **Status:** Implemented; allow-list behaviour against the real MapLibre is **Mocked / NOT verified on device** (no blocked request ever occurred).
- **Risks / open items:** **OS-level HTTPS-only is OPEN.** The Android debug build sets `usesCleartextTraffic="true"` (Metro); only release builds
  set it false. The JS allow-list is defence in depth, not OS enforcement; a release-build check is needed. OpenFreeMap has no SLA; the style may
  change upstream (re-run the host check before any production use).

## 2. Capture-step preview (auto-load, Map privacy link and sheet, attribution)

- **Requirement / source:** owner decisions 2026-11-23 (`docs/MAP_SIGNOFF.md` "Changes after the first sign-off"); ODbL attribution.
- **Implemented:** `src/features/observations/screens/LocationPreviewMap.tsx` (auto-load when valid evidence exists; states loading, slow after
  `MAP_SLOW_LOAD_MS` = 15 s, failed with Try again, offline, invalid, disabled; error boundary), `MapPrivacySheet.tsx` (on-demand sheet), attribution line and
  both links under the map. **Unchanged behaviour in this task:** the preview is still **not draggable** (no `interactive`, tested in `__tests__/mapLive.test.tsx`).
  Two small internal changes: a map that is already loaded now keeps showing while the position moves (it no longer remounts), and the error boundary
  key is the attempt counter.
- **Tests:** `locationPreviewMap.test.tsx`, `mapAttributionLinks.test.tsx`, `mapFailureHandling.test.tsx`, `mapGate.test.tsx`, `mapPilot.test.tsx` (all passing, unchanged except one regex).
- **Evidence:** D-G device run (screenshots `DG_*` not kept in the repo): map loaded automatically, privacy notice, links visible (before the owner moved the notice to an on-demand sheet).
  The on-demand sheet and the current build were **not re-verified on a device after this task**.
- **Status:** Implemented; **NOT verified on device** for the current build.
- **Risks:** the "Map privacy" sheet and attribution links were last device-checked before later UI changes. Pinch zoom, TalkBack and Sinhala/Tamil
  rendering of the notice were never device-tested.

## 3. Map tab: current location, coordinates, "Nearby place" and "Nearby road"

- **Requirement / source:** Figma "Map / Current Location", "Permission Denied", "GPS Unavailable" (earlier batches); owner decisions 2026-11-23; MOB-GPS-05/-08.
- **Implemented:** `src/features/map/MapLocationPanel.tsx` (position only on a tap; problems with their own messages; **last valid position kept**
  when a later attempt fails; **Open settings** button for permission problems via `Linking.openSettings`), `MapDetailsCard.tsx` (collapsible card:
  latitude and longitude with 5 decimals (display only), accuracy, provenance, "Nearby place" card from the offline gazetteer, with the "not a verified
  address" wording), "Nearby road (from map)" read locally from the labels already drawn. Wording: the Map tab says "current position" and "Nothing is
  recorded" (own `map.tab.*` strings); the place card reads "Approximate nearby place based on your current location reading. This is not a verified address."
- **Layout change:** the Map tab no longer scrolls when it has a position (`AppScreen bare`); without a position it is a short scrolling page.
- **Tests:** `__tests__/mapTab.test.tsx` (states, no GPS read on opening, 5-decimal display, no logging, place card), `__tests__/mapLive.test.tsx` (settings shortcut, wording).
- **Evidence:** D-G device run covered the earlier Map tab (position, accuracy, map loads). The new layout is **NOT verified on device**.
- **Status:** Implemented; layout, card height at largest font and Tamil/Sinhala, and TalkBack **NOT verified on device**.
- **Risks / open items:** "Nearby road" depends on real road labels being drawn near the marker (mocked only, `docs/MAP_SIGNOFF.md` item 5a). Figma not re-read (see top).

## 4. Accuracy circle and marker updates

- **Requirement / source:** this task, scope A; MOB-GPS-02 (accuracy), MOB-GPS-06 (retry must not remove data), MOB-GPS-08 (never fabricate).
- **Implemented:**
  - `src/services/map/accuracyCircle.ts`: a 64-point closed GeoJSON polygon, radius = the reported accuracy, **[longitude, latitude] order**, geodesic
    approximation (sphere, 6,371,008.8 m); returns `null` for undefined, 0, negative or non-finite accuracy, or an invalid position, so nothing is invented.
  - `src/services/map/MapPreview.tsx`: draws it as a fill layer and an outline layer from the app's own `LocationPort` evidence (MapLibre's user-location
    layer is **not used**: one location source); marker, camera and circle follow a new position (camera eased by ref); device fix = blue ring and dot, manual = green pin.
  - Accuracy in words: the one-line summary "± N m · Device GPS" (or "Accuracy not reported"), the accuracy row, and the circle note; a **low-accuracy warning**
    (reported low, or POOR / VERY_POOR by the existing provisional classifier) that says the circle is not certainty; an "accuracy not reported" message instead of a circle when unknown.
  - Retry (the update button) moves marker, circle and camera **without leaving the screen** or reloading the map; a failed retry keeps the existing valid
    position and says so (`map-refresh-failed`).
- **Tests:** `src/services/map/__tests__/accuracyCircle.test.ts` (radius within 0.5% at 5, 25, 120, 1500 m; lon/lat order; closed ring with 64 distinct points; centred;
  omitted for undefined / 0 / negative / NaN / Infinity; invalid position), `__tests__/mapLive.test.tsx` (layers present with the right radius; no layers for unknown / 0;
  marker and circle follow a new result; failed retry keeps evidence for four failure kinds; recovery clears the message).
- **Evidence:** unit tests only.
- **Status:** Implemented; layer rendering is **Mocked** (the Jest map stand-in records props); **NOT verified on device**.
- **Risks:** the circle is drawn with `GeoJSONSource` + `Layer` from the installed MapLibre 11.5.1 API (type-checked, never run on a real map). Colours reuse the info-blue token.
  The geometry error (under 0.5%) is far below GPS error. The "POOR" thresholds are the existing **provisional** values (not approved).

## 5. Pan, zoom and re-centre

- **Requirement / source:** this task, scope B; owner ruling 1 (collapsible bottom card, no drag sheet); Figma "Map / Current Location" (not re-read).
- **Implemented:** `MapPreview` `interactive` prop (Map tab only): pan on, pinch and double-tap zoom on, **rotation and tilt off**; the camera is not controlled by props while
  interactive (they would fight the gesture) and is eased by ref. Re-centre control (`map-recenter`, 48 dp, locate icon, accessibility label) increments a counter that eases the
  camera to the marker. The map has **no press, long-press or region handler**, so panning and zooming cannot change a position; no manual pin, no typed coordinates, no routes, ETA or boundaries.
  Collapsible card: expand/collapse **button** (48 dp, label changes, `accessibilityState.expanded`), collapsed = one-line summary + update button + warning + Follow switch,
  expanded = rows + circle note + Nearby place, **scrolls inside**, `maxHeight` = 50% of the window. Attribution line, both links and Map privacy link stay visible collapsed and expanded.
  The Map tab is non-scrolling, so no parent ScrollView competes with the pan.
- **Tests:** `__tests__/mapLive.test.tsx` ("Pan, zoom and re-centre", "Collapsible details card"): flags on the Map tab, no controlled camera, 48 dp and label on both controls,
  eased camera on re-centre, Capture preview still non-draggable (source check), no map press handlers, card collapsed by default and capped at half the screen, attribution visible in both states.
- **Status:** Implemented; **Mocked**; gesture feel, real re-centre and the card at largest font / Tamil / Sinhala **NOT verified on device**.
- **Risks:** a Switch / chevron / map overlap on very small phones; the card cap is 50% of the window height (a very tall expanded body scrolls inside). Pinch zoom was never device-tested (adb cannot send two-finger input).

## 6. Live location

- **Requirement / source:** this task, scope C; D-E in `docs/test-reports/BATCH_6_MAP_PREVIEW_INVESTIGATION.md`. **Scope note:** the first sign-off did not approve live tracking; this is an
  owner-requested extension, recorded in `docs/MAP_SIGNOFF.md` and `docs/DEVIATIONS.md`.
- **Verified before building:** `@react-native-community/geolocation` 3.4.0 (already installed and linked) exports `watchPosition` / `clearWatch` with `distanceFilter`, `interval`, `fastestInterval`. **No new dependency and no native change was needed.**
- **Implemented:**
  - `LocationPort.watchLocation?` (optional; `src/features/observations/capture/ports.ts`); `NativeLocationPort` implements it (`watchLocation`) with the same permission step as a single request, ends the watch on the first problem
    (permission lost, location off, no provider, invalid fix) and reports it once; `nativeLocationDeps.ts` binds `watchPosition` / `clearWatch`.
  - **Throttle in JS** (`src/services/location/geo.ts`, in memory only): first position taken; then at least 2 s apart AND (moved at least 10 m, or 30 s of silence so the circle can refresh); native hints use the same numbers.
  - `src/features/map/useFollowMyLocation.ts`: **default OFF**; watches only while the worker turned it on AND the tab is focused AND the app is in the foreground; **stops and turns Follow off** on blur, background, sign-out and unmount; a problem stops it and the screen shows the existing problem message with Retry; Retry (update) is **hidden while following**.
  - Positions stay in memory only: no trail, no log, no upload, no persistence.
- **Tests:** `src/services/location/__tests__/watchLocation.test.ts` (no watch without bindings; nothing watched until started; native options; located evidence as reported; throttle drops; stop clears once and silences;
  stop before permission never starts; permission refused; permission lost / GPS off end the watch once; native start failure; no console output; throttle and distance helper),
  `__tests__/mapLive.test.tsx` ("Follow my location": default off, start/stop, marker and circle follow, Retry hidden, blur, background, sign-out, unmount, problem while following, no switch without a watch port, no logging/storage in the code).
- **Status:** Implemented; **Mocked** (fake bindings); **NOT verified on device** (real `watchPosition`, the Android location-manager provider's handling of the options, throttle behaviour, battery).
- **Risks:** with `locationProvider: 'android'` the library may ignore some options, which is why the throttle is in JS (but a busy native emitter still wakes JS). Permission revocation while the app is in the background is handled only as "stop on background". Battery is unmeasured.

## 7. Offline map packs (design only) and `OfflineMapService`

- **Requirement / source:** this task, scope D; `docs/MAP_SIGNOFF.md` (offline not approved); D-B.
- **Implemented:** `docs/MAP_OFFLINE_PLAN.md` (OfflineManager `createPack` options and tile-count limit, size estimation method, Wi-Fi-only UX with progress and delete, licence and hosting
  including self-hosted Protomaps PMTiles for Sri Lanka, privacy effect, testing plan, open decisions D-B / D-E); `src/services/map/offlineMapService.ts` (provider-agnostic interface; default `unavailable` for every call; no network, no storage, no MapLibre import).
  **No downloads and no UI that promises offline maps** (a test checks that nothing reads the service).
- **Tests:** `src/services/map/__tests__/offlineMapService.test.ts` (unavailable default, register/reset, provider independence and no network, no screen uses it) plus the provider-independence scan of `services/location` and `observations/capture`.
- **Status:** Design **Implemented as a document**; code seam **Implemented**; downloads **Deferred**; real packs **Blocked** by D-B and by the absence of a production tile source.
- **Risks / open items:** no measured tile sizes exist, so the plan gives no storage figure; legal (ODbL on stored tiles) and hosting ownership are undecided.

## 8. Privacy, security and licensing

- **What third parties see:** OpenFreeMap and its CDN (Cloudflare) see the phone's IP address and the area being viewed (tile requests); not the worker's name, Worker ID, photos or GPS coordinates (tile coordinates reveal the viewed area, which the privacy notice states). Following the worker around makes tile requests follow them too.
- **ODbL attribution:** "(c) OpenStreetMap contributors / OpenMapTiles" line and both links stay visible in every state of the Map tab and the Capture preview (tested); the place card keeps its GeoNames/Wikidata credit.
- **No coordinate logging:** no console output in the map, location or follow code (tests scan the source and spy on `console` while following); the earlier incident (real coordinates in a test commit) was cleaned and **purged** from the Git object store on 2026-11-23, and `CLAUDE.md` now requires synthetic coordinates and place names in tests and docs.
- **Synthetic test data:** all new tests use a point in the sea (5.5, 79.5) and offsets of it.
- **Follow is memory-only:** no trail, no upload, no persistence (code scan test); default off; foreground only.
- **Supply chain:** no new dependency, no native change, no lockfile change in this task. MapLibre 11.5.1 and geolocation 3.4.0 were already installed.
- **Provider independence:** MapLibre is imported only in `src/services/map/MapPreview.tsx` (existing test, extended by a scan that `services/location` and `observations/capture` never import the map). `accuracyCircle.ts` imports only `services/location/geo` (map → location is allowed, the reverse is not).
- **Status:** Implemented; privacy of the **real** network traffic of the new behaviour (Follow) is **NOT verified**.
- **Open items:** OS-level HTTPS (section 1); legal sign-off is for the pilot only; Follow increases tile traffic and should be mentioned to workers if the pilot continues.

## 9. Localisation and accessibility

- **Strings:** new or changed Map strings exist in **en, si and ta** (parity: 746 keys each, identical key sets). **Sinhala and Tamil are provisional, written by the assistant, and need native-speaker review.**
  The full list (English, Sinhala, Tamil side by side) is `docs/i18n/NATIVE_REVIEW_MAP_STRINGS.md`.
- **Touch targets (>= 48 dp, tested for width/height):** re-centre control, update button, expand/collapse button; the Follow row is `minHeight` 48 dp with a labelled switch. Map privacy and attribution links keep their existing 48 dp targets.
- **TalkBack / state:** the toggle carries `accessibilityState.expanded` and a changing label; the switch has a label and hint; accuracy is stated in words, not by colour or the circle alone; the warning is text.
- **Large font / Tamil / Sinhala:** the card is capped at 50% of the window height and the expanded body scrolls inside it; letter spacing is Latin-only (earlier fix). **NOT verified on device.**
- **Status:** Implemented in code and unit tests; TalkBack reading order, largest font and Tamil/Sinhala layout **NOT verified on device**.

## 10. Automated quality gates

| Gate | Result |
| --- | --- |
| `tsc --noEmit` | clean |
| ESLint, `src` and `__tests__` | clean (0 errors, 0 warnings) |
| ESLint, whole project (`eslint .`) | **1 error, 33 warnings, all pre-existing:** the error is `react-hooks/exhaustive-deps` in `__mocks__/react-native-vision-camera.js`; the warnings are in `scripts/osm`. Not touched. |
| Translation parity | en 746 = si 746 = ta 746 keys, identical key sets |
| Jest run 1 | 178 of 178 suites, 5,353 of 5,353 tests, about 250 s |
| Jest run 2 | 178 of 178 suites, 5,353 of 5,353 tests, about 210 s |
| Before this task | 174 suites, 5,288 tests (so +4 suites: `accuracyCircle`, `watchLocation`, `offlineMapService`, `mapLive`; +65 tests) |
| Secrets/privacy scan | clean before each commit |

- **Existing tests I had to change: 6** (and why): four in `__tests__/mapTab.test.tsx` (the coordinates, accuracy row, "Nearby place" card and "Not available" now live in the **collapsible details card**, collapsed by default, so each test first presses the toggle; the first also asserts the new collapsed summary);
  one in `src/features/observations/__tests__/mapGate.test.tsx` (a source-pattern regex for the gate JSX, which now has extra props); one in `src/features/observations/__tests__/capturePorts.test.ts` (the allow-list of files that import the capture foundation gained `MapDetailsCard.tsx` and `useFollowMyLocation.ts`). No test logic about behaviour was weakened.
  (The Login commit `32a06ab` and the earlier Login/font/JEST changes are outside this count.)
- **Flaky-test notes:** the 15 s Jest timeout (`jest.config.js`, `docs/TESTING.md`) removed the earlier cold-render timeouts. During one combined partial run, `stepDetailsScreen.test.tsx` ("with the keyboard open only the main action stays in the footer") and one
  `mapLive` assertion failed once under load and passed on re-run and in both full runs; I did not find a cause beyond load and did not change either test. Treat as watch items.

## 11. Device verification status

- **Verified before (D-G run 2026-11-23, `docs/MAP_DEVICE_TEST_PROCEDURE.md`):** map loads on the Capture step and the Map tab with notice, attribution and marker; Capture-step drag does nothing, double-tap zooms; one remote endpoint (Cloudflare address of the provider); no crash; no coordinates in the app's logs.
  **Not tested then:** offline, slow, failed states, pinch zoom, TalkBack, Sinhala/Tamil, large font, request policy against the real library.
- **What you must verify now:** everything new in this task. The exact checklist is `docs/MAP_PHASE2_3_DEVICE_CHECKLIST.md` (A: first use; B: circle and marker; C: pan, zoom, re-centre; D: details card; E: Follow; F: states; G: wording; H: not testable by the assistant).
- **Cannot be tested without approval:** GPS reads, real map requests, connectivity changes, screenshots and UI dumps (the assistant makes none); background-location behaviour (not built).
- **Done by the assistant on the device side:** `scripts/sync-to-tlb.ps1` run for real; Metro (node, PID 14268) confirmed running `react-native start --port 8081` from `C:\TLB`; `adb reverse tcp:8081 tcp:8081` confirmed present (not added). Nothing else on adb, Metro, the phone or mobile data.

## 12. Requirement traceability

The requirement texts themselves are not in the repo; the summary below is `FRONTEND_SCREEN_IMPLEMENTATION_PLAN.md`, "Documented requirements this decision serves (Member 02 v1.9, section 11)". AT-13 and AT-14's own wording is **not in the repo**, so the AT rows map by that summary and are **NOT checked against the source text**.

| Requirement (as summarised) | Implementation | Tests | Status |
| --- | --- | --- | --- |
| MOB-GPS-01 automatic GPS | `NativeLocationPort.requestLocation`; Map tab asks only on a tap; Capture step as before | `NativeLocationPort.test.ts`, `mapTab.test.tsx` | Implemented; device-verified earlier for single reads |
| MOB-GPS-02 accuracy and timestamp | accuracy as reported (0 left out), `deviceFixTime`; accuracy text, circle | `NativeLocationPort.test.ts`, `accuracyCircle.test.ts`, `mapLive.test.tsx` | Implemented; circle **NOT verified on device** |
| MOB-GPS-03 provenance Device GPS / Manual Selection | blue ring and dot vs green pin; provenance row and summary | `mapTab.test.tsx`, `locationPreviewMap.test.tsx` | Implemented (manual only for existing evidence) |
| MOB-GPS-04 map-pin selection | **Not built**: no manual pin, no typed coordinates (D-F, `docs/MAP_SIGNOFF.md`) | n/a | **Deferred** |
| MOB-GPS-05 denied / disabled / no fix / low accuracy handling | five problem messages, Open settings, low/unknown-accuracy warnings | `mapTab.test.tsx`, `mapLive.test.tsx`, capture tests | Implemented; settings shortcut **NOT verified on device** |
| MOB-GPS-06 retry must not remove data | failed retry and failed follow keep the last valid position | `mapLive.test.tsx` | Implemented; **Mocked** |
| MOB-GPS-07 preserve coordinates offline | position stays when the map cannot load (offline message, card and numbers kept); recording/persistence is the capture session's job (not changed) | `locationPreviewMap.test.tsx`, `mapLive.test.tsx` | Implemented for display; persistence **out of scope here** |
| MOB-GPS-08 never fabricate or substitute | circle `null` for unknown/0; no default place; marker only from evidence | `accuracyCircle.test.ts`, `mapLive.test.tsx` | Implemented |
| Basic map mandatory | MapLibre map on the Capture step and the Map tab, with attribution | gate, preview and Map tab tests | Implemented for the pilot (OpenFreeMap, dev/pilot only); production tile source **open** |
| AT-13 / AT-14 | mapped to the GPS requirements above | as above | **NOT checked against the acceptance-test text** |

## 13. Open decisions and next steps

1. **Production tile source** (D-A, D-B): self-hosted Sri Lanka tiles (recommended: Protomaps PMTiles) or a contracted provider; needed before any offline pack or production use (`docs/MAP_OFFLINE_PLAN.md`).
2. **OS-level HTTPS enforcement** in the release build (`usesCleartextTraffic`), with a release-build check of the host policy.
3. **Native-speaker review** of the Sinhala and Tamil strings (`docs/i18n/NATIVE_REVIEW_MAP_STRINGS.md`).
4. **D-B** offline required for the pilot? **D-E** live updates: foreground Follow is built as opt-in; confirm it stays, and whether workers should be told it increases tile traffic.
5. **Device verification** of this task (`docs/MAP_PHASE2_3_DEVICE_CHECKLIST.md`), then a decision on acceptance. The assistant does not claim acceptance.
6. **Figma check** of the new Map tab layout (full-height map with a bottom card) against the "Map / Current Location" frame.
7. **Accuracy thresholds** are provisional (`locationAccuracy.ts`); the low-accuracy warning follows them.
8. Watch items: the occasional load-related test failure noted in section 10; the Login commit `32a06ab` on this branch should be reviewed by its author.
