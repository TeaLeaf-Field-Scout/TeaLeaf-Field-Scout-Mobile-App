# TeaLeaf Field Scout — Frontend Screen Implementation Plan

Audit date: 2026-11-18  
Updated: 2026-11-19 — records the confirmed Location Capture UX decision (see "Location Capture — confirmed UX decision") and corrects the GPS statements that the 2026-11-18 audit made before the device-GPS adapter was confirmed to be registered. No application code was changed by this update.  
Scope: frontend screen implementation before backend integration. This audit is read-only with respect to existing application code. The only intended deliverable is this plan.

## Audit basis and limitations

- Inspected the React Native CLI project, route registries and navigators, screen implementations, reusable components, translations, feature READMEs, and screen-related tests by reading repository files. No tests or device builds were run as part of this audit.
- The root `README.md` is the stock React Native Community CLI setup guide. It does not contain a product requirements inventory. The useful in-repository product references are `src/features/observations/README.md`, `src/services/sync/README.md`, comments in screen implementations, Figma node/frame references in code, and `assets/images/ASSETS.md` / `assets/fonts/FONTS.md`.
- No Figma file, exported screen images, or detailed requirements document is present in the checked-in project. Therefore the Figma comparison below uses implementation comments and documented frame references only; exact visual comparison (spacing, typography, colors, state-by-state pixel match) remains **NEEDS TESTING** against the approved Figma file.
- The checkout already contains numerous modified and untracked files (`git status --short`); this audit did not change them. Preserve those changes during implementation.

## Executive summary

The app has a React Native Community CLI shell, a five-item bottom tab bar, translated English/Sinhala/Tamil UI, a shared component/theme foundation, and many real screen layouts. It is **not ready for frontend completion sign-off**: multiple product destinations remain generic placeholders, key parts of the capture wizard are explanatory shells, and production data sources for Home, authentication, tasks, observations and connectivity are absent or unavailable (location: a foreground device-GPS adapter exists and is registered at start-up, but nothing it records is persisted). Offline-first persistence and synchronization are not implemented.

The project is implemented in TypeScript (`.ts` / `.tsx`) rather than the required JavaScript. It is React Native Community CLI (not Expo), which matches the framework requirement. The TypeScript versus JavaScript decision needs to be resolved before screen implementation proceeds, since converting the project would affect navigation, tests, and every feature file.

## Screen inventory and status

Status definitions: **COMPLETED** means the screen and its expected UI/interactions are implemented for the current frontend scope; **PARTIALLY COMPLETED** means the screen exists but has documented missing product behavior, live data, or states; **NOT IMPLEMENTED** means the route is a generic placeholder or there is no product screen; **NEEDS TESTING** means implementation is present but platform/visual/interaction verification is still required. Status describes product readiness, not merely whether a component file exists.

### Authentication flow (root `Auth` stack while signed out)

| Screen | Status | Exact implementation path | Connection / notes |
|---|---|---|---|
| Splash / initialization | PARTIALLY COMPLETED | `src/features/auth/screens/SplashScreen.tsx`; route in `src/features/auth/navigation/AuthRoutes.tsx` | Starts in loading and advances to Login; real app initialization/recovery is not wired. |
| Sign in | PARTIALLY COMPLETED | `src/features/auth/screens/LoginScreen.tsx`; `src/features/auth/authPort.ts`; `src/features/auth/authStore.ts` | UI validation and states exist. Release auth port cannot authenticate; demo adapter is development-only. |
| Forgot Worker ID / request recovery | PARTIALLY COMPLETED | `src/features/auth/screens/ForgotWorkerIdScreen.tsx`; `src/features/auth/navigation/AuthRoutes.tsx` | UI, offline/sending/required states exist; recovery port is not a production service. |
| Verify recovery code | PARTIALLY COMPLETED | `src/features/auth/screens/VerifyCodeScreen.tsx` | State-driven UI exists; code verification, attempt limits, expiry and resend timer/service are absent. |
| Set new password | PARTIALLY COMPLETED | `src/features/auth/screens/SetNewPasswordScreen.tsx`; `src/features/auth/passwordRules.ts` | Client-side rules exist; identity service does not reset a password. |
| Recovery success | PARTIALLY COMPLETED | `src/features/auth/screens/ResetSuccessScreen.tsx` | Presentation exists; current route can be reached only through a development/demo recovery flow and explicitly says no password was changed. |

