# Batch 4 — Implementation Report (preferences and UI quality)

Date: 2026-11-22 · Working dir `C:\TLB` · Automated verification only. **No device testing was performed. Batch 4 is not accepted until device verification is done and reviewed.**

## 1. Summary
| Bug | Status |
|---|---|
| BUG-16 Worker ID shown as identity | Done |
| BUG-17 Persist language | **NOT implemented: no suitable existing storage (see §3). Stopped and reporting, as instructed.** |
| BUG-18 "Review & save" title | Done |
| BUG-19 Saved work / saved sign-in copy | Done (two strings; others listed in §9) |
| BUG-20 Capture start layout | Done |
| BUG-21 Landscape login | Deferred, not touched (no manifest or native change) |

## 2. Changes
**BUG-16.** `LoginScreen.tsx`: the Worker ID is no longer saved on every keystroke or when the checkbox is ticked. It is kept (in memory, only with Remember Me on, trimmed) only after a successful online sign-in; a failed sign-in, or Remember Me off, keeps nothing; offline unlock keeps nothing. `ProfileScreen.tsx`: the row "Signed in as" is now "Worker ID you entered (not verified)" (`profile.workerIdEntered`); with no remembered ID it keeps the existing "Not available…" text. The checkbox helper ("Keep my Worker ID while using the app") was already accurate and is unchanged. Passwords are never stored (unchanged; asserted by tests). No persistent Worker ID storage was added.
Side effect: the Forgot Worker ID screen is pre-filled only with an ID kept after a successful sign-in, not with text merely typed.

**BUG-18.** `routes.captureReview` = "Review Observation" (en); si "නිරීක්ෂණය සමාලෝචනය"; ta "அவதானிப்பு மதிப்பாய்வு". Review functionality unchanged.

**BUG-19.** `auth.splash.errorBody` now "Something went wrong while starting. Try again." `auth.login.offlineBody` now "Offline unlock isn’t available in this version, so signing in needs a connection. Password reset also needs a connection." Sinhala/Tamil updated.

**BUG-20.** `CaptureScreen.tsx`: order is now stepper, purpose, detail, "Not saved" notice, **Start (or Continue/Discard)**, then the six-step card. The warning is still read before the action, and no content was removed. Session creation is unchanged (only the Start press creates it). Wizard, camera, GPS, photos and validation untouched.

All si/ta strings are provisional drafts and **need native-speaker review**: `routes.captureReview`, `auth.splash.errorBody`, `auth.login.offlineBody`, `profile.workerIdEntered`. No translation keys were deleted. No user-visible hardcoded strings were added.

## 3. BUG-17: storage finding (requirement, not implemented)
Installed storage-capable packages: `@op-engineering/op-sqlite` (encrypted database; the intermittent native SIGABRT is unresolved and the project rules forbid new use before it is accepted) and `react-native-keychain` (the project's database-key store with strict rules: no fallback, distinct failure states, never logged). There is **no general key-value store** (no AsyncStorage or MMKV). Putting a non-secret preference into the Keychain would mix it with the key-store layer and blur "no authentication data", so I judged it unsuitable and did not build it.
Options for your decision: (a) approve one small preference dependency (for example AsyncStorage or MMKV; needs a native rebuild and device test); (b) approve using the existing Keychain adapter with a separate service name; (c) wait for the encrypted database. After a decision, the work is: load the preference before the first screen renders (splash already exists), fall back to English if missing or invalid, save on change, never block on storage failure, and tests for first launch, restore, switching, offline and "no secrets stored".
What is verified today (tests): first launch defaults to English; switching updates the UI; it needs no network or backend; the app store holds only `language` and `setLanguage` (no password or auth data). Restore-after-restart is not testable because nothing persists.

## 4. Files modified (all in `C:\TLB`)
`src/features/auth/screens/LoginScreen.tsx`, `src/features/profile/screens/ProfileScreen.tsx`, `src/features/capture/screens/CaptureScreen.tsx`, `src/i18n/locales/en.json`, `si.json`, `ta.json`.
Tests changed: `__tests__/authLogin.test.tsx`, `authRefinements.test.tsx`, `authPhase41.test.tsx`, `authNavigation.test.tsx`, `homeProfile.test.tsx`, `src/features/observations/__tests__/captureWizard.test.tsx` (old behaviour assertions updated to the approved behaviour).
Test added: `__tests__/batch4Preferences.test.tsx` (13 tests) plus 2 new Remember Me tests in `authLogin.test.tsx`.
Not modified: `LogoutDialog.tsx`, `authStore.ts`, `appStore.ts`, `i18n/index.ts`, camera/GPS/photo/validation/wizard files, native files, `package.json`.

## 5. Automated results
- Jest: **170 suites passed / 170; 5,178 tests passed / 5,178** (was 169 / 5,164 after Batch 3).
- `npx tsc --noEmit`: no errors.
- ESLint on changed source and the new/changed tests: no findings.
- Translation parity (en/si/ta): 697+ keys each, missing 0, extra 0, placeholder mismatch 0, empty 0; JSON valid.
- New tests cover: language default and switching (offline-independent), no password in the auth store or preference store, Worker ID not labelled "Signed in as", remembered only after a successful sign-in, nothing kept after a failed sign-in or with Remember Me off, Review title without "save", removed saved-work/saved-sign-in claims in all languages, Batch 3 sign-out copy and discard call still present, Start placed before the steps card and after the notice, all steps and the notice still shown, no session on opening Capture and exactly one on Start.
- Not testable by the React test renderer: real on-screen position/scroll, Sinhala/Tamil wrapping, text scaling. These need the device pass.

## 6. Regression audit
Batch 1 (camera, photo size/aspect, staging), Batch 2 (sample data, Drafts, Sync Center) and Batch 3 (session lifecycle, ScopeSelect, task status, sign-out dialog) suites all pass unchanged apart from the updated assertions listed above. `LogoutDialog.tsx` and the sign-out sequence were not touched. No native or dependency changes.

## 7. Staged photos
31 files, SHA-256 match=31, mismatch=0, missing=0, no extras (`staging_manifest_after_batch1.txt`).

## 8. Safety confirmation
Worked only in `C:\TLB`; no commit/stage/reset/stash/clean (and `C:\TLB` is not a Git repository); no dependency, native, manifest or config change; no Metro, ADB-configuration, permission or app-data action; no uninstall; no photo, observation or submission; original app, `.trial` and `.stage3` untouched; nothing fabricated for auth, storage or backend.
**Disclosure:** the integrity check script runs a read-only `adb run-as … ls`/hash listing of the staging folder on the phone, which is a read-only touch of the device. No tap, screenshot, restart, or write was made.
**No device testing was performed.**

## 9. Deferred and known limitations
- BUG-17 (needs your storage decision), BUG-21 (landscape; deferred, no orientation change).
- Other copy still claiming things that do not exist, not changed because they were not in the approved list: `home.offlineBody` ("Capture and drafts still work. Records wait in the sync queue…"), the Sync Center offline body ("Your records stay on this device"), and `profile.logoutBody` (known). The offline Login layout still shows an "Unlock offline" button beside the new text; it cannot appear on a device today (connectivity is unknown).
- Remember Me is in memory only; the checkbox label "Remember me" can still suggest more than "while using the app" says.
- The Capture start button position is improved by order only; on very large font sizes it may still need a scroll (device check needed).
- Sinhala/Tamil strings need native-speaker review.

## 10. Next step
Waiting for your approval for a device pass (portrait, Sinhala/Tamil, large font, Capture start visibility, Remember Me, Profile row) and for your decision on BUG-17 storage.
