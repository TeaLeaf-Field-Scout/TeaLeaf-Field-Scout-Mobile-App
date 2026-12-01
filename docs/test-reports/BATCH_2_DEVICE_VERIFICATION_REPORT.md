# Batch 2 Physical Device Verification Report

Executed 2026-11-22 (about 14:56 to 15:12 local) on the Redmi 13C (23106RN0DA, Android 15), app `com.tealeaf.fieldscout.c68`. No source code, dependency, native file, Metro setting, ADB setting, app data or permission was changed, and nothing was fixed during verification.

## 1. Executive summary

- **Result counts (35 items): PASS 28, FAIL 0, BLOCKED 0, NOT TESTED 7.**
- **BUG-02 works on the device in all five locations.** Sync Center, the Profile row, and the Profile, Security and Home sign-out dialogs each show the figure as "6 (sample data, not real records)". The word "stored" appears nowhere, and the wording is identical across screens, including in Sinhala and Tamil.
- **BUG-05 works on the device.** The Drafts list and detail, which could never appear before, now appear through the dev preview, with every sample row labelled "Sample data, not a real draft". The release-like default shows "Saving drafts isn't available yet" rather than "No drafts". **No Delete and no Resume/Continue editing control exists in any state.**
- **Not reachable on the device** (unit-tested only): the unavailable, cached and zero count states, the Drafts loading state (too brief), and the not-found and detail-error states.
- **Things still misleading, as expected and deferred:** the sign-out dialog body still says "Signing out does not delete drafts or unsent records on this device" next to the sample count, and the Home "Drafts: 2" tile can disagree with the Drafts list. **Storage Help still contradicts what the app does** (section 6).
- **Final integrity: all 31 staged JPEGs match their SHA-256 hashes; none missing or extra; 31 files, 12,955 KB.**
- No crash, ANR or JavaScript error after the reload. Metro, mobile data, ADB and the original app were untouched.

## 2. Pre-flight and reload

All pre-flight results are in `logs/00_preflight.txt`: device connected, Metro running (port 8081), mobile data on, `adb reverse tcp:8081 tcp:8081` present, `.c68` installed (12:10:22), original app untouched (last updated 2026-11-21 11:14:37, process 28879), staging folder 31 files / 12,955 KB, manifest present (31 lines).

The open app was still running the **old** bundle: Sync Center showed "6 — stored on this device". Before restarting, I confirmed that no observation or unsaved capture existed: the Capture tab showed "Start observation" with no "Continue observation", and staging held only the 31 baseline files. I then force-stopped and reopened **only** `.c68` at 14:56:51 (new process 24892). No app data or permission was cleared and Metro was not touched. After the reload, the start-up dry run logged one summary (`files=31 active=0 orphanCandidates=31 (12885 KB)… Nothing was deleted or changed.`, `logs/dryrun_after_reload.txt`).

Incident: after the reload, a notification shade covered the screen and my first screenshot captured private notifications from other apps. I **deleted that screenshot immediately** (it is not in the evidence), collapsed the shade without touching any notification, and added a foreground-app check to my screenshot helper so another app's screen cannot be captured again.

## 3. Results

