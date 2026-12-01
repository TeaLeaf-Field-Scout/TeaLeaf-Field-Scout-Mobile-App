# Frontend completion audit (Member 02 PDF v1.9 vs current branch)

Date: 2026-11-24. Branch `map/complete-phase2-3`, HEAD `61fbafe`. Read-only audit: no code, device or Git changes.
Precedence applied: PDF v1.9 > v1.8 > older. Baseline plan: `FRONTEND_SCREEN_IMPLEMENTATION_PLAN.md` (root, last updated 2026-11-19, **now stale**, see section 0).
All examples are synthetic. No real coordinate or place name appears here.

**Method and limits.** Static reading and grep of `src/`, `package.json`, `AndroidManifest.xml`, the three locale files and the plan. Device facts are taken from the 2026-11-24 adb run (Redmi 13C) only where stated. No test suite was run. Dynamic i18n keys (template-string `t()` calls) were not resolved. TalkBack was not run. Colour contrast was not measured numerically.

## 0. Plan document is out of date

The plan lists 8 routes as placeholders. `BUILT_SCREENS` (`src/navigation/RootNavigator.tsx:41`) now maps all 17 flow routes to real screens, so no `RoutePlaceholderScreen` is used by a flow route. Other stale statements: Map "NOT IMPLEMENTED" (the Map tab works), language "not persisted" (it is, `languagePreference.ts:29`), the camera "absent" (a full camera module exists), the map preview "gated off" (`mapConfig.ts:31` is now `true`).

## 1. Screens and flows

Legend: **I** implemented (UI complete for current scope, data may be sample or unavailable), **P** partial, **M** missing. "I" never means a real backend or database exists (see section 7).

| Screen / flow (PDF) | Status | File(s) | Req IDs |
|---|---|---|---|
| Splash | I | `features/auth/screens/SplashScreen.tsx` | 8.1 |
| Online Login, Remember Me, show/hide | I | `LoginScreen.tsx` | 6.1, 6.3, AT-03 |
| Offline Login (button only while offline) | I (dev-simulated connectivity) | `LoginScreen.tsx:73,293` | 6, AT-04/05 |
| Language bottom sheet (top-right) | I | `auth/components/LanguageSheet.tsx`, `components/common/LanguageSelector.tsx` | AT-01/02, MOB-LNG |
| Forgot Password: Worker ID, OTP, new password, success | I (UI, mock port) | `ForgotWorkerIdScreen`, `VerifyCodeScreen`, `SetNewPasswordScreen`, `ResetSuccessScreen` | MOB-AUTH-REC-01..07 |
| Password Requirements checklist (5 rules) | I | `auth/components/PasswordRequirements.tsx`, `passwordRules.ts` | MOB-AUTH-PW-02..04 |
| Offline expiry / revalidation / revoked screens | M | none | AT-05..07 |
| Home | I (sample or unavailable) | `home/screens/HomeScreen.tsx` | 8.2, AT-27 |
| My Division (read-only) | P (screen is titled "Select division") | `scope/screens/ScopeSelectScreen.tsx` | v1.8 s2, MOB-DIV |
| Capture Start | I | `capture/screens/CaptureScreen.tsx` | MOB-OBS-01 |
| Location step (GPS, retry, evidence) | P (no Confirm, no manual pin, no open-settings here) | `observations/screens/LocationStep.tsx` | MOB-GPS-01..08 |
| Manual map pin | M (gated by design) | reducer action only, no screen | MOB-GPS-04, AT-13 |
| In-app camera (Flash, Aspect, HD, Blur, Leaf Guide, Zoom) | I | `observations/camera/*` | MOB-CAM-01..10 |
| Photo preview, retake, remove + confirm | I | `CapturedPhotosScreen.tsx`, `RemovePhotoDialog.tsx` | MOB-CAM-03..06 |
| Auto quality check + manual review | I (thresholds provisional) | `camera/quality/*` | MOB-CAM-11/12, AT-09..11 |
| Disease and symptoms (issue, severity, lesion colour + Other) | P (symptom catalogue empty) | `screens/details/DetailsForm.tsx`, `capture/stepDetailsCatalogue.ts` | MOB-OBS-02..04, AT-12 |
| Validation | P (details only; photos, location, duplicates not checked) | `CaptureStepScreens.tsx:265`, `stepDetailsValidation.ts:88` | MOB-OBS-04, AT-15 |
| Duplicate warning | M | none | AT-16 |
| Review and Submit | P (summary only; no save, no submit) | `CaptureStepScreens.tsx` | MOB-OBS-08 |
| Drafts list and Draft details | P (read-only, no write) | `drafts/screens/*` | MOB-OBS-08 |
| My Tasks | I (sample, see 7) | `tasks/screens/TasksScreen.tsx` | s12 |
| Task Details (Category, Division) | P (no Category field, no Start/Continue, no target map) | `TaskDetailsScreen.tsx` | v1.8 s3.2, MOB-TSK |
| Task to capture routing (Field Work to Normal, Disease to Specialized) | M | none | v1.8 s4 |
| Task completion report (outcome, reason, notes, dynamic fields) | M | none (`TaskDetailsScreen.tsx:35`) | v1.9 s5.2, AT-21/22 |
| Map tab (current position, accuracy, follow) | I | `map/*`, `services/map/*` | MOB-MAP, AT-14 |
| Task target on map | M | no coordinates in `tasks/types.ts` | AT-20 |
| History | P (rows, no filters, no Division filter) | `ObservationHistoryScreen.tsx` | MOB-OBS-09, MOB-DIV-03 |
| Observation details | P (always "unavailable") | `ObservationDetailsScreen.tsx` | MOB-OBS-09 |
| Sync Center | P (read-only, no retry) | `sync/screens/SyncCenterScreen.tsx` | s15, AT-17/27 |
| Profile (read-only) | I | `profile/screens/ProfileScreen.tsx` | MOB-PROF-01..03 |
| Change Password | I (mock port) | `ChangePasswordScreen.tsx` | MOB-AUTH-PW-01..06 |
| Settings (language) | I | `settings/screens/SettingsScreen.tsx` | s5 |
| Security | I (honest, minimal) | `SecurityScreen.tsx` | 6.4 |
| Help and About, Storage and Network Help | I | `HelpAboutScreen.tsx`, `StorageNetworkHelpScreen.tsx` | s5 |
| Review Requests | M | none | s13, AT-24 |
| Revision history / resubmit | M | none | v1.2 s B, AT-25/26 |
| Notifications / alerts | M | bell icon asset only (`components/common/Icon.tsx:161`) | v1.2 s E |
| Division/type filters in History and Tasks | M | none | MOB-DIV-03 |

