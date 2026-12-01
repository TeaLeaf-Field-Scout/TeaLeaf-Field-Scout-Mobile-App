# Batch 5 acceptance record: Location icon integration

Prepared 2026-11-22. Repository: `TeaLeafFieldScoutFoundation`, branch `phase3/consolidate-batches-1-5`, HEAD `5b03e56` (source of truth). Checks were run on the committed tree with no edits. This record does not accept Batch 5; **the acceptance decision stays with the project owner.**

## 1. Summary and verdict

Batch 5 aligns the Location/GPS icons with the Figma design: the low-accuracy "Retry GPS" button gets the Figma `locate-fixed` icon (20 dp), the hidden map-preview marker becomes the Figma green manual pin (28 dp), and the icon registry records the verification. It is JavaScript and test only: no native, manifest, navigation, GPS, permission, coordinate or map-gate change. `MAP_PREVIEW_ENABLED` stays `false`.

Crash defect tracked separately as Batch 5.1; Batch 5 changes are not implicated (identical crash at 18:37 before Batch 5, no app/JS frames in the trace).

**Verdict: Accepted pending device checks.**
- All automated checks pass (section 4) and every Batch 5 file is identified exactly (section 3).
- The icon geometry is evidenced against Figma nodes (section 6).
- Two things are **not** verified on a physical device: the Retry GPS icon on a real low-accuracy screen, and the map marker (the map is disabled, so it cannot be shown). Also, the Batch 5 device checks were made on the build before the Batch 5.1 crash fix and have not been formally repeated since (sections 5 and 8).
- Nothing Batch 5-related failed, so this is not "Not ready"; because device evidence is incomplete, it is not "Ready for owner acceptance" either.

## 2. Scope reviewed

Batch 5 = button icon, hidden map marker, comments, tests. No native, manifest or navigation change. Batch 5 was committed inside the combined Batches 1-5 commit `265a446`; no per-batch snapshot exists. The files below were identified from the Batch 5 implementation report and then confirmed against the commit: for each file, the whole difference between the baseline commits (`46320e6` and earlier) and `265a446` is only the Batch 5 change (no other batch touched these files). No file needed a guess.

## 3. Changes (file level)

| File | Change in `265a446` | Size |
|---|---|---|
| `src/features/observations/screens/LocationStep.tsx` | `icon="locate-fixed"` added to the low-accuracy Retry GPS button (`capture-location-candidate-retry`); handler, label and variant unchanged | +1 line |
| `src/services/map/MapPreview.tsx` | marker `map-pin`: size 32 (`xl`) to `MARKER_SIZE = 28`; colour `colors.action.destructive` (red) to `colors.action.primary` (green600) | +5 / -1 |
| `src/components/common/Icon.tsx` | comments and usage text only for `map-pin` and `locate-fixed` (verified against Figma 23:32 and 23:141; `map-pin` evidence tag changed from "indicative"); no glyph change | +5 / -2 |
| `src/features/observations/__tests__/locationStep.test.tsx` | +1 test: Retry GPS button has exactly one `locate-fixed` icon at `md` (20 dp) and keeps its label | +14 |
| `src/features/observations/__tests__/locationPreviewMap.test.tsx` | +1 test, 2 imports: marker is `map-pin`, size 28, green, not the destructive red | +12 |
| `__tests__/batch5LocationIcons.test.tsx` | new, 5 tests: registry glyph names, kept pins (D3), `map` icons unchanged (D5), Map tab locate icon kept, map preview still off and no network call in `MapPreview.tsx` | 49 lines |

Decisions implemented as approved: D1 Retry GPS icon, D2 green 28 dp marker with the gate off, D3 existing pins kept, D4 Lucide `map-pin` glyph kept, D5 all `map` icons unchanged. Not changed: GPS capture, permissions, accuracy, manual selection, wizard, translations, assets, dependencies, native files.

## 4. Automated checks (real repo, exact results, no code or test edited)

Environment: Node v26.13.0, npm 11.20.0, TypeScript 6.0.3, dependencies from `npm ci`.

