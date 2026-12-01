# Batch 7: real-device verification (Task completion form, Inspection manual pin)

**Result:** all checks passed at font scale 1.0 and 1.3 in English, Sinhala and Tamil.
One layout defect was found at scale 1.3 and fixed; Tamil 1.3 was rerun on the fixed build and passed.

## Scope

| Language | Font 1.0: completion / pin / tasks | Font 1.3: completion / pin / tasks |
|---|---|---|
| English (en) | 83 / 34 / 71 passed; wizard regression 139 passed | 83 / 34 / 71 passed |
| Sinhala (si) | 83 / 34 / 71 passed | 83 / 34 / 71 passed |
| Tamil (ta) | 83 / 34 / 71 passed | before the fix: 82 passed, **1 failed** / 34 / 71. After the fix: completion 83 passed (rerun after one interrupted attempt) / 34 / 71 passed |

Numbers are rows in the harness result log; one row is one check.

## Which build each run used

| Runs | App source |
|---|---|
| en 1.0 `completion` (first run) | Batch 7 before the pin-wording fix |
| en 1.0 `pin`, `tasks`, `wizard`; all si and ta 1.0; en and si 1.3; first ta 1.3 | with the pin-wording fix, before the Finish-message fix |
| ta 1.3 retest, and the Finish check in en, si and ta at 1.3 | with both fixes |

Font scale 1.0 was **not** rerun after the Finish-message fix. The fix acts only when Finish is refused on Complete task.

## Defects found and fixed

1. **Pin offer text stayed after a pin was placed** (en 1.0, screenshot review). The sentence now shows only while there is no
   location. A test was added and it was rechecked on the device.
2. **Finish message pushed off screen at 1.3** (ta; in en only a thin strip showed). New field messages are added above the
   button while the page keeps its scroll position. A refused Finish now scrolls the page to the end (`revealEnd` on `Screen`
   and `AppScreen`). Rechecked at 1.3: summary and button fully visible in en, si and ta.

Cosmetic, not changed (also in the Batches 3-6 report): at 1.3 the "What you need to submit" card of Sample task B can have
spare space under its text.

## Non-passing rows that were not app defects

| What | Cause | Handled |
|---|---|---|
| si 1.0 `tasks`, script safety guard saw no foreground app | not found | rerun passed |
| Three segments: "app did not reach Login or the tabs" | the phone's port forward to the bundler was empty | restored; the run script now checks it before each language |
| si 1.0 `tasks`, "no UI dump" | the script was being stopped on request | rerun passed |
| ta 1.3 retest `completion`, Home tab tap | another app's chat bubble covered the tab; the guard stopped input when that app opened | rerun passed (83) |

## Method

- Redmi 13C (Android 15), 720 x 1600. Debug build of the isolated test app (`com.tealeaf.fieldscout.c68`), served by Metro from
  the build mirror. No rebuild and no native or dependency change.
- Real touch: `adb shell input` taps, swipes and keys, including Android Back and the camera shutter. Real system font scale.
- Layout read from a UI dump (off-screen, zero width, ellipsis, overlap, cut headers) and screenshots reviewed by eye.
  Screens with photos were pictured with everything except text blacked out.
- Synthetic sign-in values and sample data. The GPS failure was injected through the React Native debugger; "Update my location"
  was not tapped. The pin was tapped in the sea, west of the island, at the picker's opening view.
- Wi-Fi, mobile data, hotspot, Bluetooth and airplane mode were not touched. Screenshots stayed outside the repository and were
  deleted.

## What the checks cover

- **Completion form:** lost-on-close warning; Division as the location; no pin and no capture wizard on a Task; missing items
  block Finish; five photos by real shutter, retake, remove with confirm; discard with confirm; entries kept after leaving; queued
  once as version 1; no second start; Sync Center lists it as not sent; sign-out warns twice, then empties the queue and deletes
  the Task photo files; required notes; a Task without photos.
- **Manual pin:** no offer before a GPS failure; offered after one on an Inspection; map loads with credit and privacy link; no
  typed input; confirm disabled without a pin; saved as `manual` with no accuracy and no fix time; Back cancels; no offer and
  session refusal without an assignment.

## Automated gate (2026-12-01, with both fixes)

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | clean |
| ESLint (`src`, `__tests__`, `test-utils`) | clean |
| Jest | 196 suites, 5657 tests passed |
| Privacy and secrets scan of uncommitted changes | 0 hits |

"Other task types never get a pin" is covered by unit and component tests (`__tests__/batch7ManualPin.test.tsx`), not by the
device run, which checks the Task form and the observation without an assignment.

## Assumed items ([contract](../ASSIGNMENT_CONTRACT.md))

| Item | State |
|---|---|
| C-13 (app sends the assignment ID; web sets Source), C-14 (app sends severity, lesion colour, time) | **ASSUMED**, not confirmed by web or Review. Batch 7 sends nothing; the code that builds an observation payload is Batch 8 work and will carry the code comments |
| 3.29, 4.21, 4.22, 4.23 (Task completion behaviour) | **ASSUMED** |
| 4.24 (Task completions are not correctable), 5.15 and C-12 (manual pin for Inspections only) | ASSUMED, owner-accepted 2026-12-01. Installed map approved for development and pilot only |

## Not proven

- **Nothing is sent or saved.** The queue is in memory and is lost when the app closes; the screens say so. A release build shows
  the form as unavailable (unit tested, no release build run).
- Version 2 and later of a submission (store logic is unit tested; no screen creates one yet).
- The manual pin offline on the phone (unit tested; radios were not toggled), and a real GPS failure.
- Pin accuracy; there is no boundary check.
- The capture wizard regression ran only in en 1.0. The auth, home and more segments did not run on this build.
- The camera screen was not pictured; the keyboard-open state was checked from the UI dump only.
- TalkBack, readability in sunlight, and native-speaker review of the [new Sinhala and Tamil strings](../i18n/NATIVE_REVIEW_BATCH7_STRINGS.md).

## Still open from earlier work

- Spike DB-0 (op-sqlite crash containment). The SQLCipher adapter was not touched.
- Batches 3-6 in si and ta at 1.3: the `tasks` segment has now run on the Batch 7 build; auth, home, wizard and more have not.

## Commits

Base: `2a10aee`. Batch 7 is not committed yet; the owner commits it.

## Device state afterwards

Font scale back to 1.0, test app stopped, port forward removed, Metro stopped, screenshots and run logs deleted. The test app
holds 46 stored pictures (41 before Batch 7) left by the synthetic camera runs; not removed. Bluetooth was on and the screen
timeout is set to never; neither was changed by the run.
