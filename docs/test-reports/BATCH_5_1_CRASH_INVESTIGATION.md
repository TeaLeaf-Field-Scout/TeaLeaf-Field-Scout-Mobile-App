# Batch 5.1 — Android "keeps stopping" crash investigation

Date: 2026-11-22 · Investigation only. Read-only device queries (`dumpsys`, `logcat -d`, file metadata). Nothing was changed, restarted, installed, force-stopped or relaunched in this step. Only this report was created.

## 1. Summary
- **Cause identified from the Android system's own crash record (not a guess):** the app crashes whenever Android **relaunches `MainActivity` while the app has saved UI state**, because `react-native-screens` refuses to restore its screen fragments and throws `IllegalStateException: Screen fragments should never be restored`.
- The trigger in my tests was **changing the system font scale while the app was in the foreground**. That is a configuration change which `MainActivity` does not handle itself (`fontScale` is missing from `android:configChanges`), so Android destroys and recreates the activity, and the recreate crashes. It happened **3 times out of 3** in this session, each time when I changed `font_scale` with the app open; it never happened when the font scale was set before launching the app.
- **My earlier explanations were wrong.** The Batch 4 and Batch 5 reports described the app closing after a font-scale change as "normal Android behaviour" / "not a crash" and the 19:07 incident as a "hang of unproven cause". The system records show these were real app crashes. This report corrects that.
- **Batch 5 is not implicated.** The same crash happened at 18:37, before any Batch 5 change, and the stack trace contains only Android, AndroidX and `react-native-screens` frames, no app JavaScript or Batch 5 code.
- It is a **pre-existing native defect** that can also hit real use (see §6): any activity relaunch with saved state, including returning to the app after Android killed it in the background.

## 2. Timeline (device local time, 2026-11-22; times from the system crash records unless marked)
| Time | Event | Source |
|---|---|---|
| ~18:37:55 | App crash (process 23771) in the foreground, `Unable to start activity … MainActivity`, caused by Screen fragments restore. This was when I restored `font_scale` to 1.0 at the end of the Batch 4 large-font check, with the app open | dropbox `data_app_crash`, exit-info #2 |
| 19:05:09 | Second identical crash (process 27781), when I set `font_scale` to 1.3 in Batch 5 with the app open on the Location step | dropbox, exit-info #1 |
| 19:06:55 | Third identical crash (process 28833), when I restored `font_scale` to 1.0 with the app open on the Map tab. **This is the reported incident.** The crash happened at the setting change itself | dropbox `data_app_crash` 19:06:55 |
| ~19:07:01 | MIUI "scout" logged a main-thread hang event for that same process | seen live in logcat earlier (now rolled off the buffer) |
| ~19:07:0x–19:07:30 | I relaunched the app about 2 s after the setting change; this only brought the existing task forward, where the system "keeps stopping" dialog was already showing | my command times, window title seen in `dumpsys window` |
| 19:07:30–19:07:34 | A system screenshot of the app was created (see §7) | file metadata |
| 19:07:57 | My force-stop ended the process (exit reason USER REQUESTED / FORCE STOP) | exit-info #0 |
| 19:08:00 | Relaunch worked normally (cold start, "Displayed … +2s656ms") | logcat |

Earlier in the day the process list also shows normal force-stops and one "package updated" (my APK install at 18:18); none of those are crashes.

