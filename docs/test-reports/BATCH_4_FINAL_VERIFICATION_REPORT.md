# Batch 4 — Final Verification Report

Date: 2026-11-22 · Working dir `C:\TLB` · Device Redmi 13C, app `com.tealeaf.fieldscout.c68` only · Metro on 8081 (untouched).
**Batch 4 is NOT declared accepted. This report is for your final review.**

## 1. Implemented changes
| Item | Result |
|---|---|
| BUG-16 Worker ID honesty | Done earlier. **Defect found on the device and fixed in this pass** (see below). |
| BUG-17 Language persistence | **Done.** English first-launch default; the choice is saved on change and restored before the first screen; any read/write failure or invalid value falls back to English; never blocks or crashes. |
| BUG-18 "Review Observation" | Done earlier. |
| BUG-19 saved-work/sign-in copy | Done earlier. |
| BUG-20 Capture start layout | Done earlier; verified on device. |
| Copy audit (offline/persistence) | Done, 4 items + 2 knock-on notes (below). |
| BUG-21 landscape | Not approved, not touched. |

**BUG-17 design.** `src/services/preferences/languagePreference.ts` (load/save, key `tealeaf.preference.language`, validates en/si/ta, never throws) and `useLanguageHydration.ts`. `App.tsx` renders nothing until the saved language is applied to the store and i18next (a fast local read), so the first screen is already in the right language. `appStore.setLanguage` updates the screen at once, then saves best effort. Only the language is ever stored; a test asserts AsyncStorage is used by one source file only and that the only key written is the language key.

**Defect found on the device (my Batch 4 BUG-16 change).** The Worker ID was kept only after the `mounted` check, but a successful sign-in switches to Home and unmounts Login, so Remember Me never kept the ID on a real device (Profile showed "Not available" after ticking Remember Me and signing in). Unit tests did not catch it because Login stayed mounted there. Fixed (`LoginScreen.tsx`: keep before the mounted check) with a regression test that unmounts during sign-in. Re-verified on the device: Profile shows "Worker ID you entered (not verified): DEMO-2".

**Copy audit — what was misleading and what changed** (no offline auth, saved credentials, drafts storage or sync queue exists):
| Text | Why misleading | New (en) |
|---|---|---|
| `home.offlineBody` | "Capture and drafts still work. Records wait in the sync queue…" — no draft storage or sync queue exists | "Nothing can be uploaded until the server can be reached. This version does not save observations or drafts to this phone yet." |
| `sync.offlineBody` | "Your records stay on this device" — nothing is stored | "…This version does not save records to this phone yet." |
| `profile.logoutBody` | "Signing out does not delete drafts or unsent records on this device" — none are stored | "You will need to sign in again to continue." |
| `auth.login.unlockOffline` / `unlocking` | Button "Unlock offline" promised a feature that is not available | Same label as normal sign-in ("Sign in" / "Signing in…"); behaviour unchanged; the banner already says offline unlock is unavailable |
| Knock-on: `settings.languageNote`, `storageHelp.aBody` | Said the language is not remembered / cleared when the app closes — false after BUG-17 | Now say the choice is kept on this phone; sign-in state still memory-only |

Not changed (still wording only, not in scope): `auth.forgot.offlineBody` ("Recovery isn’t available in offline sign-in") and `profile.offlineUnlock` row (already shown as Not available).

## 2. Dependency and version
`@react-native-async-storage/async-storage` **2.2.0** (exact pin; latest is 3.1.1). Confirmed not previously present. Peer range `react-native ^0.0.0-0 || >=0.65 <1.0` covers RN 0.88.1. 2.2.0 chosen over 3.1.1 because 3.x adds Kotlin/KSP/Room/shared-storage build requirements; 2.2.0 needs no Gradle or manifest edit. Only extra packages (its own dependencies): `merge-options` 3.0.4, `is-plain-obj` 2.1.0. No unrelated package installed or updated.