### Bottom-tab screens

| Screen | Status | Exact implementation path | Connection / notes |
|---|---|---|---|
| Home | PARTIALLY COMPLETED | `src/features/home/screens/HomeScreen.tsx` | Loading, empty, cached, offline and error presentations; sample is dev-only and the production source is unavailable. Drafts/sync/details counters link to placeholder routes. Scope selection and server reachability are not connected. |
| Capture / Start | PARTIALLY COMPLETED | `src/features/capture/screens/CaptureScreen.tsx` | Start, continue and discard in-memory capture; session is lost on app exit and does not save a draft. |
| My Tasks | PARTIALLY COMPLETED | `src/features/tasks/screens/TasksScreen.tsx` | List/empty/loading/error/cached UI and navigation exist; data source supplies labelled in-memory sample tasks, not assigned backend/offline tasks. |
| Map | NOT IMPLEMENTED | `src/features/map/screens/MapScreen.tsx` | Only a documented unavailable state is drawn; no map, boundaries, task locations, or map-pin picker. |
| More | PARTIALLY COMPLETED | `src/features/more/screens/MoreScreen.tsx` | Links to History, Sync Center, Profile, Settings, Security and Help/About; Settings, Security, Help/About and Sync Center are placeholders. Language switching is in-memory and duplicated here; no persistence. |

Bottom tab composition: `src/navigation/MainTabNavigator.tsx`; visual bar: `src/components/navigation/BottomTabBar.tsx`; tab labels and route naming: `src/navigation/routes.ts` and `src/navigation/types.ts`.

### Signed-in flow routes

All 17 names below are registered from `src/navigation/routes.ts` / `src/navigation/RootNavigator.tsx`. A route not in `BUILT_SCREENS` falls back to `src/navigation/screens/RoutePlaceholderScreen.tsx`.