## 2. PDF rules checklist

| # | Rule | Result | Evidence |
|---|---|---|---|
| 1 | Division fixed and read-only | **PARTIAL** | No screen lets the worker pick or change a Division: `ScopeSelectScreen.tsx:20` shows only an unavailable notice and the current value; Home scope summary (`home/components/ScopeSummary.tsx`) has no `onPress`. But the route and menu are still named "Select division" (`en.json:25`, `MoreScreen.tsx:32`) and the text says "until then the division can't be changed", which implies a future picker. v1.8 wants a read-only "My Division". |
| 2 | Independent observation is Disease only | **PASS** | `CaptureScreen.tsx:27` ("Specialized Tea Leaf Capture only"); camera always opened with `mode: 'specialized'` (`CaptureStepScreens.tsx:114`, `CapturedPhotosRoute.tsx:109`). No independent General/Normal entry exists. |
| 3 | Capture mode decided by Task Category | **FAIL (not built)** | `Task.taskType` is display-only and "never mapped … used to choose a form or capture mode" (`tasks/types.ts:25-29`). There is no Category field, no Start/Continue on Task Details, and nothing opens `Camera` with `mode: 'normal'`. `CaptureMode` supports `'normal'` (`camera/cameraSettings.ts:24`), so the camera is ready. |
| 4 | Task checklist removed; password checklist and photo quality check kept | **PASS** | No Task checklist UI, key or type anywhere in `src/` or the locales (grep). Password checklist kept (`auth/components/PasswordRequirements.tsx`, `profile/screens/ChangePasswordScreen.tsx`). Photo check kept (`camera/quality/*`, `capture/ports.ts:29` states it is not a Task Checklist). |
| 5 | Offline Login button hidden online, visible offline | **PASS** | `LoginScreen.tsx:73` (`offline = connectivity === 'offline'`) and `:293` render exactly one of `login-unlock-offline` or `login-sign-in`. Device run (2026-11-24): offline showed only `login-unlock-offline`, online only `login-sign-in`. Caveats: real detection does not exist (release default is `unknown`, `ConnectivityPort.ts:25`), so a release build never shows it; in debug, offline is simulated by the DEV panel, not by airplane mode. In English both buttons read "Log In". |
| 6 | Remember stores only a safe ID | **PASS (with gap)** | Only the Worker ID, only when Remember Me is on, never the password (`authStore.ts:22`, `LoginScreen.tsx:161`). It is in memory only (`authStore.ts:9`), so AT-03 "restores after restart" is not met. |
| 7 | In-app camera only, no gallery | **PASS** | Only `react-native-vision-camera` (`package.json:35`); no image-picker or camera-roll dependency or call; `READ_EXTERNAL_STORAGE` removed in the manifest (`AndroidManifest.xml:23`). The word "gallery" appears only as an internal view name in `CapturedPhotosRoute.tsx`. |
| 8 | Offline-access expiry configurable, no fixed 7 days | **PASS (nothing built)** | No expiry value, `7`, `seven` or TTL anywhere in `src/`. Offline unlock answers `unavailable` (`authPort.ts:38`). Configurable expiry itself is not implemented, as the PDF requires pending approval. |
| 9 | Upload Status and Review Status separate | **PASS (types only)** | Separate `statusLabel` and `reviewLabel` (`observations/types.ts:57`). Both are opaque display text from a source that does not exist yet, so the separation is not exercised end to end. |
| 10 | Task completion report | **FAIL (missing)** | `TaskDetailsScreen.tsx:35` defers outcome and submission. No Completed / Partially / Unable form. |
| 11 | Revisions (prior submission immutable, resubmit) | **FAIL (missing)** | No Review Requests screen, no revision UI or type. |
| 12 | Duplicate flag | **FAIL (missing)** | `CaptureStepScreens.tsx:265` says nothing is marked duplicate. No duplicate UI or metadata. |
| 13 | No AI diagnosis | **PASS** | No diagnosis feature. Photo quality is capture assistance (`photoQualityTypes.ts` header). |
| 14 | No Tree IDs | **PASS** | No Tree ID field or string found. |
| 15 | No GIS polygons | **PASS** | No estate or Division polygons. The `nearby/` and `place/` code is an offline place-name lookup (`place/README.md`), and its polygon fixtures are decoder test data, not estate boundaries. |

