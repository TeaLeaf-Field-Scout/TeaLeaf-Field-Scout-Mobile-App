# Batch 6 — GPS Map Preview: investigation (no implementation)

Date: 2026-11-22 · Working dir `C:\TLB` · Read-only. Only this report was created. Nothing was enabled, installed, built or changed; no GPS was requested, no photo or observation created, the phone was not touched in this step. Provider facts come from web searches today and are marked where unverified; **pricing and terms must be re-checked on the provider's own page before any decision**.

## 1. Executive summary
- A real map **already exists in the code**: `MapPreview.tsx` (MapLibre, `@maplibre/maplibre-react-native` 11.5.1) with a marker, loading/slow/failed/offline states, attribution links and tests. It is **switched off on purpose** by `MAP_PREVIEW_ENABLED = false` because no external map request is approved yet (legal, privacy and provider-host checks are still pending).
- It is currently a **read-only picture** (pan, rotate and tilt off; pinch zoom on), centred on a *recorded* location. It is not yet a Google-Maps-style live GPS map: there is no live "you are here" tracking, no accuracy circle, no free panning.
- **Recommendation:** keep MapLibre (already installed, no API key, no new native dependency) and add the missing behaviours on top of it in phases. Do **not** switch to Google Maps: it would add a second map SDK, an API key and a billing account, Google's terms limit caching/offline use, and it sends location-related data to Google. Choose the tile source separately: use OpenFreeMap only for development/pilot, and plan a **controlled tile source for production** (self-hosted Sri Lanka tiles) because the public instance has no SLA and offline needs are real in tea estates.
- Most of what you want is a **JS-only change** (no rebuild): turning the gate on, panning, accuracy circle, live marker, states. Anything new in native code (offline packs are already in MapLibre's API; Google Maps would be new) is separate.
- Before the gate can be flipped, **decisions and approvals are needed** (§10): provider/hosting, legal (OSM/ODbL attribution), privacy (tile requests reveal the area and the IP address), and offline policy.

## 2. Existing architecture and current limitations
| Piece | File | Role / limit |
|---|---|---|
| Gate | `src/services/map/mapConfig.ts` | `MAP_PREVIEW_ENABLED = false as boolean`, a literal with no env, build or runtime switch. Also holds the single provider object `MAP_PROVIDER` (OpenFreeMap "Liberty" style URL, attribution text and links, preview zoom 14), slow-load time 15 s, preview height 200 dp |
| Renderer | `src/services/map/MapPreview.tsx` | The only file that imports MapLibre. Marker only (Batch 5: green 28 dp pin). `dragPan`, `touchRotate`, `touchPitch` off; `touchZoom` and double-tap zoom on. Reports loaded/failed. Never requests GPS, never moves the marker |
| Wrapper | `src/features/observations/screens/LocationPreviewMap.tsx` | Gate, disabled notice, loading/slow/failed/offline states, "Try again", provenance caption (Device GPS vs Manual Selection), attribution links, error boundary. Loads MapLibre lazily only when enabled |
| Capture step | `LocationStep.tsx` → `LocationPreviewMap` | Shows the preview only when **recorded evidence** exists |
| Map tab | `src/features/map/MapLocationPanel.tsx`, `MapScreen.tsx` | A "Show my location" button that asks the same location port once; shows a card with coordinates. The map is the same gated component |
| GPS | `src/services/location/NativeLocationPort.ts` (+ `@react-native-community/geolocation` 3.4.0) | One position per request (`getCurrentPosition`), timeout, real accuracy kept (0 means "none" and is left out), permission handling, accuracy classification applied elsewhere. **No continuous watch** |
| Connectivity | `src/services/connectivity` | Default `unknown` (the app cannot know if it is online); only dev builds simulate offline |
| Android | `AndroidManifest.xml` | Already has INTERNET, FINE and COARSE location |

**Limits today:** (1) disabled; (2) static, centred on the recorded point only; (3) no live marker updates (single-shot GPS); (4) no accuracy circle; (5) no offline tiles (README: "offline map packs are a later phase"); (6) the connectivity state is usually `unknown`, so the "offline" notice rarely appears and MapLibre keeps retrying silently (hence the 15 s "slow" hint); (7) Batch 3/F3.3 product rule: the map must never change a recorded location, and the worker never types coordinates; a manual pin is a separate gated phase.

## 3. Why `MAP_PREVIEW_ENABLED` is false
From `mapConfig.ts` and the map README: the project team approved **development** with OpenFreeMap (MapLibre, Liberty style) but that is **not permission to make external requests**. Still open: (a) legal review of OpenStreetMap-derived data (ODbL attribution and share-alike effects); (b) Identity/Security approval of the privacy exposure; (c) verification of the hosts the Liberty style contacts (VER-2); (d) offline and caching requirements undecided; (e) production hosting undecided; (f) the public OSM tile servers must not be used. A test suite (`mapGate.test.tsx`) fails if the gate is true, so enabling requires a deliberate reviewed change.

## 4. What is needed to enable a real map safely
1. Written decisions on provider, hosting and offline policy (§10).
2. Legal sign-off on attribution wording (text and links already implemented) and ODbL effects.
3. Privacy sign-off and a worker-facing notice (the map sends the phone's IP address and tile coordinates that reveal the approximate area and time; not identity, photos or exact GPS).
4. VER-2: list the hosts the chosen style loads (style, tiles, glyphs, sprites).
5. Device validation procedure approved (this needs external requests from the phone).
6. Then a one-line gate change in a reviewed change, plus test updates.
Technically the map code is ready; the blockers are approvals, not engineering.

## 5. Provider comparison
| Criterion | MapLibre + OpenFreeMap (current) | MapLibre + self-hosted tiles (e.g. OpenMapTiles/Protomaps data for Sri Lanka) | MapLibre + commercial tiles (e.g. MapTiler) | Google Maps (SDK via e.g. react-native-maps) |
|---|---|---|---|---|
| New dependency / native change | None (installed) | None for the app; server/CDN work outside the app | None; needs a key | **New SDK, native Android change, rebuild, API key in the manifest** |
| API key / billing | None | None (you pay hosting) | Key required; free plan is non-commercial only per MapTiler's terms; paid plans from roughly $25–30/month per secondary sources (verify) | Key + billing account required. Google's docs say mobile native map loads are unlimited; sources conflict on older per-load prices (verify on Google's pricing page) |
| Licence / attribution | OpenMapTiles + OpenStreetMap credit, ODbL data; implemented in the app | Same data licence; you control the style | Provider logo/attribution required | Google logo/attribution; Google Maps Platform terms (restrictions on caching and offline) |
| Reliability | Public instance is free "as-is", no SLA (its terms page, updated Feb 2025) | Under your control | Contractual | High |
| Offline | Online only today; offline packs are possible with MapLibre but need the provider's permission and policy | **Best fit**: tile packs can be bundled or downloaded for estates | Depends on plan terms | Not offered (terms restrict caching) |
| Privacy | Tile requests go to a third party (IP and area) | Requests go to your own server (a decision for Identity/Security) | Third party | Third party, Google; broader device data |
| Look and feel | Vector OSM style, familiar | Same | Same | Most familiar ("Google-like") |
| Sri Lanka coverage | OSM quality, good in cities, varies in estates | Same data; can add estate layers later | Same | Strong roads; estate detail unknown |
| Fit to existing code | Already integrated and tested | Config change in `MAP_PROVIDER` only | Config + key handling | New integration, new tests, bigger APK |

## 6. Recommended provider and justification
**Renderer: keep MapLibre.** **Tiles: OpenFreeMap for development and pilot only; plan self-hosted tiles for production.**
- It is already installed, tested and isolated: changing the provider is confined to `MAP_PROVIDER` (the README and `mapProviderIndependence` tests already enforce that GPS and capture never touch the map).
- No API key or billing means no secret management and no cost surprise during development.
- Offline matters for field work (estates often have weak signal; the connectivity layer cannot even say if the phone is online), and only a self-hosted or permissively licensed tile source can support offline packs lawfully and reliably.
- Google Maps is rejected for this project because of the added SDK/key/billing, limits on offline caching, the biggest privacy footprint, and no advantage for the stated goals that MapLibre cannot meet. If stakeholders insist on the Google look, that is a separate approval with its own cost and privacy review.

## 7. Cost and API key requirements
- Recommended path: **no API key, no per-request cost**; OpenFreeMap is free (no limits stated, no SLA). Production hosting would cost server/CDN money; amount not estimated (depends on user count and tile hosting choice). OpenFreeMap itself asks for a unique User-Agent and prior arrangement for large downloads (from the repo README).
- Commercial tile services: key required; free plan non-commercial (MapTiler), so not suitable for production without a paid plan.
- Google: key and billing account required; free monthly credit exists, mobile native dynamic maps reported unlimited/free in current docs; confirm before relying on it.
- Keys must never be committed; the rules already in the README forbid it.

## 8. Online and offline behaviour
- **Online:** needs INTERNET (present). Tiles, glyphs and sprites load from the style's hosts; first view of an area is slower on weak mobile data on a Redmi 13C-class phone.
- **Offline today:** an uncached map does not draw; the UI says so honestly; coordinates, accuracy and the place name (offline gazetteer) stay available. GPS works without internet.
- **Offline options:** (a) ambient cache only (areas recently viewed; limited and not guaranteed); (b) offline packs through MapLibre's `OfflineManager` (`createPack`, tile-count limit, cache clearing are available in the installed version), only with a tile source whose terms allow it; (c) a bundled Sri Lanka basemap file for estates. Pack size and estate coverage are **not measured**. The public OSM servers must not be used for this.
- Connectivity is `unknown` by default, so the UI should keep its "slow/can't load" hint rather than claim "offline".

## 9. Privacy considerations
- A tile provider can learn: phone IP address, areas viewed (approximate location of fieldwork), times, User-Agent. Not sent: identity, credentials, photos, observation data, exact coordinates as such (but tile addresses reveal the neighbourhood).
- For estate workers the viewed area can indicate where work happens. Needs Identity/Security approval and a clear worker notice; self-hosted tiles (or packs downloaded once) reduce it, since later views make no external request.
- Live tracking would increase on-device sensitivity (a trail of positions); keep positions in memory only, never log or upload them, and stop updates when the screen is left.
- Google adds its own device and location data collection under its terms.

## 10. UI integration plan (proposed, not built)
Phases (each gated and approved separately; GPS capture, accuracy classification and the wizard are not changed):
1. **Enable the existing preview** (after approvals): flip the gate, keep read-only behaviour, verify the five states on the device with dummy data. Marker already follows Figma (Batch 5).
2. **Accuracy circle and marker update:** draw a circle of radius = reported accuracy (only when accuracy is known; never invent 0); re-centre and move the marker when a new GPS result arrives (new `evidence` prop already re-keys the map). A "Retry GPS" result updates the marker without leaving the screen. Figma already shows the device-position ring and dot (blue) for the device position and a green pin for a manual pin.
3. **Basic interaction:** allow pan and zoom on a **full-screen map on the Map tab** (Figma "Map / Current Location"), keeping the Capture-step preview non-draggable so it does not trap page scroll; a "re-centre on me" control (uses the existing locate icon).
4. **Optional live updates:** a foreground-only position watch on the Map tab (new port method; battery and permission impact to be reviewed), stopped on blur.
5. **Offline packs** (later, needs decisions in §12).
States to provide (copy exists for most): permission denied (existing guidance), GPS off, no fix/timeout, loading, slow, failed with Try again, offline/unreachable, low-accuracy warning. New strings (en/si/ta) only for the accuracy label and re-centre control; Sinhala/Tamil need native-speaker review.
Figma coverage: the Map tab frames (Current Location, Permission Denied, GPS Unavailable, Loading, Provider Error, Offline) already exist; the Figma placeholder says "no map tiles, no provider", so a design note for the real map, accuracy ring and controls should be added.

## 11. Dependencies and native changes
- Recommended path (MapLibre): **no new package, no native change, no rebuild** for phases 1–3; they are JavaScript and configuration. `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` and `INTERNET` are already declared. The installed MapLibre has a built-in user-location component with an optional accuracy circle and heading, but it uses MapLibre's own location manager, so using it would be a second location source; prefer drawing the marker and circle from the app's existing `LocationPort`, which keeps the accuracy rules in one place. Phase 4 (live watch) may need a small change to the location adapter (JS); verify the geolocation package's watch support before relying on it.
- Offline packs: use MapLibre's existing offline module (JS API); storage and size limits to be set.
- Google Maps path: new dependency (e.g. `react-native-maps`), Google Play services requirement, API key in the Android manifest, Gradle changes and a **native rebuild**; reviewed separately.
- Android build note already in the README: MapLibre raises `okhttp` to 4.12.0; builds use the short-path copy (`C:\TLB`).

## 12. Testing strategy
- Keep `mapGate`, `locationPreviewMap`, `mapFailureHandling`, `mapAttributionLinks`, `mapProviderIndependence`; update only the pieces that state the initial provider or the gate.
- New unit tests: accuracy circle radius and omission when accuracy is unknown; marker follows a new GPS result; no map request while the gate is off; permission-denied, GPS-off, no-fix, loading, slow, failed, offline states; longitude/latitude order; no coordinates logged.
- Contract test that GPS/accuracy/capture code never imports the map (already exists).
- Device (Redmi 13C, approved procedure only): cold-load time and memory with the map on a mid-range MediaTek phone, behaviour on weak or no signal (real offline needs approval to change connectivity), rotation, large font, Sinhala/Tamil layouts, TalkBack for the map and controls, battery for any live watch. **Not possible without approvals:** any device test that needs the phone's real GPS or external map requests, and any network-condition change.
- Also needed: confirm the **MainActivity relaunch crash found in Batch 5.1** is fixed before relying on long device sessions (a native-state crash there would affect every screen, including a map screen).

## 13. Risks and unresolved decisions
Risks: public tile service outage or future limits (no SLA); legal/ODbL obligations; privacy exposure of viewed areas; tile cost and data use on mobile data; performance on low-end hardware (texture-mode map already chosen); poor estate coverage in OSM; accuracy circle misread as certainty; scope creep toward a full navigation product (no routes, boundaries or task targets exist: those need Tasks and estate GIS data that are not built).
Decisions needed from you / the team:
1. **D-A Provider path:** MapLibre + OpenFreeMap for pilot, then self-hosted (recommended) vs Google Maps.
2. **D-B Offline requirement:** is offline map viewing required for the pilot (decides self-hosting and packs)?
3. **D-C Approvals:** who gives legal (ODbL) and Identity/Security (privacy) approval, and when.
4. **D-D Scope of "interactive":** read-only preview with zoom (today) vs pan/zoom on the Map tab only (recommended) vs live tracking.
5. **D-E Live updates:** foreground watch on the Map tab, yes or no.
6. **D-F Manual pin:** keep it out of this batch (it needs its own approved design, boundary data and no typed coordinates, per the earlier UX decision).
7. **D-G Authorisation** for a controlled device test that makes real map requests.

## 14. Confirmation
No source, test, translation, asset, native, manifest, dependency, environment or key file was changed. `MAP_PREVIEW_ENABLED` remains `false`. No install, rebuild, force-stop, Metro or ADB change; no GPS request; no photo or observation; staged photos untouched (last SHA-256 check 31/31 match). Work stayed inside `C:\TLB` (one attempted command that listed a path outside it was blocked and re-run without it). Web research used only public provider pages.