| Route / screen | Status | Exact implementation path | Entry / dependency |
|---|---|---|---|
| Scope / Division Select (`ScopeSelect`) | NOT IMPLEMENTED | Generic fallback: `src/navigation/screens/RoutePlaceholderScreen.tsx` | Intended from Home scope summary; no connected scope selection UI/source. |
| Capture Location (`CaptureLocation`) | PARTIALLY COMPLETED | `src/features/observations/screens/CaptureStepScreens.tsx`; content in `src/features/observations/screens/LocationStep.tsx` | Capture Start → Location. Automatic attempt UI and the device-GPS adapter exist (`src/services/location/`, registered in `index.js`): permission flow, GPS-off, no-fix, timeout and retry outcomes, with earlier valid evidence kept across failed retries. NOT implemented: an explicit Confirm Location step, "Select Location on Map" (gated, see the UX decision section), an open-settings action, accuracy policy (no threshold is approved, so `lowAccuracy` is never produced) and persistence. A read-only map preview (F3.3-D2) exists but is **gated off** (Phase 2C Stage 0.1): this step shows "Map preview is not available yet." and makes no external map request, pending provider/legal approval. |
| Capture Photos (`CapturePhotos`) | PARTIALLY COMPLETED | `src/features/observations/screens/CaptureStepScreens.tsx` | Location → Photos. Checks camera capability through an unavailable default port and shows empty state; no camera/photo capture, gallery flow, preview/retake/delete, or required photo quality guidance/check. |
| Capture Disease & Symptoms (`CaptureDetails`) | PARTIALLY COMPLETED | `src/features/observations/screens/CaptureStepScreens.tsx` | Photos → Disease. Explicit unavailable message; no disease/symptom inputs or catalogue. |
| Capture Validation / Review & Submit (`CaptureReview`) | PARTIALLY COMPLETED | `src/features/observations/screens/CaptureStepScreens.tsx`; shared flow in `src/features/observations/screens/captureWizard.tsx` | One route renders two internal steps: Validation and Review & Submit. Step order and Back handling exist; validation rules, review summary, save draft and submit are unavailable. |
| Drafts (`Drafts`) | NOT IMPLEMENTED | Generic fallback: `src/navigation/screens/RoutePlaceholderScreen.tsx` | Home drafts counter; requires local draft repository and resume/delete behavior. |
| Draft Details (`DraftDetails`) | NOT IMPLEMENTED | Generic fallback: `src/navigation/screens/RoutePlaceholderScreen.tsx` | Requires Drafts list and approved resume/delete behavior. |
| Sync Center (`SyncCenter`) | NOT IMPLEMENTED | Generic fallback: `src/navigation/screens/RoutePlaceholderScreen.tsx` | Home counters and More menu; sync module is intentionally empty (`src/services/sync/README.md`). |
| History (`History`) | PARTIALLY COMPLETED | `src/features/observations/screens/ObservationHistoryScreen.tsx` | More → History. Loading/loaded/empty/cached/unavailable/error states; no production source, record tap/detail navigation, filters or persisted offline history. |
| Observation Details (`ObservationDetails`) | NOT IMPLEMENTED | Generic fallback: `src/navigation/screens/RoutePlaceholderScreen.tsx` | Home recent records intends to open it; requires history record source and details screen. |
| Task Details (`TaskDetails`) | PARTIALLY COMPLETED | `src/features/tasks/screens/TaskDetailsScreen.tsx` | My Tasks → Task Details. Data states and shared-task/assignment presentation exist; source is sample-only. Task completion/checklist/outcome behavior is not implemented and must follow current approved requirements (observation README warns against restoring removed Task Checklist). |
| Profile (`Profile`) | PARTIALLY COMPLETED | `src/features/profile/screens/ProfileScreen.tsx` | Home profile or More → Profile. Profile layout, unavailable values, password/help links and sign-out dialog exist; identity/profile values and unsent counts lack production sources. |
| Settings (`Settings`) | NOT IMPLEMENTED | Generic fallback: `src/navigation/screens/RoutePlaceholderScreen.tsx` | More menu. |
| Security (`Security`) | NOT IMPLEMENTED | Generic fallback: `src/navigation/screens/RoutePlaceholderScreen.tsx` | More menu. |
| Help & About (`HelpAbout`) | NOT IMPLEMENTED | Generic fallback: `src/navigation/screens/RoutePlaceholderScreen.tsx` | More menu; distinct from the implemented Profile → Storage & Network Help page. |
| Change Password (`ChangePassword`) | PARTIALLY COMPLETED | `src/features/profile/screens/ChangePasswordScreen.tsx`; `src/features/profile/changePasswordPort.ts` | Profile → Change Password. Form, client rules and result states exist; real password change port is not integrated. |
| Storage & Network Help (`StorageNetworkHelp`) | PARTIALLY COMPLETED | `src/features/profile/screens/StorageNetworkHelpScreen.tsx` | Profile → Storage & Network Help. Read-only topics accurately describe current missing persistence/network/sync features; review/update copy when those features ship. |

### Development-only / non-product screen

| Screen | Status | Exact implementation path | Notes |
|---|---|---|---|
| Design Kit | NEEDS TESTING | `src/dev/DesignKitScreen.tsx`, `src/dev/DesignKitEntry.tsx`; sections under `src/dev/sections/` | Development-only component showcase, not a product destination. Useful for component states; verify visual parity on devices and keep out of release. |
| Auth debug panel / previews | NEEDS TESTING | `src/dev/auth/AuthDebugPanel.tsx`, `src/dev/auth/AuthDebugPreview.tsx` | Development-only state simulation, not product screens. |
| Observation History preview panel | NEEDS TESTING | `src/features/observations/screens/ObservationPreviewPanel.tsx` | Development-only data-state selector; samples are not production data. |

## Navigation route and connection map

### Root behavior

`src/app/App.tsx` → `src/app/providers/AppProviders.tsx` (owns the single NavigationContainer) → `src/navigation/RootNavigator.tsx`.