| ID | Item | Observed | Status | Evidence / notes |
|---|---|---|---|---|
| A1 | A: Sync Center unsent row | Shows "6 (sample data, not real records)"; no "stored" | **PASS** | B2_A1_sync_center.png. The page has no sample banner; the value itself is labelled. It sits under "Nothing is uploaded, queued or retried", and the label keeps that from contradicting it |
| A2 | A: Profile count row | "6 (sample data, not real records)" under a page-level "Sample data" banner | **PASS** | B2_A2_profile.png |
| A3 | A: Profile sign-out dialog | "Unsent records: 6 (sample data, not real records)." | **PASS** | B2_A3_profile_signout_dialog.png |
| A4 | A: Security sign-out dialog | same line as Profile | **PASS** | B2_A4_security.png, B2_A4_security_signout_dialog.png. The Security page itself shows no count; only its dialog does |
| A5 | A: Home sign-out dialog | same line | **PASS** | B2_A5_home_signout_dialog.png |
| A6 | A: Sample counts clearly labelled as sample data (all five) | yes, in the value text itself | **PASS** | see A1 to A5 |
| A7 | A: No sample count says records are "stored on this device" | the word "stored" appears nowhere in the five count texts | **PASS** | texts read from the screen (uiautomator) |
| A8 | A: Wording consistent across screens | rows use "N (sample data, not real records)", dialogs "Unsent records: N (sample data, not real records)." | **PASS** | same phrase in all five |
| A9 | A: Sinhala and Tamil count wording | Sync Center row in both languages, language restored to English | **PASS** | B2_A_sync_si.png, B2_A_sync_ta.png. Sinhala "6 (නියැදි දත්ත, සැබෑ වාර්තා නොවේ)", Tamil "6 (மாதிரித் தரவு, உண்மையான பதிவுகள் அல்ல)" |
| A10 | A: Unavailable counts display correctly | no UI path on the device to make the Home source unavailable without changing code | **NOT TESTED** | covered by the unit tests (44 in unsentCount.test.tsx). The dev Home sample is installed automatically and has no scenario switch |
| A11 | A: Dialogs omit a misleading figure when the count is unavailable | same reason | **NOT TESTED** | unit-tested |
| A12 | A: Cached counts labelled "may be outdated" | same reason | **NOT TESTED** | unit-tested |
| A13 | A: Zero shown only from a real source | no zero appeared anywhere in the five places; a real zero could not be produced on the device | **NOT TESTED** | unit-tested; nothing contradicting it was seen |
| B1 | B: Drafts navigation | More → Drafts and Home Drafts tile both open Drafts | **PASS** | B2_B4_drafts_unavailable.png, B2_C_tile_opens_drafts.png |
| B2 | B: Loading state | too brief to capture: the repository answers immediately; a screenshot 0.4 s after the tap already shows the final state | **NOT TESTED** | B2_B_drafts_instant.png (final state only); unit-tested |
| B3 | B: Empty state | DEV preview scenario "Empty" → "No drafts. Drafts you save are listed here." | **PASS** | B2_B3_drafts_empty.png (sample empty, produced by the dev preview, no data changed) |
| B4 | B: Unavailable state (release-like default) | "Saving drafts isn't available yet. An observation you start is kept only while the app is open and is not saved…" + Go to Capture; not "No drafts" | **PASS** | B2_B4_drafts_unavailable.png |
| B5 | B: Error and Retry | DEV preview "Error" → "Couldn't load your drafts. Your drafts could not be loaded. Try again." + Try again; Retry asks again (the scenario stays Error, so recovery cannot be seen) | **PASS** | B2_B5_drafts_error.png, B2_B5_drafts_error_after_retry.png |
| B6 | B: Draft detail navigation | row → detail (title, Local ID, Last edited, Summary, Photos); "Drafts" button returns | **PASS** | B2_B6_draft_detail.png |
| B7 | B: Not-found state | only reachable with an id that is not in the repository; the detail is always opened from a row | **NOT TESTED** | unit-tested; no safe way to reach it |
| B8 | B: Sample drafts labelled as sample | every row and the detail say "Sample data, not a real draft"; titles "Sample draft N" | **PASS** | B2_B1_drafts_list_sample.png. There is no page-level sample banner on the Drafts screens |
| B9 | B: Delete action not available | 0 matches for delete/Delete draft in the list, detail, empty, cached, error and unavailable states | **PASS** | uiautomator dumps of all states |
| B10 | B: Resume / Continue editing not available | 0 matches in all states | **PASS** | same dumps |
| B11 | B: Cached list shows a "may be outdated" notice | "Showing saved drafts. Drafts were last refreshed Sample time A. They may be outdated." | **PASS** | B2_B_drafts_cached.png |
| B12 | B: Cached detail shows the same notice | yes | **PASS** | B2_B_draft_detail_cached.png |
| B13 | B: Detail error state | the detail is only reachable from a loaded row, so an error cannot be shown safely | **NOT TESTED** | unit-tested |
| C1 | C: What count the Home Drafts tile shows | "Drafts: 2" (with Pending sync 3 and Failed 1) | **PASS** | recorded; B2_C_home_tiles.png |
| C2 | C: Differs from the Drafts list? | see the table in section 5: equal only in the "Loaded" and "Cached" scenarios (2); different with the default (unavailable), Empty (0) and Error | **PASS** | recorded, not fixed |
| C3 | C: Tile labelled as sample? | only by the page-level "Sample data" banner; the tile has no label of its own | **PASS** | recorded |
| C4 | C: Misleading claims on the tile? | no "stored" or persistence claim; the risk is the mismatch with the Drafts list in a development build | **PASS** | recorded |
| D1 | D: Storage Help wording recorded | exact text in section 6 | **PASS** | B2_D_storage_help.png, logs/storage_help_wording_screen1.txt |
| F1 | Integrity: all 31 hashes match the manifest | match=31 | **PASS** | logs/hash_check_final.txt |
| F2 | Integrity: no missing file | missing=0 | **PASS** | same |
| F3 | Integrity: no extra file | none | **PASS** | same |
| F4 | Integrity: file count and size unchanged | 31 files, 12,955 KB, newest modification 2026-11-22 11:03 | **PASS** | same |

