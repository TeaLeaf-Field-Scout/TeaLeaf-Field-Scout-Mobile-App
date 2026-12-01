# Batch 1 Implementation Report: BUG-01, BUG-04, BUG-03 (dry run)

Date: 2026-11-22. Work done only in `C:\TLB` (the `.c68` test-app track). Implementation and automated verification are complete. **Nothing in this batch has been verified on the physical device yet** (see sections 5 and 8). I did not start Batch 2 or any other batch.

## 1. Summary

| Bug | Result | Automated tests | Device |
|---|---|---|---|
| BUG-04 Discard confirmation | Implemented | PASS | not yet verified |
| BUG-01 HD + 16:9 | Implemented (device-aware HD target + honest mismatch warning) | PASS | **predictions not yet verified** |
| BUG-03 Orphaned photos | Implemented as a **non-destructive start-up dry run only** | PASS | dry-run logic run against the real folder listing (read-only); the on-device start-up log is not yet observed |

Full automated results: **TypeScript clean; ESLint clean on every changed file; full Jest 167 suites / 5089 tests passing; 702 translation keys in each of English, Sinhala and Tamil, no missing keys or placeholder mismatches.**

## 2. BUG-04: Discard confirmation

**What changed.** Both existing discard entry points (the Capture tab and the Review step) now only open one shared confirmation dialog. The dialog reuses the approved Remove Photo dialog pattern (centred card on a scrim, stacked full-width buttons). **Keep observation**, the scrim and the Android Back button leave the observation and its staged photos untouched (they only close the dialog). **Discard observation** runs the same discard as before, **only after an explicit tap**, and only once: a ref guard ignores repeated taps. On Review, the existing return to the Capture tab still happens, but only after confirmation. Sign-out behaviour is **not** changed.

**Files**
- NEW `src/features/observations/screens/DiscardObservationDialog.tsx`: the shared dialog.
- `src/features/capture/screens/CaptureScreen.tsx`: button opens the dialog; confirm discards.
- `src/features/observations/screens/CaptureStepScreens.tsx`: same on the Review step; confirm discards then `popTo('MainTabs', { screen: 'Capture' })`.
- `src/i18n/locales/en.json`, `si.json`, `ta.json`: `capture.discardDialog.{title,body,confirm,keep}` (Sinhala and Tamil text is unreviewed by a native speaker).

**Tests**
- NEW `__tests__/discardConfirmation.test.tsx` (10 tests): the button only opens the dialog; Keep, scrim and Android Back keep the very same session object; confirm discards (tab) and discards then navigates (Review); repeated confirm taps run once; the dialog starts clean when reopened; text in all three languages.
- Updated for the extra confirm tap: `__tests__/observationsCaptureFlow.test.tsx`, `__tests__/cameraRetakeCleanup.test.tsx` (plus a new test that **Keep leaves the three staged photo files unchanged**), `src/features/observations/__tests__/captureWizard.test.tsx`.
- Result: all pass.

## 3. BUG-01: HD + 16:9

**What changed.**
1. **Device-aware HD target.** When HD is on, the photo target is the largest size the camera itself lists (`device.getSupportedResolutions('photo')`) that has the selected aspect ratio (within 2%) and is at most 8 MP (`HD_MAX_PIXELS`, provisional). An exact supported size cannot be displaced by a size of another ratio in the library's ranking (the root cause found in the investigation). It never goes below what HD Off asks for. If the list is empty, missing, or the call throws, the previous computed HD target is used. **HD Off is unchanged** and never reads the list. The selected aspect ratio is never altered and HD is not reduced relative to a correct photo of that ratio.
2. **Honest warning.** The shutter request now carries the selected aspect. After a successful save, the photo's **real** width and height (from the saved file) are compared with it (within 2%, either orientation). On a mismatch the camera shows a polite alert: "This photo was saved as W × H, which is not R. This phone couldn't take it in the selected ratio." It is hidden if the worker changes the ratio, cleared by the next capture, and never crops or changes the image. Photo-quality checks are untouched.

