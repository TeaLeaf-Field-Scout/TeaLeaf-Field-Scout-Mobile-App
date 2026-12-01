# Batch 1 Physical Device Verification Checklist

Based on `BATCH_1_IMPLEMENTATION_REPORT.md` (2026-11-22). Covers BUG-01 (HD + 16:9), BUG-04 (discard confirmation) and BUG-03 (start-up orphan dry run).

**Status of this document: prepared only. No step below has been run.** Nothing in this checklist modifies source code, restarts Metro, deletes files, clears app data or changes phone settings.

| Field | Value |
|---|---|
| Device | Redmi 13C (23106RN0DA), Android 15 |
| App under test | TeaLeaf Field Scout TEST, `com.tealeaf.fieldscout.c68` (installed 2026-11-22 12:10:22; debug build, JS from Metro on port 8081) |
| Never touch | `com.tealeaf.fieldscout` (original), `.trial`, `.stage3` |
| Tester / date / start time | |

---

## 0. Rules for the whole session

1. Work only in `.c68`. Before every tap sequence confirm the foreground app is `com.tealeaf.fieldscout.c68`.
2. **Allowed phone actions:** use the app; take, review, retake, remove and discard test photos inside the app; force-stop and reopen `.c68` (needed once to load the new JavaScript; this keeps data and permissions); read-only ADB (`ls`, `cat`, `du`, `pidof`, `dumpsys`, `logcat -d`, `screencap`).
3. **Forbidden:** `pm clear`, uninstall or reinstall, permission changes, phone settings changes (rotation, font size, Wi-Fi, mobile data, airplane mode), deleting or moving any file with ADB, stopping or restarting Metro, `adb logcat -c`, any command against the original app.
4. The phone is the laptop's hotspot: mobile data stays on all the time. Offline testing is out of scope.
5. Do not take any photo into a session you intend to keep: every test photo must be removed or discarded in the app before the final hash check (section 7).
6. A result is **PASS only when it was observed**. If something cannot be observed, record NOT TESTED with the reason. If a measured size differs from the expected one, it is FAIL even if the app seems fine.
7. Stop and report immediately (do not continue) if: a hash in section 7 differs, a baseline JPEG is missing, `.c68` crashes, the foreground app is not `.c68`, or Metro or mobile data stops.

Helper variables used below (Git Bash on the laptop; adapt for PowerShell if needed):

```bash
PKG=com.tealeaf.fieldscout.c68
STAGE=files/photos/staging
EVID=/c/TLB/test-reports/batch1-verification      # evidence folder (created in step 0.3)
MANIFEST=/c/TLB/test-reports/logs/staging_manifest_after_batch1.txt
```

---

## 1. Pre-flight (before touching the app)

| # | Step | Expected | Result | Evidence |
|---|---|---|---|---|
| 0.1 | `adb devices` | one device in state `device` | | `00_preflight.txt` |
| 0.2 | `curl -s http://localhost:8081/status` | `packager-status:running` (do not restart Metro) | | `00_preflight.txt` |
| 0.3 | Create the evidence folders on the laptop: `mkdir -p $EVID/screenshots $EVID/logs` | created (laptop only) | | |
| 0.4 | `adb shell settings get global mobile_data` | `1` (hotspot depends on it; read only) | | `00_preflight.txt` |
| 0.5 | `adb reverse --list` | contains `tcp:8081 tcp:8081` | | `00_preflight.txt` |
| 0.6 | `adb shell pidof $PKG` and note the PID; `adb shell dumpsys package com.tealeaf.fieldscout \| grep lastUpdateTime` | `.c68` running (or not yet opened); original shows `2026-11-21 11:14:37` | | `00_preflight.txt` |
| 0.7 | Baseline staging listing: `adb shell run-as $PKG ls -l --full-time $STAGE > $EVID/logs/staging_before.txt`; `adb shell run-as $PKG ls $STAGE \| wc -l`; `adb shell run-as $PKG du -sk files/photos` | **31 files; 12955 KB** | | `staging_before.txt` |
| 0.8 | Baseline hash check (the script in section 7) | **31 of 31 match** the manifest, 0 extra files | | `hash_check_before.txt` |
| 0.9 | Record the laptop clock vs the phone clock: `date` and `adb shell date` | note the difference (needed to find the log lines) | | `00_preflight.txt` |