## 3. Files changed (all in `C:\TLB`)
New: `src/services/preferences/languagePreference.ts`, `src/services/preferences/useLanguageHydration.ts`, `__tests__/languagePersistence.test.tsx`.
Edited: `package.json`, `package-lock.json`, `jest.setup.js` (official AsyncStorage Jest mock), `src/app/App.tsx`, `src/store/appStore.ts`, `src/i18n/index.ts` (comment), `src/features/auth/screens/LoginScreen.tsx`, `src/i18n/locales/en.json`, `si.json`, `ta.json`; tests `__tests__/authLogin.test.tsx`, `batch4Preferences.test.tsx`, `homeLanguage.test.tsx` (old "persistence is deferred" assertion updated to the new rule).
Earlier Batch 4 files (ProfileScreen, CaptureScreen, other tests) as in `BATCH_4_IMPLEMENTATION_REPORT.md`.

## 4. Native rebuild
Required (new native module). Done: `gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a` succeeded (2m42s; no Gradle/manifest change) and the APK was installed over the existing `.c68` app with `adb install -r` (app data kept; no uninstall). Later fixes were JS-only (Metro).

## 5. Automated results (final)
- Jest: **171 suites / 171 passed; 5,193 tests / 5,193 passed** (was 170 / 5,178).
- `npx tsc --noEmit`: no errors. ESLint on changed source and tests: no findings.
- Required language tests (all in `languagePersistence.test.tsx`, 12 tests): 1 English default; 2 Sinhala restore (also asserts it appears only after hydration); 3 Tamil restore; 4 change persists and is restored after a simulated restart; 5 invalid/corrupted stored values (8 variants) fall back to English; 6 read failure; 7 write failure (language still changes for the session); 8 switching while running; 9 works with no network (fetch never called, no network code); 10 existing language regression tests (`homeLanguage`, `languageSelector`, `batch4Preferences`) pass. Plus: only the language key is written; AsyncStorage used in one file only.
- Not testable in Jest: real startup timing, native storage, layout.

## 6. Translation audit
en/si/ta parity: missing 0, extra 0, placeholder mismatch 0, empty 0. No keys deleted. New/changed si/ta strings are provisional drafts and **need native-speaker review**: `routes.captureReview`, `auth.splash.errorBody`, `auth.login.offlineBody`, `profile.workerIdEntered`, `home.offlineBody`, `sync.offlineBody`, `profile.logoutBody`, `settings.languageNote`, `storageHelp.aBody`.

## 7–8. Physical device checklist (portrait, Redmi 13C, dummy demo values, no photo/observation created)
| Check | Result | Evidence |
|---|---|---|
| English startup (first launch of the new build) | PASS | `B4_01_login_en.png` |
| Switch to Sinhala at Login | PASS | `B4_02` |
| Restart the app normally (force-stop, relaunch): Sinhala restored | PASS | `B4_03` |
| Sinhala: Home, Capture entry, More, Profile, Settings | PASS | `B4_04`–`B4_08` |
| Switch to Tamil; restart: Tamil restored | PASS | `B4_09`, `B4_10` |
| Tamil: Home, Capture, Profile, Settings (new note) | PASS | `B4_11`–`B4_14` |
| Switch to English in Settings; restart: English restored (3rd restart) | PASS | `B4_15`, `B4_18` |
| Remember Me → Profile shows "Worker ID you entered (not verified): DEMO-2" | PASS after fix (FAIL before fix) | `B4_13`, `B4_16` |
| Remember Me off → Profile "Not available…" | PASS | `B4_26` |
| Offline language switching (in-app simulated Offline; no network setting changed): banner, "Sign in" button, EN→SI→EN | PASS (simulated) | `B4_20`, `B4_21` |
| Capture start: notice then Start visible without scrolling (en, si, ta; 1.3× font) | PASS | `B4_05`, `B4_12`, `B4_24` |
| Large font 1.3×: Login, Home, Capture, Settings, Profile, sign-out dialog: no clipping seen, Start and dialog buttons reachable | PASS (visual + UI dump) | `B4_22`–`B4_27` |
| Sign-out dialog (no active observation) shows new body; Stay signed in works | PASS | `B4_17`, `B4_27` |
| Touch targets | PASS (UI-dump bounds ≥ 56 px tall for main buttons/rows; tab items 144×≥100 px) | dumps |
| Logcat: no AndroidRuntime/FATAL/SIGABRT/ReactNativeJS errors | PASS | 0 matches |
| Logout safety with an active observation containing a photo | **NOT TESTED** — no approved active session with a photo was available; no photo/observation was created |
| Offline with the real network off | **NOT TESTED** — hotspot/mobile data must stay on; only the in-app simulation was used |
| TalkBack / accessibility labels | **NOT TESTED** — TalkBack not enabled; UI-dump content descriptions looked correct (e.g. "Language, English") |
| Dialogs: Home sign-out dialog only; Profile/Security dialogs not re-opened this pass | PARTIAL |
| Sinhala/Tamil at large font | NOT TESTED (large font checked in English only) |
| Real storage failure on device | NOT TESTED (covered by unit tests only) |

