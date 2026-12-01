# Batch 3 — Field Worker Workflow Investigation (AUDIT ONLY)

Date: 2026-11-22 · App: `.c68` (TeaLeaf Field Scout TEST) · Device: Redmi 13C · Working dir `C:\TLB`
Scope: read-only source audit plus a read-only device pass. No source, settings, language, staged photos, Git state or network state was changed. No observation was started, saved, submitted or discarded.

Classification labels: IMPLEMENTED AND VERIFIED · IMPLEMENTED BUT NOT VERIFIED · PARTIALLY IMPLEMENTED · UI ONLY · SAMPLE DATA · UNAVAILABLE · NOT IMPLEMENTED · BLOCKED BY BACKEND/CONTRACT · NOT TESTED

---

## 1. Executive summary

**Overall workflow status: the Field Worker workflow is a navigable UI shell, not a working workflow.** Every screen opens and is honestly labelled, but none of Home, Tasks, History, Drafts, Sync Center or Profile shows real data. The capture wizard runs only in memory. Nothing persists, nothing uploads, and nothing connects Tasks to Capture or Capture to History.

**Most important user-facing issues**
1. Tasks → Capture is a dead end: Task Details has no "start observation" action, so a worker cannot act on an assigned task.
2. Task rows and Task Details show the literal text "Assignment: Status from Tasks service" (a placeholder, not a status).
3. History has no rows, search, filters or detail link; only Home "Recent" rows open Observation Details.
4. `ScopeSelect` (division selection) has no navigation entry (BUG-06 confirmed in source).
5. Home has no greeting or worker identity; Profile shows "Signed in as: Not available" and "Role: Not available".
6. The Home Drafts tile (2) and the Drafts list (empty) disagree (known, deferred).
7. Language is not remembered after the app closes (Settings says so).

**Critical safety/integrity issues**
- Everything a worker captures is lost when the app closes or is killed (Capture start screen says "Not saved"). Staged photos stay on disk (31 files, none referenced by any record). This is disclosed, but it is the single largest data-loss risk.
- Sign-out leaves an in-memory observation in the session (noted in earlier batches, unchanged).
- Home "New observation" silently creates an in-memory session before the user taps Start.
- No real connectivity detection: release builds show no connection state; DEV builds always show "online".

**What works (verified on device):** five-tab navigation with correct active indicator, More menu and its 7 destinations, back navigation, language labels, sample/unavailable labelling, Capture start screen (six-step overview, "Not saved" notice), Settings/Security/Help/Profile content.

**What is only UI / sample:** Home counts, scope card and Recent records; the three Tasks; Profile scope and unsent count; Sync Center status ("6 sample"); History preview (dev only); Change Password (adapter answers "unavailable").

---

## 2. Detailed audit table