If 0.7 or 0.8 fail, stop: the baseline is not intact.

---

## 2. BUG-03: Start-up orphan dry run

Goal: the dry run reports the 31 leftover photos in the log, and changes nothing.

| # | Step | Expected | Result | Evidence |
|---|---|---|---|---|
| 1.1 | Note the time. Force-stop and reopen only `.c68` (`adb shell am force-stop $PKG` then `adb shell am start -n $PKG/com.tealeaf.fieldscout.MainActivity`). The app reloads the bundle from Metro. Do **not** clear the log buffer. | app reaches the Login screen; no red error screen | | `S01_login_after_reload.png` |
| 1.2 | Read the log after the reload: `adb logcat -d \| grep "staging-dry-run" > $EVID/logs/dryrun_logcat.txt` (use `findstr` in cmd). Use only lines newer than the time in 1.1. | a summary line appears | | `dryrun_logcat.txt` |
| 1.3 | Summary line content | `[staging-dry-run] files=31 active=0 orphanCandidates=31 (12885 KB) tooNew=0 ignored=0. Nothing was deleted or changed.` | | `dryrun_logcat.txt` |
| 1.4 | Candidate lines | 31 lines `candidate ph_….jpg <KB> taken=<UTC time>`; earliest `taken=2026-11-20T21:24:31.915Z`, latest `taken=2026-11-22T05:33:09.460Z` | | `dryrun_logcat.txt` |
| 1.5 | The 31 candidate names equal the 31 names in `$MANIFEST` (compare the sorted name lists) | identical | | `dryrun_name_compare.txt` |
| 1.6 | The summary appears **once per app start**, not repeatedly while you navigate | one summary per reload | | `dryrun_logcat.txt` |
| 1.7 | Start-up is not delayed: the Login screen appears as usual | normal | | |
| 1.8 | Immediately after the log: staging still 31 files, 12955 KB; run the hash check (section 7) | **31 of 31 match** | | `hash_check_after_dryrun.txt` |

Fail conditions: no `[staging-dry-run]` line at all (record the Metro log excerpt and the `ReactNativeJS` errors from `adb logcat -d`), a count other than 31 with no explanation, any file missing, or any hash mismatch.

---

## 3. BUG-01: HD / aspect ratio, all four combinations

Preparation: sign in (any Worker ID and password; this is the demo adapter), Capture tab, **Start observation**, Next to Photos, **Take a photo**. Camera defaults: HD Off, 4:3, leaf guide On (Specialized capture).

**How to read each saved photo's real size (read-only).** After each shutter press, find the newest new file and read its JPEG header. Use this snippet (Python on the laptop; it only reads):

```python
import subprocess, re
PKG='com.tealeaf.fieldscout.c68'
base=set(l.split()[-1] for l in open(r'C:/TLB/test-reports/logs/staging_manifest_after_batch1.txt'))
names=subprocess.run(['adb','shell','run-as',PKG,'ls','files/photos/staging'],capture_output=True).stdout.decode().split()
for n in sorted(set(names)-base):
    b=subprocess.run(['adb','exec-out','run-as',PKG,'cat','files/photos/staging/'+n],capture_output=True).stdout
    i=2; w=h=None
    while i<len(b)-9:
        if b[i]!=0xFF: i+=1; continue
        if b[i+1] in (0xC0,0xC1,0xC2): h=(b[i+5]<<8)|b[i+6]; w=(b[i+7]<<8)|b[i+8]; break
        i+=2+((b[i+2]<<8)|b[i+3])
    print(n, len(b)//1024,'KB', f'{w}x{h}', 'ratio', round(max(w,h)/min(w,h),4))
```

Ratios: 4:3 = 1.3333, 16:9 = 1.7778 (hardware 1088×1920 = 1.7647, accepted within 2%).