| Check | Result |
|---|---|
| `npx tsc --noEmit` | exit 0, no output |
| `npx eslint .` (full project) | exit 1: **1 error, 33 warnings** in 3 files, none in a Batch 5 file (classified below) |
| Jest run 1 (default workers) | 172 suites passed / 172; **5,200 tests passed / 5,200**; 112 s; no failing suite |
| Jest run 2 (default workers) | 172 / 172 suites; 5,200 / 5,200 tests; 111 s; no failing suite |
| Jest run 3 (`--runInBand`, serial) | 172 / 172 suites; 5,200 / 5,200 tests; 420 s (449 s wall); no failing suite |
| Translation parity (checked in the Batch 5 work) | missing 0, extra 0, placeholder mismatch 0, empty 0 (no locale file changed) |

Known items, classified (not hidden):
- **(a) ESLint, pre-existing, not Batch 5:** 1 error `react-hooks/exhaustive-deps` in `__mocks__/react-native-vision-camera.js` (line 53, a camera test mock from the earlier baseline); 33 warnings in `scripts/osm/measure.js` (12 `no-bitwise`, 1 `yoda`) and `scripts/osm/verify_layout_c.js` (19 `no-bitwise`, 1 `yoda`). These files were already uncommitted before Batches 1-5 and are unchanged by Batch 5. Not fixed here (no edits were allowed).
- **(b) The 2 suites that failed once:** on the first full Jest run, immediately after `npm ci` in the real repo, `__tests__/batch4Preferences.test.tsx` and `__tests__/batch3Workflow.test.tsx` failed (each suite took about 26 s) and the failure messages were not captured. They passed in isolation (30/30) and the full suite has passed 4 times since (one rerun that day, and runs 1-3 above, including a serial run). **Classification: not reproducible; non-deterministic under load is the most likely explanation but the cause is unproven.** There is no evidence of order dependence (the serial run, which uses a fixed order, passed), but a single serial pass cannot prove order independence. Neither suite tests Batch 5 behaviour. If it recurs, capture the full failure text.

## 5. Device verification done (Redmi 13C, app `.c68`, dummy demo sign-in)

Verified on the device before the crash fix: a capture session was started in memory only; "Update my location" was never tapped; no GPS read, no permission prompt, no photo or observation.
- Location step in English, Sinhala and Tamil: empty-state pin, action button, notices, layout (PASS).
- Location step in Tamil at 1.3x font (PASS; Next and the button reachable, no clipping seen).
- Map tab in Tamil at 1.3x: the `locate-fixed` icon at 20 dp beside the label; Map empty-state and tab icons still `map` (PASS).
- Map preview is disabled on the device ("Map preview is not available yet.") (PASS).
- Staged photos unchanged (31 of 31 SHA-256 matches).

Limited by the crash (before the fix): changing `font_scale` with the app open crashed the app each time (at 19:05:09 and 19:06:55, and earlier at 18:37:55). In Batch 5 the large-font checks were therefore done by setting the font before launching the app, and the in-memory session was lost at each crash. The font restore crash left a "keeps stopping" dialog. After the fix, the Location step was seen again on the fixed builds (`FIX51_B_location_font10` and `font13` screenshots) with the same layout, but that was a crash-fix test, not a formal Batch 5 re-check.

**Not verified on a device:**
- The Retry GPS icon on the real low-accuracy screen (needs a real low-accuracy GPS result; covered by a unit test and it uses the same Button icon path as the Map tab button that was verified).
- The map marker (the map is disabled by design; unit-tested only).
- Sinhala at 1.3x font.
- TalkBack.

Physical-device staged-photo check for this record (read-only): 31 files, match 31, mismatch 0, missing 0, no extras.

## 6. Figma alignment evidence