- Signed out: root registers `Auth` → `src/navigation/AuthNavigator.tsx` → `AuthRoutes` with `Splash`, `Login`, `ForgotWorkerId`, `VerifyCode`, `SetNewPassword`, `ResetSuccess`.
- Signed in: root registers `MainTabs`, all `FLOW_ROUTE_NAMES` from `src/navigation/routes.ts`, and development-only `DesignKit`.
- `BUILT_SCREENS` in `RootNavigator.tsx` maps 9 flow route names to real screen components; the other 8 route names render `RoutePlaceholderScreen`.
- Route types and params are centralized in `src/navigation/types.ts`; names/title keys are in `src/navigation/routes.ts`.

### Bottom tabs and product links

- `Home` → Capture Location via New Observation; Drafts; Sync Center; Tasks tab; Observation Details from recent rows; Profile.
- `Capture` → Start → Capture Location → Capture Photos → Capture Details → Capture Review route, whose internal views are Validation → Review & Submit. Back moves through this order. Draft save does not exist.
- `Tasks` → Task Details (`taskId`).
- `Map` → unavailable state only.
- `More` → History, Sync Center, Profile, Settings, Security, Help & About; language buttons update in-memory app state.
- `Profile` → Change Password; Storage & Network Help; sign-out confirmation.
- `History` currently renders content rows, not links to Observation Details.

### Required six-step observation wizard

The existing sequence in `src/features/observations/capture/session.ts` is `start`, `location`, `photos`, `details`, `validation`, `review`. Start is the Capture tab; Location, Photos, Disease & Symptoms are separate routes; Validation and Review & Submit are internal views of `CaptureReview`. This meets the six-step structural requirement but not the required field/device/persistence behavior.

## Location Capture — confirmed UX decision (2026-11-19)

**Field Workers never type latitude or longitude.** Manual coordinate entry is removed from the scope entirely: no latitude field, no longitude field, no coordinate-entry UI, no coordinate-entry validation workflow, and no dependence on a worker knowing geographic coordinates. This supersedes the earlier "coordinate entry always available" planning decision (D3) recorded for the Manual Pin Modal.

### Approved location capture methods

1. **Use Current Location** — coordinates come from the device GPS. The captured location and the relevant accuracy information are shown, and the worker can confirm it where appropriate.
2. **Retry GPS** — available when GPS is unavailable, inaccurate, timed out or otherwise unsuccessful. A retry that does not succeed never removes previously valid location evidence.
3. **Select Location on Map** — the intended fallback when GPS is unavailable or the captured location is wrong. The worker places or moves a pin; the coordinate values are generated internally, never typed. **Gated: not to be implemented until the map provider and legal approval are resolved (see below).**
4. **Confirm Location** — the selected location is shown clearly before the worker continues to the Photos step.

### Restrictions in force

- No OpenStreetMap data, OSM APIs, OSM tiles or external map requests until the map provider/legal approval is resolved.
- The existing OpenFreeMap/OSM-derived request (`src/services/map/mapConfig.ts`, formerly mounted by `LocationPreviewMap` from the Location step whenever evidence existed and connectivity was not known to be offline) must not be enabled or triggered during implementation or device testing. **Gated off in Phase 2C Stage 0.1 (2026-11-19):** `MAP_PREVIEW_ENABLED` is a `false` literal in `mapConfig.ts`; the Location step shows a localized "Map preview is not available yet." notice, `MapPreview` is not mounted or loaded, and no provider URL is read. This approves no provider. See `src/services/map/README.md`.
- Never fabricate coordinates and never silently substitute another location.
- If GPS and Select-on-Map are both unavailable, the screen says so plainly and preserves the capture state (the worker may continue, since no mandatory-location rule is approved).

### Documented requirements this decision serves (Member 02 v1.9, section 11)

MOB-GPS-01 to MOB-GPS-08 (automatic GPS; accuracy and timestamp; provenance Device GPS / Manual Selection; map-pin selection; denied / disabled / no fix / low accuracy handling; retry must not remove data; preserve coordinates offline; never fabricate or substitute). "Manual selection" in those requirements now means a pin placed on a map, never typed coordinates. Acceptance tests AT-13 and AT-14 remain the reference.

### Verified current GPS status (2026-11-19, read-only review)

