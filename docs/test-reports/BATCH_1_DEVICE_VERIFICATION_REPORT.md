# Batch 1 Physical Device Verification Report

Executed 2026-11-22 (about 13:55 to 14:30 local) against `BATCH_1_DEVICE_VERIFICATION_CHECKLIST.md`.
Device: Redmi 13C (23106RN0DA), Android 15. App: `com.tealeaf.fieldscout.c68` (installed 12:10:22, debug build, JavaScript from the existing Metro on port 8081). Source code was not modified during verification (no file under `C:\TLB\src` or `index.js` changed after 13:50, before the test started).

## 1. Executive summary

- **All four HD/aspect combinations produced the expected saved JPEG size**, including the one that was the bug: **HD On + 16:9 now saves 1440×2560 (true 16:9)** instead of the earlier 2448×3264 (4:3). No mismatch warning appeared for any of the four, as expected.
- **The start-up dry run reported exactly the 31 expected orphan candidates**, names identical to the manifest, and changed nothing.
- **Discard confirmation works** at both entry points (Capture tab and Review): Keep, tapping outside and Android Back all preserve the observation and photos; Discard acts only after confirmation; Sinhala and Tamil dialogs read correctly.
- **Final integrity check: 31 of 31 SHA-256 hashes match, 0 missing, 0 changed, 0 extra files, 31 files, 12,955 KB.** My test photos were all removed inside the app.
- **No crash, ANR or JavaScript error occurred in the app after the restart.**
- **Not verified on the device:** the new aspect-mismatch warning (it never triggered because every combination matched; it is covered by unit tests only), Sign-out (out of scope), and a few lower-risk items listed as NOT TESTED.
- Metro, mobile data, ADB and the original app were not touched or disrupted.

Result counts, tallied from the tables below (pre-flight 10, dry run 8, camera 9, discard 12, regression R1 to R24 = 24; 63 items): **PASS 60, FAIL 0, BLOCKED 0, NOT TESTED 3** (2.5, 2.6 and 3.12). Several PASS items carry notes, and two have partial coverage (R10: quality-failure cases not exercised; R16: the 500-character notes cap not re-tested).

## 2. Phase 1: Pre-flight

All results in `logs/00_preflight.txt`.

