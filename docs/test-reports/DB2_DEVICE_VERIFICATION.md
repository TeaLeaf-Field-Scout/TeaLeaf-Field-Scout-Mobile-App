# DB-2 device verification (step 11): drafts, photos, sign-out, upgrade

Test app `com.tealeaf.fieldscout.c68` only, debug build, Redmi 13C, English, font scale 1.0, synthetic data only. Real taps and the real shutter
(harness `walk_db2.py`); the only injected things are the synthetic location (a point in the sea, through the debugger), the storage-full
injection (a JavaScript debug hook) and reads through the debug hooks. Nothing was sent anywhere. Runs were on 2026-12-03 and 2026-12-05.
Evidence: `db2_results.jsonl` in the harness folder (outside the repository, 671 rows, every VOID row kept with its reason). Pictures,
UI dumps and logs were deleted afterwards (none were kept in the repository).

## Result by arm

| Arm | What was done | Result |
|---|---|---|
| **a** kill and resume, step **location** | real taps to the Location step, force-stop, relaunch, Drafts, Resume, Continue, Discard | **PASS** (draft stored, rows and files consistent, same draft back: id, photo count, location). **FINDING D2-F1** below (**fixed and device-verified**, see below) |
| **a** step **photos** | 5 real shutter photos, force-stop, relaunch, resume | **PASS** (5 rows, 5 files, `rowsWithoutFile=0`, same id and photos) |
| **a** step **details** | 5 photos, the real quality review, Next to Disease & Symptoms, force-stop, resume | **PASS** (the wizard continued on the details step) |
| **a** step **review** | same, then Validation and Review, force-stop, resume | **PASS** |
| **b** photo then force-stop at once | the shutter tap and `am force-stop` in one adb call, kill 2.0, 2.6, 3.2, 4.0 and 5.0 s later | **PASS** at all five. After each restart no row pointed at a missing file; nothing was deleted; the start-up dry run said "Nothing was deleted or changed". At 3.2 s the kill fell between the file and its row: the file stayed (orphan, reported, kept), no row. At 4.0 and 5.0 s file and row were both saved |
| **c** 100 autosaves, integrity, cipher | 100 real autosaves (change, flush, check) on the open workspace | **PASS**: 100 of 100 committed, one draft row, `cipher_integrity_check` 0 problems, `quick_check` ok, `integrity_check` ok, `foreign_key_check` 0, `user_version` 1 |
| **d** sign-out and workspace | draft with 2 photos, Profile, "Save as draft & sign out", sign in again, Resume | **PASS**: after sign-out the stores are unavailable, the session is cleared and the workspace is locked (no active workspace); the 2 photo files and the draft were kept; after sign-in the same draft resumed. A different workspace in the same process is refused with `RESTART_REQUIRED` and the first stays usable (manager level). **A different worker through sign-in: NOT RUN** (see ASSUMED) |
| **e** wrong key x20, Keystore level | the existing hooks | **PASS**: 20 of 20 wrong keys fail with code 26, the database file hash and WAL size were unchanged, the workspace still opens and passes the integrity check, also after a restart. Keystore level `SECURE_SOFTWARE`, as in DB-1 (no regression) |
| **f** storage full | injected in JavaScript during the wizard | **PASS**: the autosave says `storageFull`, the screen shows "Not saved: the phone is full", the stored draft is unchanged and the session still open at the new step (nothing lost silently); "Save as draft & sign out" says the draft could not be saved and the worker stays signed in; after removing the injection the next change is saved |
| **g** EXIF | 2 real photos read back in memory, EXIF GPS IFD pointer looked for | **PASS**: EXIF block present, **GPS tags absent** in both photos. Presence only: no value was read or printed and nothing was written to disk |
| **h** APK-over-APK upgrade | `versionCode` 1 to 2 in the mirror's build config, rebuilt, `adb install -r` (never uninstall) | **PASS**: new APK bytes (SHA-256 5EE8F5A6... to A3119DEA...), `versionCode` 1 to 2, first install time unchanged. Same workspace id and generation, same registry (2 records, same states), `user_version` 1, the draft with 3 photo rows and 3 files intact, `rowsWithoutFile=0`, the key opens the database, 20 wrong keys still fail (code 26), Keystore level unchanged, Resume brought back the same draft. The version bump was restored afterwards (see below) |
| **a re-run after the D2-F1 fix** (arm `r`) | at each step: draft saved, force-stop, relaunch, Drafts, Resume, Back, Discard | **PASS** at start, location, details (5 photos, same id/location/photo count, step stays as saved, 0 store saves after Resume, `rowsWithoutFile=0`) and review (needs two Backs: Review, then the Validation view; by design). At photos Resume lands on photos but **1 extra save** is counted: **D2-F2**. Missing-files Resume at photos: lands on photos, 5 rows marked missing and kept, Discard clean. One review run VOID (notification shade took the foreground) |
| **reboot** (owner present, phone rebooted between the steps) | `db2_reboot_pre`: baseline cleanup (3 leftover synthetic drafts discarded through the app, 0 workspace files), draft with 5 photos at the details step, autosave confirmed, app stopped. Owner rebooted. `db2_reboot_post` | **PASS** (9 of 9). Pre: saved=True, step details, drafts 1, photoRows 5, rowsWithoutFile 0, Keystore `SECURE_SOFTWARE`. Post: same workspace (generation 1, 2 registry records) opens with the stored key; counts identical (drafts 1, photoRows 5, missing 0, `user_version` 1); 5 files, `rowsWithoutFile=0`; `cipher_integrity_check` 0 problems, `quick_check` ok, `integrity_check` ok, `foreign_key_check` 0; Keystore level unchanged; 20 wrong keys fail with code 26; the draft is back with the same id, location and 5 photos at step details; **0 saves** after the restore. Discard then left drafts 0, photoRows 0, workspace files 0, legacy staging still 46 (untouched) |

