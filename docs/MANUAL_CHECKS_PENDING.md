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