Implemented: foreground device-GPS adapter; Android permission flow (fine and coarse requested together, "don't ask again" reported as permission-blocked); location-services-off, no-fix, timeout and device-unavailable outcomes; one named timeout (30 s plus a 2 s guard, a placeholder, not an approved value); fresh position per request; attempt identity so a late result never overwrites a newer attempt; earlier valid evidence preserved across every failed or stale result; twelve attempt states with their own English, Sinhala and Tamil wording. 254 related tests passed in this review.

Not implemented or not decided: Confirm Location step; accuracy threshold (so no low-accuracy outcome is produced); open-settings action for blocked permission or GPS off (the current wording and a test deliberately avoid offering it); an indication when only approximate location is granted; persistence of location evidence; Select-on-Map; buttons worded "Use Current Location" / "Retry GPS" (today one "Update my location" action serves both).

### Open decisions

- Map provider, licence, attribution and caching/offline rules (an Architecture-owner item in the requirements).
- Whether a selected pin is checked against a Sri Lanka boundary, and with which non-OSM boundary data (the earlier boundary-check plan was tied to typed coordinates and is not carried over automatically).
- GPS accuracy threshold and timeout.

## Missing screens

1. Scope / Division selection screen.
2. Drafts list and Draft Details / resume screen.
3. Sync Center / queue status screen.
4. Observation Details.
5. Settings.
6. Security.
7. Help & About (generic More destination).
8. Functional Map screen (currently only unavailable state).

The History screen exists, but its rows do not navigate to the missing Observation Details screen. Do not count `StorageNetworkHelpScreen` as implementing generic Help & About; it is a separate Profile child route.

## Incomplete functionality and state coverage

### Capture and field evidence

- The capture shell and six step labels/order exist. Capture state is in-memory (`src/features/observations/capture/useCaptureSession.ts`), with no durable draft. Closing/restarting loses the session.
- GPS: the UI covers attempt/result presentation and evidence rendering, and the device-GPS adapter (`src/services/location/NativeLocationPort.ts`, bindings in `nativeLocationDeps.ts`, registered in `index.js`) obtains one foreground position per request. The Android manifest declares fine and coarse location only (no background location). Remaining gaps: no explicit Confirm Location step, no approved accuracy threshold or timeout (30 s is a placeholder), no open-settings action, nothing persisted.
- Select-on-map pin selection is absent and is **gated** (see "Location Capture — confirmed UX decision"). `LocationEvidence` understands manual provenance in `src/features/observations/capture/locationEvidence.ts`, and the reducer has a `manualLocationSelected` action, but no screen lets a worker choose a point. Workers never type latitude or longitude.
- Photos UI only checks camera availability and presents “no photos yet.” Camera/gallery access, preview, retake/remove, photo quality guidance and a functioning photo quality check are absent.
- Disease & Symptoms fields, approved validation behavior, completed review summary, save draft, submit, and success result are absent.
- Current capture screen copy deliberately says unavailable/not saved; it should not be mistaken for a finished wizard.

### Offline-first and sync

- Connectivity is an injectable port and its production default is unknown (`src/services/connectivity/ConnectivityPort.ts`); the UI can present offline only if a source reports it.
- Observation repositories/hooks distinguish loading, loaded, empty, cached, unavailable and error, but no durable observation repository is registered in production.
- Storage foundations and workspace abstractions exist (`src/services/storage/`, `src/services/workspace/`), but the screens do not use them for draft/history persistence. Do not treat foundational database code as completed offline-first behavior.
- Sync is explicitly reserved and empty (`src/services/sync/README.md`). There is no queue UI, retry interaction, background sync, conflict UI, or success/failure completion state.
- Home/History can render useful loading/empty/error/cached presentations when a source supplies those results. They currently cannot provide production data. Sync-related Home counters must not imply actual saved/queued records until an approved source supplies them.

### Other screens

- Authentication, recovery, and password-change UI have many states but depend on development/demo or unavailable ports. Some success presentations are simulation only.
- Tasks and Task Details have state-aware layouts but use sample data. Confirm all content against current requirements; do not add checklist functionality from obsolete specs.
- Profile, More, and language selection are interactive, but profile data/auth integration and language persistence are incomplete. Language bundles exist in `src/i18n/locales/en.json`, `si.json`, and `ta.json`.
- Generic placeholder routes are navigable but contain only a route title and “placeholder” banner. They are not usable product screens.

