# Batch 8: Review Requests (Correction Requested): build and real-device verification

**Result:** all device checks passed in English, Sinhala and Tamil at font scale 1.0 and 1.3 (93 checks per run, 558 in the six final runs).
Autosave and the database were exercised only by start-up (see "Autosave and database"); no autosave or database error appeared in logcat.
Everything is a labelled FAKE corrections service: nothing is sent anywhere (contract 8.28).

## Build gate (after step 8, with the device run still to come)

| Check | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| ESLint (`npm run lint`, which is `eslint .`) | 1 error, 33 warnings; the one error is `__mocks__/react-native-vision-camera.js:53` (react-hooks/exhaustive-deps), committed earlier and untouched. It appears in the normal lint script too. Batch 8 added no error or warning |
| Jest | 223 suites, 6,103 tests passed (before Batch 8: 212 suites, 5,976 tests) |
| Privacy scan (`scan_worktree.py`) | 161 files, 0 hits |

## What was verified on the phone

Test app `com.tealeaf.fieldscout.c68` only (the other three apps were not touched). Real taps and the real camera shutter; the only
injected events are the supervisor side of the fake service (withdraw, replace, apply), through the debugger, like the GPS failure
in Batch 7. Photos were taken of nothing sensitive, pictures of photo screens were masked, and nothing was kept in the repository.

| Language | Font 1.0 | Font 1.3 |
|---|---|---|
| English | 93 / 93 passed | 93 / 93 passed |
| Sinhala | 93 / 93 passed | 93 / 93 passed |
| Tamil | 93 / 93 passed | 93 / 93 passed |

Each run checked: the list (sample banner, three rows, "Correction Requested" chip, 9.12 helper sentence); details with two items,
message, revision and version; Back to the list; Revise observation (memory-only warning, Division read-only with no control, the
form); a flagged photo replaced by a real shutter tap, then retaken (one replacement, a new id); only the named image offers Replace;
Back from the revise screen keeps the draft and photo, and the button then says Continue; withdrawn (message shown, Submit off,
draft and photo kept, current again after a reset); replaced (message refreshed, Submit off, "Use the updated request", same draft
continues); Submit Corrected Observation (queued as version 2 behind the received version 1); "Revision Submitted" versus the
applied wording after the fake `RevisionApplied` (different texts); the list shows the applied wording; Sync Center row says
Revision Submitted; division-only (explanation, Submit off, no photo section); "Other" (issue and severity editable, Add and
Leave out offered); sign-out warns about the revision in progress and deletes it and its photo files; layout audit at every scroll
position (no off-screen, ellipsis or overlapping text); logcat (no fatal, ANR or red box).

Visual check of the Tamil 1.3 pictures: nothing cut; the narrow "Request / Revision to correct / Request version" labels wrap
onto up to three lines. The supervisor text (items and message) stays English because the synthetic fixtures are English.

### Non-passing rows that were not app defects

The result log also holds two earlier English 1.0 attempts (13 FAIL and 2 ERROR rows). All of them were mistakes in the new device
script: a probe that read the database result wrongly, a fake-service call that returned nothing, a check that looked at the top
of a screen while it was scrolled down, typing that appended to an existing note, a check for a message below the fold, and a
sign-out step that started on a screen without the tab bar. The script was fixed and English 1.0 was rerun in full (93 passed).
That rerun is the one counted above.

## Autosave and database (reported separately)

Autosave has not been exercised by an observation on a device; only its start-up was checked.

| Check | Result |
|---|---|
| Persistence flag on in this debug build | yes |
| Draft stores registered (workspace opened over the existing database) | yes |
| `PRAGMA user_version` after the install | **1**: the existing DB-1 workspace upgraded to migration version 1 |
| Autosave status with no observation in progress | reported (idle) |
| Logcat: autosave, draft, SQLite, SQLCipher, op-sqlite, database, migration, workspace lines at error or warning level | none, in all six runs |

**The installed APK is byte-identical to the DB-1 debug APK** (SHA-256 `5EE8F5A6D978565129A69DE5E4422B64787E060EB4BBF7B89114DF68AB0348D1`),
because nothing native changed since DB-1 and a debug APK carries no JavaScript. So the upgrade seen here is the JavaScript
migration 0 to 1 on the existing DB-1 workspace, not a newer APK over an older one. The DB-1 upgrade arm in the sense of the DB-2
plan (newer build over the DB-1 build) is therefore **still not proven**; the owner accepted this for tonight.

The 46 older staged photo files from earlier days (21 November to 1 December) were left in place (not part of this run). The one
leftover staged photo from an aborted test attempt was deleted from the phone.

## What was built