## 4. Part A and B details

Exact texts read from the device:

| Place | Text |
|---|---|
| Sync Center row | `Unsent records` / `6 (sample data, not real records)` |
| Profile row | `Unsent records` / `6 (sample data, not real records)` |
| Profile / Security / Home dialog line | `Unsent records: 6 (sample data, not real records).` |
| Drafts list row (sample) | `Sample draft 1` / `Sample data, not a real draft · Sample time D · Photos: 1` / badge `Draft` |
| Drafts empty | `No drafts. Drafts you save are listed here.` |
| Drafts cached | `Showing saved drafts. Drafts were last refreshed Sample time A. They may be outdated.` |
| Drafts error | `Couldn't load your drafts. Your drafts could not be loaded. Try again.` + `Try again` |
| Drafts unavailable (default) | `Saving drafts isn't available yet. An observation you start is kept only while the app is open and is not saved. You can continue it from the Capture tab.` + `Go to Capture` |

Observations (not fixed):
- The dialog body "Signing out does not delete drafts or unsent records on this device." is unchanged (outside the approved scope) and still implies such records exist, next to a figure that says sample.
- The sample "Draft" badge, with its spoken text "Status: draft, not submitted", appears on sample rows; the row text says they are samples, but the Drafts screens carry no page-level sample banner (Home and Profile do).
- Using the "Drafts" button on the detail returns to the existing list screen, which does not reload (stale data is possible if the preview scenario changed meanwhile). Harmless now because nothing can change a draft.
- The dev preview that supplies the sample drafts lives on the History screen; with the preview at its default (Unavailable), Drafts shows the honest unavailable state. I restored that default at the end, and Drafts showed "unavailable" again.

## 5. Part C: Home Drafts tile

The tile shows **Drafts: 2** (Pending sync 3, Failed 1). These come from the Home data source (the development sample), not from the Drafts list. Tapping the tile opens the Drafts screen. Observed against the Drafts list in each dev-preview scenario (the Home figure never changes):

| Drafts list scenario | Drafts list shows | Home tile | Agree? |
|---|---|---|---|
| Default (preview off) | "Saving drafts isn't available yet" | 2 | No |
| Loaded | 2 sample drafts | 2 | Yes (coincidence of the sample data) |
| Cached | 2 sample drafts + "may be outdated" | 2 | Yes |
| Empty | "No drafts" (0) | 2 | **No** |
| Error | "Couldn't load your drafts" | 2 | No |

Labelling: Home shows a page-level **"Sample data. Everything on this screen is made-up sample data. These are not real records…"** banner; the tile has no label of its own. Claims: the tile makes no persistence or "stored" claim, and `home.disclaimer` is hidden while sample data is active. The risk is only the disagreement with the Drafts list in a development build. **Not fixed**, as instructed (the investigation planned a single source for Stage 5).

## 6. Part D: Storage Help (exact current wording; not changed)

Screen "Storage & network help" (More → Help & about, or Profile). Screenshot `B2_D_storage_help.png`; text file `logs/storage_help_wording_screen1.txt`.

**Where is my work stored?** This version of the app does not save observations, drafts or photos yet. Only your sign-in state and language choice are kept, and only while the app is open: closing the app clears them.

**What does “offline” mean?** Offline means the app could not reach the server. A Wi-Fi or mobile signal icon alone doesn’t mean uploads will succeed. This version has no real connection check yet, so it cannot tell you whether you are online, and capturing observations offline is not available yet.

**Why is a record waiting to upload?** Uploading and syncing are not built yet, so no record is being uploaded, retried or synced in the background. The Sync Center is not available yet.

**Who can I ask for help?** Contact your estate administrator. This app does not have a built-in support contact yet.

