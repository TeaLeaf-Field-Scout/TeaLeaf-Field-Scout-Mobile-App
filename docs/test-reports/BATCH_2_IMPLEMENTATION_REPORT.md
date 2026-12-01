# Batch 2 Implementation Report: BUG-02 and BUG-05 (Stage 0 and Stage 1)

Date: 2026-11-22. Work done only in `C:\TLB` (the `.c68` test-app track). Scope: the approved Stage 0 and Stage 1 of `BATCH_2_INVESTIGATION.md`. **Automated verification is complete. Nothing in this batch has been verified on the phone** (section 8). I did not start Batch 3 or Batch 5 (Map Preview).

## 1. Summary

| Item | Result |
|---|---|
| BUG-02: unsent counts with provenance, five locations | Implemented, tested |
| BUG-05: Drafts on the existing `DraftRepository` hooks; separate `DraftsSource`/`useDrafts` removed; Delete and Resume not exposed | Implemented, tested |
| Storage Help wording | **Proposal only** (section 5); no change made |
| Home offline banner, Home error wording | **Not changed**, as instructed |
| Persistence, database, sync, backend, Resume, Delete | **Not introduced** |

Verification: **TypeScript clean; ESLint clean on every changed file; full Jest 168 / 168 suites, 5149 / 5149 tests (before this batch: 167 suites, 5089 tests); 704 translation keys in each of English, Sinhala and Tamil with no missing key or placeholder mismatch.**

## 2. Part A: BUG-02, count provenance

**Before.** `unsentFromHome(result)` returned a bare number (`drafts + pendingSync + failed` from the Home source, or `undefined`). Five places printed it as "N — stored on this device" or "Unsent records on this device: N". The sample data's 6 appeared unlabelled on Sync Center and Security, and "stored" claimed a persistence that does not exist.

**After.** The figure now carries its provenance, decided in one place and worded in one place, so the five locations cannot disagree.

