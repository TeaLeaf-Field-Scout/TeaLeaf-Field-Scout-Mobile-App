# Map Preview: Investigation and Implementation Plan (Batch 5 item)

Date: 2026-11-22. Track: `.c68` test app, `C:\TLB`. **Plan only. No source was modified, the provider is not implemented or enabled, and no external map request was made.** Referenced from `BATCH_1_INVESTIGATION.md` section 5 as a roadmap dependency.

## 0. Hard constraints for this item

- `MAP_PREVIEW_ENABLED` stays `false` (`src/services/map/mapConfig.ts`). It is a literal on purpose; `mapGate.test.tsx` fails if it is `true`, and only `mapConfig.ts` and `LocationPreviewMap.tsx` may mention it.
- No external map request (no style, tile, glyph or sprite) until all approvals recorded in `src/services/map/README.md` exist.
- Legal (ODbL data use, attribution), privacy (IP address and viewed areas exposed to the tile host) and map-host (VER-2) reviews are **not** bypassed.
- No new dependency. The installed `@maplibre/maplibre-react-native` 11.5.1 is enough for everything below.
- The provider is not implemented or enabled in this plan.

## 1. What exists today

| Piece | File | State |
|---|---|---|
| Gate and provider object (OpenFreeMap "Liberty", zoom 14, attribution text + 2 links) | `src/services/map/mapConfig.ts` | gate `false` |
| Map drawing (MapLibre `Map` + `Marker`; pan/rotate/tilt off, zoom on; built-in attribution off) | `src/services/map/MapPreview.tsx` | only file importing MapLibre; loaded lazily, never while gated |
| Card with gate, loading, slow (15 s), failed, offline, attribution text and tappable links, retry, error boundary | `src/features/observations/screens/LocationPreviewMap.tsx` | complete, tested with the gate forced on in tests |
| Location step uses the card | `LocationStep.tsx` → `LocationPreviewMap` | shows only "Map preview is not available yet." |
| Map tab | `src/features/map/screens/MapScreen.tsx` + `MapLocationPanel.tsx` | shows "Map unavailable" notice, then (after a tap) the device position and the same `LocationPreviewMap` |
| Guard tests | `mapGate`, `locationPreviewMap`, `mapFailureHandling`, `mapProviderIndependence`, `mapAttributionLinks`, `mapTab` | green |

Verified on the device (E2E session): with the gate off, both screens show only text; the Map tab shows a real GPS position ("± 12 m — as reported by the device", provenance "Device GPS") but no map.

## 2. Findings

### 2.1 Rendering and consistency between the two screens

- Both screens already render the **same component** (`LocationPreviewMap`), so rendering, states and attribution are consistent by construction when the gate opens.
- They differ in what surrounds it: the Map tab adds a separate "Map unavailable / provider not approved" result card (`map.unavailableTitle/Body`) **and** the card's own "Map preview is not available yet." notice, so with the gate off the Map tab shows **two** unavailable messages and the Location step shows one.
- Marker: `MapPreview` draws one red map-pin icon for every source. The approved Figma map frames use a legend with three different markers: **Device position** (blue dot with a ring), **Manual pin** (green pin), **Task target** (orange target). The current single red pin does not follow that, and "GPS current location" is not distinguished from "recorded location".

### 2.2 Accuracy representation

- Not drawn at all today. `LocationEvidence.accuracyMeters` is available on both screens (the Map tab shows it as text).
- The library can draw it without a new dependency: `GeoJSONSource` plus a fill/line `Layer`, both exported by the installed version. A circle layer's radius is in pixels, so a metre-accurate circle needs a polygon built in JavaScript (about 48 points around the position, from a metre radius).
- Rules to keep: draw nothing when accuracy is missing (never a default circle), cap or hide a circle that is implausibly large for the preview zoom, label it "± N m — as reported by the device", and style low accuracy differently without claiming it is a verified position. A manual pin has no accuracy.

### 2.3 States

| State | Today | Gap |
|---|---|---|
| Gate off ("unavailable") | text only; Map tab shows two notices (BUG-10) | one consistent state; Figma shows a placeholder canvas with a "Map provider pending" badge |
| Loading | "Loading map…" overlay, tested | none |
| Slow (15 s) | message + Try again | none |
| Failed (library error / JS error boundary) | message + Try again | none |
| Offline | shown only when the connectivity port says `offline` and the map has not loaded | **the app has no real connectivity detection**: the port is `unknown` in release; only the DEV panel simulates it. So "offline" will not appear on a real phone; only the 15 s slow state would |
| No/invalid location | messages | none |

Offline options (all need a decision): rely on the slow state only (no new dependency); or add real detection (NetInfo is a **new dependency** and needs approval). The same gap affects Sync Center and Login.

### 2.4 BUG-10 (contradictory Map tab messages)

