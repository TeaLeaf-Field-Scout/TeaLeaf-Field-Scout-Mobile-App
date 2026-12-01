# Intentional deviations from Figma / the requirements

## 2026-12-01 (Batch 7): Task completion form and Inspection manual pin

No Figma frame was supplied for these; existing components and patterns are used. Decisions: [log](DECISIONS_LOG.md), contract [0.5](ASSIGNMENT_CONTRACT.md).

| Screen | Change |
|---|---|
| Complete task | The "form isn't available" message is replaced (debug builds) by the form: a "kept only while the app is open" warning, the Division as the location, one field per input, photos (take, retake, remove; no quality check), notes, Finish task and Discard entries. After finishing it says the task is waiting on this phone. Release builds still show the message |
| Camera | Opened from a Task in Normal capture; "Preview" and the photo control return to the form |
| Task Details | A finished Task shows "Waiting on this phone" instead of Start, and no longer blocks other assignments |
| Sync Center | When the phone holds queued work it lists it ("On this phone, not sent") with its version and state, in place of "Sync isn't available yet" |
| Sign out | With Task entries or queued work, the dialog warns and asks twice; signing out deletes them and their photos |
| Location (Inspection) | When GPS fails and no GPS location is recorded: "Place pin on map", a full-screen map with the credit, Map privacy, Use this pin and Cancel. No coordinates are shown or typed there |

- The pin picker opens on a view of the whole island when there is no pin yet, so the worker has to zoom in. No boundary check is applied to the pin.
- Strings: new `capture.location.pin.*`, `tasks.complete.*`, `profile.logoutUnsentWork*`, `sync.phone*` and `sync.status.*` (en/si/ta, provisional): [review list](i18n/NATIVE_REVIEW_BATCH7_STRINGS.md).

## 2026-11-28 (batch run, Batch 6): shorter remaining screens

Follows the [declutter audit](test-reports/UI_DECLUTTER_AUDIT.md) in its ranking order. Existing testIDs are kept except where an element was dropped.

| Screen | Change |
|---|---|
| Change password | The second "Cancel" button is gone (App Bar Back stays). The five rules and progress are unchanged |
| Photo quality review | Position, photo, result, sentence and actions. Mode, reviewed count and criteria under "Why" (open by itself for a Failed photo); "technical check only, no diagnosis" behind the information button |
| Photo check (running) | Spinner, heading, progress, Cancel. Mode, sentence and photo list under "Details" |
| Photos reviewed | Mode and the closing sentence behind the information button |
| Captured photos | Mode and note behind the information button beside "Photo i of N" |
| Camera | The leaf-guide words show until the first photo; the guide square and every control are unchanged |
| Sync Center | Offline title only (text behind the information button); the upload/review caption behind another; no thumbnails or photo counts on rows |
| Help & about | The steps open under "How an observation works"; the build type is one line |
| My Tasks | No "Assignment" caption (still spoken with the chip) and no chevron |
| Drafts | No thumbnail, "Draft" badge (still spoken) or photo count |
| Draft details | Local ID and last-edited time under "Details" |
| Storage & network help | Five closed headings |
| Settings | The "No other settings yet" notice is gone |
| Security | The device rows open under "This device" |
| Forgot password | Shorter, still conditional, introduction |
| Verify code, Password reset | The demonstration notice shows in debug builds only (release has no demonstration adapter) |