**Files**
- `src/services/camera/cameraMapping.ts`: `HD_MAX_PIXELS`, `photoMatchesAspect`, `hdTargetFromSupported`, `photoTargetFor`.
- `src/services/camera/VisionCameraSurface.tsx`: reads the supported sizes (guarded, only when HD is on) and uses `photoTargetFor`.
- `src/services/camera/cameraAdapterTypes.ts`: `CaptureRequest.aspect?`.
- `src/features/observations/camera/useCameraCapture.ts`: records the requested aspect, compares after delivery, exposes `aspectMismatch`.
- `src/features/observations/camera/CameraScreen.tsx`, `CameraRoute.tsx`: pass `aspect` with the request; show the warning.
- `src/i18n/locales/en.json`, `si.json`, `ta.json`: `camera.aspectMismatch` (3 placeholders).

**Tests**
- NEW `src/services/camera/__tests__/hdTarget.test.ts` (16): uses the real Redmi 13C size list. Includes a copy of the library's ranking formula proving the old HD 16:9 target resolves to a 4:3 size and the new one resolves to a 16:9 size, while the other three combinations keep their measured answers.
- `src/services/camera/__tests__/visionCameraSurface.test.tsx` (+3): HD On uses supported sizes; HD Off never reads them; a throwing or empty list falls back.
- NEW `src/features/observations/__tests__/cameraAspectMismatch.test.tsx` (9): the measured case (16:9 selected, 2448×3264 saved) reports a mismatch; correct photos do not; clearing; failed captures; screen warning shown, hidden on ratio change, three-language text.
- `src/features/observations/__tests__/cameraScreen.test.tsx`: the request expectation now includes `aspect: '4:3'` (a direct consequence of this change).
- Result: all pass.

## 4. BUG-03: Start-up orphan dry run (non-destructive)

**What changed.** At app start, a read-only scan lists `photos/staging/`, works out which staged photos the in-memory session does not reference, and **logs** them. Nothing is deleted, moved, renamed, written or overwritten, and no app behaviour depends on it.

How it is made unable to delete:
- The scanner receives only a read-only `listStaging()` function (not a file system). The lister (`loadStagingList.ts`) uses only `RNFS.exists` and `RNFS.readDir`. No module of the dry run imports a deleting function.
- Tests check this three ways: mutating functions (`unlink`, `moveFile`, `rename`, `writeFile`, `copyFile`, `mkdir`) placed next to the listing are never called; the listing is not modified; and a source scan finds no such call or deleting import in the three new files, and that the lister's only `RNFS` uses are `DocumentDirectoryPath`, `exists`, `readDir`.

Protections: a candidate must be a plain file with a staged-photo name, not referenced by the session, and not younger than 60 s (the capture time is encoded in the name). The scan refuses to report if a capture is running before it starts, or starts while it lists (same guard the empty-temp sweep uses). It runs once per app start, is not awaited, never throws, and does not delay start-up.

Log format (visible in logcat as `ReactNativeJS`): one summary line, `[staging-dry-run] files=… active=… orphanCandidates=… (… KB) tooNew=… ignored=… Nothing was deleted or changed.`, then up to 100 `candidate <name> <size> taken=<UTC time>` lines.

**Files**
- NEW `src/services/camera/orphanStagingScan.ts`: the scanner.
- NEW `src/services/camera/loadStagingList.ts`: the read-only lister (lazy RNFS).
- NEW `src/features/observations/camera/startupStagingScan.ts`: run-once start-up wiring and log lines; reads the session's photo uris.
- `src/services/camera/photoStaging.ts`: `STAGED_NAME` is now exported (one word added; behaviour unchanged).
- `index.js`: imports and calls `runStartupStagingDryRun();` once, after the other registrations, not awaited.
- `src/features/observations/__tests__/capturePorts.test.ts`: allow-list entry for `startupStagingScan.ts` in the architecture guard (the same way `MapLocationPanel.tsx` was added), with a comment.

**Tests**
- NEW `src/services/camera/__tests__/orphanStagingScan.test.ts` (14) and NEW `src/features/observations/__tests__/startupStagingScan.test.ts` (8): candidates and ordering; active, too-new and ignored entries; in-flight and started-during-listing protection; failures never throw; the cannot-modify proofs above; run-once; log content and cap; the entry file starts it once, not awaited, and mentions no deletion.
- Result: all pass.

### Dry-run results (real data)

The start-up log on the phone has **not been produced yet** because the `.c68` app has not reloaded its JavaScript since the change (I did not restart it). To get a real result without touching the app, I ran the **unmodified production scanner code** against the phone's actual staging listing, captured read-only (`run-as ls -l`), as a cold start (no session):

