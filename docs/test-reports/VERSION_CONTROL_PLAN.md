# Version-control plan: bring Batches 1-5 under Git (PLAN ONLY, nothing applied)

Date: 2026-11-22. Real repo: `C:\TeaLeaf-Workspace\_TeaLeaf-Frontend-Foundation\TeaLeafFieldScoutFoundation` (branch `phase3/features-and-services`, HEAD `975e674`). Copy: `C:\TLB` (not a Git repo).

Exclusions applied to the comparison: node_modules, .git, build outputs, .gradle, Pods, test-reports, logs, .env*, keystores, keys, local.properties.

## Counts
- Files compared: C:\TLB 558, real 544. Identical 480. Differ in content 61. Only in C:\TLB 17. Only in real 3 (one is the local `.claude/settings.local.json`, excluded).
- In every one of the 61 differing files the C:\TLB copy is NEWER than the real copy (no real file is newer).
- The real repo already has **350 uncommitted entries** (31 modified tracked, 319 untracked): the earlier phase-3 work (camera, home, drafts, tasks, auth, map, location, scripts, mocks) was never committed. 300 of those are byte-identical in C:\TLB; 61 differ (the Batch 1-5 changes on top).

## (a) Files that differ (61): real-repo Git state

### tracked and unmodified in real (13)
- __tests__/authLogin.test.tsx
- __tests__/authNavigation.test.tsx
- __tests__/authPhase41.test.tsx
- __tests__/authRefinements.test.tsx
- android/app/build.gradle
- jest.setup.js
- package-lock.json
- package.json
- src/app/App.tsx
- src/components/common/Icon.tsx
- src/features/auth/screens/LoginScreen.tsx
- src/i18n/index.ts
- src/store/appStore.ts
### tracked and already modified in real (8)
- android/app/src/main/res/values/strings.xml
- index.js
- src/features/capture/screens/CaptureScreen.tsx
- src/features/home/screens/HomeScreen.tsx
- src/features/more/screens/MoreScreen.tsx
- src/i18n/locales/en.json
- src/i18n/locales/si.json
- src/i18n/locales/ta.json
### untracked in real (40)
- __tests__/cameraRetakeCleanup.test.tsx
- __tests__/drafts.test.tsx
- __tests__/homeData.test.tsx
- __tests__/homeLanguage.test.tsx
- __tests__/homeProfile.test.tsx
- __tests__/homeScreen.test.tsx
- __tests__/homeStates.test.tsx
- __tests__/observationsCaptureFlow.test.tsx
- __tests__/tasks.test.tsx
- src/features/drafts/screens/DraftDetailsScreen.tsx
- src/features/drafts/screens/DraftsScreen.tsx
- src/features/home/mock/sampleHome.ts
- src/features/home/types.ts
- src/features/observations/__tests__/cameraScreen.test.tsx
- src/features/observations/__tests__/capturePorts.test.ts
- src/features/observations/__tests__/captureWizard.test.tsx
- src/features/observations/__tests__/locationPreviewMap.test.tsx
- src/features/observations/__tests__/locationStep.test.tsx
- src/features/observations/__tests__/observations.test.ts
- src/features/observations/camera/CameraRoute.tsx
- src/features/observations/camera/CameraScreen.tsx
- src/features/observations/camera/useCameraCapture.ts
- src/features/observations/mock/sampleObservations.ts
- src/features/observations/screens/CaptureStepScreens.tsx
- src/features/observations/screens/LocationStep.tsx
- src/features/observations/screens/captureWizard.tsx
- src/features/profile/components/LogoutDialog.tsx
- src/features/profile/profileInfo.ts
- src/features/profile/screens/ProfileScreen.tsx
- src/features/settings/screens/SecurityScreen.tsx
- src/features/sync/screens/SyncCenterScreen.tsx
- src/features/tasks/components/TaskCard.tsx
- src/features/tasks/screens/TaskDetailsScreen.tsx
- src/features/tasks/types.ts
- src/services/camera/VisionCameraSurface.tsx
- src/services/camera/__tests__/visionCameraSurface.test.tsx
- src/services/camera/cameraAdapterTypes.ts
- src/services/camera/cameraMapping.ts
- src/services/camera/photoStaging.ts
- src/services/map/MapPreview.tsx

## (c) Only in C:\TLB (17, all new files from Batches 1-5)

- __tests__/batch3Workflow.test.tsx
- __tests__/batch4Preferences.test.tsx
- __tests__/batch5LocationIcons.test.tsx
- __tests__/discardConfirmation.test.tsx
- __tests__/languagePersistence.test.tsx
- __tests__/unsentCount.test.tsx
- src/features/observations/__tests__/cameraAspectMismatch.test.tsx
- src/features/observations/__tests__/startupStagingScan.test.ts
- src/features/observations/camera/startupStagingScan.ts
- src/features/observations/screens/DiscardObservationDialog.tsx
- src/features/profile/unsentText.ts
- src/services/camera/__tests__/hdTarget.test.ts
- src/services/camera/__tests__/orphanStagingScan.test.ts
- src/services/camera/loadStagingList.ts
- src/services/camera/orphanStagingScan.ts
- src/services/preferences/languagePreference.ts
- src/services/preferences/useLanguageHydration.ts