## 3. States per screen

Y = present, - = absent or not applicable. "Perm" = permission denied. Offline means a distinct offline presentation.

| Screen | Loading | Empty | Error | Offline | Perm denied | Notes |
|---|---|---|---|---|---|---|
| Login and auth | Y | - | Y | Y | - | Recovery shows offline-unavailable |
| Home | Y | Y | Y | Y (cached and offline) | - | Six presentations |
| My Tasks | Y | Y | Y | Y (cached banner only) | - | No distinct offline screen |
| Task Details | Y | - | Y | - | - | Not-found state present |
| Capture Start | - | Y | - | - | - | In-memory session only |
| Location step | Y | Y | Y | Y | Y (blocked, GPS off, timeout, no fix) | No open-settings action here |
| Camera | Y (device wait) | - | Y | - | Y | Unavailable, denied, restricted |
| Photo review / quality | Y | Y (last photo removed) | Y | - | - | |
| Disease and symptoms | - | - | Y (validation) | - | - | |
| Validation / Review | - | - | Y | - | - | No save/submit result |
| Drafts, Draft details | Y | Y | Y | - | - | Plus cached and unavailable |
| History | Y | Y | Y | - | - | Plus cached and unavailable |
| Observation details | - | - | - | - | - | Always "unavailable" |
| Sync Center | Y | Y | Y | Y | - | No retry or progress |
| Map tab | Y | Y | Y | Y (tiles) | Y (with Open settings) | Device-verified 2026-11-24 |
| Profile | - | - | - | Y | - | Values unavailable, no loading |
| Change Password | - | - | Y | - | - | |
| Settings, Security, Help | - | - | - | - | - | Static |

Missing states worth adding: offline presentation for Tasks and Task Details; loading state for Profile; a distinct error state for Observation details; an open-settings action in the Location step.

## 4. Accessibility