| ID | Area | Feature | Current Status | Evidence | Issue | Risk | Recommendation |
|---|---|---|---|---|---|---|---|
| A1 | Navigation | Bottom tab bar (Home, Capture, My Tasks, Map, More) | IMPLEMENTED AND VERIFIED | Device: all five tabs opened, active indicator correct (B3_01) | None | Low | Keep |
| A2 | Navigation | Tab bar on pushed screens | IMPLEMENTED AND VERIFIED | Sync Center/History etc. hide the tab bar; tab taps do nothing there (observed) | Not an error, but a user must press Back to reach tabs | Low | Document only |
| A3 | Navigation | Back behaviour | IMPLEMENTED AND VERIFIED | Back from every More screen returned to More; Back at tab root exits app (Batch 2) | Back at Home root leaves the app | Low | Decide whether root back should exit |
| A4 | Navigation | State preservation across tabs | NOT TESTED | Not exercised with live data | Unknown | Low | Add to checklist |
| A5 | Navigation | `ScopeSelect` route | NOT IMPLEMENTED (route exists, no entry) | grep of `navigate(` finds no caller | Unreachable screen (BUG-06) | Medium | Stage 1: add entry or remove route (needs design decision) |
| A6 | Navigation | Placeholder fallback `RoutePlaceholderScreen` | IMPLEMENTED BUT NOT VERIFIED | All 17 routes have built screens; fallback unused | None | Low | None |
| B1 | Home | Greeting / worker identity | NOT IMPLEMENTED | Device dump: only "Field Scout" title | No "who am I" cue | Medium | Needs Figma reference + identity source |
| B2 | Home | Scope card | SAMPLE DATA | "Estate Sample estate E-1 · Division Sample division D-1" | Non-tappable; sample | Low | Keep until real scope source |
| B3 | Home | New observation button | PARTIALLY IMPLEMENTED | Source `startObservationFromHome`: creates in-memory session then opens Capture tab | Session created before user starts | Medium | Stage 1: create session only on Start |
| B4 | Home | Drafts / Pending sync / Failed tiles | SAMPLE DATA | 2 / 3 / 1 with sample banner | Drafts tile ≠ Drafts list (known) | Medium | Deferred (owner decision) |
| B5 | Home | My Tasks row | IMPLEMENTED AND VERIFIED | Opens Tasks tab | No task count or summary | Low | Stage 2: summary needs Tasks contract |
| B6 | Home | Recent records | SAMPLE DATA | 3 sample records open Observation Details | Only entry to Observation Details | Medium | Stage 2: link from History once real rows exist |
| B7 | Home | Notifications | NOT IMPLEMENTED | No entry anywhere | Figma Reference Missing | Low | Deferred |
| B8 | Home | Sync status / offline indicator | UI ONLY | Offline banner needs connectivity `'offline'`, never produced | Banner cannot appear on device | Medium | Stage 3 (real connectivity) |
| B9 | Home | Empty/loading/error states | IMPLEMENTED BUT NOT VERIFIED | `homeStates.test.tsx` covers them; not seen on device | Wording needs design-owner decision | Low | Checklist item |
| C1 | Tasks | Task list | SAMPLE DATA | 3 sample tasks, banner "Not from the Tasks service" | No real source | Medium | BLOCKED BY BACKEND/CONTRACT |
| C2 | Tasks | Assignment status text | UI ONLY | Every row shows "Assignment: Status from Tasks service" | Placeholder string looks like data | Medium | Stage 1: hide when `statusLabel` absent |
| C3 | Tasks | Task Details (instructions, due date, division) | SAMPLE DATA | Opens; shared Task card + "Your assignment" | Sample only | Low | Keep |
| C4 | Tasks | Start observation from a task | NOT IMPLEMENTED | No action on Task Details; `tasks.test.tsx` asserts no capture mode inference | Dead end | High | Stage 2, needs product decision |
| C5 | Tasks | Filtering / categories / search | NOT IMPLEMENTED | Not in source | No way to find a task in a long list | Low | Stage 3 / Deferred |
| C6 | Tasks | Checklist / completion / progress | NOT IMPLEMENTED | Type has no such fields; checklist removed by team decision | Task brief still lists a checklist: requirement vs team decision conflict | Medium | Ask owner to confirm removal |
| C7 | Tasks | Shared task, per-worker assignment | IMPLEMENTED BUT NOT VERIFIED | Task/Assignment split and ownership-at-source covered by unit tests; one sample worker only | Multi-worker independence not demonstrable | Medium | BLOCKED BY BACKEND/CONTRACT |
| C8 | Tasks | Post-submission lock / reassign | BLOCKED BY BACKEND/CONTRACT | No submission state exists | Cannot be shown | Medium | Backend contract needed |
| D1 | Capture | Tab entry / Start screen | IMPLEMENTED AND VERIFIED | Six steps listed, "Not saved" notice visible | None | Low | Keep |
| D2 | Capture | Wizard (location, photos, details, validation, review) | IMPLEMENTED BUT NOT VERIFIED (this batch) | Verified in Batch 1 / E2E; not re-run by rule | Not re-tested | Low | Checklist |
| D3 | Capture | Photos / retake / remove / quality | IMPLEMENTED AND VERIFIED (Batch 1–2) | Earlier device reports | Staged only, no persistence | High | Keep; do not alter |
| D4 | Capture | GPS location | IMPLEMENTED AND VERIFIED (earlier) | No typed lat/lon by design | Map pin gated | Low | Keep |
| D5 | Capture | Review & Submit | UI ONLY | No submission service | A "Submit" label may suggest upload | High | Verify wording says nothing is sent |
| D6 | Capture | Discard confirmation | IMPLEMENTED AND VERIFIED (Batch 1) | Shared dialog | None | Low | Protect |
| D7 | Capture | Division / section context | PARTIALLY IMPLEMENTED | Depends on unreachable ScopeSelect | See A5 | Medium | With A5 |
| E1 | History | List / search / filters / details | UNAVAILABLE | "Observation history isn't available yet" | No rows, search, filter or detail link | Medium | Stage 3 (needs history source) |
| E2 | History | Developer sample preview | SAMPLE DATA | Dev toggle only | Debug-only | Low | Keep guarded |
| F1 | Profile | Identity | UNAVAILABLE | "Signed in as: Not available", "Role: Not available" | Worker cannot confirm who is signed in | Medium | Needs identity source |
| F2 | Profile | Scope, unsent count | SAMPLE DATA | Labelled sample | None | Low | Keep |
| F3 | Settings | Language | PARTIALLY IMPLEMENTED | Works, not persisted (stated on screen) | Resets on restart | Medium | Persist once storage approved |
| F4 | Settings | Other settings | NOT IMPLEMENTED | "No other settings yet" | None | Low | Deferred |
| F5 | Security | Sign out | IMPLEMENTED BUT NOT VERIFIED | Not tapped (would end session) | Leaves in-memory observation | Medium | Stage 0 decision |
| F6 | Profile | Change password | UI ONLY | Adapter answers "unavailable" | Form looks live | Low | Wording already states unavailable |
| F7 | Help | Storage & network help | PARTIALLY IMPLEMENTED | Wording corrected in Batch 2 proposal | Pending owner approval | Low | Owner decision |
| G1 | Offline | Offline state detection | NOT IMPLEMENTED | `ConnectivityPort` defaults to `unknown`; DEV demo always "online" | Offline never shown; DEV badge can be false | High | Stage 3 |
| G2 | Offline | Offline capture | NOT TESTED | Hotspot must stay on; not tested by rule | Unknown | Medium | Separate approved test |
| G3 | Drafts | Drafts list | UNAVAILABLE | Repository unavailable by default | Home tile disagrees | Medium | See B4 |
| G4 | Sync | Sync Center | UNAVAILABLE | "Sync isn't available yet"; "6 (sample data)" | None | Low | Backend dependent |
| G5 | Map | Map tab | PARTIALLY IMPLEMENTED | "Show my location" only; map preview gated | Not tapped this batch | Low | Batch 5 |

