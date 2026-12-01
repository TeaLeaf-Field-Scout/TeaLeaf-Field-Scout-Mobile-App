# UI declutter audit

Date: 2026-11-24. Branch `map/complete-phase2-3`, HEAD `61fbafe`. Read-only audit: no code, device or Git changes.
Goal: a field worker (outdoors, sun glare, one hand, often large font, en/si/ta) sees fewer details per screen.
Synthetic data only (CLAUDE.md). The device run used for observations is not quoted with any real value.

## 0. Method, counting rule, legend

- **Source:** every screen's JSX and its translation strings (`en.json`), extracted per file, plus the 2026-11-24 device screenshots for Home, Login, Map and Capture. Sub-components are included (for example `MapDetailsCard`, `DetailsForm`, `CameraControls`).
- **Counting rule:** one *element* = one visible text block, number, badge, button, link, switch, or meaningful icon. A label + value row counts as 2. Decorative backgrounds and the shared bottom tab bar (5 icons + 5 labels = 10 on each tab screen) are **not** counted. The count is for the **typical loaded state**, not every state. Counts are **estimates from reading the code**, not measured on a device.
- **Classes:** **P** primary (the one main thing), **N** needed often, **S** secondary (expander / Details / ⓘ), **T** technical (ids, coordinates, raw numbers, timestamps; on request, or as words), **R** redundant (shown twice), **M** mandatory (PDF v1.9, legal or safety). An **M** element is never removed, only placed.
- **Wording rule used throughout:** "Details" = an in-place expander (Android: one tap, no new screen). "ⓘ" = a small info button that opens a bottom sheet, for explanations.

### M (mandatory) elements that must survive every redesign

| M item | Source | Where it lives |
|---|---|---|
| Map attribution line, both credit links (OpenStreetMap contributors, OpenMapTiles), Map privacy link | ODbL / provider terms, MAP_SIGNOFF | Visible under every map, collapsed and expanded (device-verified) |
| Place-data attribution (GeoNames CC BY, Wikidata CC0) | licence | Next to the nearby-place name |
| Low-accuracy and "accuracy not reported" warnings; permission-denied message + Open settings; location-failed warning | PDF MOB-GPS-05, AT-13 | Visible whenever they apply, even if a card is collapsed |
| Division, read-only | PDF v1.8 s2 | Home, Task details, Profile |
| Task Category, read-only | PDF v1.8 s3.2 | Task details |
| Upload status and Review status as two separately labelled chips | PDF s20, AT-19 | Every record row (History, Drafts if shown, Sync) |
| Camera controls Flash, Aspect Ratio, HD, Blur (word "Blur"), Leaf Guide, Zoom, thumbnail+count, shutter, Next/Preview; mode clearly identified | PDF v1.7 s3, MOB-CAM-08..10 | Camera screen |
| Remove-photo confirmation, Keep/Remove | PDF MOB-CAM-05 | Dialog |
| Password Requirements checklist with "N of 5" progress and "All requirements met" | PDF C2 | New-password screens |
| Language control top-right with bottom sheet; selected = green border + check | PDF s7 | Login, Home |
| Splash content (logo, name, Welcome!, message, loader) | PDF 8.1 | Splash |
| Offline Login button only while offline; Remember Me (safe ID only) | PDF s6, v1.9 s6 | Login |
| "No AI / technical check only" statement for photo quality | PDF s10 | ⓘ on the quality screens |
| Profile has no edit controls and states changes go through an Administrator | PDF MOB-PROF-02 | Profile (one short line) |

## 1. Ranked by clutter (most elements first)

Before = typical loaded state, after = proposed. Estimates.