### Finding D2-F1: **fixed and device-verified (2026-12-05, arm r; reboot arm 2026-12-11)**
**Found on the device (arm a, location step):** after Resume the app opened the Capture tab. Its start screen runs `useCaptureStepSync('start')`,
which moves a session on the **location** step one step back to `start` (the reducer accepts a neighbouring step) and the autosave saved that.
Nothing was lost (id, location evidence, photos identical) and Continue returned to the location step. Deeper steps (photos, details, review) are
not neighbours of `start`, so they were unaffected.

**Cause:** Resume sent every draft to the Capture start screen, and that screen aligns the session step to `start` whenever it is shown.

**Fix (JavaScript only, 2026-12-05):** after a successful Resume the Draft details screen calls `openResumedObservation`
(`captureWizard.tsx`), which opens the route of the SAVED step and leaves the step as it is (the same routing the Continue button already
used); a session still on `start` opens the Capture tab. The restore writes nothing, so the autosave saves nothing because of it.
**Tests** (`__tests__/draftsPersistent.test.tsx`, "Resume opens the wizard on the SAVED step"): for each of start, location, photos, details,
validation and review, Resume lands on that step's route with the same id, location and photo count, the stored step is still the saved one and
the autosave made no save; the same for each step when the photo files are MISSING (the photos are marked missing and kept). **Device re-run of
arm a at every step: PASS** (table above).

### Finding D2-F2 (Low): one extra draft save when Resume lands on the Photos step, **not fixed**
The Photos step screen dispatches `cameraChanged` on mount; every reducer action sets `updatedAt`, `snapshotKey` includes `updatedAt`, so one
autosave follows (1 store save counted at photos; 0 at start, location, details, review). Not caused by the restore itself; no data is lost or
changed except `updatedAt`. A possible fix (skip no-op `cameraChanged`, or leave `updatedAt` out of the key) is not made.

## VOID runs (kept in the results file, with the reason in the row)
All were mistakes of my own script or set-up, never an app defect; each was rerun.
- Arm c, first two trials: a missing import (the run never started); an unclean baseline (a draft left by my own earlier interrupted wizard run, whose 10 photo files I had removed by hand).
- Arm a, first runs: a draft left by my own diagnostic script (a session I started to read the database) made every count +1.
- Arm b, first runs (kill 0.15 to 1.6 s): the kill came before any photo reached the disk, so the window was not tested; my dry-run check read a candidate line instead of the summary line.
- Arm a details and review, first runs: my script went to Next without the photo quality review the app requires first (the app behaved correctly).
- Arm a review, a Drafts list checked before it had loaded; arm d and f, first runs: the wizard steps hide the tab bar so the script could not reach Profile; arm g, the clean-up step for the same reason (its EXIF rows are valid).
- Smaller rows: two expectations that were wrong in the script (rows are marked missing only on Resume; the state after a discard is "discarded", not "idle"), a step compared after my own Back presses (arm d), and the logcat row after an arm that stops the app on purpose.

## Autosave and database in logcat (reported separately)
After every valid arm the current process was scanned for error and warning lines about autosave, draft, SQLite, SQLCipher, op-sqlite,
database, migration or workspace: **none**. The crash scan (FATAL, ANR, SIGABRT, SIGSEGV, red box) was clean after each segment.

## Photos
Before the arms: 46 old files in `photos/staging` (not mine, never touched; the start-up report listed them as `legacyStaging=46` every time).
After: **46**, and 0 files in the workspace folder. All test photos were deleted (through the app's Discard, or removed from the workspace folder
by the baseline clean-up when a run was interrupted).

## Build-config change for arm h (restored)
Only `versionCode` in the **mirror's** `C:\TLB\android\app\build.gradle` was changed from 1 to 2 (same debug signing config, no other line,
nothing in the repository, nothing committed) and set back to 1 afterwards; the file was re-read to confirm. The repository's own
`android/app/build.gradle` was never touched (it still reads `versionCode 1`). The phone keeps the version-2 build (an install over it cannot
go back without uninstalling, which was not done); its JavaScript still comes from Metro.

## Not run
- A different worker through the sign-in (the demo adapter has no second account).
- Release-build behaviour; a real low-storage phone (the full disk was injected in JavaScript).