- **Counts (non-test `.tsx`):** 101 `accessibilityRole`, 132 `accessibilityLabel`, 26 `accessibilityState`, 19 `accessibilityLiveRegion`, 5 `accessibilityViewIsModal`, 12 `hitSlop`.
- **Touch targets:** minimum token `touchTargetMin` = 48 (`theme/size.ts:19`). Only sub-48 items found: a 44 dp photo expand control that uses `hitSlop` to reach 48 (`CapturedPhotosScreen.tsx:366`), and a 40 px splash element (`SplashScreen.tsx:166`, not interactive). On device, Map buttons measured at or above 77 px (about 48 dp at this density).
- **Largest font (device run, scale 1.3, Redmi 13C):**
  - Login, English: fits, no clipping, no scroll.
  - Login, Tamil: needs about 70 px of scroll, the "Remember" helper text is cut mid-word, the placeholder is ellipsized. **Defect.**
  - Login, Sinhala: fits; placeholder ellipsized (minor).
  - Map details card expanded, Tamil: the card overflows above the map and covers the page header and status-bar area. **Defect.** Sinhala: covers the page title. English: touches it. Collapsed is fine in all three.
  - Brand text is capped at 1.3 (`BrandWordmark.tsx:55`, `LoginBrandBlocks.tsx:35`); no other `maxFontSizeMultiplier`.
  - Changing the system font scale while the app runs did not re-scale text until the app restarted.
- **TalkBack:** not tested. Labels and roles are widespread, so the risk is reading order and live-region noise, not missing labels.
- **Contrast:** not measured. Colour tokens are in `theme/colors.ts`; a numeric check of warning-on-cream and green-on-white text has not been done. The PDF requires "readable in bright sunlight".
- **Colour alone:** Password checklist uses icon plus text (code and PDF agree).

## 5. i18n

- **Key parity:** `en.json` 746 keys; `si.json` and `ta.json` each have 0 missing and 0 extra keys.
- **Static `t('...')` keys used (500):** 0 missing from `en.json`.
- **Untranslated values:** only `map.summary` and `photoQuality.checking.rowLabel` equal English, and both are interpolation templates.
- **Hardcoded user-visible text:** only the Latin wordmark "Tea" / "Leaf" (`LoginBrandBlocks.tsx:36-37`), and developer-only text in `src/dev/` and `ObservationPreviewPanel.tsx:70,92` (dev panel, English by design).
- **Indic letterSpacing and uppercase:** handled centrally (`AppText.tsx:51` sets `letterSpacing: 0` and `textTransform: 'none'` for Sinhala and Tamil; `theme/typography.ts:95` zeroes spacing for non-English). Remaining fixed tracking is on Latin brand text only (`LoginBrandBlocks.tsx:105`, `BrandWordmark.tsx:80,107`).
- **Quality of translation:** Sinhala and Tamil are marked provisional and need native review (`docs/i18n/NATIVE_REVIEW_MAP_STRINGS.md`, language sheet footer note).
- **Wording conflict:** the Map tab intro says "never changes a recorded location", against the "current position / Nothing is recorded" wording rule (found on device).
- **Stale wording:** route title "Select division" conflicts with v1.8 (rule 1).
- **Mixed script:** map labels (road names) stay Latin inside Sinhala and Tamil pages. That is data, not a string bug.

## 6. Notifications

**What exists:** nothing functional. A bell icon asset is registered (`Icon.tsx:161`); Settings says notifications are not available (`en.json` `settings.otherBody`). No notification type, port, store, badge or route. No push or messaging dependency in `package.json`.

**A small local in-app version would need (no push, no backend):**
1. A read-only `NotificationRepository` port in the same style as `observations/repositories.ts`: `list()`, `unreadCount()`, `markRead(id)`, with an `unavailable` default and a dev sample.
2. A small in-memory store for read state (persisting read state waits for the local DB).
3. One `Notifications` route and screen with loading, empty, error and cached states, opened from a badge on the Home app bar.
4. Item types limited to what exists: "new task assigned" (Tasks source), "returned for correction" (needs Review Requests, which is missing).
5. en, si and ta strings; a11y live-region for the unread count; no sensitive text in the item.
6. Tests for the port, the badge and the empty state.
Everything beyond that (push, delivery, read receipts) is blocked on the open architecture decision in v1.2 section E. Size: **M** for the screen, port and badge using task items only; **L** once Review Requests exist.

## 7. Mock and fake data to replace (seams)

