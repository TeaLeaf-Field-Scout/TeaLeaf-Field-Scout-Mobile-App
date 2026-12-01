# Batch 3 report: assignments, routing and one active assignment

Date 2026-11-28 (batch run). Branch `map/complete-phase2-3`. Contract version 0.4. Not pushed. (The older `BATCH_3_*` files in this folder belong to earlier work.)

## What changed and why

| Change | Why |
|---|---|
| Assignment view model follows contract sections 3 and 4; the source stays a read-only port | The web side owns definitions |
| Sample source (debug only) with one Inspection and three Tasks: photos required with minimum 5; photos not required; notes required | Every requirement mode can be seen. Release still shows "No tasks available yet" |
| Task Details: type, category (Tasks), read-only Division, priority, due date with an overdue label from the device clock, status as received, collapsed instructions, "What you need to submit", Start or Continue | Batch scope |
| Inspection opens the capture wizard and the observation carries the assignment ID; Task opens **Complete task** (summary only, no GPS) | Contract 3.4, 4.17, 5.17 |
| One active assignment; an observation already in progress is never replaced | Contract 3.27 and owner ruling |
| Start or Continue only for a known type with status Assigned or In progress | Contract 3.28 |
| `OBSERVATION_MIN_PHOTOS` / `OBSERVATION_MAX_PHOTOS` in `src/app/config/photoPolicy.ts` | One place for the photo numbers; the capture steps use it from Batch 4 |

## Commits

| Commit | Content |
|---|---|
| `1a301ad` | Pre-step 1: contract 0.3, progress file |
| `147bbca` | Pre-step 2: local database proposal aligned |
| `c99f0df` | Contract 0.4 |
| `e557e66` | Feature, tests, strings, deviations |
| the commit of this report | Clipped caption fix, Tamil "Category" word, report |

## Tests

`tsc` clean; ESLint clean on `src` and `__tests__`; Jest **190 suites, 5593 tests passed** (baseline 189 / 5575).

New: `__tests__/assignments.test.tsx`. Updated because they asserted the old model or layout: `tasks.test.tsx` and `batch2TasksSource.test.tsx` (new fields, four samples, supplied statuses, moved ownership note); six route-count assertions (17 to 18 for the new route). The "no status values in Tasks code" guard now allows the two open statuses only in the rules file and the sample.

## Device check

Redmi 13C, `.c68` test app, Metro from `C:\TLB` after `sync-to-tlb.ps1`. No native or dependency change, so no rebuild. Battery 24 to 26 %.

**Limit:** the phone refused adb taps and settings writes. Controls were driven through the React Native debugger; font scale 1.3 was **simulated**. See [manual checks](../MANUAL_CHECKS_PENDING.md).

| Check | en | si | ta |
|---|---|---|---|
| My Tasks, Task Details (4 assignments), Complete task at 1.0: no cut text, header and tab bar clear | PASS | PASS | PASS |
| Same at simulated 1.3 | PASS | PASS | PASS |
| Instructions expander and information sheet open and close | PASS | PASS | PASS |
| Starting a Task blocks the others (button disabled, reason shown) | PASS | PASS | PASS |
| Inspection opens capture at Location; Back shows Continue; discard releases the block | PASS | not run | not run |
| Crash, ANR, red box, fatal log lines | PASS (none) | PASS | PASS |
| Network: no non-loopback connection by the app (no map opened) | PASS | | |
| Real touch, Android Back, real system font scale, TalkBack | NOT AUTOMATABLE | | |

**Defects found and fixed during the check** (first attempt): "What you need to submit" showed as "What you need to" in Task Details (Android clips the last word of a self-sized caption that has letter spacing); the same layout on the task card chip row was corrected. Tamil used one word for both "Category" and "Division".

**Observation, not changed:** at simulated 1.3 the information message on Complete task (English) has a larger gap between its title and body; no text is cut.

**Phone state:** started with font scale 1.0, system locale en-GB, auto-rotate off, app in English. The first launch used `monkey`, which switched auto-rotate on; it was set back to off. All restored; app force-stopped; screenshots deleted.

## Not verified

Release build behaviour on a device (Jest only); everything marked NOT AUTOMATABLE.

## Deviations and assumptions

[DEVIATIONS](../DEVIATIONS.md) entry "Batch 3". Assumptions in [DECISIONS_LOG](../DECISIONS_LOG.md) (rows marked "Batch 3"). The active assignment lives in memory only; keeping it across a restart needs the local database (DB-2).
