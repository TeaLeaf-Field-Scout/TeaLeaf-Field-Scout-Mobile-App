# Batch 3 — Implementation Report

Date: 2026-11-22 · Target: `.c68` TEST app only · Working dir `C:\TLB` · Decisions A–E from the Batch 3 authorisation were followed.

## 1. Executive summary
Stage 0 (audit), Stage 1 (BUG-11 to BUG-15), Stage 2 (usability) and Stage 3 (backend readiness document) are done. Automated results: **169 suites, 5164 tests, all passing**; `tsc --noEmit` clean; ESLint clean on changed files; i18n parity en/si/ta: 0 missing, 0 placeholder mismatches, 0 empty. Device verification was completed on the Redmi 13C (see `BATCH_3_DEVICE_VERIFICATION_REPORT.md`). Staged photos: 31 files, SHA-256 match=31 mismatch=0 missing=0, no extra files (checked before, after the sign-out test, and at the end).

## 2. Stage 0 findings (before coding)
- Sessions were created in two places: `startObservationFromHome` (Home button, premature) and `beginObservation` (Capture Start, correct). Cleared by `discardCaptureSession` (Capture tab Discard, Review step) and `resetCaptureSession` (tests).
- Sign-out had ONE shared implementation, `LogoutDialog`, used by Home, Profile and Security (`authStore.signOut` only sets `signedIn=false`).
- Active-session indicator: `useCaptureState().kind === 'active'`; the Capture tab shows Continue/Discard when active, Start otherwise.
- `ScopeSelect` was registered and built but had no navigation entry.
- Task Details had **no checklist UI** (removed earlier); the only obsolete item was the "Status from Tasks service" placeholder.

## 3. Changes by bug
| Bug | Change |
|---|---|
| BUG-11 session before Start | `startObservationFromHome` now only navigates to the Capture tab. The session is created only by `beginObservation` (Start). The Capture screen therefore shows **Start** (not Continue/Discard) until the worker starts. Start is synchronous, so rapid taps create one session; an existing session is never replaced. |
| BUG-12 sign-out during observation | `LogoutDialog` (shared by Home, Profile, Security) detects an active session. Warning "Observation in progress… not saved as a draft… may be permanently lost" with **Continue Observation** and **Discard Observation & Sign Out**. Discard opens a second explicit confirmation ("Yes, discard and sign out"). Only that confirmation calls `signOut()` and then `discardCaptureSession()` (session cleared; same action as the existing Discard). Continue, scrim, Back and Cancel keep the session. A ref blocks repeated confirm taps. If `signOut` throws, the observation is kept and the error is shown. No draft is created. No active session: previous dialog and behaviour unchanged. |
| BUG-13 task placeholder | Removed "Status from Tasks service". My Tasks omits the assignment row when no status is supplied; Task Details shows "Status not available yet" (new key `tasks.statusNotAvailable`, en/si/ta). A status supplied by a source is still shown as supplied. |
| BUG-14 ScopeSelect | New **Select division** row in More (`more-scope`) opens the existing `ScopeSelect` route. The screen already says divisions are unavailable and shows the current scope only when the Home source supplies it. No division data invented, no selection or persistence. |
| BUG-15 checklist | No task checklist UI existed in Task Details; nothing to remove. A test now asserts none is shown. Observation validation and unrelated checklists (password rules) untouched. |

## 4. Stage 2
- Home → Capture: no premature session; the honest "Not saved" notice was already present.
- Tasks / Task Details: placeholder removed; sample banner kept; no Task → Capture action (Decision D).
- Profile: worker identity row now says "Not available. Your Worker ID is only shown here if you chose “Remember me” when signing in." (`profile.workerUnavailable`).
- History: existing wording ("isn't available yet… does not mean you have no observations") is already honest; unchanged.
- Navigation: ScopeSelect reachable; More menu otherwise unchanged.

## 5. Stage 3
`C:\TLB\test-reports\BATCH_3_BACKEND_READINESS.md` (auth, tasks, task-linked observation, persistence, history, sync, connectivity, decisions list). Proposed requirements only; nothing implemented.