| Rank | Screen | File | Before | After | Change |
|---|---|---|---|---|---|
| 1 | Capture: Location step (recorded) | `observations/screens/LocationStep.tsx` | 43 | 16 | -27 |
| 2 | Home | `home/screens/HomeScreen.tsx` | 41 | 21 | -20 |
| 3 | Capture: Review & Submit | `observations/screens/CaptureStepScreens.tsx` | 38 | 14 | -24 |
| 4 | Map tab, details expanded (collapsed: 17 -> 12) | `map/MapLocationPanel.tsx`, `MapDetailsCard.tsx` | 33 | 17 | -16 |
| 5 | Capture: Disease & Symptoms | `CaptureStepScreens.tsx`, `details/DetailsForm.tsx` | 29 | 15 | -14 |
| 6 | Profile | `profile/screens/ProfileScreen.tsx` | 28 | 15 | -13 |
| 7 | Login (online) | `auth/screens/LoginScreen.tsx` | 27 | 15 | -12 |
| 8 | Change Password (field focused) | `profile/screens/ChangePasswordScreen.tsx` | 26 | 24 | -2 |
| 9 | Photo quality review (one photo) | `camera/quality/PhotoQualityReviewView.tsx` | 24 | 10 | -14 |
| 9 | Observation History (3 rows) | `observations/screens/ObservationHistoryScreen.tsx` | 24 | 12 | -12 |
| 9 | Capture: Start | `capture/screens/CaptureScreen.tsx` | 24 | 8 | -16 |
| 12 | Set new password | `auth/screens/SetNewPasswordScreen.tsx` | 24 | 22 | -2 |
| 13 | Task Details | `tasks/screens/TaskDetailsScreen.tsx` | 23 | 14 | -9 |
| 14 | Sync Center | `sync/screens/SyncCenterScreen.tsx` | 22 | 12 | -10 |
| 14 | Help & About | `settings/screens/HelpAboutScreen.tsx` | 22 | 10 | -12 |
| 16 | My Tasks list (3 cards) | `tasks/screens/TasksScreen.tsx`, `TaskCard.tsx` | 21 | 13 | -8 |
| 17 | Camera | `camera/CameraScreen.tsx`, `CameraControls.tsx` | 18 | 17 | -1 |
| 18 | Captured photos review | `camera/CapturedPhotosScreen.tsx` | 17 | 11 | -6 |
| 18 | Drafts list (3 rows) | `drafts/screens/DraftsScreen.tsx` | 17 | 10 | -7 |
| 20 | More | `more/screens/MoreScreen.tsx` | 16 | 8 | -8 |
| 21 | Capture: Photos step | `CaptureStepScreens.tsx` | 15 | 10 | -5 |
| 22 | Capture: Validation | `CaptureStepScreens.tsx` | 14 | 9 | -5 |
| 23 | Photo check (running) | `quality/PhotoCheckingView.tsx` | 12 | 7 | -5 |
| 23 | Photos reviewed (complete) | `quality/PhotosReviewedView.tsx` | 12 | 6 | -6 |
| 25 | Language sheet | `auth/components/LanguageSheet.tsx` | 11 | 8 | -3 |
| 25 | Security | `settings/screens/SecurityScreen.tsx` | 11 | 7 | -4 |
| 27 | Settings | `settings/screens/SettingsScreen.tsx` | 10 | 8 | -2 |
| 27 | Draft details | `drafts/screens/DraftDetailsScreen.tsx` | 10 | 6 | -4 |
| 29 | Storage & Network Help | `profile/screens/StorageNetworkHelpScreen.tsx` | 9 | 5 | -4 |
| 29 | Verify code | `auth/screens/VerifyCodeScreen.tsx` | 9 | 8 | -1 |
| 31 | Forgot password | `auth/screens/ForgotWorkerIdScreen.tsx` | 8 | 7 | -1 |
| 32 | Splash | `auth/screens/SplashScreen.tsx` | 7 | 7 | 0 (all M) |
| 33 | Reset success | `auth/screens/ResetSuccessScreen.tsx` | 5 | 4 | -1 |
| 33 | My Division (`ScopeSelect`) | `scope/screens/ScopeSelectScreen.tsx` | 5 | 4 | -1 |
| 35 | Observation details (unavailable) | `observations/screens/ObservationDetailsScreen.tsx` | 2 | 2 | 0 |
| | **Total** | | **657** | **382** | **-275 (-42%)** |