---

## 3. Screen-by-screen audit

| Screen | Source file | Device verification | Available actions | Data provenance | Known limitations | Navigation |
|---|---|---|---|---|---|---|
| Home | `features/home/screens/HomeScreen.tsx` | Verified (B3_01) | Language, Profile, Log out, New observation, tiles, My Tasks, record rows | Sample (banner) | No greeting/identity/notifications | Tab root |
| Capture (start) | `features/capture/screens/CaptureScreen.tsx` | Verified | Start, step overview | Static | Not saved notice | Tab; wizard steps push |
| My Tasks | `features/tasks/screens/TasksScreen.tsx` | Verified | Open task | Sample | No filter/search; placeholder status | Tab → Task Details |
| Task Details | `TaskDetailsScreen.tsx` | Verified | Back only | Sample | No start/checklist/completion | Back to list |
| Map | `features/map/screens/MapScreen.tsx` | Opened, button not tapped | Show my location | Device GPS on tap | Preview gated | Tab |
| More | `MoreScreen.tsx` | Verified | 7 rows (+ Design Kit debug) | Static | No Notifications / Review Requests | Tab |
| History | `observations/screens/ObservationHistoryScreen.tsx` | Verified | Dev preview toggle | Unavailable by default | No rows/search/filter | From More |
| Drafts / Draft Details | `observations/screens/…` (Drafts) | Verified Batch 2 | List | Unavailable by default | No Resume/Delete | From More/Home |
| Sync Center | `SyncCenterScreen.tsx` | Verified | None | Sample count | Unavailable branch | From More/Home |
| Profile | `profile/screens/ProfileScreen.tsx` | Verified | Change password, Storage help | Sample/unavailable | Identity absent | From More/Home |
| Settings | `SettingsScreen.tsx` | Verified (no change made) | Language radios | In-memory | Only language | From More |
| Security | `SecurityScreen.tsx` | Verified | Change password, Sign out (not tapped) | Static | Offline unlock unavailable | From More |
| Help & about | `HelpAboutScreen.tsx` | Verified | Storage help | Static | — | From More |
| Observation Details | `ObservationDetailsScreen.tsx` | Not opened | — | Sample via Home | Only from Home Recent | From Home |
| ScopeSelect | built, no entry | NOT TESTED | — | — | Unreachable | None |

