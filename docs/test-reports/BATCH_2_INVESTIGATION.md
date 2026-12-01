# Batch 2 Investigation (Read Only): BUG-02 and BUG-05

Date: 2026-11-22. Track: the `.c68` test app in `C:\TLB`. **Investigation only. No source file, dependency, native file, device data or Metro setting was changed** (confirmation in section 5).

References: `BATCH_1_DEVICE_VERIFICATION_REPORT.md`, `BATCH_1_INVESTIGATION.md`, `E2E` findings (BUG-02, BUG-05). Evidence labels: **CONFIRMED** = read in the code and/or seen on the device; **SUSPECTED** = inferred, not directly observed.

---

# Part A: BUG-02, "N unsent records stored on this device"

## A.1 Short answer

The number is **not** read from any local storage or sync queue. Nothing real is connected. It is the sum of three counters supplied by the **Home data source** (`drafts + pendingSync + failed`). In a release build that source is `unavailable`, so the screens correctly say "Not available". In the development build a labelled **sample** source is installed automatically, and its fixed counters (2, 3, 1 = **6**) leak into three more screens that do not say "sample". So today the defect shows only in development builds, but the **code path has no protection** against the same misrepresentation once a real Home source exists (stale, sample or unrelated numbers presented as "stored on this device").

## A.2 Complete data flow (CONFIRMED)

```
 [DEV only] src/dev/home/installHomeSample.ts ──installs──▶ createSampleHomeSource()  (features/home/mock/sampleHome.ts)
                                                                  │ counters: { drafts: 2, pendingSync: 3, failed: 1 }
 HomeScreen.tsx line 41: homeSampleDev?.installHomeSample()   ← runs when the HomeScreen module is imported (app start, DEV only)
                                                                  ▼
                features/home/homeSource.ts   getHomeSource()  (default: unavailableHomeSource, in every release build)
                                                                  ▼
                features/home/useHomeSummary.ts   → { kind: loading | loaded | cached | unavailable | error }
                                                                  ▼
                features/profile/profileInfo.ts   unsentFromHome(result)  = drafts + pendingSync + failed
                                                  (undefined unless loaded or cached)
              ┌───────────────┬───────────────────────┬──────────────────────────┬──────────────────────────┐
              ▼               ▼                       ▼                          ▼
     SyncCenterScreen   ProfileScreen          SecurityScreen             HomeScreen (Log out)
     (unavailable       "Unsent records"       LogoutDialog               LogoutDialog
      branch only)      row + LogoutDialog
              └──────────── all use i18n  profile.unsentValue = "{{count}} — stored on this device"
                                          profile.logoutUnsent = "Unsent records on this device: {{count}}."
```

Nothing in this chain touches `src/services/storage` (the encrypted-database layer has **no importer** outside its own folder and tests), the capture session, the photo staging folder, `DraftsSource`, or `ObservationRepositories`. **No real local store or sync queue is connected.**

## A.3 Every place that displays it

| # | Where | File and lines | Text | Labelled as sample? |
|---|---|---|---|---|
| 1 | **Sync Center**, only in the "no queue source" state | `src/features/sync/screens/SyncCenterScreen.tsx` L70-87 (`SyncUnavailable`); row `sync-unsent` | "Unsent records: **6 — stored on this device**" | **No** |
| 2 | **Profile** device card | `src/features/profile/screens/ProfileScreen.tsx` L57, L76-82; row `profile-unsent` | same | Yes, a page-level banner (`profile-sample-banner`) |
| 3 | **Profile** sign-out dialog | `ProfileScreen.tsx` L124 → `LogoutDialog` | "Unsent records on this device: 6." | Banner is behind the dialog |
| 4 | **Security** sign-out dialog | `src/features/settings/screens/SecurityScreen.tsx` L46 | same | **No** banner on Security |
| 5 | **Home** sign-out dialog | `src/features/home/screens/HomeScreen.tsx` L228-231 | same | Home shows its own banner |

Component that prints the dialog line: `src/features/profile/components/LogoutDialog.tsx` L82-84. Number logic: `src/features/profile/profileInfo.ts` L21-27. Strings: `en.json` L436-445 (and the Sinhala/Tamil equivalents).