| # | Combination | Set controls | Expected saved size | Expected ratio | Expected on-screen warning | Result | Evidence |
|---|---|---|---|---|---|---|---|
| 2.1 | **HD Off + 4:3** | HD Off, aspect 4:3 | 1440×1920 | 1.3333 | none | | `C1_hdoff_43.png`, size line in `dims.txt` |
| 2.2 | **HD Off + 16:9** | HD Off, tap aspect to 16:9 | 1088×1920 | 1.7647 | none | | `C2_hdoff_169.png` |
| 2.3 | **HD On + 16:9** (the bug) | tap HD On, keep 16:9 | **1440×2560** (landscape 2560×1440), 3.7 MP | **1.7778** | **none** | | `C3_hdon_169.png` |
| 2.4 | **HD On + 4:3** | keep HD On, tap aspect to 4:3 | 2448×3264 | 1.3333 | none | | `C4_hdon_43.png` |

Rules for this table:
- Wait about 3 to 4 seconds after each toggle for the preview to restart, and note whether "Camera unavailable" ever appears (it must not).
- Take exactly one photo per combination (one extra is allowed if a capture fails). Record the **real** size from the script, not the on-screen label.
- If 2.3 is **not** 1440×2560 / 2560×1440: it is a FAIL. Then verify the new honesty feature: the camera must show an alert reading "This photo was saved as W × H, which is not 16:9. This phone couldn't take it in the selected ratio." with the real W and H. Screenshot it as `C3_warning.png`. A different size **with** a correct warning is "FAIL (size) / PASS (warning)"; a different size **without** the warning is a FAIL of both.
- Any other combination producing a size different from the expected value is a FAIL; record the actual value. Do not adjust the expectation to fit.

Additional BUG-01 checks:

| # | Step | Expected | Result | Evidence |
|---|---|---|---|---|
| 2.5 | After 2.3 (or the warning case), change the aspect ratio | the warning disappears when the ratio changes | | `C5_warning_hidden.png` (only if a warning was shown) |
| 2.6 | Take the next photo | any previous warning clears at the start of the new capture | | |
| 2.7 | Run the quality check on the HD On + 16:9 photo (Preview → Check quality) | passes, or fails honestly; record "Smaller side" (expect 1440 px for 1440×2560) | | `C6_quality_hd169.png` |
| 2.8 | Toggle HD on and off five times in a row, with 4:3 and 16:9 | camera never shows "Camera unavailable"; shutter still works; zoom 1×/2× still applies | | `C7_toggle_stress.png` |
| 2.9 | Hold HD On + 16:9, press **Retake** on a photo from the review screen | retake keeps the settings' behaviour and replaces only that photo | | |

---

## 4. BUG-04: Discard confirmation

Start with an observation that has **at least 2 photos** (use the photos from section 3). Record the staged file count (`ls $STAGE | wc -l` minus the 31 baseline files) before each step.

| # | Entry point | Step | Expected | Result | Evidence |
|---|---|---|---|---|---|
| 3.1 | Capture tab | Leave the wizard back to the Capture tab (Back until the tab shows "Continue observation"); scroll; tap **Discard observation** | dialog "Discard this observation?" appears; **nothing is discarded yet** | | `D1_tab_dialog.png` |
| 3.2 | Capture tab | Tap **Keep observation** | dialog closes; "Continue observation" still shown; photo count and staged file count unchanged | | `D2_tab_keep.png`, `dims.txt` file count |
| 3.3 | Capture tab | Open the dialog again, tap outside the card (scrim) | dialog closes; observation intact | | |
| 3.4 | Capture tab | Open the dialog, press the Android **Back** button | dialog closes; observation intact; the app does not leave the Capture tab | | |
| 3.5 | Capture tab | Continue the observation and confirm the form values and photos are still there | all present | | `D3_continue_intact.png` |
| 3.6 | Review step | Continue to Review (fill Suspected Issue and Severity first); tap **Discard observation** | dialog appears; nothing discarded; no navigation | | `D4_review_dialog.png` |
| 3.7 | Review step | **Keep observation**, scrim and Android Back each close it; the Review screen and its summary are unchanged | intact | | |
| 3.8 | Review step | Tap **Discard observation** in the dialog (confirm) | observation discarded; app returns to the Capture tab showing **Start observation** | | `D5_review_confirm.png` |
| 3.9 | After 3.8 | List staging | this session's test photos are gone; only the 31 baseline files remain | | `staging_after_discard.txt` |
| 3.10 | Capture tab | Make a new observation with 1 photo, tap **Discard**, then tap **Discard observation** in the dialog **quickly several times** | discarded once, no error, no crash; Start observation shown | | `D6_quick_taps.png` |
| 3.11 | Languages | Open the dialog once in Sinhala and once in Tamil (Settings → Language; it resets on restart) | title, body and both buttons are readable, not clipped, no raw keys | | `D7_dialog_si.png`, `D8_dialog_ta.png` |
| 3.12 | Sign-out | Do **not** test sign-out behaviour here (unchanged, out of scope) | n/a | NOT TESTED (out of scope) | |