## 9. Known issues / notes
- Sinhala/Tamil copy needs native-speaker review (§6).
- Remember Me stays in memory only (cleared when the app closes) by design.
- Login field layout shifts when the keyboard opens, so my test taps sometimes landed in the wrong field; this is a test-automation nuisance, not changed.
- Orientation: the phone reported landscape twice during the run (auto-rotate is on; it follows the sensor). I asked you to hold it upright; no rotation setting was changed. BUG-21 remains deferred.
- Still-open copy: `auth.forgot.offlineBody` wording "offline sign-in".
- The language note says the choice is kept on this phone; a future encrypted-storage migration is not required (AsyncStorage holds only this preference).
- AsyncStorage data is not encrypted; this is acceptable only because it holds just "en", "si" or "ta".

## 10. Staged photo integrity
Before verification (after the code changes, before the build/install): 31 files, SHA-256 match=31 mismatch=0 missing=0, no extras. After all device checks: match=31 mismatch=0 missing=0, no extras, 31 files. No photo was created, changed, moved or deleted.

## 11. Unexpected device/environment changes
- Temporary: system `font_scale` was set to 1.3 for the large-font check and **restored to 1.0** (original value was 1.0, verified afterwards).
- `adb install -r` replaced the `.c68` app (data kept). `adb reverse tcp:8081` was intact throughout.
- App restarts via `am force-stop` of `.c68` only (no data clear, no permission reset, no uninstall).
- After the last step the foreground app was the launcher (the `.c68` app had been backgrounded by a Back press); not a crash (no crash in logcat).
- Mobile data/hotspot, Metro, ADB configuration, other apps (original, `.trial`, `.stage3`) untouched. The integrity script performs a read-only `adb run-as` listing.

## 12. Acceptance recommendation
Automated results are fully green and the device pass shows language persistence working in all three languages with restart, the Capture start layout fixed, and the corrected copy in place. One real defect (Remember Me on device) was found and fixed during this pass and re-verified. Recommend acceptance **after your review**, with these open items for you to decide: native-speaker review of si/ta, and the NOT TESTED items above (active-observation sign-out with a photo, real-offline behaviour, TalkBack, Sinhala/Tamil at large font). Batch 4 is not marked accepted.

---
**Addendum (2026-11-22, Batch 5.1):** the sections above say the app closing after a font-scale change was normal Android behaviour. That was wrong: it was a crash (`react-native-screens` "Screen fragments should never be restored" when `MainActivity` relaunched). Until the native fix (commits `eb2a13f`, `975e674` in the real repo) was installed, large-font checks had to set the font scale **before** launching the app; changing it with the app open crashed it. See `BATCH_5_1_CRASH_INVESTIGATION.md`.