Found on the device in the E2E session: rows 1, 3 (via Profile) and 5. Rows 2 and 4 follow from the same code (Security was not opened with a count on the device).

Related Home values from the same source (Drafts 2, Pending sync 3, Failed 1) are labelled by Home's own "Sample data" banner. That labelling lives only on Home and Profile.

## A.4 Findings

| # | Finding | Status |
|---|---|---|
| F1 | The count is a Home-source value, not a measured count of stored records | CONFIRMED |
| F2 | In development it is the fixed sample 2 + 3 + 1 = 6 | CONFIRMED (code + device) |
| F3 | The sample label (`isHomeSampleActive()`) is checked by Home and Profile only, each by importing a dev helper. Sync Center, Security and every sign-out dialog never check it | CONFIRMED |
| F4 | `unsentFromHome` already returns `undefined` for loading, unavailable and error, so "unknown" is separated from "0" (good). But it also returns a number for `cached`, so **saved (stale) data is shown as the current count** with no "saved data" marker | CONFIRMED (code) |
| F5 | The text says "**stored** on this device". That is a claim about persistence, and nothing persists. It is true only if the Home source is backed by local storage; the type (`HomeCounters`) says nothing about where counters come from | CONFIRMED |
| F6 | The sum mixes drafts, pending sync and failed. A "failed" upload is not "unsent stored" in the same sense, and no vocabulary for these is approved (`types.ts` says no status vocabulary exists) | CONFIRMED (semantic) |
| F7 | Sync Center says "Nothing is uploaded, queued or retried in this version" and, right below, "Unsent records: 6". Both lines are on screen together | CONFIRMED (device) |
| F8 | Zero and unavailable are already different states in the type, but the **screens** render zero as "0 — stored on this device" and unknown as "Not available". That distinction is correct and must be kept | CONFIRMED |
| F9 | Three independent sources describe "drafts": Home counter, `DraftsSource`, `ObservationRepositories.drafts` (see Part B). They can disagree, and do on the device: Home "Drafts: 2", Drafts screen "Saving drafts isn't available yet" | CONFIRMED |

## A.5 Other screens that make similar misleading claims

These come from i18n strings (so also the approved-design text), **not** from counts. Severity is for a release build where a real source might exist but nothing persists.

| String | Where shown | Problem |
|---|---|---|
| `home.offlineBody`: "**Capture and drafts still work.** Records wait in the sync queue until the server can be reached." | Home offline banner (`HomeScreen.tsx` ~L289) | Claims drafts work and a sync queue exists. Neither is built |
| `home.errorBody`: "Your drafts and observations on this device **are not affected**." | Home error state (~L165) | Implies drafts and observations are stored |
| `profile.logoutBody`: "Signing out does not delete **drafts or unsent records** on this device." | every sign-out dialog | Implies such records exist (true as "nothing is deleted", misleading as "they exist"). It also hides that an in-progress observation stays in memory after sign-out (BUG-04 note) |
| `sync.offlineBody`: "Your records stay on this device." | Sync Center offline banner | Mildly implies stored records |
| `home.disclaimer`: "Counts and statuses come from records on this device." | Home, hidden when sample/empty | True only with a real local source |
| `drafts.errorBody/deleteBody/deleteFailedBody`: "Your drafts on this device…" | Drafts screens | Only reachable with a real source (see Part B), so currently not shown |
| `storageHelp.aBody`: "does not save observations, drafts or photos yet" | Storage & network help | **Honest about drafts, but inaccurate about photos** (staged photos are written to disk, BUG-03) |

Honest and already correct: Drafts "Saving drafts isn't available yet", Sync "Sync isn't available yet", Capture "Not saved", Review "Review only", Security note. Whether the Home/Profile wording is fixed by Figma was **not re-checked** in this investigation; the Home offline frame text may be approved design copy, so those items need the design owner.

## A.6 Safest way to display zero, unavailable or a real count

States the UI must keep apart:

| State | Meaning | Display |
|---|---|---|
| unavailable / loading / error | the app does not know | "Not available" (Profile, Sync), line **omitted** in the dialog. **Never 0** |
| count N, real source | known | "N" with wording that states what the number counts |
| count 0, real source | known, nothing waiting | "None" (or "0"), shown only when the source answered `loaded` |
| count from `cached` | known as of a past time | "N (saved data, last refreshed T)" |
| count from a sample source | made up | "N (sample)", or not shown outside Home |

The word "**stored**" should appear only when the count genuinely comes from local storage. Until a real store exists, wording such as "waiting on this device" is the most that any counter could truthfully say, and even that needs a real source.

## A.7 Recommended minimal correction (for approval)

1. **Carry provenance with the number, not in each screen.** Change `unsentFromHome` to return a small result instead of a bare number: `{ kind: 'unavailable' }` or `{ kind: 'count', count, sample?: boolean, cached?: string }`. The sample source marks its summary (one optional field on `HomeSummary`, e.g. `sample: true`, set only by `mock/sampleHome.ts`); real sources never set it. This removes the need for screens to import the dev helper and makes Sync Center, Security and the dialogs label the sample automatically.
2. **Render by state** in the five places: unavailable → "Not available" or omit; sample → "6 (sample)"; cached → append the saved-data marker; real → the count.
3. **Reword** `profile.unsentValue` and `profile.logoutUnsent` so they do not say "stored" (three languages), after you choose the wording (decision D3 in Part C).
4. **Sync Center:** do not show an unsent count next to "Nothing is uploaded, queued or retried" unless it is labelled, or drop the row while no queue exists (decision D2).
5. Leave Home's three tiles and their sample banner as they are.
6. The other claims in A.5 are **not** changed in this correction; they need the design owner (decision D4).

Do **not** "just show zero": zero would claim that the app checked and found nothing, which it did not.

## A.8 Tests required

- `unsentFromHome`: loading/unavailable/error → unavailable (never 0); loaded 0 → count 0; loaded N; cached → carries the saved-data marker; sample flag → carried.
- Sync Center, Profile, Security and the three sign-out dialogs: sample shows "(sample)"; unavailable shows "Not available" or omits the line; zero shows the zero wording; cached shows the marker; no "stored" word while the wording decision stands.
- i18n parity for the new or changed keys (en, si, ta) and placeholder check.
- Existing tests to update: `__tests__/homeProfile.test.tsx` (13 references), `completedScreens.test.tsx` (Sync Center), navigation tests that read Profile/Sync text.
- A guard test that no screen imports the dev sample helper directly (provenance travels in the data).

---

# Part B: BUG-05, Drafts architecture

## B.1 Current architecture (CONFIRMED)

```
                             ┌──────────────────────── in memory ─────────────────────────┐
 Capture wizard ──▶ CaptureSession (ONE at a time; discarded on app close; no restore action)
                    photos[]  ──▶ staged JPEG files on disk (photos/staging, not referenced after a restart)
                    photo metadata store (in memory)
                             └─────────────────────────────────────────────────────────────┘
 Home screen ──▶ HomeSource ──▶ HomeCounters { drafts, pendingSync, failed }          (port #1, count only)
 Drafts / DraftDetails screens ──▶ useDrafts ──▶ DraftsSource { listDrafts, deleteDraft }   (port #2, mine, Batch work)
                                                  └─ default: unavailable; setDraftsSource() is called by NOTHING
 (no screen) ──▶ useObservationDrafts / useObservationDraftDetails ──▶ ObservationRepositories.drafts { listDrafts, getDraft }  (port #3)
                                                  └─ default: unavailable; sample via DEV preview (History screen panel)
 src/services/storage/*  (LocalDatabase, SqlCipher, op-sqlite driver)  ──▶ imported by NOTHING in features or index.js
```

## B.2 Exact files and responsibilities

