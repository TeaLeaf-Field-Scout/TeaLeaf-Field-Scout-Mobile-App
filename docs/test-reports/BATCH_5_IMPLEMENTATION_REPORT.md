# Batch 5 — Location icon integration: implementation report

Date: 2026-11-22 · Working dir `C:\TLB` · App `com.tealeaf.fieldscout.c68` only · JS-only change (served by the running Metro; no rebuild, no dependency, no native change).
Batch 5 is **not declared accepted**; this report is for your review.

## 1. D1–D5 status
| Decision | Status |
|---|---|
| D1 Retry GPS icon | **Done.** Low-accuracy "Retry GPS" button now shows Figma's `locate-fixed` at 20 dp |
| D2 Map preview marker | **Done.** Marker is the Figma manual pin: `map-pin`, 28 dp, green (`colors.action.primary` = green600 `#338732`) instead of the red 32 dp pin. `MAP_PREVIEW_ENABLED` stays `false`; no provider, tiles, request or interaction added |
| D3 Existing pins | **Kept** (pin beside "Approximate place", pin in the "no location yet" empty state) |
| D4 `map-pin` glyph | **Kept** (Lucide 1.72.0; no recreated Figma path) |
| D5 `map` icons | **Unchanged** (Map tab, Map empty state, Home scope card) |

## 2. Files changed and exact changes
| File | Change |
|---|---|
| `src/features/observations/screens/LocationStep.tsx` | `+ icon="locate-fixed"` on the `capture-location-candidate-retry` button (Button draws it at `md` = 20 dp). Handler, label and variant unchanged |
| `src/services/map/MapPreview.tsx` | Marker icon: `size="xl"` (32) → `size={MARKER_SIZE}` (new constant 28, Figma node 184:164); colour `colors.action.destructive` → `colors.action.primary`. Marker anchor, coordinates, gate and MapLibre code untouched |
| `src/components/common/Icon.tsx` | Comments and usage text only: `map-pin` evidence changed from "indicative" to checked-against-Figma with the Lucide tip note; `locate-fixed` noted as identical to Figma. No glyph or behaviour change |
| `src/features/observations/__tests__/locationStep.test.tsx` | +1 test: Retry GPS button contains exactly one `locate-fixed` icon at `md` and its label is still present |
| `src/features/observations/__tests__/locationPreviewMap.test.tsx` | +1 test and 2 imports: marker is `map-pin`, size 28, green and not the destructive red |
| `__tests__/batch5LocationIcons.test.tsx` | New, 5 tests: registry glyph names, D3 pins kept, D5 `map` icons unchanged, Map tab locate icon kept, map preview still off and the marker adds no network call |
Not changed: GPS capture, permission handling, accuracy, manual selection, wizard, locales, assets, `package.json`, native files, `mapConfig.ts`.

## 3. Automated results
- Jest: **172 suites / 172 passed; 5,200 tests / 5,200 passed** (was 171 / 5,193; +7 tests).
- Relevant groups run on their own first: locationStep, locationPreviewMap, mapGate, mapProviderIndependence, icon, batch5 (6 suites, 257 tests, all pass).
- `npx tsc --noEmit`: no errors. ESLint on all changed source and tests: no findings.
- Translation parity: missing 0, extra 0, placeholder mismatch 0, empty 0 (no locale file changed).

## 4. Location/GPS regression results
Location-related suites (location step, approximate location, accuracy, evidence, permissions, map gate, provider independence, location preview map, map panel, capture wizard) all pass unchanged. The gate test still asserts `MAP_PREVIEW_ENABLED` is false and that nothing can enable it; the new test adds that `MapPreview.tsx` contains no fetch, XHR or URL. On the device the Location step still says "Map preview is not available yet." (no map shown, no request).

## 5. Icon consistency across Location/GPS screens (device)
Checked with dummy demo sign-in; a capture session was started in memory only and **"Update my location" was never tapped**; no GPS was read, no permission asked, no photo or observation created.
| Check | Result | Evidence |
|---|---|---|
| Location step, English: empty-state pin (Figma glyph), button, notices | PASS | `screenshots/B5_01_location_en.png` |
| Location step, Sinhala | PASS (empty title, button and layout fit) | `B5_02_location_si.png` |
| Location step, Tamil | PASS | `B5_03_location_ta.png` |
| Location step, Tamil at 1.3× font | PASS (button, empty state, Next reachable; no clipping seen) | `B5_04_location_ta_font13.png` |
| Map tab (Tamil, 1.3×): `locate-fixed` icon 20 dp beside the label; Map empty-state and tab icons still `map` | PASS | `B5_05_map_ta_font13.png` |
| Map preview disabled on the device | PASS ("Map preview is not available yet.") | UI dump of Location step |
| Retry GPS icon on the real low-accuracy screen | **NOT TESTED on device** (needs a real low-accuracy GPS result; only unit-tested, and it uses the same Button icon path as the Map tab button above) |
| Map marker on the device | **NOT TESTABLE** (map preview is disabled by design; unit-tested only) |
| Home scope card, Map tab icons | Unchanged (code and tests) |

## 6. Limitations and notes
- Retry GPS icon and the map marker are verified by automated tests, not on the device, for the reasons above.
- Large font was checked in Tamil only; Sinhala at 1.3× was not re-checked.
- The Figma `Btn / Retry GPS` sample frame is drawn disabled with mixed stroke colours; the app uses its normal button colours.
- `map-pin` tip still differs from the older Figma path by under 0.5 dp (D4, by decision).
- **Device incident (not caused by this change, cause not proven):** after I restored the system font scale to 1.0 and relaunched the app about 2 s later, Android showed "TeaLeaf Field Scout TEST keeps stopping". The log had no JS error, no SIGABRT and no FATAL entry for the app; MIUI logged a main-thread "hang" event just before. A force-stop and relaunch worked normally, so I did not investigate further. The earlier `op-sqlite` SIGABRT risk (R7) is unrelated to this path and was not observed. Changing the font scale also closes the app each time (normal Android behaviour), which ended the in-memory capture session.
- A phone-gallery screenshot (`DCIM/Screenshots/..._com.tealeaf.fieldscout.c68.jpg`) appeared on the phone around the crash dialog (created by the system, not by my screenshot helper). I did not delete or open it.

## 7. Protected items and environment
- Worked only in `C:\TLB`. Original app, `.trial`, `.stage3`, other repos and worktrees: not touched. No Git command (the folder is not a repository). No dependency install or upgrade.
- Staged photos: **31 files, SHA-256 match=31, mismatch=0, missing=0, no extras**, before the changes and after the device checks.
- Metro stayed running on 8081 (not restarted or reconfigured); `adb reverse tcp:8081` intact; no ADB configuration change; mobile data/hotspot untouched; no app data clear, uninstall or permission reset; rotation was portrait throughout.
- Temporary device setting: `font_scale` set to 1.3 twice and restored to 1.0 (verified). App language was left on English (it was Tamil during the checks).
- The integrity script does a read-only `adb run-as` listing of the staging folder.

## 8. Next step
Waiting for your review. Optional follow-ups if you want them: a device check of the Retry GPS icon whenever a real low-accuracy GPS state is available, and the Sinhala large-font check.

---
**Addendum (2026-11-22, Batch 5.1):** the "device incident" was a real app crash caused by `MainActivity` relaunching with saved fragment state after the font-scale change (not a hang of unknown cause, and not related to Batch 5). It is fixed by the native change in commits `eb2a13f` and `975e674` (real repo) and re-verified on the device. Before that fix, font-scale tests had to set the font before launching the app. See `BATCH_5_1_CRASH_INVESTIGATION.md`.