| # | Check | Result | Notes |
|---|---|---|---|
| 0.1 | Device connected | PASS | 9LHQB6S4XGKFMRXG, state `device` |
| 0.2 | Metro running | PASS | `packager-status:running` (PID 23804 untouched) |
| 0.3 | Evidence folders | PASS | `batch1-verification\` created on the laptop |
| 0.4 | Mobile data | PASS | `1`; hotspot untouched |
| 0.5 | ADB reverse | PASS | `tcp:8081 tcp:8081` present |
| 0.6 | `.c68` installed; original untouched | PASS | `.c68` update 2026-11-22 12:10:22; original `lastUpdateTime` 2026-11-21 11:14:37 |
| 0.7 | Staging baseline | PASS | 31 files, 12,955 KB (`staging_before.txt`) |
| 0.8 | Baseline manifest and hash check | PASS (with note) | Manifest exists (31 lines). The first hash comparison ran **after** the start-up dry run (`hash_check_after_dryrun.txt`), not before; the manifest itself was created before this verification |
| 0.9 | Clocks | PASS | laptop and phone both 13:56:37 (+05:30) |
| Safety | No unsaved capture/observation before restarting `.c68` | PASS | The app was on the Login screen; after a demo sign-in the Capture tab showed "Start observation" (no session), and staging held only the 31 baseline files. The restart was therefore safe and no question to you was needed |

## 3. Phase 2: Start-up dry run (BUG-03)

Restart: `adb shell am force-stop com.tealeaf.fieldscout.c68`, then `am start` at 13:57:35. No data or permission was cleared; Metro was not touched. Log: `logs/dryrun_logcat.txt`, comparison: `logs/dryrun_name_compare.txt`.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1.1 | App reloads and reaches Login, no red error screen | PASS | `S01_login_after_reload.png` |
| 1.2 | `[staging-dry-run]` lines present | PASS | `dryrun_logcat.txt` |
| 1.3 | Summary line | PASS | `[staging-dry-run] files=31 active=0 orphanCandidates=31 (12885 KB) tooNew=0 ignored=0. Nothing was deleted or changed.` |
| 1.4 | 31 candidate lines, earliest/latest | PASS | earliest `taken=2026-11-20T21:24:31.915Z`, latest `taken=2026-11-22T05:33:09.460Z` (UTC) |
| 1.5 | Candidate names equal the manifest names | PASS | `candidates=31 names_equal_manifest=True` |
| 1.6 | Summary once per app start | PASS (with note) | One summary per JavaScript bundle load, 3 in the log: 13:39:25 and 13:44:35 in the **old** process (PID 31770), which Metro reloaded while I was saving files before this session, and 13:57:44 in the **new** process (PID 9269) after the planned restart. Each load logged exactly one summary + 31 candidates |
| 1.7 | Start-up not delayed | PASS | Login appeared normally |
| 1.8 | Staging unchanged after the dry run | PASS | `hash_check_after_dryrun.txt`: match=31, mismatch=0, missing=0, no extras, 31 files, 12,955 KB, newest mtime 2026-11-22 11:03 |

Observed before the restart (old process, from my earlier read of the log): a React "change in the order of Hooks" error at 13:28:02 while I was editing screens (hot reload artefact of adding state to existing components). It did not occur after the restart; no JavaScript error was logged after 13:57:35. That line has since rotated out of the log buffer, so it is not in `logcat_errors.txt`.

## 4. Phase 3: Camera HD / aspect ratio (BUG-01)

Method: one photo per combination, in the camera of a normal observation (default controls HD Off, 4:3). The saved size was read from the JPEG header of the newest new file in `files/photos/staging` (read-only `run-as cat`, same method as the checklist). Waited 3 to 5 seconds after each toggle. Table in `logs/dims.txt`.

| # | Combination | Expected | **Actual saved JPEG** | Ratio | On-screen warning | Result | Screenshot |
|---|---|---|---|---|---|---|---|
| 2.1 | HD Off + 4:3 | 1440×1920 | **1440×1920** (650 KB) | 1.3333 | none | **PASS** | `C1_hdoff_43.png` |
| 2.2 | HD Off + 16:9 | 1088×1920 | **1088×1920** (487 KB) | 1.7647 | none | **PASS** | `C2_hdoff_169.png` |
| 2.3 | **HD On + 16:9** (the bug) | 1440×2560 | **1440×2560** (809 KB) | **1.7778** | none | **PASS** | `C3_hdon_169.png` |
| 2.4 | HD On + 4:3 | 2448×3264 | **2448×3264** (1160 KB) | 1.3333 | none | **PASS** | `C4_hdon_43.png` |

Prediction versus actual: all four predictions in the implementation report were confirmed on the device, with no deviation.

| # | Additional check | Result | Notes |
|---|---|---|---|
| 2.5 | Warning hides when the ratio changes | NOT TESTED | No mismatch occurred, so no warning was ever shown. Covered by unit tests only |
| 2.6 | A new capture clears an earlier warning | NOT TESTED | Same reason |
| 2.7 | Quality check on the HD 16:9 photo | PASS | "Photo check passed", "Smaller side: 1440 px" (`C6_quality_photo1..4.png`; photos 1 to 4 passed: smaller sides 1440, 1088, 1440, 2448) |
| 2.8 | Toggle HD and aspect 5 rounds | PASS | rounds alternated HD Off/On and 4:3/16:9; shutter present and no "Camera unavailable" after every toggle; zoom 2× and flash still respond (`C7_toggle_stress.png`) |
| 2.9 | Retake with HD On + 16:9 | PASS (note) | Retake replaced only the selected photo: count stayed 4, the old file was removed, the new file is **1440×2560** (`R7_after_retake.png`). Note: the retake camera opens with default settings (HD Off, 4:3), so HD and 16:9 had to be set again. That is existing behaviour, not tested for change |

The mismatch warning feature is therefore **verified only by automated tests**, not by observation on the phone.

## 5. Phase 4: Discard confirmation (BUG-04)

| # | Entry | Step | Result | Notes / evidence |
|---|---|---|---|---|
| 3.1 | Capture tab | Discard opens "Discard this observation?" and discards nothing | PASS | `D1_tab_dialog.png`; 4 test files still on disk |
| 3.2 | Capture tab | Keep observation | PASS | "Continue observation" still shown, 4 files unchanged (`D2_tab_keep.png`) |
| 3.3 | Capture tab | Tap outside the card | PASS | dialog closed, observation intact, files unchanged. Note: the scrim covers the screen behind the card, so a tap at the screen centre hits the card; I tapped near the top |
| 3.4 | Capture tab | Android Back | PASS | dialog closed, stayed on the Capture tab, observation intact |
| 3.5 | Capture tab | Continue; nothing lost | PASS | after Continue (it returns to the Location step by design): location evidence, 4 photos (Next enabled), form values (Other + "Batch1 verify", Severity High, area 35) all present (`D3_continue_intact.png`) |
| 3.6 | Review | Discard opens the dialog, no navigation, nothing discarded | PASS | `D4_review_dialog.png`; 4 files |
| 3.7 | Review | Keep, tap outside, Android Back each close it; Review unchanged | PASS | `D3b_review_after_outside_tap.png`; still "Step 6 of 6 · Review & Submit", 4 files each time |
| 3.8 | Review | Confirm Discard | PASS | returned to the Capture tab with **Start observation** (`D5_review_confirm.png`) |
| 3.9 | After 3.8 | This session's photos gone | PASS | 0 test photos left; staging 31 files (`staging_after_discard.txt`) |
| 3.10 | Capture tab | Discard, then four rapid taps on the confirm button | PASS (with limitation) | Discarded once, Start observation shown, no error, no crash, no `FATAL EXCEPTION`, 0 photos left (`D6_quick_taps.png`). Limitation: after the first tap the dialog closed, so the later taps landed on the tab content; the one-time guard itself is covered by unit tests |
| 3.11 | Languages | Dialog in Sinhala and Tamil | PASS | `D7_dialog_si.png` (title "මෙම නිරීක්ෂණය ඉවත දමන්නද?", buttons "නිරීක්ෂණය ඉවත දමන්න" / "නිරීක්ෂණය තබාගන්න") and `D8_dialog_ta.png` (title "இந்தக் கண்காணிப்பை நீக்கவா?", buttons "கண்காணிப்பை நீக்கு" / "கண்காணிப்பை வைத்திரு"): readable, no clipping, no raw keys. Language was restored to English afterwards |
| 3.12 | Sign-out | Not tested here | NOT TESTED | out of scope by design |

Both entry points work, Keep/outside/Back preserve the observation and its staged photos, and Discard executed only after confirmation.

## 6. Phase 5: Regression (R1 to R24)

| # | Check | Result | Notes / evidence |
|---|---|---|---|
| R1 | Camera opens from Photos, viewfinder and controls present | PASS | open within the 4 to 5 s polling used; `R5_camera_after_shot.png` |
| R2 | Flash Auto → On → Off → Auto | PASS | observed all four labels |
| R3 | Zoom 1× and 2×; 0.5× disabled | PASS | 0.5× shown disabled; 2× and back to 1× respond |
| R4 | Blur and Leaf guide toggle | PASS | "Blur On/Off", "Leaf guide Off/On" |
| R5 | Thumbnail and counter update; camera stays open | PASS | "Review photos (1)", count 1 |
| R6 | Review pager, thumbnails, full-screen viewer | PASS | Previous/Next, tile selection, full screen opens and closes (`R6_review_screen.png`, `R6_fullscreen.png`) |
| R7 | Retake | PASS | see 2.9 |
| R8 | Remove: Keep keeps, Remove deletes the file | PASS | Keep: 4 files; Remove: 3 files (`R8_remove_dialog.png`) |
| R9 | Add more photos | PASS | count back to 4 (`R9_after_add_more.png`) |
| R10 | Photo quality check | PASS | all 4 photos passed, "4 photos reviewed, Passed: 4". Quality failure cases were not exercised |
| R11 | HOME while camera open, reopen | PASS | camera recovered, shutter present (`R11_home_return.png`) |
| R12 | Shutter then HOME immediately | PASS | "Photo couldn't be saved" with Retake / Back to photos; still the same after 11 s (no flip to "Camera unavailable"); Retake recovered the camera; **0** stray `VisionCamera_*.jpg` in cache (`R12_shutter_home.png`) |
| R13 | Open/close camera 3 times | PASS | shutter present, no "Camera unavailable" each time |
| R14 | Android Back from camera → Photos | PASS | `R14_hw_back.png` |
| R15 | Location step | PASS (note) | First attempt: "Location accuracy is low", candidate 63.7 m **not recorded**, with Retry GPS and "Use this location anyway". After Retry: "Location recorded", Device GPS, accuracy 5.3 m, place name shown, "Map preview is not available yet." (`R15_location*.png`, private) |
| R16 | Disease & Symptoms | PASS (partial) | Empty Continue gives Validation with blocking items; **Other** shows its required description; area 150 shows "more than 100" error. The 500-character notes cap was not re-tested in this session (tested in the earlier E2E) |
| R17 | Validation and Review | PASS | "No required items missing"; Review shows details, "Photos: 4 photos, 4 of 4 photos reviewed", "Location: Location recorded" (`R17_*.png`) |
| R18 | Back through steps keeps data | PASS | verified through the Continue walk-forward in 3.5 |
| R19 | Map tab | PASS | "Map unavailable"; Show my location gave "± 7.9 m — as reported by the device", Device GPS; **no map drawn** (`MAP_PREVIEW_ENABLED` untouched) (`R19_map_tab.png`, private) |
| R20 | Drafts, Sync Center, History unavailable states | PASS | each showed its honest "not available" message (`R20_*.png`) |
| R21 | Language switch EN/SI/TA | PASS | English, Sinhala and Tamil used on the Capture tab and dialog; English restored |
| R22 | No crash/ANR/JS error | PASS | `FATAL EXCEPTION`: 0; ANR: 0; JavaScript errors since 13:57:35: 0 (`logcat_errors.txt` empty). `AndroidRuntime` lines in the log are my own `uiautomator dump` runs |
| R23 | Metro, mobile data, ADB, `.c68` responsive | PASS | see section 9 |
| R24 | Original app unchanged | PASS | `lastUpdateTime` 2026-11-21 11:14:37; its process (PID 28879) never touched |

NOT TESTED as separate items (3): 2.5 and 2.6 (the warning never triggered) and 3.12 (sign-out, out of scope). Two further gaps sit inside PASS items and are not counted separately: the 500-character notes cap (R16) and quality-failure cases (R10).

## 7. Phase 6: Final integrity check

Read-only, `logs/hash_check_final.txt`, against `C:\TLB\test-reports\logs\staging_manifest_after_batch1.txt`:

| Measure | Result |
|---|---|
| Hashes matching | **31 of 31** |
| Changed hashes | **0** |
| Missing files | **0** |
| Extra files not in the manifest | **none** |
| File count | 31 |
| Total size | 12,955 KB (same as the baseline) |
| Newest modification time of the files | 2026-11-22 11:03 (unchanged) |

All 31 JPEGs are intact. Every photo taken during this verification (4 for the four combinations, 1 retake replacement, 1 added photo, and photos in the later sessions) was removed or discarded inside the app; nothing was deleted over ADB, and no extra file remains. The same comparison also passed right after the dry run (`hash_check_after_dryrun.txt`).

## 8. Crashes, warnings and unexpected behaviour

- **No crashes, ANRs or app JavaScript errors** after the restart.
- Before the restart, the app (old process) hot-reloaded twice while I was saving files (the dry run ran at 13:39 and 13:44), and logged one React "order of Hooks" error at 13:28:02 during my edits. This is a development hot-reload effect of editing screens while the app is open, not a runtime defect after a clean start.
- The Photos step's Next button is disabled until all photos are quality-reviewed again after a retake or an added photo. This appears to be the intended design (the review state is reset when photos change).
- GPS accuracy varied between attempts (63.7 m, then 5.3 m, 7.9 m); the app handled the low-accuracy case correctly.
- A blind sequence of my own inputs once sent Android Back presses that left the wizard and reached Home. The observation and its photos were unaffected and were resumed (found intact via "Continue observation").
- Not a defect, but worth noting for the next batch: the retake camera does not keep the HD and aspect settings; the dry run logs 32 lines on every development reload.

## 9. Confirmation: Metro, network, ADB, original app

- **Metro:** still `packager-status:running` on port 8081, same process, never stopped, restarted or reconfigured.
- **Mobile data / hotspot:** `mobile_data` = 1 throughout; I never changed it.
- **ADB:** the device stayed connected and `adb reverse` still lists `tcp:8081 tcp:8081`. I changed no ADB configuration. ADB was used for taps, screenshots, read-only `ls`/`cat`/`du`, `dumpsys`, `logcat -d` (the log buffer was never cleared), and one `force-stop` plus `start` of `.c68` (approved).
- **`.c68`:** not reinstalled, no data cleared, no permission changed; its install time is still 12:10:22.
- **Original app `com.tealeaf.fieldscout`:** never opened or stopped; `lastUpdateTime` still 2026-11-21 11:14:37; process 28879 untouched. `.trial` and `.stage3` untouched.
- **Source:** nothing under `C:\TLB\src` or `index.js` changed after 13:50; the repository's `git status` still shows 111 entries; nothing staged, committed, reset, cleaned or stashed. No dependency installed, no Metro or native file changed, `MAP_PREVIEW_ENABLED` untouched.

## 10. Evidence index

Folder: `C:\TLB\test-reports\batch1-verification\`
- Logs: `logs\00_preflight.txt`, `restart_time.txt`, `dryrun_logcat.txt` (96 lines: 3 runs × 32), `dryrun_name_compare.txt`, `dims.txt`, `staging_before.txt`, `staging_after_discard.txt`, `hash_check_after_dryrun.txt`, `hash_check_final.txt`, `logcat_errors.txt`.
- Screenshots (39): `screenshots\` with the names used above (`S01`, `C1` to `C7`, `D1` to `D8`, `R*`). The same files are also in `C:\TLB\test-reports\screenshots\`.
- **Privacy:** screenshots `R15_location.png`, `R15_location_after_retry.png` and `R19_map_tab.png` show the phone's real GPS position, and camera screenshots show the room. Treat them as private.

## 11. Overall assessment

Batch 1 behaves as intended on the Redmi 13C: BUG-01 is fixed for the combination that failed (and the other three are unchanged), BUG-04 is working at both entry points and in all three languages, and the BUG-03 dry run reports the 31 leftovers without touching them. The only unverified piece is the on-screen mismatch warning, which the phone never needed to show. No code was changed, no deletion mechanism was added or run, and nothing was fixed or started beyond this verification.

**Stopped after completing the verification report. Waiting for your review.** I did not start Batch 2 or Map Preview.