**Left unchanged on purpose:** Set new password (the audit's savings were already in place); Login (the owner chose its look on 2026-11-23); More (one-line link rows keep their chevrons, Settings and Security stay separate, removing a row would remove a way in); Language sheet (a second sheet on top of a sheet was not worth one line); My Division and the Security note (messages that must stay visible); Splash, Map (done earlier) and Observation details.

**Large-text fixes from the device check:** screen titles may wrap to two lines on pushed screens, the auth screens and the wizard (before: "…"); a long form-field label wraps and leaves room for the required mark; photo-criterion names sit above their badge.

Strings: new and changed keys (en/si/ta, provisional): [review list](i18n/NATIVE_REVIEW_BATCH6_RUN_STRINGS.md).

## 2026-11-28 (batch run, Batch 5): shorter Home, Profile, Disease & Symptoms, History and Task Details

Follows the [declutter audit](test-reports/UI_DECLUTTER_AUDIT.md) and the owner's rulings. Existing testIDs are kept except where an element was dropped (listed).

| Screen | Moved or hidden | Still visible | Dropped | New testIDs |
|---|---|---|---|---|
| Home | Sample sentence, "scope last verified" (online only) and the counts explanation behind information buttons | App bar with language, Profile and **Log out** (owner ruling), "Sample data", Estate and Division, New observation, the three counters as one short strip (a failed count in red), My Tasks, two recent records with their supplied status chip; offline: banner and "not rechecked" line | Third recent record, thumbnails, date lines (still read aloud) and chevrons on recent rows; counter icons | `home-scope-info`, `home-disclaimer-info`, `home-sample-banner-info` |
| Profile | Device card, help row, the longer read-only text and the tokens note under "Device and storage" | Worker ID, role, Division, "Read-only. To change these details, contact an Administrator.", Change password, Sign out | The "Profile details are read-only" title (replaced by the one line) | `profile-device-details`, `profile-banner-note`, `profile-sample-banner-info` |
| Disease & Symptoms | Symptoms, leaf surface, spread pattern, lesion colour, affected area, notes and the provisional note under "More details"; it opens by itself for a message inside or an empty mandatory lesion-colour description | Suspected issue and severity (required), the issue description when Other | Character counts while a field is empty | `details-form-more` |
| History | | Title, date line, **Upload** and **Review** chips | Record count header, photo counts, thumbnails | |
| Task Details | | Each field is one "label, value" line; the status chip sits beside its label | | |

- The My Tasks subtitle now reads "Assigned by your supervisor" (assignments are not only inspections).
- The audit's "2 due soon" on Home and "dates in words" on History are not done: the app has no rule for "soon" and History receives date text ready-made.
- Strings: new and changed `home.*`, `profile.*`, `details.moreDetails` (en/si/ta, provisional): [review list](i18n/NATIVE_REVIEW_BATCH5_RUN_STRINGS.md).

## 2026-11-28 (batch run, Batch 4): shorter Inspection wizard, photo counter and 5-to-10 limit

Follows the [declutter audit](test-reports/UI_DECLUTTER_AUDIT.md) and the owner's rulings. Existing testIDs are kept.

| Screen | Moved or hidden | Still visible | New testIDs |
|---|---|---|---|
| Every wizard step | The "Not saved" title and body are behind an information button; the App Bar back arrow is gone while the footer Back is on screen (it returns when the keyboard hides that footer, and when there is no session) | "Not saved yet" under the stepper | `capture-not-saved-info` |
| Start | Purpose detail behind an information button; the six steps under "How an observation works" | Purpose, "Not saved yet", Start or Continue / Discard | `capture-purpose-info`, `capture-how-it-works` |
| Location | Evidence rows, the "recorded, not saved" sentence and the explanation under "Details"; the "not a verified address" text behind an information button on Nearby place; the marker caption and nearby road behind one on Location preview | Map, map privacy link, attribution and both credit links, Update my location, accuracy warnings (now above the status), permission messages and Open settings, the low-accuracy candidate with its figures, one status line "Location recorded · Good · Device GPS", nearby place name and its data credit | `capture-location-details`, `capture-location-recorded-note`, `capture-place-info`, `capture-map-info` |
| Photos | The progress line under the review button moved next to the reason Next is locked | Counter "2 of 5 photos" (always, also at 0), camera messages, "Maximum of 10 photos reached" at the cap | `capture-photos-max` |
| Validation | The "Not checked yet" box is one line | Counter, one list of items to fix (now including missing photos), Edit | `capture-validation-photos` |
| Review & Submit | All rows under "All entries" (open by itself while anything is missing); the long notice sentence inside it | Heading, "Review only: not saved or submitted", one summary sentence (issue, severity, photos, location), Discard | `capture-review-summary`, `capture-review-all`, `capture-review-body` |
| Camera, Captured photos | | At 10 photos the shutter and "Add more" are disabled with the reason; retake still works | `camera-max-warning`, `photo-preview-max` |

- The map card keeps its "Location preview" heading (the audit counted it as secondary): it names the card for a screen reader and holds the information button.
- Validation checks the photo count now. It still checks nothing about location or duplicates, and Continue is never blocked.
- Strings: new and changed `capture.*` and `details.validation.*` (en/si/ta, provisional): [review list](i18n/NATIVE_REVIEW_BATCH4_RUN_STRINGS.md).

## 2026-11-28 (batch run, Batch 3): assignments, routing by type, one active assignment

Follows [assignment contract](ASSIGNMENT_CONTRACT.md) 0.4. No screen outside the list below changed.

- **Model.** An assignment has a type (Inspection or Task), title, category (Task), estate, Division, supervisor instructions, priority, due date and, for a Task, requirements (inputs with Required, photos mode and minimum, notes mode). The earlier view fields "reference" and "text location" are gone and "task type" is now the type. The source is still read-only; the labelled sample stays debug-only and a release build still says "No tasks available yet".
- **Samples.** Four assignments, all "Assigned": one Inspection (past due date, to show the label) and three Tasks (photos required with a minimum of 5 and notes optional; photos not required; notes required).
- **My Tasks card.** The detail line reads type, Division and due date. The status chip now shows because the samples supply a status.
- **Task Details.** One card: title with an ⓘ (the "only your own assignment" note moved there), type, category (Tasks), Division (read-only), priority, due date with an "Overdue" label from the device clock, status as received. Instructions are collapsed. A "What you need to submit" line built from the requirements. Start or Continue. The "Task details" and "Your assignment" headings are gone; testIDs `task-details-task`, `task-details-assignment`, `task-details-status`, `task-details-due` and `task-details-task-type` are kept (new: `-category`, `-division`, `-overdue`, `-instructions`, `-summary`, `-start`, `-blocked`, `-capture-busy`, `-info`).
- **Routing.** An Inspection opens the existing capture wizard at Location and the observation carries the assignment ID. A Task opens the new **Complete task** screen (route `CompleteTask`), which shows the requirements line and says the form is not available. A Task asks for no GPS.
- **One active assignment** (contract 3.27): while one is active the others show why and their button is disabled. An observation already in progress also blocks starting an Inspection. In memory only.
- **Strings.** New `tasks.*` and `routes.completeTask` (en/si/ta, provisional): [review list](i18n/NATIVE_REVIEW_BATCH3_RUN_STRINGS.md).

## 2026-11-26 (Batch 2b, part 2): Map tab, blank view after panning

- Device finding (2026-11-26): offline, with a cached first view, the slow-load timer ended at the first render, so panning into uncached areas left a blank map with no message and no Retry.
- Fix, Map tab only: the map now listens to MapLibre's per-frame events (`onDidFinishRenderingFrame`: something visible is still missing; `onDidFinishRenderingFrameFully`: nothing is). No press or region handler was added.
  A view that stays incomplete for `MAP_SLOW_LOAD_MS` (15 s, measured from the first missing frame) shows "Map is taking longer than usual" with Retry; a full frame removes it. A changed connection restarts the wait.
- **Behaviour change:** while offline, a map that has already rendered now shows "Map needs an internet connection" with Retry at once, over the map (the tiles that are there stay visible). Before, a rendered map showed nothing.
  Retry while still offline keeps the map; once a connection is back it loads a fresh map, **centred on your position again** (a panned-to view is not restored).
- The slow and offline messages (also on the first load) now sit at the top of the map and above the details card, so the card cannot cover Retry. No new strings. The Capture-step map is unchanged.

## 2026-11-26 (Batch 2b, part 1): real connectivity with NetInfo (owner approved)

- Added `@react-native-community/netinfo` 12.0.1 (MIT, exact pin) behind the ConnectivityPort (`netInfoConnectivityPort.ts`, registered in `index.js`). Online when connected, offline when not, `unknown` only until the first answer.
  This replaces the 2026-11-25 item 4 note "no real adapter yet": the Offline Login button and the offline notices now follow the phone, in release builds too.
- **The library's reachability probe is switched off** (`reachabilityShouldRun: () => false`): by default it requests a Google address, which the one-approved-host rule forbids. `isInternetReachable` is not read.
  So **"connected" does not guarantee internet** (see `docs/CONNECTIVITY.md`).
- The build merges `ACCESS_WIFI_STATE` and `ACCESS_NETWORK_STATE` (install-time permissions, no prompt). The Wi-Fi details the library returns are not read or kept.
- DEV panel: the connection control is now an override with a new default choice **"Device (real)"**; it used to replace the connection state and start at Online. Release builds ignore the override.
- iOS: `pod install` was not run (no Mac).
- No new strings.

## 2026-11-25 (Batch 2, item 1): My Division is read-only

- "Select division" is now "My Division" everywhere: the route title, the More entry, the screen title and its notice (en/si/ta, provisional Sinhala and Tamil, on `docs/i18n/NATIVE_REVIEW_BATCH2_STRINGS.md`).
  The route (`ScopeSelect`) and the testIDs (`more-scope`, `scope-unavailable`, `scope-current`) keep their names.
- The screen has no picker and no change control (it never had one). Its text now says the division is set by a Supervisor or Administrator and cannot be changed in the app
  (PDF v1.9 s2). "Current scope" became "Your division".

## 2026-11-25 (Batch 2, item 2): sample Tasks are debug-only

- The labelled sample Tasks source was the default in every build. Now it is the default only in debug builds (`__DEV__`). In a release build with no Tasks service the My Tasks tab and
  Task Details say "No tasks available yet" (new `tasks.unavailableTitle` / `unavailableBody`, en/si/ta, provisional) and show no sample tasks. This is a new `unavailable` result, not an empty list.
- The "Sample data" banner shows only while the sample is the active source. `setTasksSource` still replaces the source (tests, and the approved adapter later); the sample file stays for debug and tests.

## 2026-11-25 (Batch 2, item 3): Remember Worker ID survives a restart (AT-03)

- With "Remember Worker ID" ON, a SUCCESSFUL login now keeps ONLY the Worker ID on the phone, and it is restored after a restart: the Login field is pre-filled and the checkbox is on.
  Before, it lived in memory only. It is a non-secret identifier: never a password, token, session or code, and never an offline permission (PDF v1.9 s4, s6.1, glossary, AT-03):
  restoring it only fills the field, signs nobody in, and Offline Login is unchanged.
- Rules: after logout the ID stays; turning Remember OFF clears the stored ID at once; a failed login or an offline unlock changes nothing stored; turning Remember ON stores nothing until a login succeeds.
- Storage: the existing AsyncStorage (already used for the language) behind a small port, `src/services/preferences/rememberedWorkerId.ts` (`RememberedWorkerIdPort`, one key, the bare ID, checked: 1-64
  characters, no control characters). The port and its adapter are outside `features/auth`, so the auth feature still touches no storage. AsyncStorage is a plain, unencrypted store, which is acceptable for a non-secret
  identifier; anything secret must use the protected store instead.
- Two existing pins changed on purpose: the auth store now has a `hydrateRememberedWorkerId` action, and "AsyncStorage is used only by the language file" became "by the language file and the Worker ID file".
- No new strings. Not verifiable without a device: restoring after a real process kill.

## 2026-11-25 (Batch 2, item 4): ConnectivityPort (real detection is blocked on a dependency)

- The connectivity abstraction is now the `ConnectivityPort` (`getState`, `subscribe`, optional `refresh`); `ConnectivitySource` and `setConnectivitySource` remain as aliases. `recheckConnectivity()` asks the port to read the network
  again (used by the Retry buttons). The DEV-panel simulation is one adapter (it gained `refresh`). Consumers already read the port: Login (the Offline Login button only while offline, and the offline banner), Forgot password,
  Home, Sync Center and the Capture-step map. `unknown` is never treated as offline. Tests drive each consumer through online, offline, online with a fake port (`test-utils/fakeConnectivity.ts`).
- **No real adapter yet:** `@react-native-community/netinfo` is NOT installed and was not added. In a release build the state therefore stays `unknown`, so **the Offline Login button can never appear**, and no offline notice is shown.
  The install command, the native rebuild steps and what stays broken until then are in `docs/CONNECTIVITY.md`; the dependency needs separate approval.
- No new strings.

## 2026-11-25 (Batch 2, item 5): Map tab offline and slow-load messages

- The device check showed a blank map with no message and no Retry when no tiles could load. Now, on the Map tab only:
  - **Offline** (ConnectivityPort says `offline` and the map has not rendered): "Map needs an internet connection" (the existing "Your position is not affected" text as the body) with **Retry**. Retry re-checks the connection
    (`recheckConnectivity`), then reloads the map; if the phone is still offline the message stays. No map request is made while offline.
  - **Slow**: the map is "loaded" only when MapLibre reports it has RENDERED (tiles drawn), not when the style has loaded. If that has not happened after `MAP_SLOW_LOAD_MS` (one constant, 15 s) the message
    "Map is taking longer than usual" and Retry show. Retry also re-checks the connection first.
  - Both messages go away when the map renders (or the connection returns). The details card and the credit with its ⓘ stay on screen in every state.
- The Capture-step map is unchanged (it still treats "style loaded" as loaded and keeps its own immediate retry).
- New strings `map.tab.offlineTitle`, `map.tab.slowTitle` (en/si/ta, provisional Sinhala and Tamil).
- Not verifiable without a device: whether `onDidFinishRenderingMapFully` fires on a healthy map on this MapLibre version (if it did not, the slow message would show on a working map after 15 s), and the offline behaviour
  until a real connectivity adapter exists (state `unknown` never shows the offline message; only the slow message can appear).

## 2026-11-25 (Batch 2, item 6): Open settings in the Location step, Tasks offline, Profile loading

- **Capture Location step:** when the location permission is denied or blocked the step now offers the same **Open settings** button as the Map tab (shared `OpenSettingsButton`, testID `capture-location-open-settings`), under the
  existing permission message (en/si/ta, unchanged). The Map tab uses the same component and keeps its testID `map-open-settings`. The step's header comment no longer says it has no settings link. No manual pin is added.
- **Tasks tab:** a short offline notice (`tasks-offline`, new `tasks.offlineTitle` / `offlineBody`) when the ConnectivityPort says offline. It never hides a list that is already loaded, and `unknown` is not offline.
- **Profile:** while the Home data loads there is a loading indicator (`profile-loading`, new `profile.loading`), and the Scope and Unsent records rows say "Loading…" instead of a false "Not available".
- New si/ta strings are provisional (`docs/i18n/NATIVE_REVIEW_BATCH2_STRINGS.md`).

## 2026-11-25 (UI fix): Login Remember row is the short label only; one shared slide Switch

- **Login Remember row.** The helper line and the ⓘ button (added 2026-11-24, next entry) are removed in every language and at every font size. The row shows only
  "Remember Worker ID" (or its Sinhala/Tamil label) and its checkbox. English at the default size still shares a row with "Forgot password?"; other cases stack them.
  Keys removed from en/si/ta: `auth.login.rememberMeHelper`, `rememberInfoLabel`, `rememberInfoClose` (nothing else used them; key sets still identical).
  **No requirement asks for a visible "only the Worker ID is remembered" notice**: PDF v1.9 s4/s6.1/Appendix B and AT-03 require the behaviour (safe identifier only, no
  plaintext password, not offline permission), not a message, and no other repo requirement note does either. So the sentence was not moved anywhere. The behaviour is unchanged
  (Worker ID in memory only, never the password). Tests that pinned the helper or the ⓘ were updated; the new checks assert the row has no helper and no ⓘ in en/si/ta at
  default and large font (`__tests__/loginNoCut.test.tsx`).
- **Follow my location is a proper slide switch.** A visible track in both states (OFF: the neutral control colour `border.strong`, at least 3:1 against the white card, thumb at the
  start; ON: green action colour, thumb at the other end), plus a state word "On" / "Off" beside it so the state is not colour-only. The target is at least 48 dp, the control
  is role "switch" with a checked state, and the behaviour is unchanged (default OFF, stops on leaving the tab, Home and sign-out, positions in memory only).
- **One shared component.** `src/components/common/Switch.tsx` is the only switch in the app (a test scans `src/` for the stock React Native `Switch`). Screens touched: Map tab
  (Follow my location). No other screen had a switch: Settings holds only the language list, and the camera Flash/HD/Blur/Leaf Guide controls are mode chips with their own
  state text (PDF v1.7 controls), not switches, so they are unchanged.
- **New strings** `switch.on`, `switch.off` (en/si/ta, provisional Sinhala and Tamil): `docs/i18n/NATIVE_REVIEW_SWITCH_STRINGS.md`.
- Not verifiable without a device: how the track and thumb look in sunlight, and TalkBack's wording for the switch.

## 2026-11-24 (UI declutter batch 1): Login, nothing cut at font scale 1.3

On a device (Redmi 13C, font scale 1.3) the Tamil Login showed the "Remember" helper cut mid-word and the Worker ID placeholder ellipsized.

- **Remember helper.** Wherever the label and the helper used to stack (Sinhala, Tamil, and English at large text), the long helper line is no longer
  shown inline. The short label "Remember Worker ID" stays visible, with a 48 dp ⓘ (`InfoSheet`) beside it that opens the full text. English at
  the default size is unchanged (one row, no helper, no ⓘ).
- **Tamil helper text completed.** The string itself ended mid-word ("...வைத்திரு"); it now ends "...வைத்திருக்கவும்" (provisional).
- **Placeholders.** The Sinhala and Tamil Worker ID placeholders are shorter again (they were still ellipsized). English is unchanged.
- **Kept:** the scroll fallback (about 70 px of scroll in Tamil at 1.3 is acceptable), the measure-and-step-down tagline, Offline Login visibility, Remember Me
  (safe Worker ID only, in memory), every testID (`login-remember` is unchanged; the new ones are `login-remember-info-*`).
- **New strings** `auth.login.rememberInfoLabel`, `rememberInfoClose` (en/si/ta). Review list: `docs/i18n/NATIVE_REVIEW_LOGIN_STRINGS.md`.
- Tests that pinned the old Tamil helper, the old Sinhala and Tamil placeholders and the inline helper were updated to the new text and behaviour; none was weakened
  (the "no text cut" checks are new in `__tests__/loginNoCut.test.tsx`).

## 2026-11-24 (UI declutter batch 1): Map tab

The owner asked for fewer details per screen (`docs/test-reports/UI_DECLUTTER_AUDIT.md`). Behaviour of GPS, Follow and the map is unchanged.

- **Credit moved onto the map.** The text blocks under the map are gone (marker caption, "Nearby road", attribution line, both credit links,
  Map privacy link). A short "© OpenStreetMap" (always visible, own background, under the card so the card never hides it) and an ⓘ
  (`InfoSheet`) replace them. The sheet holds the sentence "This map shows your current position. Nothing is recorded.", the full attribution line,
  BOTH credit links, the place-data credit (GeoNames, Wikidata) and the Map privacy link: everything is one tap away. The Capture step is unchanged.
- **Wording.** The sentence "never changes a recorded location" is gone (`map.readyBody`, and the old caption); "Device GPS" no longer appears on the Map tab.
- **Collapsed card:** nearby place name, the accuracy as a WORD (Excellent / Good / Fair / Poor / Very poor / Not reported, from the existing
  provisional bands in `locationAccuracy.ts`, no new threshold), refresh, chevron, Follow. A failed update and a low-accuracy warning stay visible.
- **Expanded card, in order:** nearby place, nearby road (moved here from under the map), latitude, longitude, accuracy in metres, low-accuracy
  warning, settings shortcut (moved into the card). The provenance row and the "circle note" paragraph are gone from this card (the warning
  still says the circle is not certainty).
- **Warning now also at Fair (20-50 m).** It showed only for Poor and worse before; the owner asked for "fair or poor".
- **Height cap.** The card is capped by the measured map area (not half the window) and its content scrolls inside it, so it cannot cover the page
  header, the title or the status bar at font scale 1.3 in en, si, ta (the 2026-11-24 device run showed it did in Tamil and Sinhala). Jest
  checks the computed sizes; the real fit needs a device.
- **Loading and failure:** a centred "Loading map…" box with a 10-20 s hint; slow load and failure show a short message with Retry (the credit stays reachable).
- **Re-centre** is always visible (it was never hidden; the device checklist wording said it appeared after a pan).
- **New strings** under `map.*` (en/si/ta, provisional Sinhala and Tamil, on `docs/i18n/NATIVE_REVIEW_MAP_STRINGS.md`).
- Shared components used: `InfoSheet`, `StatusWord` (`docs/UI_PATTERNS.md`).

## 2026-11-23 (map): Map tab layout and wording

- The Map tab no longer scrolls: with a position it is a full-height, pannable map with a re-centre control and a collapsible bottom card (`AppScreen bare`). Without a position it is a short scrolling page. The Capture-step preview is unchanged.
- The Map tab says "current position" and "Nothing is recorded" (it records nothing); the Capture step still says "recorded location". Own strings under `map.tab.*`.
- Latitude, longitude, accuracy rows and the "Nearby place" card moved into the expanded part of the details card; the one-line summary (accuracy and provenance) and the accuracy warning are always visible.

## 2026-11-23: Splash, Login and launcher icon restyle (owner decision)

The owner asked for a new look that is NOT in the approved Figma. Behaviour is unchanged.

| Area | Deviation |
| --- | --- |
| Splash | New photo background (`assets/images/brand/login-splash-background.jpg`) under a dark gradient, and the glossy leaf icon as the logo. Brand name, "Welcome!", tagline, loading indicator and the error state are kept. No language selector (by decision). |
| Login layout | Photo background, leaf icon + live-text wordmark, tagline block (eyebrow, headline, accent bar, subtitle), a white "Welcome Back" card, a "Secure Access" strip and three feature items. These marketing blocks are hidden while the keyboard is open. |
| Login footer | The pinned footer is gone. Log In (online) or Offline Login (offline) now sits inside the card; the whole page scrolls above the keyboard. The 24 dp form shift and the footer padding rules no longer apply. |
| Labels | "Sign in" is now "Log In" (with an arrow). Remember label is "Remember Worker ID". "Worker ID" is unchanged. It still stores only the Worker ID, never the password. |
| Icons | New approved additions to the icon registry: id-card, arrow-right, shield-check, leaf, chart-column, heart. |
| Launcher icon | Glossy leaf, fit-in-circle on the 66 dp safe circle, cream background #F6F8F4; adaptive, legacy and round mipmaps. iOS AppIcon set prepared, not built. |
| Native launch | `windowBackground` is a minimal dark green (#214622) colour only; no photo drawable. |
| Strings | New en/si/ta strings under `auth.login`. Sinhala and Tamil are provisional and need native-speaker review. |

Unchanged: language globe and sheet on Login, online/offline indicator, Offline Login visible only offline, every error message, Forgot password navigation, all authentication logic.

Asset provenance is recorded in `assets/images/ASSETS.md` (owner has not yet supplied the provenance line).

## 2026-11-23 (later): Login compacted to fit one screen (owner tweak after the device screenshot)

The design is unchanged. What changed:

- **"Secure Access / Authorized company personnel only" strip removed**, with its two strings in en/si/ta (key sets still identical).
- **Sizes come from the window** (`src/features/auth/components/loginMetrics.ts`): between a 640 dp and an 800 dp tall window the spacing, headline (20-22 dp), subtitle (13 dp), brand wordmark, feature tiles (32-36 dp, caption labels) and card gaps shrink smoothly. The card padding is 16 dp.
- **Remember Worker ID and Forgot password? share one row** at the default text size on a phone at least 340 dp wide. In that row the helper line ("Keep my Worker ID while using the app") is not shown. At a large text size or on a narrower screen the earlier stacked layout with the helper returns.
- **Scrolling stays as a safety net**: the content container grows to fill the screen (`flexGrow: 1`, the top, card and feature groups spread over any free height) and scrolls only when needed (large text, Sinhala/Tamil, a small phone, the Offline banner, the keyboard). With the keyboard open the tagline and features still hide and Log In stays reachable.
- Touch targets are unchanged (all interactive controls >= 48 dp); the feature items are not interactive.

**Fit is checked on the device.** The unit tests check the sizing rules and a height model (a design budget, not a measurement); jest has no layout engine, so a real "no scroll" check needs the phone.

## 2026-11-23 (later): Tamil / Sinhala rendering fixes on Login (owner report with a device screenshot)

- **Letter spacing is Latin-only.** `textStyle` returns `letterSpacing: 0` for Tamil and Sinhala (it split glyph clusters). `AppText` has new `tracking` and `uppercase` props that apply only to English text; the Login eyebrow and the Splash tagline use them. The Latin "FIELD SCOUT" wordmark keeps its tracking in every language. No `textTransform: uppercase` on Indic text.
- **Remember Worker ID / Forgot password?** share one row only in English at the default text size on a phone at least 340 dp wide. Tamil and Sinhala stack them (with the helper line); the shared row also wraps, keeps the label at 60% of the row at least, and the link never shrinks.
- Feature labels get a taller line (20 dp) in Tamil and Sinhala.
- Translations were NOT changed.