```
[staging-dry-run] files=31 active=0 orphanCandidates=31 (12885 KB) tooNew=0 ignored=0. Nothing was deleted or changed.
candidates: 31 files, 13,194,102 bytes; captured 2026-11-20T21:24Z to 2026-11-22T05:33Z (UTC), i.e. 21 Nov 02:54 to 22 Nov 11:03 local
the 31 candidate names are identical to the 31 names recorded before this batch: true
```
All 31 are leftovers from earlier test sessions, as the investigation found. None is from the E2E session or from this batch.

## 5. Camera resolution: predictions versus device verification status

Predictions come from the library's ranking model (which reproduced all four measured results exactly in the investigation) and from the new unit tests that use the phone's real size list. **None has been verified on the physical device after this change.**

| # | Setting | Previous measured result | Prediction after this change | Device verification |
|---|---|---|---|---|
| 1 | HD On + 4:3 | 2448×3264 (3264×2448 landscape) | unchanged: 2448×3264 | NOT VERIFIED |
| 2 | HD On + 16:9 | 2448×3264 (4:3: the bug) | **1440×2560 portrait (2560×1440, 3.7 MP, 16:9)** | NOT VERIFIED |
| 3 | HD Off + 4:3 | 1440×1920 | unchanged: 1440×1920 | NOT VERIFIED |
| 4 | HD Off + 16:9 | 1088×1920 | unchanged: 1088×1920 | NOT VERIFIED |

Stated limits: the 8 MP ceiling was inferred from this phone's behaviour; the exact CameraX rule that causes the cap was not read from source. If the real result for combination 2 is not 16:9, the new warning will say so on the camera screen, and the combination must be reported, not hidden. HD On + 16:9 is 3.7 MP, lower than the 8 MP of HD 4:3; a higher 16:9 HD would need the separate "quality prioritisation" experiment described in the investigation, which was not implemented.

## 6. Automated verification

| Check | Result |
|---|---|
| `npx tsc --noEmit` (in `C:\TLB`) | clean |
| ESLint, all changed and new source and test files | clean (one unused `eslint-disable` comment I had added was removed) |
| Focused suites | `discardConfirmation`, `captureWizard`, `observationsCaptureFlow`, `cameraRetakeCleanup`, `hdTarget`, `visionCameraSurface`, `cameraAspectMismatch`, `cameraScreen`, `orphanStagingScan`, `startupStagingScan`, `capturePorts`, `nativeCameraRegistration`: all pass |
| Full Jest | **167 / 167 suites, 5089 / 5089 tests** |
| Translation parity | 702 keys in en, si and ta; 0 missing; 0 placeholder mismatches |

One failure appeared in the first full run and was fixed rather than hidden: `cameraScreen.test.tsx` asserted that the capture request contains only `flash`; it now also carries the selected aspect, so the expectation was updated (section 3). One earlier sort-order failure in the `capturePorts` allow-list was also fixed. Jest runs showed no flaky failures this time.

## 7. Safety confirmations

**Source comparison (`C:\TLB` against the original repository).** `package.json`, `package-lock.json`, `babel.config.js`, `metro.config.js`, `tsconfig.json`, `app.json`, `__mocks__`, `test-utils` are identical. Differences:
- 18 changed files and 9 new files, all listed in sections 2 to 4 (plus `index.js`, 1 changed). Total: **19 changed, 9 new** in `C:\TLB`.
- In `android/`, only the two differences that were approved earlier and are unrelated to this batch: `app/build.gradle` (`applicationId` `.c68`) and `res/values/strings.xml` (launcher label "TeaLeaf Field Scout TEST"). I did not touch `android/`, Gradle, `ios/` or `node_modules`.
- The original repository was not modified: `git status` still shows the same 111 entries, and nothing was staged, committed, reset, cleaned or stashed.

**The 31 staged photos are unchanged.** After this batch: 31 files, 12,955 KB (same as before), newest modification time 2026-11-22 11:03 (before this batch and before the E2E session), same names as the pre-batch baseline. A SHA-256 manifest of all 31 files was written to `C:\TLB\test-reports\logs\staging_manifest_after_batch1.txt` (read-only `cat` through `run-as`). No hash was recorded before this batch, so the manifest is a reference for future comparison, and the "unchanged" claim rests on matching names, count, total size and modification times. **No photo was deleted, moved, renamed, overwritten or modified.**