| Layer | Files | Responsibility | Used by a screen? |
|---|---|---|---|
| Drafts UI | `src/features/drafts/screens/DraftsScreen.tsx`, `DraftDetailsScreen.tsx` | list/empty/loading/error/retry; detail; delete confirmation | yes (routes `Drafts`, `DraftDetails`) |
| **Port #2** | `src/features/drafts/draftsSource.ts` (`DraftSummary`, `DraftsResult`, `DraftsSource`, `get/setDraftsSource`), `useDrafts.ts` | what the Drafts screens read; includes **`deleteDraft`** | yes, only these two screens |
| **Port #3** | `src/features/observations/repositories.ts` (`DraftRepository`, `ObservationRepositories`, `unavailableObservationRepositories`, `get/setObservationRepositories`), `types.ts` (`DraftDisplay`), `hooks.ts` (`useObservationDrafts`, `useObservationDraftDetails`) | the planned read layer for Drafts (README: "future Observation screens (History, Observation Details, **Drafts**, Sync Center…) will read through"); **read-only by a guard test** | **No screen uses the Drafts half.** History and Sync Center use the other two repositories |
| Port #1 | `src/features/home/*` (`HomeCounters`) | Home tiles and the unsent sum | yes |
| DEV samples | `features/observations/mock/sampleObservations.ts` (+ `screens/ObservationPreviewPanel.tsx`), `features/home/mock/sampleHome.ts` (+ `dev/home/installHomeSample.ts`) | labelled in-memory samples | History panel feeds port #3; Home sample feeds port #1; **nothing feeds port #2** |
| Session | `features/observations/capture/{session,captureReducer,useCaptureSession}.ts` | one in-memory observation; actions: start, goToStep, …, discard, reset | n/a |
| Photos | `services/camera/{photoStaging,photoMetadataStore,photoCleanup}.ts` | staged files; metadata in memory; deletion on discard | n/a |
| Storage | `services/storage/*`, `services/workspace/*` | encrypted DB layer (A2', blocked by the op-sqlite SIGABRT) | **no importer** |
| Entry points | `More` row (`more-drafts`), Home Drafts tile → `navigate('Drafts')`; `DraftDetails { draftId }` only from a list row | | |

## B.3 Duplicate and conflicting layers

1. **Two drafts ports for the same thing** (port #2 and port #3). Different types (`DraftSummary {id, editedLabel, stepLabel}` against `DraftDisplay {id, title, meta, updatedLabel, photoCount, photos}`), different registries, different hooks.
2. **Port #2 breaks a stated rule.** `repositories.ts` says "READ ONLY ON PURPOSE... delete... are writes whose rules are still pending team approval", and `observations.test.ts` L304 fails if `repositories.ts` contains a save/delete/remove method. Port #2 adds `deleteDraft` in a file that guard does not scan, so the guard is bypassed in effect.
3. **Third source of truth for counts.** Home counters, port #2 and port #3 each could answer "how many drafts"; no code makes them agree.
4. **Detail screen reads the whole list** (`useDrafts()` then `.find`) although port #3 already has `getDraft(id)` for one record.
5. The README lists "**Draft step model and resume behaviour**" under *Pending team approval*. Port #2's "Current step" label and the Figma "Resumed at Details" frame assume decisions that are not made.

I created port #2 in Batch work. In hindsight it duplicates the intended layer; the correction below removes it rather than adding more code around it.

## B.4 Why the Drafts UI is unreachable on the device (CONFIRMED)

Three facts together:

1. The Drafts screens read **only** `getDraftsSource()`, whose default answers `unavailable`.
2. **No code in any build registers a drafts source** (`setDraftsSource` is called only by tests).
3. The development preview that does supply sample drafts feeds **port #3** (`setObservationRepositories`), which no Drafts screen reads.

Evidence: E2E screenshot `72_drafts_sample.png` (History preview set to Loaded; More → Drafts still "Saving drafts isn't available yet") while the same preview does populate History and Sync Center. So the list/detail/delete UI exists and is unit-tested but cannot appear on the phone.

## B.5 Can `DraftRepository` be reused safely?

**Yes, with two changes and one deliberate gap.**

- It is typed, default-unavailable, ownership-scoped (no worker or scope argument), has loading/loaded/cached/unavailable/error semantics, hooks with tests, a sample, and the right extension point (`setObservationRepositories`).
- Mapping from its `DraftDisplay` to what the UI shows: `title` → row heading, `meta` → second line, `updatedLabel` → "Last edited", `photoCount` → photo count. The detail rows "Local ID" and "Current step" have no field today. `DraftDisplay.meta` is one formatted line, so a separate "step" needs either a new optional field or the step text inside `meta`; that is a UI/view-type decision, not a storage decision.
- **Deletion has no home in it** by design. Until the team decides whether delete lives on the repository or in a separate service (README open question), the delete flow must be **hidden**, not faked.

## B.6 Smallest architecture that supports the current UI without fake persistence

One port, one registry:

```
Drafts screens ──▶ useObservationDrafts / useObservationDraftDetails ──▶ ObservationRepositories.drafts   (existing DraftRepository)
                                                         default: unavailable  │  DEV preview: labelled sample  │  later: real adapter
Home counters, Profile/Sync/Logout counts ──▶ (Part A) labelled values; later derived from the same repository
```

Changes (all small, none touches storage):
1. Drafts list and detail switch to the existing repository hooks (`getDraft(id)` for the detail).
2. Delete UI is rendered **only if** the repository offers an optional deletion capability; none exists, so it is hidden. The confirmation dialog work stays for later.
3. Remove `draftsSource.ts` and `useDrafts.ts` (and their dedicated tests, re-pointed at the repository hooks). **Why removal is justified:** they duplicate port #3, contradict its read-only rule, and cannot be reached. Nothing else imports them.
4. `Home` stays on its port for now; no new repository is created.

Result on the phone: with the DEV preview on, Drafts shows the labelled sample list and detail (UI verifiable, no persistence claimed); in a release build it shows the existing honest "Saving drafts isn't available yet".

## B.7 What can work safely before any database

- Drafts list, detail, empty, loading, error and retry states, over the repository port, with the DEV sample for visual verification.
- The honest unavailable state (unchanged in release).
- Continuing the **single in-memory observation** from the Capture tab (already works; it is not a draft and must not be called one).
- Correct, labelled counts (Part A).
- Consistent "Draft" vocabulary and read-only detail fields that the repository can supply.

## B.8 What must stay unavailable until persistent storage exists

| Capability | Why it must wait |
|---|---|
| **Save draft / "Save draft and exit"** | needs durable storage of: step, details, location evidence, photo references, photo check and review state, ownership. `CameraScreen` already has an optional `onSaveDraftAndExit` prop and renders the button **only when a handler is passed**; it is not passed, so no dead button exists. Keep it that way |
| **Delete draft** (and its photos) | a write; rules pending approval; must also delete staged files and update orphan protection |
| **Resume editing** | the session reducer has **no restore/hydrate action**; `start` only creates a new session; one session at a time; photo metadata, checks and reviews live in memory; the discard-cleanup watcher deletes photos when a session ends. Resume would need a hydrate action, rehydrated metadata, and a rule that a saved draft's photos are exempt from cleanup and from any orphan sweep |
| **More than one draft** | the session model is single-instance |
| **Real counts everywhere** | need one local-record service |
| **Encryption, workspace/tenant ownership, schema, migrations** | the encrypted DB (A2') is not accepted because of the op-sqlite SIGABRT; the tenant model and storage schema are still open team decisions |

## B.9 Recommended implementation stages

| Stage | Content | Needs |
|---|---|---|
| 0 | Approve "the existing `DraftRepository` is the single drafts port" and the removal of port #2 | your approval |
| 1 | **Part A correction** and **Drafts on the repository** (sections A.7 and B.6); delete flow hidden; tests updated | approval only; no storage |
| 2 | Define the **draft write contract** (save, delete, which fields, ownership, photo references, vocabulary) | team decisions |
| 3 | A real adapter on `LocalDatabase` (schema, encryption key, migrations, photo-reference integrity), plus orphan-sweep integration (`activePhotoUris` includes draft photos) | database acceptance (SIGABRT), schema and tenant decisions |
| 4 | Save draft and resume (hydrate action, cleanup exemption, step model) | stage 3 + resume-behaviour decision |
| 5 | Home, Profile, Sync and sign-out counts derived from the same repositories | stage 3 |

## B.10 Risks and regression tests

Risks (Stage 1): removing port #2 touches the Drafts screens and their tests; the repository's `DraftDisplay` lacks "step" and "local ID" fields; the Home "Drafts: N" tile still comes from port #1 and can disagree with the Drafts list in development (documented, not fixed until Stage 5); DEV preview scenarios would change what the Drafts screen shows, which must stay labelled sample.

Regression tests: Drafts screens over `useObservationDrafts` (loading, loaded, empty, cached, unavailable, error and retry; detail via `getDraft`; not-found and unavailable detail); unavailable default unchanged; no delete control while the repository has no deletion capability; read-only guard (`observations.test.ts`) stays green and extended to scan `features/drafts`; no import of `draftsSource`/`useDrafts` remains; navigation tests (`More`, Home tile → Drafts); History and Sync Center unaffected by the same preview; capture flow, discard, photo cleanup and orphan dry run unchanged; i18n parity.

---

# Part C: Approval checklist

## C.1 Recommended for approval (no database or backend needed)

| # | Change |
|---|---|
| A1 | Provenance-carrying unsent count (`unsentFromHome` result type, optional `sample` on `HomeSummary`) and state-based rendering in the five places |
| A2 | Remove "stored" wording from the unsent strings (en, si, ta) once D3 is decided |
| B1 | Declare the existing `DraftRepository` the single drafts port |
| B2 | Drafts list and detail read through `useObservationDrafts` / `useObservationDraftDetails` (`getDraft` for the detail) |
| B3 | Remove `draftsSource.ts` and `useDrafts.ts` and re-point their tests |
| B4 | Hide the delete flow until a deletion capability exists (no dead button, no fake delete) |
| B5 | Extend the read-only guard test to cover `features/drafts` |

## C.2 Requires database, backend or team decisions

| # | Decision / dependency |
|---|---|
| D1 | The unsent definition: which of drafts, pending and failed count, and its vocabulary |
| D2 | Whether Sync Center shows any unsent count while no queue exists |
| D3 | The truthful wording for the count and the sign-out dialog (Figma-approved text may need an amendment) |
| D4 | Design-owner decision on the Home offline/error copy and the "does not delete drafts" line (A.5) |
| D5 | Delete: a method on the repository or a separate service; idempotency; photo-file deletion |
| D6 | Draft data model: step model, fields, ownership, photo references, tenant/workspace |
| D7 | Database acceptance (op-sqlite SIGABRT), schema, encryption key handling, migrations |
| D8 | Resume behaviour and the session-lifecycle change (hydrate action, one or many drafts) |
| D9 | Sign-out with an unfinished observation (separate issue from Batch 1) |

## C.3 Should remain deferred

- Save draft / "Save draft and exit", Resume editing, multiple drafts, real persistence, real counts, delete with photo cleanup.
- Any new database, dependency, native change or backend contract.
- The orphan-photo deletion mechanism (Batch 1 dry run only) until draft references exist.
- Map Preview (Batch 5).
- The Figma comparison of the Home/Profile wording in A.5 (needs the design owner).

---

# 5. Confirmation: nothing was changed

Checked after the investigation (read-only):

- **Source:** no file under `C:\TLB\src`, `index.js`, `__tests__`, `__mocks__` or `test-utils` has a modification time after 14:00 today (0 files); the last source edit was before the Batch 1 device verification.
- **Dependencies and native files:** `package.json` and `package-lock.json` are identical to the original repository's; no package, native, Gradle, Metro or Babel file was modified after 12:30 (0 files). Nothing was installed.
- **Repository and Git:** the original repository still shows the same 111 `git status` entries; nothing was staged, committed, reset, cleaned, stashed, or switched.
- **Device and Metro:** Metro still `packager-status:running` on port 8081 and not restarted; mobile data on; `adb reverse tcp:8081 tcp:8081` unchanged; `.c68` still process 9269 (installed 2026-11-22 12:10:22); the original app untouched (process 28879, last updated 2026-11-21 11:14:37); the staging folder still holds the same 31 files. No app data was cleared, no permission changed, nothing deleted.
- **Files created:** only this report in `C:\TLB\test-reports\`.

Not verified in this investigation: the Figma wording of the Home offline/error and sign-out text (A.5), the Security screen's count on a device, and any behaviour of a real Home source (none exists).

**Stopped. Waiting for your review and explicit implementation approval.**