Dialogs (Logout, Discard, Remove photo, photo-quality confirm) are short and each action is needed; they are left unchanged.

## 2. Cross-cutting findings (fix once, helps many screens)

| # | Pattern | Seen on | Class | Proposal |
|---|---|---|---|---|
| X1 | "Not saved" notice (title + body) repeated on every wizard step | Start, Location, Photos, Details, Validation, Review | R | One short line ("Not saved yet") in the wizard header; full text under ⓘ |
| X2 | Back shown twice: app-bar arrow and footer "Back" button | all wizard steps, Camera, photo screens | R | Keep the app-bar arrow and Android back; drop the footer Back (keeps one primary footer button) |
| X3 | "Mode: Specialized Capture" label on every photo screen | Captured photos, Checking, Review, Complete | R (M on Camera) | Show the mode once, on the Camera (M); elsewhere put it in the title or drop |
| X4 | "N of M photos reviewed" on four photo screens, plus "Photo i of N" | photo screens | R | One progress line per screen |
| X5 | Sample-data banner (2 elements) on Home, Profile, Tasks, Task details | dev/sample builds | S | One slim chip "Sample data"; remove entirely when the Tasks sample is limited to debug builds (audit gap 6) |
| X6 | Chevron icon on every list row | Home, More, Tasks, History, Drafts | R | The whole row is tappable; drop the chevron or keep only on one-line link rows |
| X7 | Static hint paragraphs under controls | Camera hint, Location explanation, Follow hint, Photos hint | S | Move to ⓘ |
| X8 | Label + value rows for technical values | Location, Map, Draft, Profile | T | Words first, numbers under Details |
| X9 | Verbose offline and cached banners (title + body) on 6 screens | Home, Sync, Tasks, History, Drafts, Profile | N (title) / S (body) | Title only; body under ⓘ |
| X10 | Log out icon on Home app bar next to Profile and Language | Home | R | Logout already lives in Profile and Security; remove from Home bar |

## 3. Numbers to words

The accuracy bands already exist in code: `observations/capture/locationAccuracy.ts` defines Excellent (<=10 m), Good (<=20 m), Fair (<=50 m), Poor (<=100 m) and a beyond-100 m band. These thresholds are **provisional** (decision records P0, PD-1, PD-11) and the UI does not use them yet: Map and Location show raw metres.

| Today | Words (always visible) | Numbers (under Details) | Notes |
|---|---|---|---|
| "± 7.3 m · Device GPS" (Map summary) | "Good location · Device GPS" | "Accuracy ± 7.3 m" | Use the existing band names; Excellent/Good/Fair/Poor need en/si/ta strings. Warning text for Poor and worse stays visible (M). |
| Location step: Latitude, Longitude, Accuracy, Provenance, Captured at, Device fix time (6 rows) | "Location recorded · Good · Device GPS" | all six rows | Latitude and longitude are never typed by the worker (plan decision); T by nature |
| "Captured at 14:32:07" and "Device fix time 14:32:05" | "Recorded just now / 2 min ago" | exact times | Relative words need localisation and a clock tick |
| History / Drafts "Last edited ..." timestamps | "Today", "Yesterday", "Mon" | exact date | |
| Home counters "2 Drafts, 3 Pending sync, 1 Failed" | "3 waiting to send" and a red word "1 failed" | the three numbers | Failed must stay prominent (safety of data) |
| Photo quality criteria (sharpness, lighting, resolution, file validity with values) | one outcome word per photo: Good / Needs improvement / Failed / Couldn't check | per-criterion rows | Outcome vocabulary already matches the PDF |
| "Affected Leaf Area (%)" input | keep as a number input (the worker types it) | | Not a display number, no change |
| Task "Due 2026-11-30" | "Due in 3 days" / "Due today" / "Overdue" | exact date | Keep exact date in Details for audit |
| Sync "Photos: 3" per row | "3 photos" (words already) | | Drop unless failed |
| Password progress "3 of 5 requirements met" | keep (M) | | PDF C2 requires it |