| Seam | Where | Release default | What replaces it |
|---|---|---|---|
| Auth sign-in and offline unlock | `features/auth/authPort.ts` (`setAuthAdapter`) | `unavailable` | Identity contract; demo adapter is `__DEV__`-only (`dev/auth/demoAuthAdapter.ts`) |
| Recovery (OTP) | `recoveryPort.ts` (`setRecoveryAdapter`) | `unavailable` | Identity recovery contract |
| Change password | `profile/changePasswordPort.ts` | `unavailable` | Identity change-password contract |
| Connectivity | `services/connectivity` (`setConnectivitySource`) | `unknown` | Real network detection (NetInfo or similar); demo is `__DEV__`-only |
| Home summary | `home/homeSource.ts` (`setHomeSource`) | `unavailable` | Local DB aggregates; sample is `__DEV__`-only |
| **Tasks** | `tasks/tasksSource.ts:104` (`setTasksSource`) | **labelled sample, not dev-guarded** | Tasks contract; **sample reaches release builds** (banner says "sample") |
| Observation history, drafts, sync queue | `observations/repositories.ts` (`setObservationRepositories`) | `unavailable`, **read-only ports** | Local DB repositories plus write-side ports (none defined) |
| Capture session | `observations/capture/useCaptureSession.ts` | In-memory | Draft persistence |
| Capture ports (location, camera, photo check) | `capture/ports.ts` (`setCapturePorts`) | Native adapters registered in `index.js` | Already real; photos are staged files, not yet DB-backed |
| Place name | `observations/place/placeName.ts` | Bundled offline gazetteer | Keep, or a reviewed data refresh |
| Disease and detail catalogues | `capture/stepDetailsCatalogue.ts` (`dev-1`) | Placeholder; symptoms empty | Approved domain catalogue |
| Map offline pack | `services/map/offlineMapService.ts` | `unavailable` | Approved provider and licence |
| Local DB / workspace | `services/storage/*`, `services/workspace/*` | Built, **used by no feature** | A2'/A3' (accepted status per project notes: A2' not accepted) |
| Remember Me | `authStore.ts` | In-memory | Safe-ID persistence |
| Language preference | `services/preferences/languagePreference.ts` | AsyncStorage (real) | Keep |

## 8. Prioritised gap list

Sizes: S under a day, M 1-3 days, L more than 3 days. Items marked "blocked" depend on an owner decision, not on code.

### Must do before the local database work

| # | Gap | Size | Why before DB |
|---|---|---|---|
| 1 | Define **write-side** ports for drafts and sync queue (today read-only) and a persisted capture-session shape | M | The DB schema and migrations (A3'/A6') need the shape the UI will write |
| 2 | Task Category: add a display field and routing (Field Work to Normal, Disease to Specialized), Start/Continue on Task Details | M | Decides what the task-linked draft stores; camera `mode: 'normal'` already exists. Contract still pending, so keep it behind the sample source |
| 3 | Task completion report form (outcome, reason, notes, dynamic fields, photo and GPS rules) | L | Defines the task-report record and the offline queue item; blocked on field list approval |
| 4 | Task target coordinates and a Task Details map target | M | Needs a coordinates field in the task view type |
| 5 | Rename and reword "Select division" to a read-only "My Division" (route title, menu, notice) | S | Quick v1.8 compliance; avoids storing a worker-chosen Division |
| 6 | Make the sample Tasks source `__DEV__`-only, default `unavailable` | S | Release builds currently show sample tasks |
| 7 | Validation across steps and a **duplicate flag** placeholder (metadata field, no matching) | M | Draft record needs the duplicate-flag field; matching rules blocked |
| 8 | Decide Remember Me persistence (safe ID only) | S | Needs the preferences or DB store; AT-03 |
| 9 | Fix the layout defects at largest font: expanded Map card overflow (Tamil, Sinhala, English), Login Tamil scroll and truncation | S | Quality fixes, independent of the DB |

### Nice to have (can follow the DB)

| # | Gap | Size |
|---|---|---|
| 10 | Review Requests screen and revision history (needs Review contract) | L, blocked |
| 11 | Local in-app notifications (section 6) | M |
| 12 | Manual map pin and Confirm Location step (gated by provider and legal approval) | L, blocked |
| 13 | Open-settings action and "approximate only" notice in the Location step (the Map tab already has it) | S |
| 14 | Observation details from real records; History Division and type filters | M |
| 15 | Sync Center retry, progress and per-photo states (needs sync protocol) | L, blocked |
| 16 | Offline-access expiry, revalidation and denial screens (configurable policy, blocked on Identity/Security) | M, blocked |
| 17 | Offline presentation for Tasks and Task Details; loading for Profile | S |
| 18 | TalkBack pass and a numeric contrast check of warning and link colours | M |
| 19 | Normal-capture quality criteria (pending approval); Leaf Guide ON regression check in Normal | S, blocked |
| 20 | Update `FRONTEND_SCREEN_IMPLEMENTATION_PLAN.md` to match the current code | S |

**Not on the list on purpose:** AI diagnosis, Tree IDs, GIS polygons, gallery import, Task Checklist (all excluded by the PDF).