## 3. Evidence examined
1. `dumpsys activity exit-info com.tealeaf.fieldscout.c68` (Android's record of why each process died). Exactly three "APP CRASH (EXCEPTION)" entries today: 18:37:55, 19:05:09, plus the 19:06:55 crash recorded in the dropbox (its exit entry was overwritten by my later force-stop at 19:07:57).
2. `dumpsys dropbox --print data_app_crash`: the full stack traces for those three crashes (identical). Two other entries in the dropbox (20 and 21 Nov) belong to an unrelated app's isolated process and are ignored and not named here.
3. The app's `MainActivity.kt` and `AndroidManifest.xml` (read only).
4. Live logcat captured during the incident (partially, in the earlier session): no JavaScript error, no native `SIGABRT`, no `FATAL EXCEPTION` line for the app. That is why my first review missed it: the crash text had gone to the dropbox, and the logcat buffer for 19:06–19:07 has since rolled off (it now starts at 19:07:57), so I could not re-read the raw logcat. The dropbox record is the authoritative source.
5. Screenshot file metadata only (name, size, time, owner).
Evidence not available: the raw logcat around 19:06:55 and the MIUI hang backtrace (rolled off); I did not save them at the time.

## 4. Confirmed facts versus hypotheses
**Confirmed (from system records and files)**
- All three app crashes have the same trace: `RuntimeException: Unable to start activity … MainActivity` ← `Fragment$InstantiationException: Unable to instantiate fragment com.swmansion.rnscreens.ScreenStackFragment` ← `IllegalStateException: Screen fragments should never be restored` (thrown in `ScreenFragment.<init>`).
- The frames show it happened inside `ActivityThread.handleRelaunchActivity` → `performLaunchActivity` → `ReactActivity.onCreate` → `FragmentActivity` state restore: an activity **relaunch** with saved fragment state, not a cold start.
- `MainActivity.kt` does not override `onCreate`, so the saved state is passed to the fragment manager. The `react-native-screens` library message and documentation expect apps to start the activity without restored state.
- `AndroidManifest.xml` has `configChanges="keyboard|keyboardHidden|orientation|screenLayout|screenSize|smallestScreenSize|uiMode"`: `fontScale` is **not** listed, so a font-scale change relaunches the activity instead of being handled in place.
- The app was in the foreground ("Foreground: Yes") at every crash.
- No crash happened when I set the font scale before launching (cold start).
- The crash does not touch staged photos: SHA-256 check after the incident and again after Batch 5 verification: 31/31 match, no extras.

**Hypotheses (not verified)**
- The MIUI main-thread hang at ~19:07:01 is a side effect of the crashed or crashing process (the "keeps stopping" dialog was up); the raw backtrace is gone, so this is inferred from timing, not proven.
- Other configuration changes not in `configChanges` (system language/locale, display size/density, layout direction) would crash the same way. Not tested.
- Android killing the app in the background and later restoring it (process death) would hit the same path. This is the library's well-known failure mode, but I have **not** reproduced it on this device.
- The same would apply to a release build; the code path is not debug-specific.

## 5. Could Batch 5 be implicated?
**No evidence of it, and strong evidence against.**
- The first identical crash (18:37:55) is from the Batch 4 verification, before Batch 5 existed.
- The trace has no JavaScript, app or Batch 5 frame; the crash is in native fragment restoration before JS renders.
- Batch 5 changed JS and test files only (a button icon, a hidden map marker, comments): no native, manifest or navigation structure change.
- The crash occurs identically on screens unrelated to Batch 5 (Map tab, Login).
Batch 5 can be judged separately from this defect.

## 6. Impact assessment
- Data loss: only in-memory state (sign-in, any in-progress observation, which is memory-only by design). Persisted data (language preference, staged photos) were not affected.
- Real-world exposure: a worker changing text size or system language while the app is open would lose the session. If process-death restoration also crashes (hypothesis), a worker returning to the app after Android reclaimed memory (likely on a low-RAM phone) would see "keeps stopping" instead of a restore. This would be worth a controlled check.
- Testing impact: any device test that changes font size, language or display settings while the app is open crashes the app; set such settings first, then launch.

## 7. Screenshot privacy assessment (metadata only; the file was not opened, copied, uploaded, shared or deleted)
- File: `Screenshot_2026-11-22-19-07-30-253_com.tealeaf.fieldscout.c68.jpg` in `DCIM/Screenshots`; 84,783 bytes; modified 19:07:34; owned by the phone's screenshot/gallery component (the same owner as the other ~580 screenshots in that folder, which include 17 from earlier c68 testing), not by my tooling (my helper writes to the PC and does not use the phone's screenshot service).
- Who triggered it is **unknown**: the log showed the system screenshot service saving it at 19:07:30 while the error dialog was on screen; possible triggers are a hardware or gesture screenshot or a system feature. I did not take a gallery screenshot on purpose.
- Likely content (inferred from the file name and timing, not viewed): the TeaLeaf test app with the "keeps stopping" dialog over the Tamil Login or Map screen. In this session the app only contained dummy demo values, no real Worker ID, photo or location. Risk of personal information: low.
- Note: the gallery logged an attempt to "save to cloud" for this file. Whether cloud sync is enabled on the phone is unknown to me. If you do not want it synced, check the gallery settings yourself; I did not change anything.

## 8. Recommended next action (nothing implemented)
1. **Approve a small native fix and a rebuild** (the usual remedy documented by `react-native-screens`): in `MainActivity.kt`, override `onCreate` to call `super.onCreate(null)` so fragment state is never restored. Optionally also add `fontScale` (and possibly `density|locale|layoutDirection`) to `configChanges` so those changes are handled in place. The first option fixes every restore path; the second only removes some triggers. This needs a native change, a debug APK rebuild, `adb install -r` (data kept) and a device recheck; all need your approval because native changes and installs were outside the earlier scopes.
2. Before and after the fix, run a controlled reproduction: change font scale with the app open (expected: no crash after the fix), and test process-death restore (background the app, kill its process with `am kill`, return to it) to confirm or rule out hypothesis 3. These steps change device settings or the app lifecycle, so they need explicit approval.
3. Record in the Batch 4 and Batch 5 device notes that the font-scale tests must set the font before launching, until the fix is in.
4. Optional: decide whether to remove or keep the gallery screenshot (your phone, your decision).