## Figma-to-React-Native comparison

| Area | Evidence in project | Audit comparison / follow-up |
|---|---|---|
| Bottom navigation | `src/components/navigation/BottomTabBar.tsx` references Figma Screen Kit node 23:468; `MainTabNavigator.tsx` defines five tabs | Custom Figma-inspired five-item bar exists. Verify on narrow Android devices, system navigation modes, safe-area inset and translated labels. |
| Design system | `src/theme/`; `src/components/buttons/`, `forms/`, `feedback/`, `selection/`, `navigation/`; `src/dev/DesignKitScreen.tsx` | Strong reusable token/component base with documented Figma references. Existing comments record provisional deviations (e.g. wrapping badge treatment and icon stroke scaling); validate against approved current Figma and resolve accepted deviations. |
| Home | `HomeScreen.tsx` documents Figma section 02 frames for Default, Empty, Loading, Error, Offline Cached and Offline | Six high-level presentations are represented. Scope selection destination, live source, and server reachability are missing. Pixel-level parity unverified. |
| History | `ObservationHistoryScreen.tsx` references Figma section 12 List/Empty/Loading/Error | Those principal states are represented, plus cached/unavailable. Status filters and row-to-detail behavior are intentionally absent. |
| Capture | Observation README describes Figma stepper and Start/Location/Photos/Disease/Validation/Review requirements v1.8 | Six steps are structurally present, but capture actions and content are explanatory unavailable states. Manual pin and photo guidance are missing. Figma “Saved as you go” is intentionally omitted because persistence is absent. |
| Authentication/Profile | Individual screen comments identify Figma frames, e.g. Profile v2.0 and recovery states | Forms and state layouts exist. Functional service connections are incomplete. Exact current frame comparisons remain outstanding. |
| Assets | `assets/images/ASSETS.md`, `assets/fonts/FONTS.md`, `assets/fonts/checksums.json` | Brand images and Inter/Poppins/Noto scripts are documented. Confirm font registration/use and glyph rendering on Android for Sinhala/Tamil at runtime. |
| Exact Figma coverage | No `.fig`, exported design frames, or approved design URL in repository | Cannot verify all screens, variants, or pixel parity from this checkout. Obtain/read the approved design source during implementation planning; do not infer missing product requirements from generic comments alone. |

## Reusable component and design-system audit

- Shared primitives exist for buttons (`src/components/buttons/Button.tsx`, legacy adapter `AppButton.tsx`), text/fields, selection controls, icons, status/inline feedback, app bars, screen layouts, navigation rows, and spinners.
- Theme tokens are centralized in `src/theme/` (colors, spacing, size, typography, elevation, radius, fonts). Three locale JSON files cover English, Sinhala and Tamil, and language labels are native-script aware.
- Shared screen patterns include `AppScreen`, `AuthLayout`, `CaptureWizardLayout`, `InlineMessage`, `ResultState`, `StatusBadge`, `HomeEmptyState`, `SkeletonCard`, and reusable profile/list cards.
- Component showcase and tests exist in `src/dev/` and `__tests__/`, respectively. Their existence is useful evidence, not proof of complete Android behavior or current Figma parity; this audit did not run them.
- Before implementation, standardize use of the canonical `Button` versus `AppButton`, check spacing/color hard-codes in screens, ensure long Sinhala/Tamil labels wrap without clipping, and review accessibility roles/focus/touch targets on Android.

## Loading, empty, error and success states