- Cause: `map.unavailableBody` says "The map provider has not been approved yet. **GPS and task locations will be shown here later.**" while the tab already shows the GPS position below it, and the Location step's card has different wording ("Map preview is not available yet."). Two cards, two wordings, one of them false.
- Files: `MapScreen.tsx`, `MapLocationPanel.tsx`, `LocationPreviewMap.tsx`, `src/i18n/locales/{en,si,ta}.json` (keys `map.unavailableTitle`, `map.unavailableBody`, `capture.location.map.disabled`).

### 2.5 Attribution

- Implemented: visible credit line ("Map: OpenFreeMap © OpenMapTiles Data from OpenStreetMap") plus two tappable links (© OpenStreetMap contributors → openstreetmap.org/copyright; © OpenMapTiles), https-only, system browser, 44 dp targets, TalkBack hints; MapLibre's own attribution button is off so the credit is always visible. Sinhala/Tamil hints are unreviewed.
- Gaps: wording and placement were **not legally reviewed**; attribution must also appear wherever the map appears (both screens, which `LocationPreviewMap` already guarantees); the credit names are not translated (by design).

### 2.6 External requests and privacy

- With the gate off, MapLibre is never loaded and the style URL is never read (`mapGate.test.tsx`). Device behaviour matched: no map UI appeared.
- When enabled, `tiles.openfreemap.org` (and any host its style references: VER-2 pending) sees the phone's IP address and the viewed areas. Offline caching is undecided; the library's own tile cache would hold viewed areas.

## 3. Proposed implementation plan (all later, each step needs approval)

### Step M0: align copy and the unavailable state (gate stays `false`, no external requests)

- Fix BUG-10: one unavailable state, owned by `LocationPreviewMap`, with a single wording used by both screens; remove the false "GPS … will be shown here later" sentence. Map tab no longer renders its own `ResultState`.
- Because `mapGate.test.tsx` forbids other files from reading the gate, the Map tab must stay gate-agnostic: render `LocationPreviewMap` always (including with no position) and let it decide.
- Optional, if you approve the Figma look: draw the approved placeholder canvas with the "Map provider pending" badge and the three-marker legend **without fake markers** (no invented positions).
- Files: `MapScreen.tsx`, `MapLocationPanel.tsx`, `LocationPreviewMap.tsx`, three locale files, tests `mapTab`, `mapGate`, `locationPreviewMap`, `navigation` (the Map test that expects `map-unavailable`).
- Risk: existing tests assert `map-unavailable` and the polite live region; they need updating deliberately.

### Step M1: prepare rendering behind the closed gate (still no requests)

- Marker semantics: separate device-position, manual-pin and task-target visuals per the Figma legend; one marker per screen, driven by `LocationEvidence.source`.
- Accuracy circle: a pure, unit-tested helper that turns (lat, lon, metres) into a GeoJSON polygon; rendering in `MapPreview.tsx` through `GeoJSONSource` + `Layer`; drawn only when accuracy is present and plausible.
- Keep the provider isolated in `mapConfig.ts`; GPS capture, accuracy classification and the session never import the map (`mapProviderIndependence.test.tsx`).
- Tests: pure helper tests; `MapPreview` against the existing MapLibre mock (`__mocks__/@maplibre`); component tests with the gate forced on **in tests only**, as today.
- Risk: more MapLibre surface area to mock; polygon size at zoom 14 for large accuracies.

### Step M2: enable and validate (needs every approval in section 4)

- One reviewed one-line gate change in `mapConfig.ts`, update `mapGate.test.tsx`, README and the Map tab's "unavailable" handling together.
- Device validation on the Redmi 13C only after the plan for external requests is approved: loading, slow, offline (real disconnect needs a network setup that does not depend on the phone's hotspot), failed, attribution links, accuracy circle, both screens, Sinhala/Tamil, rotation, memory.
- Rollback is the same one-line change back to `false`.

## 4. Approvals and decisions required before M2 (nothing is bypassed)

1. Provider approval for production (currently development-only approval; approver not recorded).
2. Legal review of OSM/ODbL data use, attribution wording and placement.
3. Privacy approval of the tile-request exposure (IP, viewed areas).
4. Host verification (VER-2): which hosts the Liberty style contacts.
5. Offline and caching policy.
6. Decision on real connectivity detection (new dependency) versus slow-state only.
7. Approval to use the Figma placeholder/legend look (M0 optional) and the marker designs (M1).

## 5. Recommended tests (summary)

Gate stays false (existing guard tests); one consistent unavailable text on both screens; Map tab and Location step render the same card; marker per source; accuracy polygon helper (radius, latitude scaling, missing/huge accuracy); attribution still visible with links; error boundary and retry unchanged; si/ta key parity; no new network or native access added by M0/M1.

## 6. Native or device-specific changes

M0 and M1: **none** (JS, locale files, tests). M2: no native change expected, but real-device and real-network validation are required, and Android build verification only if a build is wanted.

## 7. Confirmation

No code, configuration, dependency or device data was changed to produce this plan, and the gate was not touched. The only file written besides `BATCH_1_INVESTIGATION.md` is this document, in `C:\TLB\test-reports\`.

**Waiting for approval before any Map Preview work.**
