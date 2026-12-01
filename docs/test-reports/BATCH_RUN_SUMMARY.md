# Batch run summary: batches 3 to 6

Date 2026-11-28. Branch `map/complete-phase2-3`, started at `a288fb4`. Nothing was pushed. No new dependency, no native or Gradle change, no rebuild.

**Result: all four batches done and tagged. No hard stop.** The device check was weaker than specified (see below).

## Batches

| Step | Status | Commits | Tag | Jest (suites / tests) | Device check |
|---|---|---|---|---|---|
| Pre-step 1: contract 0.3 (added photo rulings) | done | `1a301ad` | | | |
| Pre-step 2: database proposal aligned with the contract | done | `147bbca` | | | |
| 3: assignments, routing, one active assignment | done | `c99f0df`, `e557e66`, `5f35054` | `batch-3-done` | 190 / 5593 | PASS with the limits below; 1 clipped label and 1 Tamil wording defect fixed |
| 4: shorter Inspection wizard, 5-to-10 photos | done | `7d874cb`, `3768171` | `batch-4-done` | 191 / 5601 | PASS with the limits below |
| 5: shorter Home, Profile, Disease & Symptoms, History, Task Details | done | `ad962b3`, `48435c8` | `batch-5-done` | 192 / 5608 | PASS with the limits below; 1 Tamil wrapping defect fixed |
| 6: shorter remaining screens | done | `1730825` and the commit tagged | `batch-6-done` | 193 / 5614 | PASS with the limits below; 3 large-text defects fixed |

Baseline before the run: 189 / 5575. `tsc` and ESLint were clean at each gate. Reports: [3](BATCH_3_REPORT.md), [4](BATCH_4_REPORT.md), [5](BATCH_5_REPORT.md), [6](BATCH_6_REPORT.md).

## Limits of the device check (please read)

The phone refused `adb shell input`, `settings put` and `wm density`: MIUI's **"USB debugging (Security settings)"** permission is not granted. Instead of stopping:

- controls were driven through the React Native debugger, which calls the app's own handlers. **No real touch was tested**, so a tap blocked by an overlay would not be detected (screenshots were checked for covered headers, tab bars and footers);
- **font scale 1.3 was simulated** in the build mirror (text size and line height, plus the reported `fontScale`), then removed. The real system setting was not tested;
- the Android Back button was not pressed;
- location and photos in Batch 4 and 6 were synthetic entries injected into the debug app.

If you require real touch and the real font setting as part of the gate, treat batches 3 to 6 as pending those two checks: enable the permission and run them.

Other events: the first app launch used `monkey`, which switched auto-rotate on; it was set back to off. One screenshot caught another app's notification; it was deleted at once and nothing from it was recorded. A Metro server from `C:\TLB` was already running at the start; it was reused and stopped at the end.

## Assumptions made

From [DECISIONS_LOG](../DECISIONS_LOG.md):

1. The request mentioned a "first pre-step" that was not included; contract 0.3 (your added rulings) was done in its place.
2. The unused `task_category` table was dropped from the database proposal.
3. Start or Continue only for type Inspection or Task with status Assigned or In progress (contract 3.28).
4. The active assignment is held in memory only; discarding an Inspection's observation releases it; a started Task blocks others until sign-out or app restart (there is no submit yet).
5. An observation already in progress blocks starting an Inspection.
6. The old "reference" and "text location" fields were removed from the assignment view.
7. Four sample assignments, all "Assigned", although the web side allows one open assignment.
8. The 5-photo minimum is shown but blocks no step (nothing can be submitted yet).
9. The 10-photo maximum is enforced at every way in.
10. The wizard's App Bar arrow is hidden while the footer Back shows, and returns while typing.
11. Home shows two recent records; no "due soon" count and no relative dates.
12. Login, More, the Language sheet, My Division and Set new password were left as they are.
13. Recovery demonstration notices show in debug builds only.

## Worth your attention

- A started Task cannot be finished or released until Batch 7: other assignments stay blocked until sign-out or app restart.
- Some audit items drop elements outright (record count, photo counts on rows, badges, the Change password "Cancel"). Each is listed in [DEVIATIONS](../DEVIATIONS.md); say if any should return.
- Storage & network help text is out of date (not part of these batches).
- Persisting assignments and Task drafts across an app restart needs the local database (DB-2).

## Manual checks pending

Full list: [MANUAL_CHECKS_PENDING](../MANUAL_CHECKS_PENDING.md).

- Real touch on every changed control; Android Back; real font scale 1.3 in en, si, ta.
- TalkBack; sunlight readability; visual judgement.
- Native-speaker review of the new Sinhala and Tamil strings (one list per batch in `docs/i18n/`).
- Keyboard-open header on Disease & Symptoms.
- A real GPS fix, real photos to the cap, the camera after the first photo, Passed and Needs-improvement photo results.
- Set new password, Password reset and the running photo check were not reached on the device.