| Feature | Existing state treatment | Gap |
|---|---|---|
| Home | Loading skeleton, empty, loaded, cached, offline banner, unavailable, error/retry | Production source/connectivity and persistent cache are absent; success is data presentation, not an operation result. |
| Tasks / Task Details | Loading, empty, loaded/found, cached, not found, error/retry | Uses sample tasks; no production/offline task source. |
| Observation History | Loading skeleton, loaded, empty, cached, unavailable, error/retry | No actual registered production data source; detail interaction absent. |
| Capture | Location attempt states and camera capability/empty state; explanatory unavailable messages | A production GPS success path exists (device adapter, not persisted). No camera/photo-check/save/submit path, so those success states are not deliverable yet. |
| Auth/recovery/password | Multiple form errors, progress, unavailable, and presentation success states | Service-backed success/failure cannot be verified; some success is explicitly demo-only. |
| Profile/Help/Map/placeholders | Honest unavailable content in places; generic placeholder banner elsewhere | Placeholder routes need screen-specific states; map has no functional loading/empty/error/success states. |
| Drafts/Sync/Observation Details | No screens | All state design and interaction paths remain to be implemented after data contracts and local behavior are approved. |

## Mobile responsiveness and Android compatibility audit

**Code-level positives:** React Native Community CLI configuration and Android native project are present; shared `Screen`/`AuthLayout` patterns and keyboard overlap utility exist; fonts include Sinhala and Tamil assets and Android font assets; the bottom tab bar accounts for a safe-area inset; forms include touch/accessibility work.

**Needs device/emulator verification:**

- Small Android viewport and larger font scale: scrollability, long translated labels, dialog/button visibility, cards/counters, and footer behavior.
- Keyboard-open behavior for login, recovery, password and future disease fields; validate `useKeyboardOverlap`/screen layouts on Android IME variants.
- Android system Back and gesture navigation at every capture step, including the two internal CaptureReview views; hardware/system Back behavior is explicitly handled in the wizard and needs device verification.
- Android location/camera runtime permissions, denial/permanent denial, disabled location services, camera absence, and returning from system settings. Native adapters are currently absent.
- Android edge-to-edge/status/navigation bars, light/dark system bars, safe areas and bottom navigation across gesture and three-button navigation modes.
- Noto Sinhala/Tamil glyph coverage, line height, wrapping and truncation on actual Android devices. Font files are present; runtime screenshot evidence is not part of this audit.
- TalkBack focus order, announcements for loading/errors, target size, contrast, and external keyboard/switch navigation.

No Android build, emulator session, or screenshot review was performed, so platform compatibility status remains **NEEDS TESTING**.

## Priority order for frontend completion

Priority is sequenced around product flow dependencies, and assumes no backend integration is started during this phase. Resolve design/spec inputs before implementing business rules.

1. **Confirm implementation constraints and source of truth.** Decide whether this repository must be converted to JavaScript or whether TypeScript is approved; acquire the approved Figma link/export and requirements v1.8. Resolve the screen list and status/action vocabulary before coding.
2. **Complete the capture UX contract and six-step UI.** Implement Start/Location/Photos/Disease & Symptoms/Validation/Review & Submit contents; automatic GPS and manual pin selection; explicit photo-quality guidance; validation presentation; review summary; and frontend-only action/result transitions where permitted. Define Android permission/error/empty/success UI. Keep save/sync capability clearly unavailable until local persistence is ready.
3. **Implement offline draft surfaces.** Drafts list and Draft Details/resume UX, then connect draft transitions to the capture flow when local persistence is approved. Include empty/loading/error/available states and unsaved/discard confirmation behavior.
4. **Implement Sync Center UX.** Queue list/detail/status, offline/online states, failed/success states and retry affordances. Requires defined local queue semantics; do not invent backend contracts during this screen phase.
5. **Complete observation browsing.** Observation Details, History row interaction and agreed filters/status rendering; connect Home recent item navigation consistently.
6. **Complete scope and map destinations.** Scope selection and a functional map presentation (including manual pin selection reuse). Depends on approved map/scope design and source/provider choice; UI can be structured before backend adapter work.
7. **Complete remaining More destinations.** Settings, Security, and generic Help & About; distinguish these from Profile’s Storage & Network Help route. Complete language persistence UX only when its intended local behavior is approved.
8. **Close existing screen gaps.** Remove sample-only production affordances where appropriate; finish auth/password/profile/task UI states and screen-specific loading/empty/error/success semantics. Preserve removed checklist behavior unless current approved requirements explicitly reinstate it.
9. **Design-system and localization pass.** Compare each screen and state to approved Figma; reconcile documented deviations; check all user-visible strings in English/Sinhala/Tamil, RTL assumptions (if any), and text expansion.
10. **Android and interaction verification.** Exercise each route and state on representative small/large Android screens, keyboard, system Back, permission outcomes, TalkBack, font scale, and safe-area/navigation modes. Mark screens NEEDS TESTING until evidence exists.