---

## 5. Regression checks

Run these once, after sections 2 to 4, in the same app session unless noted. PASS only if observed.

### 5.1 Camera
| # | Check | Expected | Result |
|---|---|---|---|
| R1 | Camera opens from the Photos step within about 4 s; viewfinder, leaf guide, mode tag, five controls, zoom, shutter | as before | |
| R2 | Flash button cycles Auto → On → Off → Auto (label changes) | as before | |
| R3 | Zoom 1× and 2× change magnification; 0.5× stays disabled | as before | |
| R4 | Blur and Leaf guide toggles switch their state and indicator | as before | |
| R5 | Thumbnail and counter update after each shutter; camera stays open | as before | |
| R6 | Review: pager Previous/Next, thumbnails, full-screen viewer | as before | |
| R7 | Retake replaces only the selected photo; count unchanged | as before | |
| R8 | Remove: confirm dialog, **Keep photo** keeps it, **Remove photo** deletes the file (staged file count drops by 1) | as before | |
| R9 | Add more photos after review | as before | |
| R10 | Photo quality check runs for every photo and reports sharpness, lighting, resolution, file validity; "Use photo" per photo; "N photos reviewed" | as before | |
| R11 | Press HOME while the camera is open, reopen `.c68` | camera recovers | |
| R12 | Tap shutter then HOME immediately, reopen | "Photo couldn't be saved" with Retake / Back to photos; no flip to "Camera unavailable" after 10 s; Retake recovers; no stray empty file in `cache` | |
| R13 | Open and close the camera 3 times | no failure, no crash | |
| R14 | Android Back from the camera returns to the Photos step | as before | |

### 5.2 Observation capture
| # | Check | Expected | Result |
|---|---|---|---|
| R15 | Location step: **Update my location** gives a real fix (accuracy shown as reported, place name); "Location preview: Map preview is not available yet." | as before; no map | |
| R16 | Disease & Symptoms: required fields error; **Other** shows its required description; area over 100 shows an error; notes stop at 500 | as before | |
| R17 | Validation and Review summaries; Review shows "Photos and location" | as before | |
| R18 | Back through the steps keeps location, photos and form values | as before | |

### 5.3 Other screens and environment
| # | Check | Expected | Result |
|---|---|---|---|
| R19 | Map tab: "Map unavailable", **Show my location** gives position and accuracy; **no map is drawn** (`MAP_PREVIEW_ENABLED` stays false) | as before | |
| R20 | More → Drafts, Sync Center, History show their honest "not available" states | as before | |
| R21 | Language switch EN/SI/TA applies immediately on Home, Capture and More | as before | |
| R22 | No red screen, no crash: `adb logcat -d \| grep -E "FATAL EXCEPTION\|AndroidRuntime\|ANR in"` shows nothing for `.c68` | clean | |
| R23 | Metro still `running`; mobile data still `1`; `adb reverse --list` unchanged; `.c68` still responsive | unchanged | |
| R24 | The original app `com.tealeaf.fieldscout`: `lastUpdateTime` still `2026-11-21 11:14:37` (it may be running; never open or stop it) | unchanged | |

---

## 6. Evidence and screenshot requirements

