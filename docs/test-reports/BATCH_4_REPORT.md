# Batch 4 report: shorter Inspection wizard and photo limits

Date 2026-11-28 (batch run). Branch `map/complete-phase2-3`. Contract version 0.4. Not pushed. (The older `BATCH_4_*` files in this folder belong to earlier work.)

## What changed and why

| Change | Why |
|---|---|
| Start, Location, Photos, Validation and Review show one line per fact; figures and explanations are in "Details" rows or information sheets | [Declutter audit](UI_DECLUTTER_AUDIT.md) sections 4.1, 4.3, 4.11 and 4.20 |
| Location: "Location recorded · Good · Device GPS" with warnings above it; coordinates, accuracy and times under Details | Words first, numbers on request |
| Review: one summary sentence; "All entries" opens by itself while something is missing | An error is never behind a closed row |
| "Not saved yet" once, under the stepper; one Back on screen (the App Bar arrow only while the footer Back is hidden) | Audit X1, X2 and the owner's ruling |
| Photo counter "2 of 5 photos" on Photos and Validation; Validation says how many are missing; 10 at most at every way in | Owner's added ruling; contract 5.13. One constant in `src/app/config/photoPolicy.ts` |

Screen-by-screen list: [DEVIATIONS](../DEVIATIONS.md), entry "Batch 4".

## Commits

`7d874cb` (code, tests, strings, deviations) and the commit of this report.

## Tests

`tsc` clean; ESLint clean on `src`, `__tests__` and `test-utils`; Jest **191 suites, 5601 tests passed** (after Batch 3: 190 / 5593).

New: `__tests__/captureDeclutter.test.tsx` (what is collapsed, counter, missing message, maximum, sink refusal) and `test-utils/openDisclosures.ts`.

Updated because they asserted the old layout (about 100 first failures): tests about content now open the Details row or sheet first and keep their assertions; wizard tests press the footer Back where they used the removed arrow; photo-count expectations use the counter; "12 photos with no maximum" became "the maximum of 10"; Validation tests that expect nothing to fix now add 5 photos; the Not-saved, Review notice and "not checked" strings follow the new wording; one Discard test picks the open dialog among several modals.

## Device check

Redmi 13C, `.c68`, same method and limits as Batch 3 (controls driven through the React Native debugger; font scale 1.3 **simulated**; see [manual checks](../MANUAL_CHECKS_PENDING.md)). Battery 29 % or more. No rebuild.

The location was **synthetic** (a point in the sea) and photos were synthetic entries without files, both injected into the running debug app: no GPS fix was requested and no picture was taken.

| Check | en | si | ta |
|---|---|---|---|
| Start, Location, Photos, Validation, Review at 1.0: no cut text, header and footer clear | PASS | PASS | PASS |
| Same at simulated 1.3 | PASS | PASS | PASS |
| Details rows and information sheets open and close | PASS | PASS | PASS |
| Accuracy warning, map privacy link, attribution and both credit links visible with Details closed | PASS | PASS | PASS |
| Counter 0, 2, 5 and 10; camera entry disabled at 10; missing-photo message | PASS | PASS | PASS |
| Review entries open while incomplete, closed when complete; Discard returns to Start | PASS | PASS | PASS |
| Camera at 10: warning shown, shutter disabled; "Add more" disabled (UI dump and handler state, no screenshot) | PASS | not run | not run |
| Crash, ANR, red box, fatal log lines | PASS (none) | PASS | PASS |
| Network: the app's only remote connection is the tile host (port 443) | PASS | | |
| Real touch, Android Back, keyboard-open header, real system font scale, TalkBack, real GPS fix, real photos | NOT AUTOMATABLE or not run | | |

**One screenshot** caught a notification from another app over the page header. That image and its contact sheet were deleted at once; nothing from it is recorded.

**Phone state:** unchanged settings (font scale 1.0, auto-rotate off); app left in English and stopped; screenshots deleted.

## Not verified

The keyboard-open App Bar arrow on a device (Jest covers it); a real camera capture and a real GPS fix on this build; release build.

## Assumptions

Rows marked "Batch 4" in [DECISIONS_LOG](../DECISIONS_LOG.md): the minimum is shown but locks no step; the maximum is enforced at every way in; the App Bar arrow returns while typing.