## Dependencies between screens

| Prerequisite | Dependent screens / reason |
|---|---|
| Approved requirements + Figma + JS/TS decision | All screens; controls field names, visual authority, implementation conventions and scope. |
| Capture Start/session flow | Location, Photos, Disease, Validation, Review; defines navigation and in-progress/resume behavior. |
| Location UI + location evidence model | Capture continuation and Review summary; manual pin picker also depends on a map component/provider decision. |
| Photos UI + photo quality guidance/check states | Capture Review summary and validation state; camera/gallery permission behaviors affect empty/error flows. |
| Disease/Symptoms fields + approved validation rules | Validation screen and Review summary. |
| Local persistence/draft behavior | Drafts, Draft Details, Capture resume after app restart, Home draft count and Profile unsent count. |
| Local sync queue semantics | Sync Center, Home pending/failed counters, offline/cached banners, Profile unsent count. |
| History source and record detail view model | Observation Details, History row interaction, Home recent-record link. |
| Scope source / map specification | Scope Select, Home Scope Summary interaction, task/map destination and manual map pin. |
| Auth/profile service behavior | Splash initialization, Login, recovery flow, Change Password, Profile and sign-out result states. |
| Localization and Android verification | All translated screens; especially bottom tabs, dense forms, banners, dialogs and capture wizard. |

## Exact implementation/navigation file index

- App bootstrap: `src/app/App.tsx`, `src/app/providers/AppProviders.tsx`.
- Navigation: `src/navigation/RootNavigator.tsx`, `src/navigation/MainTabNavigator.tsx`, `src/navigation/AuthNavigator.tsx`, `src/navigation/routes.ts`, `src/navigation/types.ts`, `src/navigation/screens/RoutePlaceholderScreen.tsx`, `src/navigation/screens/AuthPlaceholderScreen.tsx`.
- Authentication: `src/features/auth/navigation/AuthRoutes.tsx`; screens and components under `src/features/auth/screens/` and `src/features/auth/components/`; service ports `src/features/auth/authPort.ts`, `src/features/auth/recoveryPort.ts`.
- Home: `src/features/home/screens/HomeScreen.tsx`; data presentation `src/features/home/components/`; `src/features/home/homeSource.ts`, `src/features/home/useHomeSummary.ts`.
- Capture/observations: `src/features/capture/screens/CaptureScreen.tsx`; `src/features/observations/screens/CaptureStepScreens.tsx`, `LocationStep.tsx`, `captureWizard.tsx`, `ObservationHistoryScreen.tsx`; state/ports in `src/features/observations/capture/`; data types/hooks/repositories in `src/features/observations/`.
- Tasks: `src/features/tasks/screens/TasksScreen.tsx`, `TaskDetailsScreen.tsx`; `src/features/tasks/components/TaskCard.tsx`; `src/features/tasks/tasksSource.ts`, `useMyTasks.ts`.
- Map and More: `src/features/map/screens/MapScreen.tsx`, `src/features/more/screens/MoreScreen.tsx`.
- Profile: screens in `src/features/profile/screens/`; components in `src/features/profile/components/`; `src/features/profile/profileInfo.ts`.
- Shared UI: `src/components/`; tokens: `src/theme/`; translations: `src/i18n/locales/en.json`, `si.json`, `ta.json`.
- Product/frontend evidence: `src/features/observations/README.md`, `src/services/sync/README.md`, `assets/images/ASSETS.md`, `assets/fonts/FONTS.md`; generic root docs: `README.md`.

## Approval checkpoint

This file is an audit and implementation plan only. No screen implementation is included. After review/approval, implementation should proceed in the priority order above, preserving unrelated working-tree changes and confirming the JavaScript requirement and approved Figma/spec source first.
