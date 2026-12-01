# Batch run progress

Run started 2026-11-28 on branch `map/complete-phase2-3`. `RUN_BATCHES = 3, 4, 5, 6`. Never push.
To continue in a new session: "resume from docs/BATCH_PROGRESS.md". The run instructions (gate, hard stops, rulings) are repeated below.

| Step | Status | Last commit | Next |
|---|---|---|---|
| Pre-step 1: contract 0.3 (added photo rulings) | done | 1a301ad | |
| Pre-step 2: align local database design with the contract | done | 147bbca | |
| Batch 3: assignments and routing | done (tag `batch-3-done`) | the commit tagged | start Batch 4 |
| Batch 4: declutter the Inspection wizard | done (tag `batch-4-done`) | the commit tagged | start Batch 5 |
| Batch 5: declutter Home, Profile, Disease & Symptoms, History, Task Details | done (tag `batch-5-done`) | the commit tagged | start Batch 6 |
| Batch 6: declutter the remaining screens | done (tag `batch-6-done`) | the commit tagged | |
| Finish: `docs/test-reports/BATCH_RUN_SUMMARY.md` | done | the commit tagged | Run complete. Pending: the manual checks; Batch 7 onwards was not part of this run |

Baseline before the run (HEAD `a288fb4`): `tsc` clean, ESLint clean on `src` and `__tests__`, Jest 189 suites / 5575 tests passed.

## Gate for each batch

1. `npx tsc --noEmit`, `npx eslint src __tests__`, `npx jest` all clean (at most 3 fix attempts per failing suite).
2. Device check on the connected phone via adb: battery >= 20 %, `scripts/sync-to-tlb.ps1`, Metro from `C:\TLB` with `adb reverse`, the `.c68` test app, dev sign-in; changed screens in en, si, ta at font scale 1.0 and 1.3; logcat clean; only the tile host. Never toggle airplane mode, Wi-Fi, mobile data, hotspot or Bluetooth. Record the phone state first and restore all of it. Evidence only in `%TEMP%`, deleted afterwards.
3. `docs/test-reports/BATCH_N_REPORT.md` (the older `BATCH_3_*` to `BATCH_5_*` files are earlier work; the new names are `BATCH_N_REPORT.md`); NOT AUTOMATABLE items go to `docs/MANUAL_CHECKS_PENDING.md`.
4. README status table, this file, tag `batch-N-done`.

Hard stops: a failing test after 3 attempts; crash, ANR or red box; cut text, covered header, broken flow or missing mandatory element after 2 fixes; a new dependency, native change or rebuild; phone disconnected or battery under 15 %; git conflict or history change; data that looks real; anything needing a push; an uncovered decision affecting stored data or security.

## Rulings

Synthetic data only. Contract first, then code. testIDs moved, never renamed; tests never weakened; en/si/ta key parity; new si/ta strings are provisional and listed in `docs/i18n/`. Every changed screen goes in `docs/DEVIATIONS.md`. Collapsed sections with an error auto-open; mandatory elements are never hidden. Home keeps Logout (compact icon allowed). The wizard keeps the footer Back (the app-bar arrow on wizard steps may go). Settings and Security stay separate. Division is read-only; "Correct division" is a read-only message. Task location is the Division only; manual pin only for Inspections (`location_source = manual`); "could not complete" is parked; in-app camera only; no AI diagnosis.
Photos (added): minimum 5 for Inspections, Independent observations and resubmissions, counted on the whole set; maximum 10; one constant (`OBSERVATION_MIN_PHOTOS`, `OBSERVATION_MAX_PHOTOS`); Photos and Validation show "n of 5" and say how many are missing.

## Notes

- Device: the phone refuses adb input and settings writes. Drive the app with the debugger scripts, simulate font 1.3 in `C:\TLB` only, restore afterwards (see `MANUAL_CHECKS_PENDING.md`). Never use `monkey`. Metro was already running from `C:\TLB` (port 8081); stop it at the end of the run.
- Device and edit helper scripts of this run are in the session scratchpad (`dev.py`, `cdp.js`, `flow.py`, `sim13.py`, `net.py`, `loc.py`, `ed.py`, `scan.py`, `review.py`); a new session must write them again.
- Phone starting state: font scale 1.0, system locale en-GB, animations 1/1/1, auto-rotate off (`cmd window user-rotation lock 0`), screen timeout unchanged, camera and location permissions granted, app language English, `adb reverse` list empty.