**Environment.** Metro still `running` on port 8081 (not stopped or reconfigured). Mobile data is on. The phone is connected over ADB and `adb reverse tcp:8081 tcp:8081` is still set (I ran no ADB command that changes configuration; the only ADB use was read-only `ls`, `cat`, `du`, `pidof`, `dumpsys`). The `.c68` app was not stopped, restarted, reinstalled or cleared (same process as before), and the original app was untouched (last updated 2026-11-21 11:14:37; `.c68` still 2026-11-22 12:10:22). No permission was reset, no dependency installed, `MAP_PREVIEW_ENABLED` untouched.

One thing to know: Metro watches `C:\TLB`, so saving files while the app was open may have hot-reloaded modules in the running app. `index.js` changes need a full reload, so the dry run has not executed on the device yet. I did not check what the running app showed.

## 8. Physical-device test instructions (not yet performed)

Do these on the Redmi 13C with `.c68`, with Metro running. Reload the JS first (force-stop and reopen `.c68`; this does not clear data).

**A. Dry run (BUG-03).** Run `adb logcat -s ReactNativeJS` (or `adb logcat | findstr staging-dry-run`) while the app starts. Expect one summary line `files=31 active=0 orphanCandidates=31 (12885 KB)…Nothing was deleted or changed.` and 31 `candidate` lines. Then confirm the folder is unchanged: 31 files, `du` 12955 KB, and the SHA-256 values match `logs\staging_manifest_after_batch1.txt`. If a photo is taken afterwards, the next app start should report 32 candidates only after you stop using that session (a session photo is "active" only while the session lives).

**B. Camera resolution (BUG-01).** Photos step → Take a photo. For each of the four combinations below, set the controls, take one photo, then read the saved size (read-only): `adb shell run-as com.tealeaf.fieldscout.c68 ls -l files/photos/staging` for the newest file, and read the width and height from the JPEG header (the method used in the E2E session, or the quality screen's "Smaller side"). Wait for the preview to restart after each toggle and watch for "Camera unavailable".
1. HD On + 4:3: expect 2448×3264.
2. **HD On + 16:9: expect 1440×2560 (portrait 16:9). No warning on the screen.**
3. HD Off + 4:3: expect 1440×1920.
4. HD Off + 16:9: expect 1088×1920.
Also check: the quality check passes on the HD 16:9 photo; zoom and flash still work after toggling HD and aspect; if combination 2 yields a different shape, the camera must show the new "saved as W × H, which is not 16:9" alert (screenshot it and report the size). Do **not** treat this as a pass if the size differs.

**C. Discard (BUG-04).** Take 2 or more photos. On the Capture tab press "Discard observation": the dialog appears, nothing is lost. Press Keep: the observation and photos remain (check "Continue observation" and the photo count; the staged file count does not drop). Repeat from the Review step. Then press Discard: only now are the observation and its photos removed (files drop), and repeated quick taps discard once. Android Back and tapping outside the dialog also keep the observation.

## 9. Remaining risks and notes

- BUG-01's 8 MP ceiling and the 16:9 result are device-specific and unverified on the phone; another phone may behave differently (the new warning covers the failure case).
- HD 16:9 on this phone will be 3.7 MP, not 8 MP, unless the separate quality-prioritisation experiment is approved.
- The dry run reports only. Until a deletion mechanism is approved, the 31 files (and any future orphans) stay. The Storage & network help text still says the app does not save photos (documentation mismatch noted in the E2E report).
- The dry run lists the staging folder at every JS (re)load; this is cheap, but a developer will see the log lines on each reload.
- The new Sinhala and Tamil strings are unreviewed by native speakers.
- Several existing source files in `C:\TLB` use Windows (CRLF) line endings while others use LF; I preserved each file's endings.

## 10. Separate findings, not implemented

1. **Sign-out during an unfinished observation**: sign-out does not end the in-memory session or its photos (code read). Recorded for a later design decision.
2. **Map Preview (Batch 5)**: untouched. `MAP_PREVIEW_ENABLED` is still `false`; M0/M1/M2 not implemented.
3. **Offline persistence / database**: not touched.

Stopped after implementation and reporting. Waiting for your review before any further work.
