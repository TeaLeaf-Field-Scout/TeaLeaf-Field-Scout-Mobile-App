# TeaLeaf Field Scout: Field Worker app

The mobile app of TeaLeaf Field Scout for field workers: capture tea leaf observations with the in-app camera and device location, see assigned tasks and view the current position on a map, in English, Sinhala or Tamil. It is a bare React Native app written in TypeScript. No backend is connected yet.

> **Project status: frontend in progress; not ready for production.**
>
> - **Done:** navigation and screens for the main flows, language selection, device GPS, in-app camera with a technical photo quality check, online/offline detection, and an online map preview (development and pilot only).
> - **In progress:** the capture flow ends at a review summary, nothing is saved or submitted, and several screens show sample data in debug builds or an "unavailable" state. An encrypted database foundation exists in code but is not accepted and no feature uses it.
> - **Planned:** backend services (including real sign-in), local persistence, sync, task completion, review requests, notifications, offline maps.
>
> A release build has no sign-in service, so it cannot get past the Login screen.

## Role

This repository serves one role, the **Field Worker**. The Division is set by a Supervisor or Administrator and is read-only in the app.

## Technology stack

Versions are the ones resolved in `package-lock.json`.

| Area | Technology | Version |
|---|---|---|
| Framework | React Native (bare, React Native Community CLI; no Expo), New Architecture enabled | 0.88.1 |
| UI library | React | 19.3.0 |
| Language | TypeScript | 6.0.3 |
| JavaScript engine | Hermes (enabled in the Android build) | bundled with React Native |
| Navigation | React Navigation: `native`, `native-stack`, `bottom-tabs` | 7.5.1, 7.21.0, 7.21.0 |
| State | Zustand | 5.1.0 |
| Server-state client (set up; no API connected) | TanStack Query | 5.107.1 |
| Map renderer | MapLibre (`@maplibre/maplibre-react-native`) | 11.5.1 |
| Map tiles (pilot) | OpenFreeMap, "Liberty" style (bundled copy) | online service |
| Translation | i18next, react-i18next (`en`, `si`, `ta`) | 27.1.1, 18.0.1 |
| Camera | `react-native-vision-camera` | 5.2.4 |
| Location | `@react-native-community/geolocation` | 3.4.0 |
| Connectivity | `@react-native-community/netinfo` | 12.0.1 |
| Preferences | `@react-native-async-storage/async-storage` | 2.2.0 |
| Files | `@dr.pogodin/react-native-fs` | 2.41.0 |
| Database (foundation only) | `@op-engineering/op-sqlite` with SQLCipher | 19.0.5 |
| Key storage (foundation only) | `react-native-keychain` | 11.0.0 |
| Icons | `lucide-react-native`, `react-native-svg` | 1.72.0, 15.16.1 |
| Tests | Jest, `@react-native/jest-preset`, react-test-renderer, sql.js | 29.7.0, 0.88.1, 19.3.0, 1.16.0 |
| Lint and format | ESLint, Prettier | 8.57.1, 2.8.8 |