## 4. Screen-by-screen

Each screen lists elements with class, then the proposed layout.

### 4.1 Capture: Location step (recorded state) — 43 -> 16
Before: app bar (back N, title N) · stepper text + segments (N, N) · **Location preview card**: title (S), map (N), marker caption "The marker shows the recorded location (Device GPS)" (R with summary), Map privacy link (M), attribution text (M), 2 credit links (M), nearby road line (S) · action "Update my location" (P) · success banner title + body (N, S) · **Location evidence card**: title (S), Latitude, Longitude (T, T), Accuracy (T), Provenance (S), Captured at (T), Device fix time (T) — 14 elements with labels · **Nearby place card**: title, name, Latin-name label + value, explanation, GeoNames/Wikidata attribution (N, S, S, S, M) · explanation paragraph (S) · Not saved notice x2 (R) · footer Next (P), Back (R).
After (16): stepper (2) · map (1) · attribution line + 2 credit links + Map privacy link (4, M) · one status line "Location recorded · Good · Device GPS" (1) · Update my location (1) · **Details** expander (1) containing coordinates, accuracy in metres, captured/fix times, explanation · nearby place name "Near Samplevillage" (1) + its attribution line (1, M) · "Not saved yet" chip (1) · Next (1) · app bar (2).
Warnings (low accuracy, failed update, permission) stay visible above the status line (M).

### 4.2 Home — 41 -> 21
Before: app bar: logo, "Field Scout", language chip (2), profile icon, logout icon (6) · (sample banner 2, dev) · scope card: icon, "Estate E-1 · Division D-1", "Scope last verified ..." (3; Division M) · New observation (P) · three stat tiles: icon, number, label each (9) · My Tasks row: title, subtitle, chevron (3) · "Recent on this device" (1) · three record rows: icon, title, meta, status badge, chevron (15) · disclaimer paragraph (1).
After (21): logo + title (2), language (1), profile (1) — logout removed (X10) · scope line "Estate E-1 · Division D-1" (1, M), last-verified text under ⓘ · **New observation** (P) · one status strip "3 waiting to send · 1 failed" (2) · My Tasks row: title + "2 due soon" (2) · "Recent" heading (1) · two record rows: title + Upload chip + Review chip (6) — M keeps both chips; icon, meta and chevron dropped · disclaimer under ⓘ (1).

### 4.3 Capture: Review & Submit — 38 -> 14
Before: stepper (2) · heading (1) · "Review only" notice title + body (2) · Disease & Symptoms card: title + up to 9 rows (issue, severity, symptoms, leaf surface, spread, lesion colour, affected area, notes, plus OTHER rows) = ~16 · Photos and location card: title + ~5 rows = ~11 · Not saved (2) · Discard (1) · footer.
After (14): stepper (2) · one sentence summary built from words: "Issue: X · Severity: Y · 3 photos checked · Location recorded (Good)" (1) · **Details** expander "All entries" (1) holding the rows · review notice shortened to one line (1) · Not saved chip (1) · Discard (1) · app bar (2) · (Submit/Save when they exist) (1) · spacing counted 4 more for the primary footer buttons.