| Area | Files |
|---|---|
| Domain, fake service, rules | `src/features/corrections/{types,correctionRules,correctionsPort,useCorrections,reviseDraft,revisionSession,submitCorrection,revisionState}.ts`, `mock/fakeCorrections.ts` |
| New photos of a revision | `src/features/observations/camera/revisionPhotos.ts` (a third capture-reducer instance, like the Task photos), `CameraRoute.tsx` (`forRevision`) |
| Screens | `screens/{ReviewRequests,CorrectionDetails,ReviseObservation}Screen.tsx`, `components/{CorrectionChip,RevisionPhotosSection}.tsx` |
| Shared forms | `DetailsForm.tsx` (optional `fields` prop; unchanged when omitted), `detailsFormModel.ts` (words and lists shared with the wizard), `CaptureStepScreens.tsx` (uses it) |
| Wiring | `navigation/{types,routes}.ts`, `RootNavigator.tsx`, `MoreScreen.tsx` (the row, and the debug-only panel `src/dev/corrections/CorrectionsDevEntry.tsx`), `SyncCenterScreen.tsx`, `localWork.ts` |
| Strings | `en.json`, `si.json`, `ta.json` (+77 keys), `docs/i18n/NATIVE_REVIEW_BATCH8_STRINGS.md` |
| Docs | `DECISIONS_LOG.md`, `MANUAL_CHECKS_PENDING.md`, `LOCAL_DB_DESIGN.md` (migration rule and the Batch 8 line), `ASSIGNMENT_CONTRACT.md` (8.36 note and a change-log line) |

The per-step file list is in `C:\Users\ks03f\Downloads\batch8-files-by-step.txt` (outside the repository).

## Tests added (126 in the new feature folder, 127 with the pinned-import test)

`correctionRules` 29, `correctionsPort` 8 (includes the release guard: the fake loads only under `__DEV__`), `revision` 22
(draft, photos, submit, stale, queue), `reviewRequestsScreen` 12, `correctionDetailsScreen` 13, `reviseObservationScreen` 14,
`revisePhotos` 10, `revisionStates` 10 (withdrawn, replaced, "Revision Submitted" versus applied, Sync Center),
`revisionIsolation` 3 (**the autosave listens to the observation capture session only; the Task photos and a revision never reach
the draft store or the save status**; a positive control proves the same autosave does save an observation photo),
`revisionOrphanScan` 3 (the orphan dry run reports revision photos and deletes nothing; the feature has no delete of its own),
`revisionSignOut` 2. Existing tests changed: route counts 18 to 21 and the built-screens lists (7 files, for the three new
routes), the camera-openers test (four source files), `capturePorts` (Review Requests may import only the pure Step 4 model;
`revisionPhotos.ts` and `detailsFormModel.ts` listed), `photoRequirementRouting` (new readers of `photoRequirementFor`), and the
`designKit` dev-file list. **The wizard tests passed unchanged after the optional `DetailsForm` prop**; only the route-count
line in `captureWizard.test.tsx` changed, because of the three new routes.

## Pre-Batch-8 items

1. Privacy scan with `scan_worktree.py`: 123 files, 0 hits at the start; 161 files, 0 hits at the end.
2. Coordinates in `locationPreviewMap.test.tsx`: the pairs are public town-centre values used with the gazetteer for place-name
   lookup (region level: the central highlands and the Kandy area). By your correction they were restored exactly, and the suite
   passes as before (46 of 46). They are public place data, not private locations. No clearly private location was found.
3. Lint: the `__mocks__` error appears in the normal lint script too, with 33 warnings now (34 problems; one warning fewer than the
   35 problems reported earlier, cause not investigated).
4. Migration rule recorded in `docs/LOCAL_DB_DESIGN.md`: never `ADD COLUMN ... NOT NULL` without a default.

## What is ASSUMED (nothing here is an approved contract)

- Every shape in `types.ts` (request, items as raw text, `targetPhotoIds`, `correctionVersion`, status words, `RevisionApplied`).
- Item matching: the four web items by their exact words, case-insensitive; anything else is shown raw and adds nothing editable.
- A flagged photo does not have to be replaced before submitting (only the whole-set count is checked).
- A queued revision payload holds the full values, the correction id and version, the kept original ids and the new files.
- The original photos have no file on the phone, so they show as labelled tiles.
- A request in any status other than Requested cannot be answered; a changed version means "replaced".

## What needs a design pass

The More row, the list, the details, the revise screen and its photo section (minimal layout from the design kit, no Figma); the
wording on narrow Tamil labels at 1.3; and the stale and memory-only messages.

## Known gaps and not run

- The revise draft is in memory only (lost when the app closes or on sign-out); the screen says so. Needs DB-3.
- No way to discard a revision in progress except signing out (no Discard button); a withdrawn request keeps its draft until then.
- Nothing is sent; no transport and no approved endpoint.
- After an app restart an unsent revision's photo files are reported as orphan candidates by the start-up dry run (it deletes nothing).
- Sinhala and Tamil wording needs a native speaker (`NATIVE_REVIEW_BATCH8_STRINGS.md`).
- Not run: a real observation through autosave and resume on the device, release-build behaviour, a landscape camera, a phone
  reboot, and the DB-1 upgrade arm in the sense of a newer APK over the DB-1 APK.

## Cleanup done

Font scale 1.0, app language English, `adb reverse` removed, Metro stopped (port 8081 closed), screenshots, sheets and logs deleted,
the c68 app stopped. Nothing was committed or staged.