## 9. Checks not possible without further approval
- Reproducing the crash (needs changing font scale or locale, or killing the process).
- Recovering the raw logcat or MIUI hang backtrace from 19:06–19:07 (gone from the buffer).
- Testing process-death restore, release-build behaviour and other configuration changes.
- Verifying any fix (needs native change, rebuild and install).
- Viewing the screenshot or checking cloud-sync settings.

## 10. Safety confirmation for this step
No source, test, native, manifest, asset or setting change. No font-scale change, force-stop, relaunch, install, rebuild, data clear, uninstall, Metro or ADB configuration change (`adb reverse` unchanged); mobile data/hotspot untouched; staged photos untouched (last SHA-256 check 31/31 match, after Batch 5). Work stayed inside `C:\TLB`; the device was queried read-only.

---

# Resolution (2026-11-22, owner-approved native fix): CLOSED

## What was changed
| Commit (real repo `TeaLeafFieldScoutFoundation`, branch `phase3/features-and-services`) | Change |
|---|---|
| `eb2a13f` Edit A (primary fix) | `MainActivity.kt`: `override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(null) }` with a comment and the react-native-screens link, plus `import android.os.Bundle`. Only this file was staged. |
| `975e674` Edit B (secondary) | `AndroidManifest.xml`: `fontScale` appended to `android:configChanges` on `MainActivity`. One line. The manifest's other uncommitted edits were NOT included in this commit (staged as a one-line change on top of HEAD). |
Source of truth: the real Git repo for these two native files. `C:\TLB` is a diverged, non-Git copy (it holds the Batch 3-5 work, which the real repo does not have), so only these two files were copied from the real repo to `C:\TLB` for the build (the manifests then differed only by that line). Backups of the originals are in the session scratch folder (`fix51\backup`). `locale`, `density` and `layoutDirection` were **not** added (see "Edit B findings").

## Before / after (device: Redmi 13C, app `.c68`, same trigger every time)
| Test | Before the fix | After Edit A | After Edit B |
|---|---|---|---|
| Font 1.0 -> 1.3 with app open | **Crash** (reproduced 2026-11-22; crash entries 3 -> 4, same `Screen fragments should never be restored` trace) | No crash | No crash; same process, session kept |
| Font 1.3 -> 1.0 with app open | Crash (19:06:55) | No crash | No crash; same process, session kept |
| Sinhala and Tamil, font change with app open | not run | PASS (language kept) | language switch Sinhala -> English via Settings PASS |
| Display size 256 -> 288 -> 256 (original override restored) | not run | PASS | PASS (no crash) |
| Process death: Home, `am kill`, return (on the Location step) | not run before the fix | PASS: returns to Login, no crash | PASS |
| "Don't keep activities" ON, Home, return (on the Location step) | not run before the fix | PASS: screen returned, no crash | PASS |
New crash records after the fix: **0** (`dumpsys dropbox data_app_crash` for the app stayed at 4 entries = 3 earlier + 1 deliberate reproduction; `exit-info` APP CRASH entries stayed at 3). Evidence files (exit-info, dropbox and a logcat file per test, 63 files) are in the session scratch folder `fix51\evidence`; the logcat files contain unrelated system and other-app lines, so they are not copied into the project.
Not tested before the fix: process death and "Don't keep activities" (so it is **not proven** that they crashed before; they pass after). Release builds were not tested.

## Edit B findings (honest)
- The session **does survive** a font-scale change (same process id, still signed in, still on the Location step, "Continue observation" intact).
- The **visible screen does not rescale immediately**: the current screen keeps the old text size until it is re-rendered or the worker navigates; new screens then use the new size (checked 1.0 -> 1.3 and 1.3 -> 1.0). Rotation and density were not involved. So "text size updates in place" is only **partly true**: it updates on the next screen, not instantly. With Edit A alone the app relaunches and rescales instantly but the in-memory session is lost.
- Display-size (density) changes still relaunch the activity; with Edit A that relaunch is now clean. Adding `density`, `locale` or `layoutDirection` was **not proven safe** (React Native's re-render on those changes was not tested, and the font case shows in-place handling can leave stale layout), so they were left out.
- Recommendation: keep A (required). B is optional: keep it if protecting the in-memory session matters more than an instant rescale; revert it if you want the instant rescale (one-line revert). A small JavaScript change (re-render when the font scale changes) could make B instant; not done, out of this approval.

## Notes
- Process death or any activity recreation still loses in-memory state by design (sign-in, an in-progress observation) until local persistence exists; this fix only removes the crash.
- Staged photos: SHA-256 check 31/31 match, no extras, before the work began and again at the end (not altered).
- Environment: `font_scale` restored to 1.0, display density override restored to 256 (it was 256 before), "Don't keep activities" restored to OFF, `adb reverse tcp:8081` intact, Metro untouched, mobile data untouched. Two debug APK builds were installed with `adb install -r` (data kept).
- Earlier statements in the Batch 4 and Batch 5 reports that the app "closing" after a font change was normal/not a crash were wrong; see notes added there.