### 4.4 Map tab — expanded 33 -> 17, collapsed 17 -> 12
Before (collapsed): title (1) · map (1) · re-centre (1) · card: summary "± 7.3 m · Device GPS", update, chevron (3), Follow label + switch (2) · [low-accuracy warning title + body (2, M)] · Map privacy (M) · caption "The marker shows your current position ... Nothing is recorded" (S) · "Nearby road (from map): ..." (S) · attribution (M) · 2 credit links (M).
Before (expanded): adds "Your location" heading (S), Latitude, Longitude, Accuracy, Provenance rows (8, T), circle note (S), "Nearby place" card with title, name, explanation, attribution (4), follow hint (S) = ~16 more.
After collapsed (12): title, map, re-centre, "Good location · Device GPS", update, chevron, Follow label, switch, attribution line (M), 2 credit links (M), Map privacy (M) — the caption moves into ⓘ; nearby road moves into Details. Warnings (M) appear on top when needed.
After expanded (17): the above plus a **Details** area with: "Accuracy ± 7.3 m" (1), "Source: Device GPS" folded into the summary, coordinates on a "Show coordinates" row (T), nearby place with GeoNames line (2, M), nearby road (1). The expanded card keeps its half-screen cap.
Device defect to fix at the same time: at font scale 1.3 the expanded card overflows the header in Tamil, Sinhala (and slightly English).

### 4.5 Capture: Disease & Symptoms — 29 -> 15
Before: stepper (2) · Suspected Issue label + select (2) · [Describe the issue, if Other] · Severity label + select (2) · Symptoms label + "options aren't available yet" title + body (3) · Leaf Surface (2) · Spread Pattern (2) · Lesion Colour (2, plus Other description) · Affected Leaf Area % (2) · Additional Notes label + input + "n / 120 characters" (3) · provisional note (1) · required markers (2) · Continue (P) · Not saved (2) · Back (R).
Required fields (validation): Suspected Issue and Severity, plus the Other descriptions when chosen (`stepDetailsValidation.ts:91`).
After (15): stepper (2) · Suspected Issue (2) + required marker (1) · Severity (2) + marker (1) · [Other description when chosen, M] · **More details** expander (1) holding Symptoms, Leaf Surface, Spread Pattern, Lesion Colour (+Other, M by AT-12), Affected area, Notes, provisional note · the empty Symptoms message is dropped while the catalogue is empty (S) · Continue (1) · Not saved chip (1) · app bar (2) · character count only while typing (1).

### 4.6 Profile — 28 -> 15
Before: app bar (2) · sample banner (2, dev) · read-only banner title + body (2, M) · Account card: title + Worker ID, Role, Scope rows (7; Division M) · This device card: title + Session, Offline unlock, Unsent records rows (7) · Change password row (3) · Storage & network help row (3) · Sign out (1) · tokens note (1).
After (15): app bar (2) · Worker ID (2) · Role (2) · Division (2, M) · one-line read-only note "To change these, contact an Administrator" (1, M) · Change password (1) · Sign out (1) · **Device and storage** expander (1) holding session, offline unlock, unsent records, help link, tokens note · sample chip (1) · +2 section spacing counted.

### 4.7 Login (online) — 27 -> 15
Before: connection chip (2) · language chip (2) · logo + wordmark (2) · eyebrow, headline, subtitle (3) · card title + subtitle (2) · Worker ID label + input (2) · Password label + input + eye (3) · Remember checkbox + label + helper (3) · Forgot password (1) · Log In (1) · three feature blocks icon + text (6) · [DEV pill, dev only].
After (15): connection chip (2, M indicator) · language (1, M) · logo (1) · headline only (1) · card title (1) · Worker ID (2) · Password + eye (3) · Remember (2, M) · Forgot (1) · Log In / Offline Login (1, M). Dropped: eyebrow, subtitle, card subtitle, remember helper, 3 feature blocks (decorative marketing, none required by the PDF).
Note: at font 1.3 Tamil already needs a scroll; this change fixes that too.

### 4.8 Change Password and Set new password — 26 -> 24 and 24 -> 22
All five rules, the "N of 5" progress and "All requirements met" are M (PDF C2). Savings: drop duplicate "met/not met" visible text next to the icon (keep as TalkBack text) and the second "Cancel" (Back already exists). Little to gain; low priority.

