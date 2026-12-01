# Batch 5 — Location icon integration: investigation (no implementation)

Date: 2026-11-22 · Working dir `C:\TLB` · Read-only investigation. Only this report was created. No source, test, translation, asset, dependency, native or setting file was changed, and the phone was not touched.

## 1. Executive summary
- The Figma integration works and I read the file "Mobile Application UI design" (`CzC68HQOWdqcmgtZYcF4UF`). The Location/GPS icons in the design are **two symbols of the Figma Icon set**: `map-pin` (node `23:32`) and `locate-fixed` (node `23:141`). Both are 24 dp, 2 dp round-cap outline strokes, drawn from the Lucide set.
- **The project already uses these two icons** through one registry (`src/components/common/Icon.tsx`, entries `map-pin` and `locate-fixed`, Lucide 1.72.0). There is no separate image asset to import, and none is needed: the Figma file itself says the paths are "reproduced from the Lucide icon set".
- `locate-fixed` matches Figma exactly (same lines and circles). `map-pin` differs only in the bottom tip: Figma was drawn from an older Lucide revision (a sharp tip), the app's Lucide 1.72.0 has a slightly rounded tip. The difference is under about half a dp, so in practice it is not visible at 20–32 dp. I compared path data, not rendered pixels.
- So the app is **mostly consistent already**. The real gaps are few:
  1. The "Retry GPS" action on the low-accuracy candidate has **no icon**; Figma's `Btn / Retry GPS` shows `locate-fixed` at 20 dp (fix: one prop).
  2. The map preview marker is a **red 32 dp pin**; Figma's manual-pin marker is a **green 28 dp pin** (and device position is a blue ring and dot). Red is also reserved for errors in the app's colour rules. This marker is **not visible today** because the map preview is switched off (`MAP_PREVIEW_ENABLED = false`).
  3. Two icon uses have **no Figma counterpart** (the pin beside the "Approximate place" title and the pin in the "no location yet" empty state). They use the correct Figma glyph, so they are consistent in shape, but the design does not show them there.
- Recommended scope is small: one icon prop, one optional marker restyle, registry documentation, and tests. No new dependency, no new asset, no map, no change to GPS, permissions, coordinates or the wizard.

## 2. Exact Figma icon reference and availability
Access: working (create_session, metadata, screenshots, design context all succeeded).
| Item | Value |
|---|---|
| File / page | `CzC68HQOWdqcmgtZYcF4UF`; icon source frame `Icon` (`23:180`) on page `05 — Components: Screen Kit` (45 symbols, 24 dp grid) |
| Location pin | symbol `Name=map-pin`, node **`23:32`**, 24×24, viewBox 24, fill none, stroke-width 2, round caps and joins, stroke `#1B2119` (token text/primary). Two paths: pin outline `M20 10C20 16 12 22 12 22 … 4 10 …` and centre ring (circle r=3 at 12,10) |
| GPS / locate | symbol `Name=locate-fixed`, node **`23:141`**, 24×24, same stroke style; 4 short lines (`M2 12H5`, `M19 12H22`, `M12 2V5`, `M12 19V22`) + circle r=7 + circle r=3 at (12,12) |
| In use in screens | `Btn / Retry GPS` (e.g. `353:15673`, `353:15615`, `353:15634`): `locate-fixed` at **20 dp**, left of the label. Other location buttons (Allow location, Choose location on map, Confirm location) have the icon slot **hidden**. Map Placeholder (`184:154`): manual pin marker = map-pin **28 dp**, stroke `#338732` (green600); task target marker = locate-fixed **28 dp**, `#B06F0A` (amber600); device position = filled blue dot (14 dp, `#1D4E7A`) in a 36 dp ring (`#E7F0F8` fill); legend uses the same two icons at **16 dp**; provider chip uses `map` at 16 dp. Banners for GPS states use warning/info status icons, not location icons |
| Format available | Figma serves each icon as an SVG (temporary URLs); the file carries no raster asset. Saved to the session scratch folder only (not the project): `…\scratchpad\b5\figma-map-pin.svg`, `figma-locate-fixed.svg` and marker SVGs |
| Already in project assets? | **No image asset** (`assets/` has fonts and brand images only). The glyphs exist as Lucide components in the icon registry, which is the project's icon system and what the Figma file says it mirrors |
| Original asset unavailable? | No: the original is available. I did **not** create or approximate any replacement |

Registry note in code (`Icon.tsx`): `map-pin` is tagged `evidence: 'indicative'` (not checked path by path). This investigation did check it: `locate-fixed` = exact match; `map-pin` = same circle and outline, tip differs slightly (Lucide revision).