- `HomeSummary` has an optional `sample?: boolean`. Only the development sample sets it (`true`, including the sample's "empty" summary, whose zeros are made up). A real source never sets it.
- `unsentFromHome` returns `{ kind: 'unavailable' }` or `{ kind: 'count', count, sample, cachedAt? }`:
  - loading, no source (the release default) and error → **unavailable** (never 0);
  - a `loaded` source → the count (a real zero stays a real zero, because only a source that answered zeros produces it);
  - a `cached` source → the count with `cachedAt` (the refresh text the source supplied);
  - the development sample → `sample: true`.
- New shared wording helper `unsentText.ts` (`unsentValueText` for rows, `unsentLineText` for the dialogs). Priority: sample, then saved data, then plain. Unavailable → row "Not available"; dialog line **left out** (never 0).

| State | Row (Sync Center, Profile) | Sign-out dialog line (Profile, Security, Home) |
|---|---|---|
| Real | `15` | `Unsent records: 15.` |
| Real zero | `0` | `Unsent records: 0.` |
| Sample | `6 (sample data, not real records)` | `Unsent records: 6 (sample data, not real records).` |
| Saved (cached) | `15 (saved data, may be outdated; last refreshed <when>)` | `Unsent records: 15 (saved data, may be outdated; last refreshed <when>).` |
| Unavailable / loading / error | `Not available` | line omitted |

The word "stored" and the phrase "on this device" are gone from the count strings (Sinhala and Tamil updated the same way). No wording claims a sync queue or offline persistence exists.

Left unchanged on purpose: Home's tiles and "Sample data" banner; `profile.logoutBody` ("Signing out does not delete drafts or unsent records on this device"), which you did not include and which needs the design owner (it still implies such records exist); the Home offline and error banners.

**Files (Part A)**
- `src/features/home/types.ts`: optional `sample` on `HomeSummary`.
- `src/features/home/mock/sampleHome.ts`: sample and empty-sample summaries set `sample: true`.
- `src/features/profile/profileInfo.ts`: `UnsentCount` type; `unsentFromHome` returns it.
- NEW `src/features/profile/unsentText.ts`: shared wording.
- `src/features/profile/components/LogoutDialog.tsx`: prop `unsentCount?: number` replaced by `unsent?: UnsentCount`; the line comes from the shared helper.
- `src/features/profile/screens/ProfileScreen.tsx`, `src/features/settings/screens/SecurityScreen.tsx`, `src/features/home/screens/HomeScreen.tsx`, `src/features/sync/screens/SyncCenterScreen.tsx`: pass and render the new type (all five locations).
- `src/i18n/locales/en.json`, `si.json`, `ta.json`: `profile.unsentValue` (now just the count), new `unsentValueSample`, `unsentValueCached`, `logoutUnsentSample`, `logoutUnsentCached`; `logoutUnsent` reworded.

## 3. Part B: BUG-05, one Drafts architecture

**Before.** The Drafts screens read a separate `DraftsSource` through `useDrafts`, which nothing registered in any build, while the existing `DraftRepository` hooks had no Drafts consumer. Result: the Drafts UI could never appear on the phone, and the separate port carried a `deleteDraft` that the repository layer's read-only rule forbids.

**After.**
- `DraftsScreen` reads `useObservationDrafts()`; `DraftDetailsScreen` reads `useObservationDraftDetails(id)`, which asks the repository for that one draft (`getDraft`), so the detail no longer loads the whole list. Both read the same registry (`getObservationRepositories().drafts`), the same one History and Sync Center already use.
- States: loading; loaded with drafts; loaded-and-empty (a real "No drafts"); cached (labelled as saved, possibly outdated, with the refresh time); **unavailable** (the release default, with the existing honest "Saving drafts isn't available yet"); error with Try again. The detail adds **not found** (the repository answered and has no such draft), which is a different state from unavailable.
- The rows show only fields the repository supplied (title, meta, updated label, photo count); a missing field is left out and nothing is invented.
- **Delete and Resume are not exposed.** There is no delete button, confirmation, or `deleteDraft`, no "Continue editing", and no restore/save/resume code. The delete strings (`delete`, `deleteTitle`, `deleteBody`, `keep`, `deleteFailedTitle`, `deleteFailedBody`) and the unused `currentStep`, `detailTitle`, `openDraft` were removed in all three languages.
- **DEV sample data is labelled.** The sample drafts' text now reads "Sample draft N" and "Sample data, not a real draft" in every row and in the detail.
- **Release stays honest.** With nothing registered, both screens show "unavailable" (never "No drafts") and no record.
- **Removed, after verifying they had no other consumers** (only the two Drafts screens and the old Drafts test imported them): `src/features/drafts/draftsSource.ts` and `src/features/drafts/useDrafts.ts`.
- **No new repository, port, adapter or source.** `repositories.ts`, `hooks.ts` and `types.ts` are unchanged.

**Files (Part B)**
- `src/features/drafts/screens/DraftsScreen.tsx`, `DraftDetailsScreen.tsx`: rewritten on the existing hooks.
- DELETED `src/features/drafts/draftsSource.ts`, `src/features/drafts/useDrafts.ts`.
- `src/features/observations/mock/sampleObservations.ts`: sample draft `meta` text only.
- `src/i18n/locales/en.json`, `si.json`, `ta.json`: `drafts` and `draftDetails` blocks (reworded `errorBody` to "Your drafts could not be loaded. Try again."; added `cachedTitle`, `cachedBody`, `photos`, `photosLabel`, `summary`, `draftDetails.notFoundTitle`, `notFoundBody`).

## 4. Tests

**New**
- `__tests__/unsentCount.test.tsx` (44 tests): each of the five locations (Sync Center, Profile row, Profile dialog, Security dialog, Home dialog) for real, real zero, sample, cached, cached sample, unavailable and error; no "stored" wording; `unsentFromHome` provenance; Sinhala and Tamil strings.
- `__tests__/drafts.test.tsx` (22 tests, replaces the old file): list and detail over `setObservationRepositories`; loaded, empty, cached, loading, error and retry; detail via `getDraft` and never the list; not found, unavailable, missing id; one registration feeds both screens; the separate source and hook are gone; no Delete or Resume testIDs or text in any state; no delete/save/resume code; release unavailable; DEV sample labelled; no "stored" wording; translation keys and the removed delete keys in all three languages; navigation (row opens `DraftDetails` with the id, back to Drafts, to the Capture tab).

**Updated**
- `__tests__/homeProfile.test.tsx`: new wording and the `unavailable` result type; the "every Profile string is translated" test (26 keys now) no longer demands that a string consisting only of a placeholder differ from English.
- `__tests__/homeData.test.tsx`: the sample summary now has the `sample` key; the import-guard test required rewording a doc comment in `types.ts` (no path to the sample in it).
- `src/features/observations/__tests__/observations.test.ts`: the read-only guard now also scans `src/features/drafts` (no save, update, delete, remove, submit, retry, sync, upload, write, resume, restore or hydrate calls; no `draftsSource`, `useDrafts`, `setObservationRepositories` or `LocalDatabase` references).

**Results**

| Check | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| ESLint, all changed and new files | clean (one shadowed-variable warning in my new guard test was fixed) |
| Focused: unsentCount 44, drafts 22, homeProfile 31, homeData 36, observations 25 | all pass |
| Full Jest | **168 / 168 suites, 5149 / 5149 tests** |
| Translation parity | 704 keys per language; 0 missing; 0 placeholder mismatches |

Not run: any Android build, lint or device test.

## 5. Storage Help: proposal only (not applied)

Current `storageHelp.aBody` says "This version of the app does not save observations, drafts or photos yet." That is wrong about photos: photos are written to temporary files in the app's private folder, and some from earlier sessions are still there (BUG-03; 31 files, reported by the dry run). `storageHelp.eBody` ("The app does not delete your files or clear its own data for you") is also inexact, because the app does delete its own temporary photo files when you remove, retake or discard.

Proposed English wording, for your decision (Sinhala and Tamil to follow once the English is approved):

- **aTitle:** "Where is my work stored?" (unchanged)
- **aBody:** "This version of the app does not save observations or drafts. An observation you are working on exists only while the app is open, and closing the app discards it. Photos you take are kept as temporary files in the app's private storage so they can be shown and checked. They are removed when you remove a photo, retake it or discard the observation. If the app closes unexpectedly, some temporary photo files can stay on the phone until a cleanup feature is added. They are not drafts, and the app cannot open them again. Only your sign-in state and language choice are kept, and only while the app is open."
- **eBody:** "Free up space on your phone by removing files and apps you no longer need, using the phone's own storage settings. The app removes its own temporary photo files when you remove, retake or discard a photo, but it does not delete your other files or clear its own data for you."

Whether leftover temporary files are worth mentioning at all, and in how much detail, is for you and the design owner.

## 6. Verification checklist

| Requirement | Result |
|---|---|
| All five count locations verified | Yes: automated, per state (`unsentCount.test.tsx`) |
| Sample is labelled; cached is labelled outdated; unavailable shown; zero only from a genuine source | Yes: tested for all five locations |
| No "stored on this device" wording for counts; no claim of a real queue or persistence | Yes |
| Drafts list and detail use the same repository architecture | Yes: tested (one registration feeds both; source scan) |
| Delete and Resume not exposed | Yes: tested for testIDs, text and code, in every state |
| DEV sample labelled | Yes |
| Release unavailable honest | Yes: "unavailable", never "No drafts" |
| No persistence or database behaviour introduced | Yes: no storage, database, file, network or sync import was added; the guard test forbids `LocalDatabase` in `features/drafts`; no dependency changed |
| No staged photo modified | Yes: SHA-256 check after the work: **31 of 31 match** `staging_manifest_after_batch1.txt`, no extra files, 31 files, 12,955 KB, newest modification 11:03 (`batch1-verification\logs\hash_check_batch2_final.txt`). No photo was touched by this batch |

## 7. Safety confirmations

- **Scope:** only `C:\TLB`. 20 files created or modified (the ones listed in sections 2 to 4; 2 of them are new: `unsentText.ts` and `unsentCount.test.tsx`; `drafts.test.tsx` was rewritten) and 2 files deleted (`draftsSource.ts`, `useDrafts.ts`).
- **No** dependency, native, Android, Gradle, Metro or Babel file changed (0 files modified after 12:30); `package.json` and the lockfile are unchanged.
- **Metro:** still `running` on port 8081, never stopped, restarted or reconfigured. Metro watches `C:\TLB`, so saving files may hot-reload modules in the open app; the app process (9269) was not restarted, and no new `[staging-dry-run]` line or JavaScript error appeared in the log after the edits began.
- **Device:** mobile data on; `adb reverse tcp:8081 tcp:8081` unchanged; ADB was used only for read-only checks. `.c68` was not reinstalled; no app data cleared and no permission changed. The original app was never touched (last updated 2026-11-21 11:14:37; process 28879). `.trial` and `.stage3` untouched.
- **Git:** the original repository still shows the same 111 entries; nothing staged, committed, reset, cleaned, stashed or switched.
- Each file's existing line endings were preserved.

## 8. Remaining limitations and device verification

**Remaining limitations**
- **Not changed, pending design-owner review:** the Home offline banner and Home error wording, and `profile.logoutBody`.
- **Not changed, proposal pending:** Storage Help wording.
- **Home vs Drafts (development only):** Home's "Drafts: N" tile still comes from the Home source and can disagree with the Drafts list (different sources, which Stage 5 would unify). The Home sample banner covers this on Home.
- **Where DEV sample drafts appear:** only while the History screen's DEV preview is set to a scenario (it registers the sample repositories). By default the Drafts screen shows "unavailable".
- The "Local ID" row shows the repository's opaque id as supplied.
- Sinhala and Tamil strings I wrote are unreviewed by native speakers.
- Stages 2 to 5 (write contract, real adapter, resume, derived counts) and all of Part C of the approval remain deferred.

**Device verification still needed (not performed).** On the Redmi 13C with `.c68` and Metro running:
1. More → Sync Center, Profile, and the Profile, Security and Home sign-out dialogs: with the dev Home sample, each shows "6 (sample data, not real records)" and no "stored". Confirm Security and the Sync Center row too (not seen with a count in the earlier E2E).
2. More → Drafts with the preview off: "Saving drafts isn't available yet", no list, no Delete, no Continue editing.
3. More → History → open the DEV preview and choose Loaded, then More → Drafts: "Sample draft 1/2" rows labelled "Sample data, not a real draft"; open one: detail with no Delete or Resume. Try the Cached, Empty and Error scenarios and the Back and Retry actions.
4. Switch to Sinhala and Tamil and check the new strings fit.
5. Take no photos during this check; if you do, remove or discard them in the app, then compare the 31 SHA-256 values with the manifest.

**Stopped after reporting. Waiting for your review.** Batch 3 and Batch 5 (Map Preview) are not started.
