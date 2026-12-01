# Batch 1 Bug Investigation: BUG-01, BUG-04, BUG-03

Date: 2026-11-22. Track: the `.c68` test app in `C:\TLB`. **Investigation only: no code was changed and no device data was changed** (see section 6).

Evidence labels: **CONFIRMED** = reproduced on the device and/or reproduced by calculation from the library source that ships in `node_modules`; **SUSPECTED** = strongly supported but one link was not directly observed.

---

## 1. BUG-01: HD On + 16:9 produces a 4:3 image

### 1.1 Root cause

**CONFIRMED mechanism, with one SUSPECTED link (the origin of the size cap).**

How the app asks for a size: `photoTargetResolutionFor(aspect, base, hd)` in `cameraMapping.ts` builds a *target size*. `VisionCameraSurface.tsx` passes it to `usePhotoOutput({ targetResolution })`. The library treats it only as a **target**.

How the library picks the real size (`react-native-vision-camera` 5.2.4, Android, read from `HybridPhotoOutput.kt` and `Sizes+sortedByClosestTo.kt`):

1. CameraX gives the library the list of sizes it is willing to use. The library sorts that list by a **penalty** and takes the first:
   `penalty = aspectPenalty + |ln(candidatePixels / targetPixels)|`
   where `aspectPenalty` is 0 when the ratio is within 2%, otherwise `3 × relative ratio difference` (about **0.75** for 4:3 against 16:9).
2. The library's own docs say aspect ratio is "prioritised over pixel count", but a 0.75 penalty is only a bias. A big enough pixel gap beats it.
3. The photo output is created with the library default `qualityPrioritization: 'balanced'`, which maps to CameraX `PREFER_CAPTURE_RATE_OVER_HIGHER_RESOLUTION` (`HybridPhotoOutput.kt`, `createUseCase`).

What the device offers (read-only `dumpsys media.camera`; the app opens **camera ID 0**, confirmed in logcat). Relevant JPEG sizes of camera 0:

| Ratio | Sizes (largest first) |
|---|---|
| 4:3 | 4080×3072, 4032×3024, 3264×2448, 2560×1920, 1920×1440, … |
| 16:9 | **4080×2288 (9.3 MP)**, 2560×1440 (3.7 MP), 1920×1088, 1920×1080, 1280×720, … |

Measured output of the four combinations against the model (target → predicted best size → measured):

| Setting | Target | Best by penalty (sizes up to 3264×2448) | Measured file | Match |
|---|---|---|---|---|
| HD Off, 4:3 | 2048×1536 | 1920×1440 (0.129) | 1440×1920 | yes |
| HD Off, 16:9 | 2048×1152 | 1920×1088 (0.122) | 1088×1920 | yes |
| HD On, 4:3 | 4000×3000 | 3264×2448 (0.407) | 2448×3264 | yes |
| HD On, 16:9 | 4000×2250 | **3264×2448 (0.869)** beats 2560×1440 (0.893) | 2448×3264 | yes |

Two facts explain the failure:

- **The library never considers anything above 3264×2448 on this device.** Without that cap, HD On 4:3 would have returned 4032×3024 (penalty 0.016), and HD On 16:9 would have returned 4080×2288 (penalty 0.037). Neither happened. The cap is consistent with the `PREFER_CAPTURE_RATE_OVER_HIGHER_RESOLUTION` mode (**SUSPECTED**: CameraX itself ships as a binary, so I could not read the exact exclusion rule).
- **Our HD 16:9 target (9.0 MP) is far above the largest 16:9 size left (2560×1440, 3.7 MP).** The 4:3 8 MP size is "closer" in pixels, and the 0.75 aspect penalty is not enough to stop it. It wins by only 0.024.

So the camera does not "ignore 16:9". Our HD target asks for a 16:9 size the library has already ruled out, and the nearest remaining candidate by the library's scoring is a 4:3 size. The app also never checks the size of the photo it receives.

### 1.2 Exact affected files