## 3. Complete Location/GPS icon inventory (app, current state)
Searched every `Icon`/`icon=` use in `src`, including registry, shared components, navigation, camera, map, Home, Tasks, More, dev kit; also emoji, inline SVG and image assets (none location-related; `cameraIcons.tsx` is camera-only SVG).
| # | Screen / component | File:line | Current icon | Matches Figma? | Recommended change | Functional risk |
|---|---|---|---|---|---|---|
| 1 | Icon registry `map-pin` | `src/components/common/Icon.tsx:111` | Lucide MapPin 1.72.0, tagged "indicative" | Yes except sub-half-dp tip difference | Keep. Update comment/evidence to "verified vs Figma 23:32, tip differs by Lucide revision" | None (comment only) |
| 2 | Icon registry `locate-fixed` | `Icon.tsx:133` | Lucide LocateFixed | **Exact** | None; update evidence tag | None |
| 3 | Capture → Location, "no location yet" empty state | `src/features/observations/screens/LocationStep.tsx:302` (`HomeEmptyState icon="map-pin"`, 32 dp in 64 dp circle) | map-pin | Glyph yes; no Figma frame shows this empty state | Keep | None. Test `locationStep.test.tsx:202` expects `['map-pin']` |
| 4 | Capture → Location, "Approximate place" card title | `src/features/observations/screens/ApproximateLocation.tsx:111` (`size="md"` 20 dp, brand green, testID `capture-place-icon`) | map-pin | Glyph yes; Figma's Location evidence card has a text title only (no icon) | Keep (app addition) — decision D3 | None. Test `approximateLocation.test.tsx:163` |
| 5 | Capture → Location, low-accuracy **Retry GPS** button | `LocationStep.tsx:124-132` (`Button … label capture.location.candidate.retry`) | **No icon** | **No**: Figma `Btn / Retry GPS` has `locate-fixed` 20 dp | Add `icon="locate-fixed"` (Button already supports `icon`, 20 dp `md`) | Presentation only. Press handler (`requestDeviceLocation`) untouched. Adds ~28 dp to the button's content width (check Sinhala/Tamil, large font) |
| 6 | Capture → Location main action ("Update my location") | `LocationStep.tsx:270` and `:279` | No icon | Figma frames show the icon slot hidden on location action buttons | Keep | None |
| 7 | Map tab "Show my location / Update my location" | `src/features/map/MapLocationPanel.tsx:88` (`icon="locate-fixed"`) | locate-fixed 20 dp | **Yes** (Figma Retry GPS pattern) | Keep | None |
| 8 | Location preview marker (map preview component) | `src/services/map/MapPreview.tsx:70` (`map-pin`, `xl` 32 dp, `colors.action.destructive` red) | map-pin, red, 32 dp | **No**: Figma manual pin is green `#338732`, 28 dp; device position is a blue ring + dot; red is reserved for errors in the app theme | Restyle to the Figma marker — decision D2 | Presentation only, **and not visible today** (`MAP_PREVIEW_ENABLED=false`, no map request is made). Must keep the marker anchor (`anchor="bottom"`) and the existing tests on `lngLat` order. Changing it triggers no request |
| 9 | Map tab empty-state icon | `src/features/map/screens/MapScreen.tsx:22` (`icon="map"`) | `map` | Not a Location/GPS pin (Figma has `map` as its own icon) | Do **not** change | — |
| 10 | Bottom tab "Map" | `src/components/navigation/BottomTabBar.tsx:27` | `map` | Navigation icon; Figma `map` | Do **not** change | — |
| 11 | Home scope summary | `src/features/home/components/ScopeSummary.tsx:44` | `map` (scope/estate) | Not a GPS icon | Do **not** change | — |
| 12 | Observation details, History, Drafts, Review, Task cards, Task Details, Profile, Security | various | No location icon (text rows only) | Figma shows no location icons there either (Location cards are text + map placeholder) | None | — |
| 13 | Camera / photo screens | `src/features/observations/camera/*` | Camera-only icons; no GPS icon | n/a | None | — |
| 14 | Design Kit (debug) | `src/dev/*` | Shows the registry generically | n/a | Auto-follows registry | — |
| 15 | Figma-only (no app counterpart) | — | — | Map Placeholder legend (Manual pin 16 dp green, Task target 16 dp amber), task-target marker 28 dp, device-position dot/ring | Not implemented: the app has no legend or task-target coordinates; map preview is gated | — |

## 4. Current implementation approach
- Icons are **Lucide (`lucide-react-native` 1.72.0) SVG components** registered by Figma name in one registry (`iconRegistry`) and drawn by `<Icon name size color />` with 2 dp stroke (`iconStrokeWidth`), size tokens 16/20/24/32 (`sm/md/lg/xl`), colour from semantic tokens, hidden from screen readers unless an accessibility label is given. Buttons take `icon={IconName}` (20 dp).
- A reusable Location icon already exists as the registry entry `map-pin` (and `locate-fixed` for GPS/locate actions). No separate "LocationIcon" component is needed.
- No PNG/SVG file assets are used for UI icons (only for brand images); the only custom SVG icons are the camera set (`cameraIcons.tsx`, via the existing `react-native-svg`).
- **Safest way to use the Figma icon consistently:** keep one source (the registry), use `map-pin` for a place/marker meaning and `locate-fixed` for GPS/locate actions, with Figma's sizes (20 dp in buttons, 28 dp markers, 16 dp legend) and colour tokens. Do not copy raw Figma SVG files into the app: they are temporary URLs, would create a second source of truth and the Figma file itself says they mirror Lucide.
- Language/layout: icons have no text. Only item 5 (button gets an icon) can change width; Sinhala and Tamil labels are the long ones and need a device check with large font. English/Sinhala/Tamil strings are unchanged (no translation edits).