## Only in the real repo (3)
- `src/features/drafts/draftsSource.ts`, `src/features/drafts/useDrafts.ts`: untracked; **deliberately deleted in the approved Batch 2** (documented in BATCH_2_IMPLEMENTATION_REPORT; no other consumers; a test asserts they are gone). Plan: back them up, never commit them.
- `.claude/settings.local.json`: local tool settings; never committed.

## (b) The 26 uncommitted manifest lines (real `AndroidManifest.xml`; NOT discarded)
These are earlier-feature permission declarations, all additive: `xmlns:tools` on the root tag; `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` (Location step, foreground only); `CAMERA` and `uses-feature camera required=false` (Photos step); `tools:node="remove"` for `WRITE_EXTERNAL_STORAGE`, `READ_EXTERNAL_STORAGE` (private storage only), `USE_BIOMETRIC` and `USE_FINGERPRINT` (not in approved scope). C:\TLB already contains exactly this manifest (+ `fontScale`, committed as 975e674). They go into the baseline commit, unchanged.

## C:\TLB-only build settings that must NOT be committed
- `android/app/build.gradle`: `applicationId com.tealeaf.fieldscout.c68` (test-app id). Real keeps `com.tealeaf.fieldscout`.
- `android/app/src/main/res/values/strings.xml`: `app_name` = `TeaLeaf Field Scout TEST` (real: `TFS`).
The sync script will overlay these two for builds only (see below).

## Other review points
- `package.json` / `package-lock.json`: + `@react-native-async-storage/async-storage` 2.2.0 (+ `merge-options`, `is-plain-obj`). Approved in Batch 4.
- Untracked candidates to EXCLUDE from commits unless you say otherwise: `.vscode/settings.json` (IDE setting), `delete_dialog_204-6452.png` (52 KB Figma export in repo root), `rn-config-check.json` (21 KB diagnostic dump), `.claude/`.
- `src/features/observations/nearby/fixtures/cell-key-vectors.json` matched my 'key' filter but is a synthetic, documented test fixture: safe.
- No file over 1 MB, no .env, no keystore, no key file found among uncommitted files. `.gitignore` already ignores build/, node_modules, local.properties, *.keystore (not debug.keystore).
- Another branch (`feature/member02-m1-launch-entry-ui`) is checked out in a different worktree: not touched.

## Commit plan (new branch from `phase3/features-and-services`, name proposed: `phase3/consolidate-batches-1-5`)
Why not one commit per batch: Batches 1-5 edited the same files repeatedly (the three locale files, `LocationStep.tsx`, `CaptureStepScreens.tsx`, `captureWizard.tsx`, `Icon.tsx`, `LoginScreen.tsx`, the home/profile/tasks screens and many tests) and no per-batch snapshots exist, so separating them would mean inventing intermediate file states I cannot verify. The final state is exactly what was tested. The messages will list each batch.

1. **Baseline commit(s)**: the real repo's uncommitted earlier-phase work exactly as it is in its working tree today (350 entries), split into 3-5 commits by area so it is reviewable: (i) Android permissions + launcher icon/strings/Info.plist; (ii) services (location, camera, map, gazetteer, storage) and scripts; (iii) features (observations, capture, home, drafts, tasks, profile, settings, sync, map, more) and navigation/i18n; (iv) tests, mocks and test-utils. Excludes `.vscode`, the stray png, `rn-config-check.json`, `.claude`. Uses the real repo's files as they stand (the older versions of the 61).
2. **Batches 1-5 commit**: overlay the 61 changed files and 17 new files from C:\TLB onto the baseline, delete the 2 drafts files (backed up first), keep real's `applicationId` and `app_name`, include `package.json` + lock. Message: sections per batch (1 camera/photo/staging, 2 sample data + Drafts + Sync Center, 3 session lifecycle + sign-out + tasks/scope, 4 Worker ID/language persistence/copy/Capture start, 5 Location icons).
3. The two native commits already made (`eb2a13f`, `975e674`) stay in history below the new branch; the new branch is created from HEAD, so they are included.
Caveat: commit 1 will make the baseline the older (real) versions of 61 files, then commit 2 updates them; history therefore shows a plausible 'before/after' for the batch work.

## Safety steps before and after
Backup first (`_backups` copy of the real working tree files that will be overwritten or deleted, plus a manifest with SHA-256). Then: create the branch, apply, run `tsc`, ESLint and the full Jest suite in the real repo (needs `npm ci`-equivalent: the real repo has `node_modules`; I will NOT install anything without telling you; if Jest in the real repo needs the async-storage package it must already be present or I report it), compare the final real tree with C:\TLB (should be identical except the two build-only files), commit. No push.

## Source of truth and sync (to be delivered at the end)
After this: the **real Git repo is the source of truth**; C:\TLB becomes a build mirror. Proposed script `scripts/sync-to-tlb.ps1` (kept in the repo): robocopy repo -> C:\TLB (mirror, excluding .git, node_modules, build outputs, test-reports, local.properties), then re-apply the two build-only overrides (`applicationId` .c68 and `app_name` TEST) from small patch files, and a guard that refuses to run if C:\TLB has files newer than the repo. Edits are made only in the repo; the mirror is overwritten.