### 4.9 Photo quality review (one photo) — 24 -> 10
Before: app bar (2) · mode (R) · "x of y reviewed" (R) · "Photo i of N" (R) · image (N) · status badge (N) · outcome heading + body (N, S) · "Quality checks" title (S) · four criteria rows (sharpness, lighting, resolution, file validity) with status each (~8, S) · technical-check note (M) · actions (3, N).
After (10): image, outcome word (Good / Needs improvement / Failed / Couldn't check) + one-line reason (2), actions (3), progress "2 of 3" (1), title (1), a **Why** expander (criteria rows, S), ⓘ for the "not a diagnosis" note (M), mode shown in the title.

### 4.10 Observation History (3 rows) — 24 -> 12
Before: app bar (2) · title (1) · "Observations: 3" (R) · per row: icon, title, meta (date), photos count, Upload chip, Review chip, chevron (7 x 3 = 21 incl. some conditional).
After (12): app bar (2), 3 rows of title + Upload chip + Review chip (9, both M); meta becomes words ("Today"), photos count and icon dropped, count header dropped. A Division filter later (PDF MOB-DIV-03) is a separate addition.

### 4.11 Capture: Start — 24 -> 8
Before: app bar (2) · stepper (2) · purpose (1) · purpose detail (1) · Not saved title + body (2) · Start / Continue / Discard (1-2) · "What you'll do" card: title + 6 steps x (label, hint) = 13.
After (8): purpose (1), Start observation (1) (or Continue / Discard), Not saved chip (1), "How an observation works" row opening the six-step list in a sheet (1), app bar (2), stepper (2). The purpose detail moves under ⓘ.

### 4.12 Task Details — 23 -> 14
Before: app bar (2) · sample banner (2) · "Task details" (1) · Title, Task type, Reference, Division, Location, Due date, Priority, Instructions (8 x 2 = 16; Division M, Task type will be Category M) · "Your assignment" (1) · "Only your own assignment is shown" (R) · Status label + value (2).
After (14): title (1, P) · instructions (2, N) · due as words (2) · priority chip (1) · Division (2, M) · Category (2, M, once added) · Your status (2) · app bar (2) · **More details** expander (Reference, Location, exact due date; T/S). The "only your own assignment" note moves under ⓘ.

### 4.13 Sync Center — 22 -> 12
Before: app bar (1) · caption "Upload status on this device. Review status is shown separately" (S) · Unsent records label + value (2) · Last sync label + value (2) · offline banner title + body (2) · rows: title, meta, photos, state chip (4 x 3 = 12).
After (12): app bar (1) · one status line "3 waiting · last sync 2 h ago" (1) · offline title only (1) · rows: title + "Upload" chip (6) · caption under ⓘ (1) · Retry later (when it exists). Upload chip label stays visible (M).

### 4.14 Help & About — 22 -> 10
Before: app bar (1) · purpose (1) · "How an observation works" title + 6 steps x 2 (13) · Storage help row (3) · "Who can I ask for help?" title + body (2) · Build title + type label + value (3).
After (10): purpose (1) · "Who can I ask for help?" (2) · Storage & network help row (1) · **How an observation works** row opening a list (1) · Build line "Release build" (1, S) · app bar (1) · spacing/titles (3).

### 4.15 My Tasks list (3 cards) — 21 -> 13
Before: app bar (1) · sample banner (2) · per card: title, "Assignment" label, status chip, due text, Division/type meta, chevron (about 6 x 3 = 18).
After (13): title (1), 3 cards x (title + status chip + due in words + Division where supplied = 4) = 12. "Assignment" label (R) and chevron dropped; sample banner gone once the sample is debug-only.

### 4.16 Camera — 18 -> 17 (mostly M)
Before: back (1) · mode chip (1) · top panel: Flash, Aspect, HD, Blur, Leaf Guide (5) · leaf hint (S) · viewfinder · Zoom 0.5x / 1x / 2x (3) · thumbnail + count (2) · shutter (1) · Next/Preview (1) · "Retaking one photo" (1 conditional) · "Preparing camera" (state).
Almost everything is M (PDF MOB-CAM-08..10). Only the leaf hint can move under the Leaf Guide toggle and fade after the first photo. Do not hide any control. Risk: glare readability matters more than count here.

### 4.17 Captured photos review — 17 -> 11
Before: title with count (1) · back (1) · mode (R) · "Photo i of N" (R) · "x of y reviewed" (R) · large image (1) · expand (1) · previous, next (2) · thumbnails (3) · Retake, Remove, Add more (3) · Check quality (1) · note paragraph (S).
After (11): title with count (1) · back (1) · image (1) · expand (1) · thumbnails (3) · Retake, Remove, Add more (3) · Check quality with progress "0 of 3" (1). Previous/next arrows dropped in favour of swipe + thumbnails (keep them for TalkBack via actions); note under ⓘ.

### 4.18 Drafts list (3 rows) — 17 -> 10
Before: app bar (1) · rows: icon, title, meta, "Draft" badge (R: every row here is a draft), chevron (5 x 3 = 15) · go to Capture (1).
After (10): rows: title + "edited today" (2 x 3 = 6) · go to Capture (1) · app bar (1) · empty/cached banners as before (2).

### 4.19 More — 16 -> 8
Before: 8 rows x (title + chevron) = 16.
After (8): 8 rows of title only (chevron dropped, X6). Optionally merge Settings and Security into one row (PDF lists them separately, so only after the team agrees). "My Division" row should go to Profile (the screen is read-only) and More shows 7 rows.

### 4.20 Remaining small screens

| Screen | Before -> After | Changes |
|---|---|---|
| Capture: Photos step | 15 -> 10 | Drop "Check the quality ..." gate sentence into the button state; progress text once; hint to ⓘ; footer Back dropped (X2) |
| Capture: Validation | 14 -> 9 | Merge "No required items missing" + "Not checked yet" title/body into one line; keep Edit button |
| Photo check (running) | 12 -> 7 | Keep spinner, "Checking 3 photos", "photo 2 of 3", Cancel; drop list of photo rows and "The check is running." |
| Photos reviewed | 12 -> 6 | Heading "3 photos reviewed", summary as one sentence, Continue |
| Language sheet | 11 -> 8 | Provisional-translation note to ⓘ; keep native names + check (M) |
| Security | 11 -> 7 | Note shortened; device card becomes one line |
| Settings | 10 -> 8 | Drop "No other settings yet" notice (non-information) |
| Draft details | 10 -> 6 | Local ID (T) and exact times under Details |
| Storage & network help | 9 -> 5 | Four topics as collapsed headings |
| Verify code | 9 -> 8 | Demo notice only in debug |
| Forgot password | 8 -> 7 | Shorten the intro paragraph |
| Splash | 7 -> 7 | All M |
| Reset success | 5 -> 4 | Demo notice only in debug |
| My Division | 5 -> 4 | Retitle to "My Division"; merge the two notice lines |
| Observation details | 2 -> 2 | Placeholder until records exist |

## 5. Risks per change

| Change | PDF / M risk | TalkBack order | en / si / ta length | Tests |
|---|---|---|---|---|
| Collapse Location evidence rows (4.1) | Provenance and accuracy are required by MOB-GPS-02/03; they stay in Details but must stay reachable in 1 tap. Never hide the low-accuracy warning | Details expander needs `accessibilityState.expanded`; keep summary first | New band words (Excellent/Good/Fair/Poor) in 3 languages; Tamil/Sinhala wrap more | Location/Map tests assert row testIDs (`capture.location.rows.*`); update to open the expander first |
| Replace metres with band words (section 3) | Bands are provisional; wording must not imply certainty (PDF 10: assistance only). Keep metres in Details | Read "Good location, plus or minus 7 metres" in one label | Short words, but Sinhala/Tamil plural and tone need native review | Accuracy tests exist for bands; UI tests for "± N m" text change |
| Home status strip and fewer rows (4.2) | Division line M; Upload and Review chips M; Failed count must stay prominent | Order: Division, New observation, status, tasks, recent | "waiting to send" in si/ta; large font must not wrap the strip badly | Home tests count tiles and rows; many testIDs change |
| Remove Logout from Home bar (X10) | PDF s8.2 lists "Language switcher and Logout action" on Home, so removing Logout **conflicts with the PDF; confirm with the owner first** | Fewer stops | none | Home app-bar tests |
| Drop footer Back (X2) | PDF "Wizard progress with Back/Continue" (s19) names Back; arrow + Android back satisfy it, but confirm | One fewer stop | none | Wizard layout tests reference `capture-back` |
| Review & Submit summary sentence (4.3) | Must still show everything before submit (completeness) | Summary first, Details after | Longest sentence in Tamil/Sinhala wraps to 3-4 lines at 1.3 | Summary tests use row keys |
| "More details" on Disease & Symptoms (4.5) | **Lesion colour Other** and its description are M (AT-12); required fields (issue, severity) must stay visible; when a hidden field has a validation error the expander must auto-open | Error focus must land on the right field | Labels are long in Tamil | Details tests drive all fields; add auto-expand case |
| Camera (4.16) | Almost all M; any hide is a PDF violation | Keep order: back, controls, preview, zoom, bottom bar | Chips already ellipsize | Camera control tests |
| Login brand blocks removed (4.7) | PDF does not require them; Figma parity may | Fewer stops | Fixes Tamil 1.3 scroll | Login layout tests (`loginMetrics`) assume the blocks |
| Task Details restructure (4.12) | Division and Category are M; Instructions must stay visible | Title, instructions, due, status | Long instructions in si/ta | Task details tests per field |
| History row slimming (4.10) | Upload and Review chips M and **separate** | Chip labels "Upload" / "Review" stay in label text | short | History tests count meta/photos text |
| Sync caption to ⓘ (4.13) | Upload vs Review distinction still shown by chip labels | ⓘ needs a label | length | Sync tests |
| Drop sample banners (X5) | Honesty: sample data must stay labelled while it is shown | n/a | none | Banner testIDs in tests |
| Remove chevrons (X6) | Affordance for low-vision users | Rows keep role button | none | Snapshot-style tests if any |
| Everything with a new ⓘ sheet | New strings x3 languages; native-speaker review (Sinhala and Tamil are provisional) | Sheet needs modal focus (`accessibilityViewIsModal`) | Tamil strings 1.3-2x longer than English | New tests per sheet |

Global risks:
- **Existing tests:** 178 test files; any testID rename or removed element breaks assertions. Keep testIDs stable and move elements, do not rename.
- **Largest font:** the device run already shows Tamil/Sinhala overflow at 1.3 on Login and the expanded Map card. Declutter should be verified at 1.3 in all three languages.
- **Expanders hide content:** anything the owner treats as safety-critical (warnings, Failed count, low accuracy) must be excluded from collapse.
- **PDF conflicts to confirm before work:** Logout on Home (s8.2), footer Back (s19), the "Choose Type"/Division wording, and merging Settings with Security.

## 6. Suggested order

1. X1-X4, X9 and the Location step, Review & Submit, Home (largest savings, 3 screens remove 71 elements).
2. Map tab Details and the band words (shared by Location and Map).
3. Disease & Symptoms "More details", Profile, Login.
4. History, Sync, Tasks, Task Details with the Category/Division work already on the gap list.
5. Small screens and ⓘ sheets, then a font-scale 1.3 and TalkBack pass in en/si/ta.

Not touched on purpose: Camera controls, Password checklist, Splash content, attribution and privacy links, permission and accuracy warnings.