**Low storage** Free up space on your phone by removing files and apps you no longer need, using the phone’s own storage settings. The app does not delete your files or clear its own data for you.

Assessment against the four questions:

| Question | Accurate? | Why |
|---|---|---|
| Distinguishes **temporary staged photos** | **No** | It says the app "does not save … photos". In fact photos are written to temporary files in the app's private storage (the 31 leftover JPEGs, 12.6 MB, found by the dry run, and the photos taken during the Batch 1 and 2 tests while a session was open). The screen never mentions them |
| Distinguishes **persisted observation drafts** | **Partly** | "does not save observations, drafts" is true. But it does not say that an observation you are working on exists in memory until the app closes (the Capture screens say this; this screen does not) |
| Describes actual **deletion behaviour** | **No** | "The app does not delete your files or clear its own data for you" is inexact: the app deletes its own temporary photo files when you remove or retake a photo or discard an observation (observed on the device in Batch 1), and it does not clean up leftovers after an unexpected close |
| States **features not yet implemented** | **Yes** | uploading and syncing, the Sync Center, a real connection check, offline capture, and a support contact are all stated as not available, and the Sync Center text matches the Sync Center screen |

This confirms the investigation's finding and the wording proposal in `BATCH_2_IMPLEMENTATION_REPORT.md` section 5. Nothing was changed.

## 7. Final SHA-256 integrity comparison

Read-only comparison against `C:\TLB\test-reports\logs\staging_manifest_after_batch1.txt` (`logs/hash_check_final.txt`):

| Measure | Result |
|---|---|
| Hashes matching | **31 of 31** |
| Changed hashes | **0** |
| Missing files | **0** |
| Extra files not in the manifest | **none** |
| File count / total size | 31 files / 12,955 KB (unchanged) |
| Newest modification time | 2026-11-22 11:03 (unchanged) |

No photo was taken, removed or touched during this verification.

## 8. Crashes, errors and misleading UI

- **Crashes / ANR / JavaScript errors since the reload:** none (`logs/logcat_errors.txt` is empty; `FATAL EXCEPTION` 0, `ANR in` 0).
- **Misleading UI still present (known, deferred):** the dialog body vs the sample count (section 4); the Home tile vs the Drafts list (section 5); Storage Help (section 6). Also the Sync Center row appears under "Nothing is uploaded, queued or retried"; the sample label prevents contradiction, but a real count would need the wording decision (D2/D3 in the Batch 2 investigation).
- Private-data incident (notification screenshot) handled as described in section 2.

## 9. Confirmations

- **Metro:** still `packager-status:running` on port 8081, same process, never stopped, restarted or reconfigured.
- **Mobile data / hotspot:** `mobile_data` = 1 throughout; the hotspot notification was visible and untouched.
- **ADB:** the device stayed connected; `adb reverse tcp:8081 tcp:8081` unchanged; I changed no ADB configuration (taps, screenshots, read-only `ls`/`cat`/`dumpsys`/`logcat -d`, and one approved `force-stop` + `start` of `.c68`). The only system action outside the app was `cmd statusbar collapse` to close the notification shade.
- **`.c68`:** not reinstalled; no data cleared; no permission changed; language restored to English; the dev preview restored to Unavailable.
- **Original app `com.tealeaf.fieldscout`:** never opened or stopped (process 28879, last updated 2026-11-21 11:14:37). `.trial` and `.stage3` untouched.
- **Source and Git:** no file under `C:\TLB\src`, `__tests__` or `index.js` was modified after 14:55; the original repository still shows the same 111 `git status` entries; nothing staged, committed, reset, cleaned, stashed or switched.

## 10. Evidence index

Folder `C:\TLB\test-reports\batch2-verification\`: `logs\` (`00_preflight.txt`, `reload_time.txt`, `dryrun_after_reload.txt`, `storage_help_wording_screen1.txt`, `hash_check_final.txt`, `logcat_errors.txt`) and `screenshots\` (23 PNGs: `B2_A*` count locations, `B2_B*` Drafts states, `B2_C*` Home tile, `B2_D*` Storage Help). The same screenshots are also in `C:\TLB\test-reports\screenshots\`. None of them shows real GPS data; none captures another app.

**Stopped after the report. Waiting for your review.** I did not fix any issue and did not start Batch 3 or Batch 5.
