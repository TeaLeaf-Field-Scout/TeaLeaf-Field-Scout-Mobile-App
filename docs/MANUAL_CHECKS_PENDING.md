# Manual checks pending

Items that could not be automated. They did not block the batch run. Use synthetic data only; commit no screenshots or logs.

## How the batch-run device checks were driven (read this first)

On 2026-11-28 the phone refused `adb shell input` (taps, swipes, keys), `settings put` and `wm density`: MIUI's "USB debugging (Security settings)" permission was not granted. The run therefore:

- called the app's own button handlers through the React Native debugger instead of touching the screen;
- scrolled the same way;
- **simulated** font scale 1.3 by multiplying text size and line height in the build mirror only (and reporting `fontScale` 1.3 to the app), restored afterwards.

The permission was granted later. Real touch, the Android Back key and the real system font scale were checked on 2026-11-28 and
2026-12-01: see [the verification report](test-reports/BATCH_3_6_DEVICE_VERIFICATION.md). Status below: **Done** = proven by that run;
**Partly** = the remainder is stated; **Open** = not checked.

## Pending

| Batch | Item | Why not automated | Status |
|---|---|---|---|
| 3 onwards | Touch: every changed control responds to a real tap, and nothing invisible covers it (header, tab bar, footer) | adb input refused | Partly: the scripted controls passed (en, si, ta at 1.0; en at 1.3). Not every changed control was tapped; "Update my location" was deliberately left out |
| 3 onwards | Large text at the real system font scale 1.3 in en, si, ta (restart the app after changing it): no cut text | adb settings refused; only the simulation was run | Partly: **Done for en** (2026-12-01). si and ta: see the open row below |
| 3 onwards | Large text at the real system font scale 1.3 in **si and ta**: segments auth, home, wizard, tasks and more, with a visual review | postponed by the owner on 2026-12-01 | Open: **NOT run** |
| 3 onwards | Android Back button on every changed screen (the app's own Back control was used) | adb input refused | Partly: passed on the scripted screens (en, si, ta at 1.0; en at 1.3). The "Photos reviewed" screen itself was not tried |
| 3 onwards | TalkBack: reading order, labels, state of Details rows and information buttons | needs a person | Open |
| 3 onwards | Readability in sunlight; visual judgement of the new layouts | needs a person | Open |
| 3 | Sinhala and Tamil wording of the new assignment strings ([list](i18n/NATIVE_REVIEW_BATCH3_RUN_STRINGS.md)) | needs a native speaker | Open |
| 4 | Sinhala and Tamil wording of the new wizard strings, including the counter and the missing-photo sentence ([list](i18n/NATIVE_REVIEW_BATCH4_RUN_STRINGS.md)) | needs a native speaker | Open |
| 4 | Disease & Symptoms with the keyboard open: the App Bar arrow appears and the footer Back returns when the keyboard closes | adb input refused | [x] Done (en, si, ta at 1.0; en at 1.3) |
| 5 | Sinhala and Tamil wording of the new Home, Profile and "More details" strings ([list](i18n/NATIVE_REVIEW_BATCH5_RUN_STRINGS.md)) | needs a native speaker | Open |
| 6 | Sinhala and Tamil wording of the new strings on the remaining screens ([list](i18n/NATIVE_REVIEW_BATCH6_RUN_STRINGS.md)) | needs a native speaker | Open |
| 6 | Camera screen after the first photo: the leaf-guide words are gone, the square and every control remain | needs a real photo | Partly: words gone, square present, shutter, counter, warning and Back worked (UI dump). Not looked at by eye, and not every control was asserted |
| 6 | Photo quality review with real photos (Passed and Needs improvement results) | only missing-file results were produced with synthetic entries | [x] Done: Passed (en, si, ta), Needs improvement (en at 1.3 only) |
| 6 | Set new password, Password reset and the running photo check on the device | not reached by the script | [x] Done (en, si, ta at 1.0; en at 1.3) |
| 4 | A real GPS fix outdoors, then real photos up to the 10-photo cap (camera warning, disabled shutter, retake still works) | synthetic data was used; walking test | Partly: 10-photo cap, warning, disabled shutter and retake passed with a synthetic location. Real outdoor GPS fix open |

## Assumed items awaiting confirmation

Built as **ASSUMED**; web and Review have not confirmed them ([contract](ASSIGNMENT_CONTRACT.md) section 11).

| Item | Assumption |
|---|---|
| C-13 | The app sends the assignment ID with an Inspection observation; the web sets Source |
| C-14 | The app sends severity, lesion colour and observation time although Review screens do not show them |
| 3.29, 4.21 to 4.23 | Task completion behaviour: no second submission; unknown modes block; Required with no number means one photo; Normal capture without a quality check |

## Open work from earlier runs

| Item | State |
|---|---|
| Spike DB-0 (op-sqlite crash containment, [design](LOCAL_DB_DESIGN.md) 1.10) | Open: not finished |
| Batches 3 to 6 in Sinhala and Tamil at font scale 1.3 | Open: the tasks segment ran on the Batch 7 build (2026-12-01); auth, home, wizard and more **not run** |

## Batch 7 (2026-12-01)

| Item | Why not automated | Status |
|---|---|---|
| Sinhala and Tamil wording of the new strings ([list](i18n/NATIVE_REVIEW_BATCH7_STRINGS.md)) | needs a native speaker | Open |
| Manual pin: placing it accurately outdoors, one-handed, in sunlight | needs a person | Open |
| Manual pin: no boundary check, and the picker opens on the whole island | product decision | Open |
| TalkBack on the completion form and the pin picker (a map tap has no non-visual alternative) | needs a person | Open |
| Completion form, manual pin and task screens on the phone, en, si, ta at 1.0 and 1.3 ([report](test-reports/BATCH_7_DEVICE_VERIFICATION.md)) | scripted run | Done for the scripted checks (all passed after the Finish-message fix) |
| Manual pin offline on the phone, and after a real GPS failure | radios are not toggled by the script; the failure was injected | Open |
| Capture wizard in si and ta, and auth, home and more screens, on the Batch 7 build | not run (wizard ran in en 1.0 only) | Open |

## DB-1 foundation (2026-12-02)

Code and automated tests are done; **no device arm has run yet.** Debug builds only (D-6). The release build of this storage stack is still unproven and needs a check before the pilot.

| Item | Why not automated | Status |
|---|---|---|
| Data-extraction rules (`res/xml` file and the manifest attribute) | native resource; owner approval limited to these two files | Partly: files made and the debug build assembled (not installed). Effect on a real backup or transfer not tested |
| Sign-out and Help wording: unsent data does not move to a new phone; upload before a phone change | new strings need Sinhala and Tamil native review | Open: wording comes with DB-2 (documented in the design, section 3.7) |
| Create, restart, reboot, wrong key, Keystore level on the Redmi 13C ([report](test-reports/DB1_DEVICE_VERIFICATION.md)) | needs the phone | Done 2026-12-02 (debug build). Keystore level is `SECURE_SOFTWARE`: security-owner decision |
| **Upgrade** (second debug build, `adb install -r` over the installed test app; synthetic migration v1 to v2 on SQLCipher) | skipped by owner decision to save time | **Open: UNPROVEN, to be done before DB-2** |
| Production-adapter check: soak and screen off/on (real SqlCipherDatabase on the real workspace file) | needs the phone | Done with changes: 15-minute soak PASS (18,383 transactions, ledger and integrity ok); screen off/on x20 PASS as pause/resume safe; writes while off NOT PROVEN (see the DB-4 row) |
| **DB-4 (sync worker):** writes continue while the screen is off. DB-1 screen off/on x20 (2026-12-02) showed only pause/resume safety: same process, database intact (soak ledger verified afterwards), but only 87 transactions in 3 minutes, so the JS-paced loop was paused while the screen was off. Rerun with the real worker | needs the phone | Open: **NOT PROVEN**, owner-assigned to DB-4 |
| A different worker signing in later in the same process: allowed for now (debug only); **revisit before DB-2** (a release build may need a restart on workspace change) | product decision | Open |
| Keystore level through `getSecurityLevel` | the library may not expose it; then it is reported as unknown | Open |

## DB-2 drafts and photos (2026-12-02)

Plan approved; in progress. Device checks use synthetic photos only (no people, no real places), deleted from the phone afterwards; no screenshots in the repository.

| Item | Why not automated | Status |
|---|---|---|
| **DB-1 upgrade arm: install a newer debug build over the DB-1 build, prove workspace, key and registry survive and the 0 to 1 migration applies** (the DB-1 APK is kept outside the repository; do not clear the .c68 app's storage) | needs the phone | **Open: REQUIRED before DB-2 is accepted** |
| Resume and Discard on Draft Details, and the sign-out wording: minimal layout, **needs a design pass** (Drafts and Offline States design task open) | no Figma | Open |
| Draft autosave and resume on the phone: kill the app at each wizard step and resume; a photo removed then the app killed; a camera interruption; a reboot with a draft; background saves; storage-full injected in JS; no GPS tag in a real photo | needs the phone (synthetic photos only, deleted afterwards) | Done 2026-12-11 (debug build, synthetic data): kill and resume at every step, reboot, storage full, EXIF, APK-over-APK upgrade. Report: [DB2_DEVICE_VERIFICATION](test-reports/DB2_DEVICE_VERIFICATION.md). Open: D2-F2 (Low, one extra autosave when Resume lands on Photos, not fixed)|
| The wording "saved", the Resume and Discard buttons and the unreadable and missing-photo display on the Drafts screens | step 9 | Open: the status API and the resume function exist; no screen uses them yet |
| Sinhala and Tamil wording of the new DB-2 strings (restart-required sign-in text, save-as-draft sign-out, Resume, Discard, Task not saved) | needs a native speaker | Open |
| EXIF check: a real captured photo carries no GPS tag | needs the phone | Open |

## Batch 8 Review Requests (2026-12-02)

Built against a labelled fake service; nothing is sent anywhere (contract 8.28). Device checks use synthetic data and non-sensitive photos deleted afterwards.

| Item | Why not automated | Status |
|---|---|---|
| Device checks in en, si and ta at font scale 1.0 and 1.3: the list, details with several items, revise with a flagged photo replaced by a REAL camera retake, the division-only block, stale refresh, withdrawn and superseded blocking with the draft and photos kept, "Revision Submitted" versus applied, the Back key | needs the phone | See docs/test-reports/BATCH_8_DEVICE_VERIFICATION.md |
| The More row, the list, the details, the revise screen and the photo section: minimal layout from the design kit, **needs a design pass** (no Figma exists) | no Figma | Open |
| Sinhala and Tamil wording of the Batch 8 strings (docs/i18n/NATIVE_REVIEW_BATCH8_STRINGS.md) | needs a native speaker | Open |
| The revision draft is in memory only: it is lost when the app closes or on sign-out. Surviving a restart needs DB-3 (a draft row needs an owner column, a migration) | known gap | Open: DB-3 |
| A queued revision is never sent: there is no transport and no approved endpoint (contract 8.28, C-27, C-28) | contract | Open |
| The real shapes of the correction request, the image ids and the `RevisionApplied` event (everything in `src/features/corrections/types.ts` is ASSUMED) | contract | Open |
| The original photos are server evidence and have no file on this phone, so the revise screen shows labelled tiles, not the images | contract (image delivery) | Open |
| Whether a worker must replace a flagged photo before submitting (the app does not require it; only the whole-set count is checked) | product decision | Open |
| After an app restart the files of a revision photo set are reported as orphan candidates by the start-up dry run (it deletes nothing) | by design until DB-3 | Open |

## DB-2 follow-up: open pilot-hardening items (recorded 2026-12-03, NOT built)

Reason: the key and the database handle stay in native memory after a lock (the DB-0 containment rule: a connection is never closed), and the recents thumbnail and a screen capture can show GPS, photos and notes. These need an owner decision before a pilot with real data.

| Item | Why it is open | Status |
|---|---|---|
| End the process on sign-out when unsent data exists (so the key and handle leave memory) | the key stays in native memory after lock by the DB-0 rule; ending the process is the only way to release it | Open: decision needed |
| Inactivity lock (lock the workspace after a period without use) | same reason, and a phone left unlocked and open | Open: decision needed |
| `FLAG_SECURE` (hide the app in the recents thumbnail and block screen capture) | the recents thumbnail and screen capture can show GPS, photos and notes; it needs a native change, so it needs approval | Open: decision needed |
| The old files in `photos/staging` are only reported; a later explicit clean-up with a database check removes them (never automatic) | D2-1; see the design note in LOCAL_DB_DESIGN.md | Open |
| The Drafts list, the draft details with Resume and Discard, the save-status notice and the sign-out dialog: minimal layout from the design kit, no Figma | D2-11 | Open: needs a design pass |
| Sinhala and Tamil wording of the DB-2 strings (`docs/i18n/NATIVE_REVIEW_DB2_STEP8_STRINGS.md`, `..._STEP9_STRINGS.md`) | needs a native speaker | Open |
| A draft with a damaged photo row is listed as unreadable only when it is opened (the list shows it as readable until then) | the list reads summaries only | Open: low priority |