| File | Role |
|---|---|
| `src/services/camera/cameraMapping.ts` | `photoTargetResolutionFor`, `HD_LONG_EDGE` (4000): the HD target that is too large for 16:9 |
| `src/services/camera/VisionCameraSurface.tsx` | calls `usePhotoOutput`; has the device (`useCameraDevice('back')`) but does not use its supported sizes |
| `src/services/camera/cameraAdapterTypes.ts` | `PHOTO_OUTPUT_DEFAULTS`, `CameraSurfaceProps` (would carry any new constant) |
| `src/features/observations/camera/cameraSettings.ts` | `hd` / `aspect` settings: **no change needed** |
| `src/features/observations/camera/CameraPreview.tsx` | passes `hd` and `aspect`: **no change needed** |
| `__mocks__/react-native-vision-camera.js` | test device mock would need `getSupportedResolutions` |

Not a cause: the setting plumbing is correct (the control said 16:9 and `aspect='16:9'` reached the surface; HD Off + 16:9 produced a correct 9:16 file).

### 1.3 Proposed minimal changes (options)

Rules kept: HD is not reduced and the selected ratio is not silently changed.

**Option A (recommended): choose the HD target from the device's real supported sizes.**
- The device already exposes them: `device.getSupportedResolutions('photo')` (implemented on Android in `HybridCameraDevice.kt`).
- Add a small pure function in `cameraMapping.ts`: among supported sizes whose ratio matches the selected aspect (±2%, the library's tolerance) and whose pixel count is at most `HD_MAX_PIXELS` (8,000,000; provisional, taken from the observed 8 MP limit), pick the largest. Use that exact size as the HD target. Fall back to today's computed target if the list is empty.
- `VisionCameraSurface.tsx`: compute that target only when `hd` is true.
- Predicted result on this phone (**to be verified on the device**): HD On 4:3 stays 3264×2448 (unchanged); HD On 16:9 becomes **2560×1440 (1440×2560 portrait)**. An exact supported size scores penalty 0, so it wins over any 4:3 size. HD Off is untouched.
- Honest limit: this phone's 16:9 HD ceiling under the library's capture-rate mode is 3.7 MP, not 8 MP. That is not a reduction of HD relative to a correct 16:9 (it is +76% pixels over HD Off 16:9), but it is lower than the 8 MP the wrong-shape photo had.

**Option B (device experiment, not recommended as the first step): ask for quality prioritisation when HD is on** (`qualityPrioritization: 'quality'`). This should lift the cap (`PREFER_HIGHER_RESOLUTION_OVER_CAPTURE_RATE`) so 4080×2288 (9.3 MP) and 4032×3024 (12 MP) become candidates. Costs: slower capture (`MAXIMIZE_QUALITY`), larger files, and the quality check decodes each photo at full size once (a 9 to 12 MP JPEG is a large bitmap on a 6 GB phone). Needs a device experiment before any decision. It would also change HD 4:3 output.

**Option C (safety net, recommended together with A): never save a mismatch silently.** After capture the file width and height are already known (`photoMetadata`). If the ratio differs from the selected aspect by more than 2%, show a short non-blocking notice ("Saved as 4:3 because this phone cannot shoot HD at 16:9"). Needs 1 notice component use and 3 locale strings. This is the "honest state" required when a device cannot honour a setting.

Not proposed: cropping the 4:3 image to 16:9 (alters the image), lowering HD, or removing the aspect control.

### 1.4 Risks and regression areas

- Rebinding: a changed target creates a new photo output and rebinds the camera. The earlier "Camera unavailable" regression on aspect change is guarded in `VisionCameraSurface.tsx` (the `outputToken` logic). Toggling HD must be re-tested for it.
- The device list may be empty on first render; keep the fallback so the first output is valid.
- Other phones can have a different cap or different sizes; Option A never asks for a size the camera does not list, so it is never worse than the library's nearest match, but the 8 MP ceiling is only validated on the Redmi 13C.
- Photo-quality check: file sizes and decode cost change only if the ceiling changes. Option A keeps ≤ 8 MP.
- Existing tests that assert exact targets: `cameraAspectRatio.test.tsx` (the HD 4000×3000 / 4000×2250 expectations), `visionCameraSurface.test.tsx`.

### 1.5 Recommended tests

Unit: new function with (no list, list without the ratio, ceiling respected, ±2% tolerance, landscape and portrait base, this phone's real size list as a fixture). Surface test: HD+16:9 passes the expected exact target from a mocked device list; HD Off unchanged; no `hd` prop reaches `<Camera>`. Mismatch-notice unit and screen test (Option C). Device (Redmi 13C, `.c68`): the four-combination matrix, a quality check on one HD 16:9 photo, repeated HD and aspect toggles with no "Camera unavailable", zoom still applies.

### 1.6 Native or device-specific change?

**No native, Gradle or dependency change.** JS only. The behaviour is **device-specific** (the cap and size list come from the phone's camera HAL and CameraX), so it needs a device validation pass.

---

## 2. BUG-04: Discard observation has no confirmation

### 2.1 Root cause (CONFIRMED by code and by the device test)

Both discard buttons call `discardCaptureSession()` directly on press; nothing asks first.

### 2.2 All discard entry points

| # | Where | File and lines | Behaviour today |
|---|---|---|---|
| 1 | Capture tab, when a session exists | `src/features/capture/screens/CaptureScreen.tsx`, `testID="capture-discard"`, `onPress` ~L72-79 | discards immediately, stays on the tab |
| 2 | Review step footer | `src/features/observations/screens/CaptureStepScreens.tsx`, `extraFooter`, `testID="capture-discard"`, ~L312-320 | discards, then `popTo('MainTabs', { screen: 'Capture' })` |

No other UI discard exists. Related session endings found while checking:

- Photo cleanup after a discard is already done by `createSessionPhotoCleanupWatcher` (`photoCleanup.ts`); the dialog must not duplicate it.
- **Sign-out does not end the session** (code read, not device-tested): `authStore.signOut` only sets `signedIn: false`, and `LogoutDialog` states it does "nothing else". An in-progress observation and its photos would still be there after the next sign-in. This is a privacy/ownership question for a separate decision, not part of the dialog work.
- Closing or killing the app ends the session without cleanup (BUG-03).

### 2.3 Proposed minimal changes

1. One feature-local dialog, `DiscardObservationDialog` (new file next to `RemovePhotoDialog.tsx`), copying that dialog's pattern (centred card on a scrim, stacked full-width buttons, Android Back and scrim cancel, once-only confirm guard). Buttons: "Discard observation" (destructive) and "Keep observation".
2. Both entry points only open the dialog. On confirm they run exactly what they run today (`discardCaptureSession()`, plus the existing `popTo` on Review). On cancel nothing changes: the session, photos and form values are untouched, because the dialog only toggles local `visible` state.
3. Body text includes what is lost, using the existing photo count from the session ("This removes N photos and everything you entered. This can't be undone."), with singular/plural handling.
4. i18n: about 5 new keys in `en.json`, `si.json`, `ta.json` (title, body, body with photos, confirm, keep).
5. **Figma Reference Missing** for a "Discard observation" dialog. The Figma file has Logout, Photo Remove and Drafts Delete confirmations (frames 353:12463, 353:16417 to 353:16565, 353:20262) but none for discarding an observation. The plan reuses those approved dialog patterns and invents no new design. Please approve that reuse.

### 2.4 Risks and regression areas

- Existing tests press `capture-discard` once and expect the discard to happen: `__tests__/observationsCaptureFlow.test.tsx`, `__tests__/cameraRetakeCleanup.test.tsx`, `src/features/observations/__tests__/captureWizard.test.tsx` (and any test that calls `discardCaptureSession` through the UI). They must press the dialog's confirm button too.
- The testID `capture-discard` stays on the entry buttons; the dialog needs its own ids.
- A modal on top of the wizard: check Android Back, a rotation or app-background while open (the dialog must not discard on its own), and that the Review `popTo` still happens after confirm only.
- Double-tap on confirm must discard once (guard copied from `RemovePhotoDialog`).

### 2.5 Recommended tests

Unit and screen: pressing either button opens the dialog and does not discard; cancel, scrim and Back keep the session, photos and files; confirm discards once and triggers the existing cleanup; Review navigates only after confirm; plural text; si/ta key parity (the existing parity test covers it). Device: discard with 4 photos, cancel keeps them, confirm removes them and their files, both entry points.

### 2.6 Native or device-specific change?

**No.** JS and locale files only. Device verification recommended for the modal and Back behaviour.

---

## 3. BUG-03: 31 orphaned photos in `.c68` storage

### 3.1 Where photos are staged and how they are tracked

- Folder: `<DocumentDirectoryPath>/photos/staging/`, on the phone `/data/user/0/com.tealeaf.fieldscout.c68/files/photos/staging/` (read with `run-as ... ls`, read-only).
- File name: `ph_<Date.now() in base36>_<8 random chars>.jpg` (`capturePipeline.ts`, `defaultNewId`). The time in the name is the capture time.
- Association with an observation: **in memory only.** The active session keeps `session.photos.items[{ id, uri, … }]`, and `photoMetadataStore` keeps a metadata record per photo, also in memory. There is no manifest or index on disk.

### 3.2 Why earlier session files survive a restart (CONFIRMED)

The source says so itself. `photoCleanup.ts`: "It does **not sweep the staging folder at start-up** (deferred to C8)" and "The same is true of every staged file from an earlier run of the app (the session and the metadata live in memory only)". `photoStaging.ts` repeats that orphan handling is a later policy (roadmap C8).

Evidence from the device: the 31 files are dated, from their name timestamps, **2026-11-21 02:54 to 2026-11-22 11:03** (26 on Nov 21, 5 on Nov 22), all before the E2E session began at about 12:18. The folder totals 12,955 KB. None of the photos taken during the E2E session survived (they were all removed by Remove, Retake or Discard).

### 3.3 When cleanup runs today

| Situation | Cleans the staged file? |
|---|---|
| Remove photo | yes |
| Retake (replacement) | yes, the old file is deleted |
| Discard / session reset | yes (`createSessionPhotoCleanupWatcher`) |
| Capture fails after staging | yes, the pipeline rolls back its own staging |
| Capture interrupted (empty cache temp `VisionCamera_*.jpg`) | yes, `sweepEmptyCaptureTemps` (cache folder only; never the staging folder) |
| App restart, kill, crash, force-stop | **no** |
| Sign-out | **no** (the session stays, see BUG-04 note) |
| A delete that the file system refuses | best effort, no retry |

### 3.4 How to tell orphans from active photos

- **Cold start:** the session lives in memory, so right after a cold start no session exists. Every file in `photos/staging/` is then an orphan by construction.
- **While a session is active:** a file is active if its `file://` uri appears in `session.photos.items`; everything else matching the staged-name pattern is an orphan.
- **Race guard:** a capture in progress writes its file before the session knows about it. The existing `captureActivity()` (in-flight flag plus a "started" epoch), already used by `sweepEmptyCaptureTemps`, answers "is a capture running or did one start since I listed the folder?".
- **Extra guard:** the capture time in the file name gives an age; never touch files younger than a short grace period.
- Names are validated with the existing `STAGED_NAME` pattern, and deletion goes through `discardStagedPhoto`, which refuses any path outside `photos/staging/`.

### 3.5 Proposed minimal changes

1. `loadCameraFs.ts` / `CameraFs`: add `listDir(path)` (the same `RNFS.readDir` that `loadCaptureTempFs.ts` already uses). No new dependency.
2. New function `sweepOrphanStagedPhotos({ fs, activeUris, activity, now, minAgeMs, dryRun })`, modelled on `sweepEmptyCaptureTemps`: refuse if a capture is in flight; list the staging folder; candidates are only valid staged names, not in `activeUris`, older than `minAgeMs`; re-check activity before every delete; delete via `discardStagedPhoto`; never throw; return counts (found, deleted, failed). `dryRun` returns the candidates and deletes nothing.
3. Trigger: once at app start (cold start, session idle). Optionally again when the app returns to the foreground **only while no session is active**. Not inside a session.
4. Policy decision (needs your approval, see below): delete at start-up immediately, or keep orphans for N days.
5. Copy: the "Storage & network help" text says the app does not save photos; once the policy is decided, align it (3 languages).

### 3.6 Risks and regression areas

- **Deletes user data automatically.** The first run would remove the existing 31 test files. Nothing may run that sweep until it is approved; this investigation deleted nothing.
- Deleting an active or in-flight photo: covered by the activity guard, the active-uri exclusion and the age guard.
- Sessions do not persist today, so no session can be restored across a restart. This stops being true once drafts exist (C8); the sweep must then also keep files referenced by saved drafts. The design should leave room for that (an `activeUris` input that a future draft store can extend).
- Start-up cost: a directory listing of a small folder; negligible.
- Existing tests to keep green: `photoCleanup`, `photoStaging`, `captureTempCleanup`, `sessionPhotoCleanup` and the capture-lifecycle suites.

### 3.7 Recommended tests

Unit with a fake file system: idle session deletes only valid staged names; active uris kept; a capture in flight makes it a no-op; the epoch changing mid-sweep stops it; names outside the pattern and sub-folders untouched; younger-than-grace files kept; `dryRun` deletes nothing; file system unavailable or a delete failing does not throw and the rest continue. Integration: the start-up trigger runs once and does not run during a session. Device (only after approval): run `dryRun` first and compare the count to the 31 known files, then the real sweep, then confirm a new capture, retake, remove and discard still work.

### 3.8 Native or device-specific change?

**No native, Gradle or dependency change** (`@dr.pogodin/react-native-fs` is already installed). Device validation is still needed for the Android file system behaviour.

### 3.9 Decisions needed from you for BUG-03

1. Orphan policy: delete at cold start immediately (matches the existing decision "immediate best-effort deletion", D6), or keep for a retention period.
2. Approval to let the first sweep remove the existing 31 test files (or to have me list and back them up first).
3. Whether to also end the capture session on sign-out (BUG-04 note).

---

## 4. Suggested implementation order inside Batch 1

1. BUG-04 (small, self-contained, JS and strings only).
2. BUG-01 Option A plus Option C, then one device pass.
3. BUG-03 after you decide the policy; `dryRun` first.

Each as a separate, reviewable change with its own tests, then the full Jest suite, TypeScript and ESLint, and one device check per bug.

---

## 5. Roadmap reference: Batch 5 (Map Preview), dependency/reference only

Map Preview is a **separate item**. It is **not** part of Batch 1 and nothing about it is implemented or enabled.

| Batch | Item | Status |
|---|---|---|
| 1 | BUG-01, BUG-04, BUG-03 | this document, awaiting approval |
| 5 | **Map Preview**: Map tab and Observation Capture → Location step; includes BUG-10 (contradictory Map tab messages) | roadmap dependency/reference only; separate plan in `C:\TLB\test-reports\MAP_PREVIEW_INVESTIGATION_PLAN.md`, awaiting approval |

Constraints that stay in force for Batch 5: `MAP_PREVIEW_ENABLED = false`; no external map requests; the legal, privacy and map-host (VER-2) reviews are not bypassed; no new dependency; the provider is not implemented or enabled. Dependencies between batches: none of Batch 1 touches the map files. Batch 5 should wait for Batch 1 only for scheduling, not for code reasons. The other batches (2, 3, 4) are not defined in this document.

---

## 6. Confirmation: no code or device-data changes

Checked at the end of the investigation:

- **Source:** `C:\TLB\src` is identical to the main repository `src` (0 differences, same as after the earlier synchronisation). No file under `C:\TLB\src`, `C:\TLB\android\app\src`, `package.json`, `index.js` or `node_modules/react-native-vision-camera` has a modification time after the start of this investigation window (0 files).
- **No git operations** were run except read-only `git status`; the repository still shows the same 111 changed/untracked entries as before. Nothing was staged, committed, reset, cleaned or stashed.
- **Device:** read-only commands only (`dumpsys`, `ls`, `du`, `pidof`, `logcat -d`). The staging folder still holds the same **31 files, 12,955 KB**; nothing was deleted, copied off the phone or modified. No app data was cleared, no permission changed, no package installed or force-stopped. The original app `com.tealeaf.fieldscout` is untouched (last updated 2026-11-21 11:14:37); `.c68` still shows its 2026-11-22 12:10:22 install.
- **Metro** was not stopped or restarted (status `running` on port 8081). Mobile data is on.
- The only files created are the two documents in `C:\TLB\test-reports\` (this one and `MAP_PREVIEW_INVESTIGATION_PLAN.md`). Temporary helper files were written only to the session scratchpad outside the project.

Not verified in this investigation: the exact CameraX rule that produces the 3264×2448 cap (binary, not in the source tree), behaviour of Options A and B on the device (predictions only), and sign-out behaviour on the device (code read only).

**Waiting for your approval before any implementation.**
