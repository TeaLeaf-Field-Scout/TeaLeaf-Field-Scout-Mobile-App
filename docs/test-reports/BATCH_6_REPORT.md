# Batch 6 report: shorter remaining screens

Date 2026-11-28 (batch run). Branch `map/complete-phase2-3`. Contract version 0.4. Not pushed.

## What changed and why

The remaining screens of the [declutter audit](UI_DECLUTTER_AUDIT.md), in its ranking order. The screen-by-screen list, including what was **left unchanged on purpose and why**, is in [DEVIATIONS](../DEVIATIONS.md), entry "Batch 6".

Changed: Change password, Photo quality review, Photo check, Photos reviewed, Captured photos, Camera (leaf-guide words only until the first photo), Sync Center, Help & about, My Tasks cards, Drafts, Draft details, Storage & network help, Settings, Security, Forgot password, Verify code and Password reset (demonstration notice in debug builds only).

Unchanged: Set new password, Login, More, Language sheet, My Division, Splash, Map, Observation details.

## Commits

`1730825` (code, tests, strings, deviations) and the commit of this report (layout fixes from the device check).

## Tests

`tsc` clean; ESLint clean on `src`, `__tests__` and `test-utils`; Jest **193 suites, 5614 tests passed** (after Batch 5: 192 / 5608).

New: `__tests__/screenDeclutterMore.test.tsx`. Updated because they asserted the old layout: photo review, check and reviewed tests open "Why", "Details" or the information button first; Draft, Sync, Help, Security and Storage help tests do the same; Change password tests use the App Bar Back instead of the removed Cancel; tests of the removed badge, photo counts and empty "other settings" notice now assert they are not drawn; tests with several modals pick the open one.

## Device check

Redmi 13C, `.c68`, same method and limits as earlier batches (React Native debugger; font scale 1.3 **simulated**; see [manual checks](../MANUAL_CHECKS_PENDING.md)). Battery 37 % or more. No rebuild. Sample and synthetic data only: History, Drafts and Sync Center used the debug preview; photo entries had no files, so only the "Failed" review result occurred.

| Check | en | si | ta |
|---|---|---|---|
| Forgot password, Verify code, My Tasks, More, Drafts, Draft details, Sync Center, My Division, Settings, Security, Help, Storage help, Change password, Captured photos, Photo review, Photos reviewed at 1.0 | PASS | PASS | PASS after fix |
| Same at simulated 1.3 | PASS after fixes | PASS | PASS after fixes |
| Details rows and information sheets open and close; "Why" open for a failed photo; keep-after-confirm flow | PASS | PASS | PASS |
| Password rules and progress visible | PASS | PASS | PASS |
| Camera: leaf words before the first photo, gone after it, guide square stays (UI dump, no screenshot) | PASS | not run | not run |
| Crash, ANR, red box, fatal log lines | PASS (none) | PASS | PASS |
| Network: no non-loopback connection on these screens | PASS | | |
| Set new password, Password reset, Photo check (running) | not reached on the device (Jest only) | | |
| Real touch, Android Back, real system font scale, TalkBack | NOT AUTOMATABLE | | |

### Defects found and fixed (layouts that already existed)

| Defect | Fix | Attempts |
|---|---|---|
| Tamil "Verify your email" ended in "…" in the header | Titles on pushed screens, the auth screens and the wizard may wrap to a second line | 1 |
| At large text a long Tamil field label pushed the required mark to the screen edge, partly off it | The label wraps and leaves room for the mark (shared form field) | 1 |
| At large text Tamil photo-criterion names broke to a letter per line | The name sits above its badge | 2 |

### Observations, not changed

- At large text, labels in the two-column data cards (Profile, Security, Draft details) can break inside a Sinhala or Tamil word. Nothing is cut.
- Storage & network help still says there is no real connection check and that the Sync Center is not available; both are out of date (already listed in the README).

**Phone state restored:** font scale 1.0, locale en-GB, animations 1/1/1, auto-rotate off, permissions unchanged, app in English and stopped, `adb reverse` removed, screenshots deleted, Metro stopped.

## Not verified

The items marked "not reached" or "not run" above; real photos; release build.

## Assumptions

Rows marked "Batch 6" in [DECISIONS_LOG](../DECISIONS_LOG.md).