Save everything under `C:\TLB\test-reports\batch1-verification\` (laptop only).

- **Screenshots:** `adb exec-out screencap -p > $EVID/screenshots/<name>.png`. Names are listed in the tables (`S01_`, `C1_`…`C7_`, `D1_`…`D8_`, and one per failed regression row as `Rxx_fail.png`). Take each one **at the moment named**, with the status bar visible (shows the time).
- **Photos of the camera:** the screenshots may show the tester's surroundings; keep them in this folder only and review before sharing. Screenshots of the Location step or Map tab show the phone's real position; mark them private.
- **Logs (laptop files):** `dryrun_logcat.txt` (the `[staging-dry-run]` lines), `logcat_errors.txt` (the output of the R22 command), `00_preflight.txt`, `staging_before.txt`, `staging_after_discard.txt`.
- **`dims.txt`:** one line per test photo from the section 3 script (name, KB, W×H, ratio), the control settings used, and the combination number.
- **Hash results:** `hash_check_before.txt`, `hash_check_after_dryrun.txt`, `hash_check_final.txt` (section 7).
- **Results table:** copy the tables of this checklist into `BATCH_1_DEVICE_VERIFICATION_RESULTS.md` and fill the Result column with PASS, FAIL, BLOCKED or NOT TESTED plus one line of notes. Each FAIL needs: screen, exact steps, expected, actual, screenshot name, log excerpt, severity.
- **Never** paste coordinates into reports; refer to screenshots instead.

---

## 7. Final integrity check: all 31 staged JPEGs (do this last)

Before this step every test photo must have been removed or discarded in the app. Then run (read-only):

```bash
PKG=com.tealeaf.fieldscout.c68
MANIFEST=/c/TLB/test-reports/logs/staging_manifest_after_batch1.txt
OUT=/c/TLB/test-reports/batch1-verification/logs/hash_check_final.txt
: > "$OUT"; ok=0; bad=0; missing=0
while read -r hash name; do
  h=$(adb exec-out run-as $PKG cat files/photos/staging/$name 2>/dev/null | sha256sum | cut -c1-64)
  if [ -z "$h" ] || [ "$h" = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" ]; then echo "MISSING $name" >> "$OUT"; missing=$((missing+1))
  elif [ "$h" = "$hash" ]; then ok=$((ok+1))
  else echo "MISMATCH $name expected $hash got $h" >> "$OUT"; bad=$((bad+1)); fi
done < "$MANIFEST"
extra=$(comm -13 <(awk '{print $2}' "$MANIFEST" | sort) <(adb shell run-as $PKG ls files/photos/staging | tr -d '\r' | sort))
echo "match=$ok mismatch=$bad missing=$missing" | tee -a "$OUT"
echo "extra files not in manifest: ${extra:-none}" | tee -a "$OUT"
adb shell run-as $PKG ls files/photos/staging | wc -l | tee -a "$OUT"
adb shell run-as $PKG du -sk files/photos | tee -a "$OUT"
```

| # | Check | Expected | Result |
|---|---|---|---|
| 7.1 | `match=31 mismatch=0 missing=0` | all 31 hashes equal `staging_manifest_after_batch1.txt` | |
| 7.2 | Extra files not in the manifest | **none** (every test photo was removed or discarded) | |
| 7.3 | File count and size | 31 files, 12955 KB | |
| 7.4 | Newest modification time of the baseline files | unchanged (`2026-11-22 11:03` or earlier) | |

How to read the outcome:
- **Mismatch or missing: critical.** Stop, do not run anything else against the app, report which file, and do not try to repair it.
- **Extra files only:** the test left photos behind. List them (names and capture times), do **not** delete them with ADB, and finish them inside the app (a new observation cannot remove them; they will appear in the next dry run as orphans). Record this honestly; it is not a hash failure.

---

## 8. Sign-off

| Item | Result |
|---|---|
| BUG-03 dry run reports the 31 files, changes nothing | |
| BUG-01 combinations 2.1 to 2.4 (record the four measured sizes) | |
| BUG-01 warning shown only when the saved shape differs | |
| BUG-04 Keep/Back/scrim leave the observation and photos; Discard only after confirmation; quick taps discard once | |
| Regression R1 to R24 | |
| 31 staged JPEGs unchanged (section 7) | |
| Original app, Metro, mobile data, ADB, `.c68` data and permissions untouched | |
| Open issues / deviations | |

Tester: ____________  Date/time finished: ____________

Stopped after preparing this checklist. No source was modified, Metro was not touched, no file was deleted, no app data was cleared and no phone setting was changed in preparing it.