Evidence is recorded in the Batch 5 investigation (`BATCH_5_INVESTIGATION.md`, kept in the build copy's test-reports folder, not committed here) from the Figma file `CzC68HQOWdqcmgtZYcF4UF`:
- `map-pin`: node `23:32` (frame `Icon` `23:180`, page "05 - Components: Screen Kit"); 24x24, 2 dp round-cap outline, stroke `#1B2119`.
- `locate-fixed`: node `23:141`; four ticks plus r=7 and r=3 circles. Path data compared with Lucide 1.72.0: **exact match**.
- `Btn / Retry GPS` (`353:15673`, also `353:15615`, `353:15634`): `locate-fixed` at 20 dp left of the label.
- Map Placeholder (`184:154`): manual pin marker `184:164` = `map-pin` 28 dp with stroke `#338732` (= the app's `green600`/`action.primary`); device position is a blue ring and dot (not implemented, by decision).
- `map-pin` caveat: Figma was drawn from an older Lucide revision, so its tip is sharper than Lucide 1.72.0 by under 0.5 dp; kept on purpose (D4). This comparison used path data, not a rendered pixel comparison.
- The Retry GPS sample frame in Figma is drawn in a disabled style with mixed stroke colours; the app uses its normal button colours.
- The pin beside "Approximate place" and the empty-state pin have no Figma counterpart; they use the correct glyph and were kept (D3).
Rendered, side-by-side pixel comparison against Figma: **not evidenced**.

## 7. Batch 5.1 status (crash defect, tracked separately)

- Root cause: `MainActivity` relaunched with saved fragment state and `react-native-screens` threw "Screen fragments should never be restored". Trigger found: changing font scale with the app open (3 of 3 times); process death and "Don't keep activities" were not run before the fix.
- Fixed by commit `eb2a13f` (`MainActivity.onCreate` calls `super.onCreate(null)`) and commit `975e674` (`fontScale` added to `android:configChanges`). Re-verified on the Redmi 13C after each: font 1.0 to 1.3 to 1.0, display size 256 to 288 to 256, Sinhala/Tamil, `am kill` then return, and "Don't keep activities" all ran with no new crash; the system crash records stayed unchanged after the fix.
- **Edit B limit:** with `fontScale` handled in place the session survives a font-scale change, but the visible screen does not rescale immediately; it keeps the old text size until it is re-rendered or the worker navigates (new screens use the new size). With Edit A alone the app relaunches and rescales instantly but loses the session. Keeping or reverting Edit B is an owner decision.
- In-memory state (sign-in, any in-progress observation) is still lost on process death or activity recreation until local persistence exists.
- Batch 5 is not implicated: see the statement in section 1. Full detail: `BATCH_5_1_CRASH_INVESTIGATION.md` (build copy test-reports).

## 8. Open items

1. Retry GPS icon not verified on a real low-accuracy screen.
2. Marker not verified visually (map disabled by design).
3. Batch 5 device checks were not formally repeated on the post-fix build (a short smoke is recommended).
4. Sinhala at 1.3x font and TalkBack not checked.
5. ESLint: 1 pre-existing error and 33 warnings outside Batch 5 (section 4a), decision needed on whether to fix them in a separate change.
6. The two once-failed Jest suites (section 4b): cause unproven.
7. Environment observation during this record: the phone briefly disappeared from `adb devices` (it returned within about 20 seconds) and `adb reverse tcp:8081` was empty afterwards. Nothing was changed; it must be re-added by an approved action before the next Metro-served device session.
8. Edit B decision (keep or revert) and instant font rescale (a small JavaScript re-render) are outside Batch 5.

## 9. What the owner must verify on the device

On the post-fix app, with Metro served again (needs `adb reverse tcp:8081 tcp:8081`) and the font set before launching or left at 1.0:
1. Sign in with dummy values, Capture, Start, Location step: confirm the pin in the empty state, the action button and the notices in English, Sinhala and Tamil; do not tap "Update my location" unless you accept a real GPS read.
2. Map tab: the `locate-fixed` icon sits beside "Show my location" at a normal size, the Map tab icon is still the map glyph, and the map preview says it is not available.
3. If you can produce a low-accuracy GPS result (real GPS read, your decision), confirm "Retry GPS" shows the target icon at the left of the label and still retries.
4. Check Tamil and Sinhala at 1.3x font on the Location step for clipping.
5. Confirm no crash after changing the font size with the app open (Batch 5.1 fix) and note the Edit B behaviour.

## 10. Safety statement for this record

No source, test, translation, native, asset or dependency change; no code edited to make a result pass. No device setting, app data, Metro or ADB change; `sync-to-tlb.ps1` was not run for real; mobile data untouched. No screenshot, logcat or device evidence is committed; only this document. No push.