---

## 4. Workflow findings (transitions that exist)

- Home → Tasks: **exists** (My Tasks row, Tasks tab).
- Tasks → Task Details: **exists**.
- Task Details → Capture: **does not exist**. Worker must leave and use the Capture tab or Home button; no task context carries over.
- Home → Capture: **exists** (creates an in-memory session first).
- Capture tab → wizard Start → Location → Photos → Details → Validation → Review: **exists** (verified earlier).
- Review → History: **does not exist** (no save/submit target).
- Home → Drafts, Sync Center, Profile, Observation Details: exist.
- History → Observation Details: **does not exist**.
- More → History: exists.

---

## 5. Requirements gap analysis (only stated requirements)

| Requirement | State |
|---|---|
| One shared task assigned to several workers | Modelled and unit-tested; not demonstrable |
| Independent assignment/progress per worker | Assignment is opaque; no progress field. BLOCKED BY BACKEND/CONTRACT |
| One worker's checklist never satisfies another's | Checklist removed by team decision; requirement text still mentions it. Needs owner confirmation |
| No edit/resubmit after submission unless reassigned | No submission exists. BLOCKED BY BACKEND/CONTRACT |
| Task navigation into capture | NOT IMPLEMENTED |
| Home: greeting, notifications | NOT IMPLEMENTED; Figma reference missing |
| History search/filters/details | NOT IMPLEMENTED |

---

## 6. Proposed Batch 3 scope

**Stage 0 — Investigation/safety (no UI change)**
- Decide sign-out behaviour for an in-memory observation.
- Decide whether to create the capture session on Start only.
- Confirm checklist removal with the requirement owner.

**Stage 1 — Low-risk navigation/UI**
- Hide the "Status from Tasks service" placeholder when no status exists (C2).
- Decide and fix `ScopeSelect` reachability (A5).
- Create the capture session on Start, not on Home button press (B3).

**Stage 2 — Workflow usability**
- Task Details "Start observation" action carrying task context (C4), after product decision.
- Link History rows to Observation Details once a history source exists.
- Task count on Home.

**Stage 3 — Backend-dependent**
- Real task source, history, drafts persistence, sync, identity, real connectivity, language persistence, multi-worker independence, post-submission lock.

**Deferred**
- Notifications, task filters/search, Review Requests, Map Preview (Batch 5), offline capture test.

---

## 7. Regression risks to protect

Camera behaviour; photo resolution and 16:9 aspect (1440×2560 HD); aspect-mismatch warning; discard confirmation dialog; photo staging integrity (31 files, SHA-256 manifest); GPS flow (no typed coordinates, no map request); validation; language support (en/si/ta parity); capture wizard steps; Drafts read-only repository; Sync Center unavailable branch; Map Preview gate `MAP_PREVIEW_ENABLED = false`; count provenance labels.

---

## 8. Proposed physical-device test checklist (for the approved implementation)

1. Foreground is `.c68`, notification shade closed, before every capture.
2. Five tabs open with correct active indicator; Back from each pushed screen returns correctly.
3. Home New observation → Capture shows Start screen; no session side effect until Start (after fix B3).
4. Tasks list: no placeholder status text; Task Details opens and returns.
5. If Start-from-task is approved: starts with task context, discard dialog still works.
6. `ScopeSelect` reachable (or route removed) as decided.
7. Capture wizard regression: location (GPS, Retry), photos (HD, 16:9, retake, remove), validation, review, discard Keep/Discard.
8. Language switch en/si/ta on Home, Tasks, Capture, More.
9. Drafts/Sync/History unavailable states unchanged.
10. Staging hash check (31 files) unchanged.
11. Map: no OpenFreeMap request, "Show my location" only on tap.
12. Offline test only with an approved method that keeps the hotspot.

---

## 9. Evidence and limits

- Screenshots: `C:\TLB\test-reports\screenshots\B3_*.png` (Home, Tasks, Task Details, Capture, Map, More screens).
- Two earlier B3 captures taken while on Sync Center were deleted (they duplicated one screen).
- Not done by rule: starting/saving/submitting/discarding an observation, changing language/settings, tapping Map "Show my location", Sign out, network manipulation.
- Staging count verified unchanged at 31 files. No Git commands that modify state were run. `C:\TLB` is not a Git repository.