## 6. Files changed (all in `C:\TLB`)
Source: `src/features/observations/screens/captureWizard.tsx`, `src/features/profile/components/LogoutDialog.tsx`, `src/features/profile/screens/ProfileScreen.tsx`, `src/features/tasks/components/TaskCard.tsx`, `src/features/tasks/screens/TaskDetailsScreen.tsx`, `src/features/tasks/types.ts` (comment), `src/features/more/screens/MoreScreen.tsx`, `src/i18n/locales/{en,si,ta}.json`.
Tests: new `__tests__/batch3Workflow.test.tsx` (15 tests); updated `homeScreen`, `homeStates`, `homeProfile`, `observationsCaptureFlow`, `tasks` tests and `src/features/observations/__tests__/capturePorts.test.ts` (allow-list gains `LogoutDialog.tsx`, with the reason in a comment).
Reports: this file, `BATCH_3_DEVICE_VERIFICATION_REPORT.md`, `BATCH_3_BACKEND_READINESS.md`; screenshots `screenshots/B3_*.png`.
No native, dependency, camera, photo, GPS, validation or capture-wizard-step code changed.

## 7. Architecture notes
- One shared sign-out implementation (no duplicate session logic); `LogoutDialog` now imports the capture session module (allow-listed in the production-safety test).
- Existing tests that asserted the old premature-session behaviour were changed to the approved behaviour (Home creates no session; Start button instead of Continue).

## 8. Tests
- Full suite: **Test Suites 169 passed / 169; Tests 5164 passed / 5164.**
- `npx tsc --noEmit`: no errors. ESLint on the changed files: no findings.
- Translation parity: si and ta missing 0, extra 0, placeholder mismatch 0, empty 0.
- New tests cover: Home creates no session; Start creates one session and repeated Start keeps the same id; existing session not replaced; sign-out with no session unchanged; active-session warning; Continue/scrim keep the session; discard needs a second confirmation; confirmed discard signs out once and clears; a failing sign-out keeps the session; Home/Profile/Security entry points; si/ta strings differ from English; More → ScopeSelect; ScopeSelect shows no selection control; task placeholder and checklist absent.

## 9. Translations needing native-speaker review
All new si/ta strings are drafts and need native review: `profile.logoutActiveTitle/Body`, `logoutContinue`, `logoutDiscard`, `logoutDiscardTitle/Body/Confirm`, `profile.workerUnavailable`, `tasks.statusNotAvailable`. The removed `tasks.statusFromTasksService` key was deleted from all three files.

## 10. Not done / deferred / limits
- Task → Capture, persistence, sync, identity, real connectivity, multi-worker proof (backend dependent; see readiness doc).
- Home Drafts tile vs Drafts list mismatch, `profile.logoutBody` and Storage Help wording: unchanged (earlier decisions).
- The Capture screen's Start button sits below the "Not saved" notice and needs a scroll on the Redmi 13C (observed; not changed, layout decision).
- Sample data is still shown on Home/Tasks/Profile.
- Process note: Fast Refresh raised a hook-order error in the mounted LogoutDialog after the hook-adding edit; the app was restarted (see device report). That is a dev-only hot-reload artifact.

## 11. Regression risks
Camera, photo size/aspect, Remove Photo, Discard dialog (Capture tab and Review), staging integrity, GPS, validation, wizard steps, language parity, Drafts, Sync Center and the Map Preview gate are covered by unchanged, passing suites; no source in those areas was edited. Residual risk: the Capture screen now shows Start (not Continue) right after Home → New observation, which is the intended change.

## 12. Data integrity
SHA-256 against `staging_manifest_after_batch1.txt`: 31 files, match=31, mismatch=0, missing=0, no extras (three checks). No staged file was touched.

## 13. Git / protected state
No Git command was run in this batch. `C:\TLB` is not a Git repository. The Foundation repo under `C:\TeaLeaf-Workspace` was not modified; nothing was committed, staged, stashed, reset or cleaned. The original app, `.trial`, `.stage3` and protected worktrees were not touched.

## 14. Metro / data / ADB
- Metro: the existing server was not stopped or reconfigured (`packager-status:running` throughout).
- Mobile data/hotspot: not changed.
- **ADB: one change, with your approval.** After an app restart the `adb reverse` mapping was gone (`adb reverse --list` was empty) and `.c68` could not load its bundle. You approved re-adding exactly `adb reverse tcp:8081 tcp:8081`; that was the only ADB change. The `.c68` app was force-stopped and reopened twice (no observation was active either time).
- The phone rotated to landscape (auto-rotate on, phone tilted); I changed no setting and you held it upright.

## 15. No real observations
No observation was saved, submitted or uploaded and no photo was captured. In-memory capture sessions were started on the device only to test the lifecycle and were discarded by the confirmed sign-out. Sign-in used the DEV demo adapter with dummy values, which accepts any input.