## 5. Proposed implementation plan (after approval)
1. `LocationStep.tsx`: add `icon="locate-fixed"` to the low-accuracy Retry GPS button (item 5).
2. `MapPreview.tsx` (only if D2 approved): marker uses the Figma manual-pin treatment: map-pin at 28 dp with the approved green token (`colors` equivalent of `#338732`) instead of red destructive; keep anchor, position, accessibility and the gate untouched. If you want the device-GPS dot/ring instead for Device GPS evidence, that needs a tiny react-native-svg marker (already installed), approved separately.
3. `Icon.tsx`: comment/evidence tags for `map-pin` and `locate-fixed` updated to "verified against Figma 23:32 / 23:141" and the tip-difference note. No glyph change.
4. Docs: `BATCH_5_*` report; no asset changes.
No change to GPS acquisition, permissions, coordinates, accuracy/status handling, wizard, offline behaviour, backend or any map code/gate.

## 6. Files expected to change
`src/features/observations/screens/LocationStep.tsx` (1 line), `src/services/map/MapPreview.tsx` (1–2 lines, if D2 yes), `src/components/common/Icon.tsx` (comments/evidence tags only), tests below. No locales, assets, package.json, native or config files.

## 7. Test and device verification plan
Automated: (a) new test that the low-accuracy Retry GPS button contains exactly one `locate-fixed` icon and that its press still calls the location request; (b) keep `locationStep.test` empty-state (`map-pin`) and `approximateLocation.test` assertions; (c) if D2: a test that the marker icon is `map-pin` at the Figma size and not the destructive colour, while `lngLat` order, caption and gate tests (`locationPreviewMap`, `mapGate`, `mapProviderIndependence`) stay unchanged and green; (d) `icon.test` registry checks (45 Figma names) unchanged; (e) full Jest, tsc, ESLint on changed files, translation parity (must be unchanged).
Device (Redmi 13C, `.c68`, Metro-only JS change): Capture → Location with a low-accuracy result is hard to force without real GPS: either use an existing recorded low-accuracy state if available, otherwise verify the button visually through the Design Kit/test render and mark the real-device state as "not tested". Check Location step and Map tab in English/Sinhala/Tamil and at 1.3× font (icon plus label fit, 48 dp target). No real observation, no photo, no upload; staged photos hash check before and after; permissions and app data untouched.

## 8. Risks and dependencies
- Low risk overall: presentation props only. No new dependency, no native change, so no rebuild.
- Retry button width in Sinhala/Tamil/large font (check wrap).
- The map marker is invisible today (gate off); any marker change can only be verified in tests until the map is approved. Do not enable the gate.
- Figma `map-pin` tip differs slightly from Lucide 1.72.0 (not visible at app sizes). Matching it exactly would need a custom path (second source of truth) or a different Lucide version (dependency change); not recommended.
- In Figma the `Btn / Retry GPS` sample frames show the button in a disabled-looking style with mixed icon stroke colours; the app should follow the normal button colour rules, not that sample.
- Figma colour check: `#338732`, `#B06F0A`, `#1D4E7A`, `#E7F0F8` all exist as app theme primitives (`green600`, `amber600`, `blue800`, `blue50`).

## 9. Decisions requiring your approval
- **D1 (recommended: yes):** add the `locate-fixed` icon to the low-accuracy "Retry GPS" button, matching Figma.
- **D2:** restyle the (currently hidden) map-preview marker to the Figma manual pin (green, 28 dp). Options: (a) green pin only [recommended, 1–2 lines]; (b) also add the Figma blue ring-and-dot for Device GPS evidence (small SVG marker); (c) leave as is.
- **D3:** keep the pin beside the "Approximate place" title and in the "no location yet" empty state, although Figma does not show them there [recommended: keep].
- **D4:** keep Lucide 1.72.0's `map-pin` tip as is (recommended) rather than drawing the exact older Figma path.
- **D5:** confirm that `map` icons (Map tab, Map empty state, Home scope) stay unchanged because they are not Location/GPS pins.

## 10. Confirmation
**Files modified in the project: zero.** The only file created is this report (`C:\TLB\test-reports\BATCH_5_INVESTIGATION.md`). Figma SVG downloads were saved to the session scratch folder outside `C:\TLB`. No Git command, install, native/config change, Metro or ADB action, device interaction, photo change, observation or upload took place.
