# Batch 5 report: shorter Home, Profile, Disease & Symptoms, History and Task Details

Date 2026-11-28 (batch run). Branch `map/complete-phase2-3`. Contract version 0.4. Not pushed. (The older `BATCH_5_*` files in this folder belong to earlier work.)

## What changed and why

Follows [declutter audit](UI_DECLUTTER_AUDIT.md) sections 4.2, 4.5, 4.6, 4.10 and 4.12 and the owner's rulings. Screen-by-screen list (moved, kept, dropped, new testIDs) in [DEVIATIONS](../DEVIATIONS.md), entry "Batch 5".

| Screen | Result |
|---|---|
| Home | One counters strip, two recent records, longer notes behind information buttons; Log out kept |
| Profile | Account, one read-only line, Change password, Sign out; device rows and notes under "Device and storage" |
| Disease & Symptoms | Required fields visible; the rest under "More details", open by itself for an error or an empty mandatory description |
| History | Title, date line, Upload and Review chips |
| Task Details | One line per field |

Not done from the audit, on purpose: "2 due soon" on Home and relative dates on History (no approved rule; History receives date text).

## Commits

`ad962b3` (code, tests, strings, deviations) and the commit of this report (counter wrapping fix).

## Tests

`tsc` clean; ESLint clean on `src`, `__tests__` and `test-utils`; Jest **192 suites, 5608 tests passed** (after Batch 4: 191 / 5601).

New: `__tests__/screenDeclutter.test.tsx`. Updated because they asserted the old layout: Home, Profile, History, preview and Disease & Symptoms tests open the Details rows or sheets first; the recent list expects two records; the History count and photo-count cases now assert they are not drawn; empty character counts are no longer expected.

## Device check

Redmi 13C, `.c68`, same method and limits as earlier batches (React Native debugger; font scale 1.3 **simulated**; see [manual checks](../MANUAL_CHECKS_PENDING.md)). Battery 33 % or more. No rebuild. Sample data only; History used the debug preview.

| Check | en | si | ta |
|---|---|---|---|
| Home, Profile, History, Task Details, Disease & Symptoms at 1.0: no cut text, header and tab bar clear | PASS | PASS | PASS |
| Same at simulated 1.3 | PASS | PASS | PASS after fix |
| Information sheets and Details rows open and close | PASS | PASS | PASS |
| Division, Log out, Sign out, Upload and Review chips visible without opening anything | PASS | PASS | PASS |
| "More details" opens by itself after Edit when a field inside has an error | PASS | PASS | PASS |
| Crash, ANR, red box, fatal log lines | PASS (none) | PASS | PASS |
| Network: no non-loopback connection on these screens | PASS | | |
| Real touch, Android Back, real system font scale, TalkBack | NOT AUTOMATABLE | | |

**Defect found and fixed (first attempt):** at large text, Tamil counter names on Home broke in the middle of a word. The counters now take the width of their own text and wrap to a second row.

**Observation, not changed:** at large text a title-only information message can show extra space under its text (Profile, Tamil and Sinhala). No text is cut.

**Phone state:** unchanged settings; app left in English and stopped; screenshots deleted.

## Not verified

TalkBack reading of the recent-record rows (the date is in their label); release build.

## Assumptions

Rows marked "Batch 5" in [DECISIONS_LOG](../DECISIONS_LOG.md).