**Map attribution is required.** The map must keep the credit for OpenStreetMap contributors and OpenMapTiles visible with its links. See [Privacy and legal](#privacy-and-legal).

## Getting started

### Prerequisites

| Tool | Requirement |
|---|---|
| Node.js | 22.11.0 or newer (`engines` in `package.json`), with npm |
| JDK | 17 (the toolchain set by the React Native Gradle plugin) |
| Android SDK | Platform 37, Build Tools 37.0.0, NDK 27.1.12297006 (minimum Android API 24, target 36) |
| Device | An Android device with USB debugging, or an emulator |

Set up the Android environment as described in the [React Native environment guide](https://reactnative.dev/docs/set-up-your-environment).

### Install and run (Android)

```sh
npm ci
npm start            # Metro, in its own terminal
npm run android      # build, install and launch, in a second terminal
```

For a device connected over USB, let it reach Metro on this computer (default port 8081):

```sh
adb reverse tcp:8081 tcp:8081
```

Repeat that command if the device reconnects. A new or updated native dependency needs a rebuild; reloading JavaScript is not enough.

### Windows long paths

The Android native build can fail when the repository path is too long. [`scripts/sync-to-tlb.ps1`](scripts/sync-to-tlb.ps1) mirrors the working tree into a short-path build copy:

- This repository stays the source of truth. Never edit files only in the copy.
- Run it with `-DryRun` first; `-Dest` chooses the folder.
- It does not copy `node_modules`, so run `npm ci` in the copy.
- It gives the copy a separate test application ID and app name.

### iOS

**iOS has not been built or tested.** The JavaScript is shared and an Xcode project is present, but a Mac with Xcode is needed, and at least this work remains:

- `pod install` has not been run (there is no `Podfile.lock`).
- `Info.plist` has a location usage description but **no camera usage description**, which iOS requires before the camera can be used.

## Configuration and data sources

There is no `.env` file, API base URL or API key. Each external source sits behind a port with a safe default. `__DEV__` (debug build) decides whether development samples and simulations are loaded.

| Data or service | Debug build | Release build | Real today? |
|---|---|---|---|
| Sign-in, offline unlock | Simulated; checks nothing | Unavailable | No |
| Password recovery | Simulated | Unavailable | No |
| Change password | Unavailable | Unavailable | No |
| Home summary (also used by Profile) | Labelled sample data | Unavailable | No |
| Tasks (assignments) | Labelled sample assignments | "No tasks available yet" | No |
| History, drafts, sync queue | Unavailable; samples through a preview control on History | Unavailable | No |
| Capture session | In memory | In memory | Lost when the app process ends |
| Disease and symptom options | Placeholder catalogue; symptoms empty | Same | No |
| Connectivity | Device state (NetInfo), with an optional override | Device state | Yes |
| Location | Device GPS, foreground only | Same | Yes |
| Camera and photo check | Device camera; temporary files in app storage | Same | Yes |
| Nearby place name | Bundled offline gazetteer | Same | Yes |
| Map | Online tiles | Online tiles | Yes (pilot only) |
| Language, remembered Worker ID | AsyncStorage | AsyncStorage | Yes |
| Offline map packs | Unavailable | Unavailable | No |

**Development panel.** Debug builds show a DEV panel while signed out. It chooses simulated sign-in and recovery results and can override the connection state; its default, "Device (real)", uses the phone's state. A debug-only Design Kit screen is also available.

**Connectivity limit.** "Online" means the phone reports a network connection, not that the internet is reachable. The library's reachability probe is switched off. See [docs/CONNECTIVITY.md](docs/CONNECTIVITY.md).

**Map switch.** `MAP_PREVIEW_ENABLED` in [`src/services/map/mapConfig.ts`](src/services/map/mapConfig.ts) is a literal in code, currently `true` under a development and pilot sign-off ([docs/MAP_SIGNOFF.md](docs/MAP_SIGNOFF.md)). No environment variable or runtime setting changes it.

## Scripts

| Command | Runs | Purpose |
|---|---|---|
| `npm start` | `react-native start` | Start Metro |
| `npm run android` | `react-native run-android` | Build and run on Android |
| `npm run ios` | `react-native run-ios` | Build and run on iOS (needs a Mac; not tested) |
| `npm test` | `jest` | Run the tests |
| `npm run lint` | `eslint .` | Lint |

There is no typecheck script; use `npx tsc --noEmit`.

## Architecture

```text
index.js             Registers the native adapters, then the app
src/
  app/               App root, providers, app constants
  navigation/        Root stack, auth stack, bottom tabs, route registry
  features/          One folder per area: auth, home, capture, observations, drafts,
                     tasks, map, scope, sync, profile, settings, more
  services/          camera, location, map, connectivity, preferences,
                     storage, workspace, api, sync (empty placeholder)
  components/        Shared UI
  theme/             Design tokens
  i18n/              i18next setup and the en, si, ta locale files
  store/             App state (Zustand)
  types/, utils/     Shared types and helpers
  dev/               Debug-only panels, simulations and trials
__tests__/           Jest suites (more sit beside the code under src/)
test-utils/          Test fakes and helpers
assets/              Fonts and images
android/, ios/       Native projects
scripts/             Build mirror and place-data tools
docs/                Design notes, sign-offs and reports
```

**Layering.** Screens in `features/` read data through ports (for example authentication, tasks, connectivity, location and the capture ports). Adapters in `services/` or in the feature implement them; `index.js` registers the native ones at start. Where nothing is registered, the default says "unavailable" or "unknown" and does not invent data. Debug-only code is loaded behind `__DEV__` checks.

**Shared components** keep screens short and consistent. Rules are in [docs/UI_PATTERNS.md](docs/UI_PATTERNS.md).

| Component | Use |
|---|---|
| [`InfoSheet`](src/components/disclosure/InfoSheet.tsx) | Occasional explanations, credits and notices in a bottom sheet |
| [`CollapsibleDetails`](src/components/disclosure/CollapsibleDetails.tsx) | Secondary fields that open in place |
| [`StatusWord`](src/components/common/StatusWord.tsx) | A number shown as a word |
| [`Switch`](src/components/common/Switch.tsx) | The only on/off switch, with a state word |

### Offline-first design (Planned)

> **Planned, not implemented.** The target is a local encrypted SQLite database, a durable outbox and idempotent sync. The proposal and its open decisions are in [docs/LOCAL_DB_DESIGN.md](docs/LOCAL_DB_DESIGN.md).

Today `services/storage` and `services/workspace` hold the SQLCipher adapter and key handling. No feature uses them, and the foundation is **not accepted** because of an unresolved native crash described in that document. No upload, retry or background sync exists. Debug builds hold a submission queue in memory (`services/sync`): it is lost when the app closes and nothing is sent.

## Field Worker flows

Based on the [frontend completion audit](docs/test-reports/FRONTEND_COMPLETION_AUDIT.md) (2026-11-24), updated with later changes recorded in [docs/DEVIATIONS.md](docs/DEVIATIONS.md) and the [batch reports](docs/test-reports/). **Implemented** means the interface works for the current scope; it does not imply a backend or database. **Partial** means part of the flow is missing. **Planned** means not built.

| Flow | Status | Notes |
|---|---|---|
| Splash, Login | Partial | Interface complete; no real sign-in service |
| Offline Login | Partial | Button shows only while offline; unlock has no real service; no expiry or revalidation |
| Remember Worker ID | Implemented | Only the Worker ID, kept across restarts; never a password |
| Password recovery, Change password | Partial | Screens and password rules; no service |
| Language (en, si, ta) | Implemented | Sinhala and Tamil text is provisional |
| Home | Partial | Sample data or unavailable; short layout |
| My Division | Partial | Read-only; no value from a service |
| Capture: location | Partial | GPS, retry and Open settings; one status line, figures under Details; no confirm step |
| Capture: manual map pin | Partial | Inspections only, offered when GPS fails; online map, development and pilot only; no boundary check |
| Capture: in-app camera and photo review | Implemented | Flash, aspect ratio, HD, blur, leaf guide, zoom, retake, remove; at most 10 photos |
| Capture: photo quality check | Implemented | Technical check with provisional thresholds and manual review |
| Capture: disease and symptoms | Partial | Required fields first, the rest under More details; symptom catalogue is empty |
| Capture: validation and review | Partial | Entries and the 5-to-10 photo count; summary with no save or submit |
| Duplicate warning | Planned | |
| Drafts | Partial | Read-only screens; nothing is saved |
| History, Observation details | Partial | No filters; details show as unavailable |
| Tasks list and details | Partial | Assignments per the contract; sample in debug, unavailable in release |
| Assignment routing and one active assignment | Partial | Inspection opens capture; kept in memory only |
| Task completion form | Partial | Inputs, photos and notes per the assignment; Division as the location; queued in memory, nothing sent; unavailable in release builds |
| Task target on map | Planned | |
| Map: current position | Implemented | Online only; accuracy, re-centre, optional foreground follow; pilot |
| Offline maps | Planned | [Design only](docs/MAP_OFFLINE_PLAN.md) |
| Sync Center | Partial | Lists work queued in memory on the phone (debug builds); no upload or retry |
| Profile | Implemented | Read-only; values are sample or unavailable; device rows collapsed |
| Settings, Security, Help and About | Implemented | Mostly static; secondary text collapsed |
| Review requests, revisions, notifications | Planned | |

## Privacy and legal

- **Synthetic data only** in tests, docs, fixtures and commit messages: no real coordinates, place names or road numbers ([CLAUDE.md](CLAUDE.md)). Run a secrets and privacy scan before each commit. Do not commit secrets, `.env` files, keystores, screenshots, logs or device evidence.
- **Map attribution.** The Map tab keeps a short "© OpenStreetMap" credit on the map; its information button opens the full line ("OpenFreeMap © OpenMapTiles Data from OpenStreetMap"), the links for [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [OpenMapTiles](https://openmaptiles.org/), the place-data credit and **Map privacy**. The capture-step map shows its credit and links with the map. Legal review of the wording and licence effects is pending.
- **Map privacy.** The tile provider and its content-delivery network can see the device IP address and the area being viewed. The app's notice states that the name, Worker ID, photos and GPS coordinates are not sent.
- **Tile host allowlist.** Map requests are limited to HTTPS on `tiles.openfreemap.org` ([docs/MAP_HOSTS.md](docs/MAP_HOSTS.md)). This is enforced in JavaScript; operating-system enforcement is an open item.
- **Place data** comes from GeoNames (CC BY 4.0, adapted for offline use) and Wikidata (CC0).
- **In-app camera only.** There is no gallery import, and the Android storage permissions are removed.
- **No AI diagnosis.** The photo quality check judges the picture, not the plant.

## Testing

```sh
npm test             # Jest
npm run lint         # ESLint
npx tsc --noEmit     # TypeScript check
```

- The Jest timeout is 15 seconds; see [docs/TESTING.md](docs/TESTING.md).
- Jest uses fakes for native modules and has no layout engine. A passing run does not verify camera, GPS, map, layout or screen-reader behaviour on a device.
- Device checks follow the [map device test procedure](docs/MAP_DEVICE_TEST_PROCEDURE.md) and the [map device checklist](docs/MAP_PHASE2_3_DEVICE_CHECKLIST.md). These records describe particular test runs and setups; read their authorisation limits before repeating them.
- Manual device checks use synthetic data. Anything that exposes real data, such as a real GPS reading, is never committed.

## Documentation

| Document | Content |
|---|---|
| [Deviations](docs/DEVIATIONS.md) | Intentional differences from the design and requirements; recent changes |
| [UI patterns](docs/UI_PATTERNS.md) | Shared components and screen rules |
| [Connectivity](docs/CONNECTIVITY.md) | Connectivity port, adapters and limits |
| [Local database design](docs/LOCAL_DB_DESIGN.md) | Proposal for offline storage and sync |
| [Assignment contract](docs/ASSIGNMENT_CONTRACT.md) | Draft contract with the supervisor web app: assignments, observations, review |
| [Decisions log](docs/DECISIONS_LOG.md) | Decisions taken, with their basis |
| [Testing notes](docs/TESTING.md) | Jest timeout and test data |
| [Map pilot sign-off](docs/MAP_SIGNOFF.md) | Approval scope, conditions and open items |
| [Map hosts](docs/MAP_HOSTS.md) | Hosts the map style contacts |
| [Map offline plan](docs/MAP_OFFLINE_PLAN.md) | Design only |
| [Map device test procedure](docs/MAP_DEVICE_TEST_PROCEDURE.md) | Authorised device test and results |
| [Map device checklist](docs/MAP_PHASE2_3_DEVICE_CHECKLIST.md) | Manual checks |
| [Frontend completion audit](docs/test-reports/FRONTEND_COMPLETION_AUDIT.md) | Screen-by-screen status |
| [UI declutter audit](docs/test-reports/UI_DECLUTTER_AUDIT.md) | Screen simplification |
| [Map final audit](docs/test-reports/MAP_FINAL_AUDIT.md) | Map feature status |
| [Batch 5 acceptance](docs/test-reports/BATCH_5_ACCEPTANCE.md) | Acceptance record and open items |
| [Manual checks pending](docs/MANUAL_CHECKS_PENDING.md) | Checks a person still has to do |
| [Batch progress](docs/BATCH_PROGRESS.md) | State of the batch run |
| [Batch run summary](docs/test-reports/BATCH_RUN_SUMMARY.md) | Batches 3 to 6: results, assumptions, open checks |
| [All test reports](docs/test-reports/) | Investigations, implementation and verification reports |
| [Native review: Batch 2 strings](docs/i18n/NATIVE_REVIEW_BATCH2_STRINGS.md) | Sinhala and Tamil review list |
| [Native review: Login strings](docs/i18n/NATIVE_REVIEW_LOGIN_STRINGS.md) | Sinhala and Tamil review list |
| [Native review: Map strings](docs/i18n/NATIVE_REVIEW_MAP_STRINGS.md) | Sinhala and Tamil review list |
| [Native review: Switch strings](docs/i18n/NATIVE_REVIEW_SWITCH_STRINGS.md) | Sinhala and Tamil review list |
| [Image assets](assets/images/ASSETS.md) | Provenance and rules for brand images |
| [Map module](src/services/map/README.md) | Provider, attribution and request policy |
| [Observations](src/features/observations/README.md) | Observation feature notes |
| [Place lookup](src/features/observations/place/README.md) | Offline place names |
| [Screen implementation plan](FRONTEND_SCREEN_IMPLEMENTATION_PLAN.md) | Earlier plan; out of date according to the completion audit |

## Known limitations and pending approvals

**Limitations**

- No backend, real sign-in, saved drafts, submission or sync.
- Sign-in state and an observation in progress are lost when the app process ends. Photo files can be left behind in app storage; the start-up scan only reports them.
- The Storage and Network Help text is out of date: it does not mention temporary photo files or the remembered Worker ID, and it says there is no real connection check.
- The map needs a connection. Messages for a view left blank after panning offline have no device verification recorded in the repository.
- After a system font-size change with the app open, visible text does not rescale at once.
- Screen-reader (TalkBack) behaviour and colour contrast have not been fully checked.
- Release builds are signed with the debug signing configuration; production signing is not set up.
- No release build of the database stack has been tested. iOS has not been built.

**Pending approvals and reviews**

| Item | Needed before |
|---|---|
| Backend contracts: identity, capture, tasks, review | Real data and sync |
| Local database design decisions and acceptance of the storage foundation | Persistence |
| Disease and symptom catalogue; photo quality thresholds | Final capture rules |
| Task report fields and duplicate-matching rules | Task completion, duplicate warning |
| Offline-access expiry policy | Offline Login |
| Production map provider, offline maps, the manual pin outside development and pilot | Anything beyond the map pilot |
| Legal review of map attribution; operating-system HTTPS enforcement | Production |
| Native-speaker review of Sinhala and Tamil | Release |
| Provenance statement for the newer brand images | Release |

## Licence and attribution

No licence is stated for this repository: there is no licence file and no `license` field in `package.json`, and the package is marked private. Third-party components keep their own licences. Bundled font licences (SIL Open Font License) are in [`assets/fonts/licenses`](assets/fonts/licenses/). Map and place-data credits are listed under [Privacy and legal](#privacy-and-legal).
