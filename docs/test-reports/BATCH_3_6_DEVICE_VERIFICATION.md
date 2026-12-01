# Batches 3-6: real-device verification

**Result:** every check recorded as final passed at font scale 1.0 in English, Sinhala and Tamil, and at font scale 1.3 in English.
No app defect was found and no app code was changed. **Sinhala and Tamil at font scale 1.3 were NOT run and remain pending.**

## Scope

| Language | Font 1.0 | Font 1.3 |
|---|---|---|
| English (en) | Passed (2026-11-28; wizard rerun 2026-12-01) | Passed (2026-12-01) |
| Sinhala (si) | Passed (2026-11-28) | **NOT RUN, pending** |
| Tamil (ta) | Passed (2026-11-28) | **NOT RUN, pending** |

Pending at font scale 1.3, for **both si and ta**:

| Segment | Covers |
|---|---|
| auth | Forgot password, Verify code, Set new password, Password reset |
| home | Home, information sheets, language sheet, logout dialog, Profile, Change password |
| wizard | Capture start, Location, Photos with the in-app camera, Captured photos, photo check, photo review, Disease & Symptoms, Validation, Review & Submit, discard |
| tasks | My Tasks, assignment details, Complete task, one-active-assignment rule |
| more | History, Drafts, Sync Center, My Division, Settings, Security, Help, Storage & network help |

## Method

- Debug build of the isolated test app (`com.tealeaf.fieldscout.c68`), served by Metro from the build mirror. 720 x 1600 screen.
  App source: `3924b5b` on 2026-11-28; `98cf51d` on 2026-12-01 (only `.gitignore` differs).
- Real touch: `adb shell input` taps, swipes and keys, including the Android Back key and the camera shutter. Real system font
  scale (`settings put system font_scale`), with the app restarted before each segment.
- Each check was read from a UI dump (off-screen, zero-width, ellipsis, overlapping text, cut headers, content under the tab bar).
  Screenshots were also reviewed by eye.
- Synthetic sign-in values and sample data. The location was a synthetic point in the sea, injected through the React Native
  debugger. "Update my location" (real GPS) was deliberately not tapped.
- The running photo check is too short for a UI dump: it was detected through the debugger, and "Cancel check" was tapped at a
  fixed position (confirmed on the button in the 1.3 screenshot).
- Wi-Fi, mobile data, hotspot, Bluetooth and airplane mode were not touched.

## Runs

| Run | Rows | PASS | Other |
|---|---|---|---|
| en 1.0 (2026-11-28) | 342 | 340 | 1 FAIL, 1 NOT AUTOMATABLE (both explained below) |
| si 1.0 (2026-11-28) | 350 | 350 | 0 |
| ta 1.0 (2026-11-28) | 350 | 350 | 0 |
| en 1.0 wizard, first attempt (2026-12-01) | 104 | 99 | 4 FAIL, 1 ERROR (test script gap, discarded) |
| en 1.0 wizard rerun (2026-12-01) | 141 | 141 | 0 |
| en 1.3, all five segments (2026-12-01) | 351 | 351 | 0 |

Non-passing rows and what happened to them (none was an app defect):

- **Captured photos, horizontal scrolling area (FAIL, 11-28):** false alarm. The thumbnail strip is meant to scroll sideways.
  Passed on the rerun after the script excluded that strip.
- **Running photo check (NOT AUTOMATABLE, 11-28):** the check ended before a UI dump. Reached and passed on the rerun.
- **First wizard attempt (4 FAIL, 1 ERROR, 12-01):** the camera produced a "Needs improvement" result and the script did not know
  its "Use this photo anyway" button; every later failure followed from that. The script was fixed and the whole segment rerun.

## Findings

- **Layout:** no cut or overlapping text in any reviewed screenshot. No fix was needed.
- **Cosmetic, not changed:** at 1.3, the "What you need to submit" card of Sample task B has spare space under its text. Nothing is
  hidden.
- **Photo quality results on real photos:** "Passed" (en, si, ta at 1.0), "Failed" with its confirm dialog (en at 1.0 and 1.3) and
  "Needs improvement" with "Use this photo anyway" (en at 1.3). "Needs improvement" and "Failed" were not seen in si or ta.
- **Network:** at the sampled moments on the Location step the app had either no open non-loopback connection or only one to the
  map tile host.
- **Logcat:** no fatal exception, ANR, native crash signal or red box in any recorded segment.

## Not covered

- si and ta at font scale 1.3 (above).
- Photo screens were pictured with everything except text blacked out. The camera screen was never pictured and the keyboard-open
  state was checked from the UI dump only, so neither had a visual review.
- Android Back from the "Photos reviewed" screen itself (its information sheet was closed with Back; the screen was left with
  Continue).
- A real outdoor GPS fix, TalkBack, readability in sunlight and Sinhala/Tamil wording review by a native speaker.

## Device state afterwards

- Font scale back to 1.0. Rotation, screen timeout, brightness mode, animation scales, locale, keyboard, display density and radio
  settings matched the baseline. Test app stopped, `adb reverse` removed, Metro stopped, screenshots and UI dumps deleted.
- **Leftover test photos:** 41 picture files remain in the test app's private `files/photos/staging`: 26 dated 2026-11-21 and
  5 dated 2026-11-22 (present before this verification; the known start-up orphan scan, BUG-03, only reports them), and 10 dated
  2026-12-01 from the discarded first wizard attempt, which ended before its discard step. Both completed wizard runs on
  2026-12-01 removed their own photos (41 files before and after). Nothing was deleted by hand.

## Results

One row per check. `-` means that run did not record the check (for example, a photo result that did not occur). The en 1.0 column
combines the 11-28 run with the 12-01 wizard rerun, which supersedes the same checks. Evidence text is from en 1.3 where available.

| Screen | Check | en 1.0 | si 1.0 | ta 1.0 | en 1.3 | Evidence |
|---|---|---|---|---|---|---|
| login | open Forgot password | PASS | PASS | PASS | PASS | real tap on login-forgot: forgot-send appeared |
| forgot | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| forgot | Android Back | PASS | PASS | PASS | PASS | Back key: login-sign-in shown |
| login | open Forgot password again | PASS | PASS | PASS | PASS | real tap on login-forgot: forgot-send appeared |
| forgot | tap forgot-back-to-sign-in | PASS | PASS | PASS | PASS | real tap on forgot-back-to-sign-in: login-sign-in appeared |
| forgot | type into forgot-worker-id-input | PASS | PASS | PASS | PASS | real tap focused the field and the keys were accepted |
| forgot | tap forgot-send | PASS | PASS | PASS | PASS | real tap on forgot-send: verify-verify appeared |
| verify | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| verify | Resend code shows the please-wait state | PASS | PASS | PASS | PASS | real tap on verify-resend: verify-banner appeared |
| verifywait | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| verify | Android Back | PASS | PASS | PASS | PASS | Back key: forgot-send shown |
| forgot | send again | PASS | PASS | PASS | PASS | real tap on forgot-send: verify-verify appeared |
| verify | type into verify-code-input | PASS | PASS | PASS | PASS | real tap focused the field and the keys were accepted |
| verify | tap verify-verify | PASS | PASS | PASS | PASS | real tap on verify-verify: new-password-reset appeared |
| newpassword | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| newpassword | type into new-password-new-input | PASS | PASS | PASS | PASS | real tap focused the field and the keys were accepted |
| newpassword | type into new-password-confirm-input | PASS | PASS | PASS | PASS | real tap focused the field and the keys were accepted |
| newpasswordfilled | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| newpassword | Android Back | PASS | PASS | PASS | PASS | Back key: verify-verify shown |
| verify | verify again | PASS | PASS | PASS | PASS | real tap on verify-verify: new-password-reset appeared |
| newpassword | tap new-password-reset | PASS | PASS | PASS | PASS | real tap on new-password-reset: reset-success-back-to-sign-in appeared |
| resetsuccess | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| resetsuccess | Android Back | PASS | PASS | PASS | PASS | Back key: login-sign-in shown |
| resetsuccess | tap reset-success-back-to-sign-in | PASS | PASS | PASS | PASS | real tap on reset-success-back-to-sign-in: login-sign-in appeared |
| app | logcat | PASS | PASS | PASS | PASS | pid alive, no FATAL EXCEPTION/ANR/SIGABRT/SIGSEGV/red box lines |
| home | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| home | open information home-scope-info | PASS | PASS | PASS | PASS | real tap on home-scope-info-trigger: home-scope-info-close appeared |
| homescopeinfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| home | Android Back closes home-scope-info | PASS | PASS | PASS | PASS | Back key: home-scope-info-trigger shown |
| home | open again home-scope-info | PASS | PASS | PASS | PASS | real tap on home-scope-info-trigger: home-scope-info-close appeared |
| home | close button of home-scope-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| home | open information home-sample-banner-info | PASS | PASS | PASS | PASS | real tap on home-sample-banner-info-trigger: home-sample-banner-info-close appeared |
| homesamplebannerinfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| home | Android Back closes home-sample-banner-info | PASS | PASS | PASS | PASS | Back key: home-sample-banner-info-trigger shown |
| home | open again home-sample-banner-info | PASS | PASS | PASS | PASS | real tap on home-sample-banner-info-trigger: home-sample-banner-info-close appeared |
| home | close button of home-sample-banner-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| home | tap home-app-bar-language | PASS | PASS | PASS | PASS | real tap on home-app-bar-language: home-language-sheet-row-en appeared |
| home | Android Back closes the language sheet | PASS | PASS | PASS | PASS | Back key: home-app-bar-language shown |
| home | tap home-app-bar-logout | PASS | PASS | PASS | PASS | real tap on home-app-bar-logout: home-logout-dialog-confirm appeared |
| home | Android Back closes the logout dialog | PASS | PASS | PASS | PASS | Back key: home-app-bar-logout shown |
| home | open from home-drafts | PASS | PASS | PASS | PASS | real tap on home-drafts: app-bar-back appeared and home-drafts went away |
| home | Android Back | PASS | PASS | PASS | PASS | Back key: home-drafts shown |
| home | open from home-sync | PASS | PASS | PASS | PASS | real tap on home-sync: app-bar-back appeared and home-sync went away |
| home | open from home-failed | PASS | PASS | PASS | PASS | real tap on home-failed: app-bar-back appeared and home-failed went away |
| home | tap home-new-observation | PASS | PASS | PASS | PASS | real tap on home-new-observation: tab-home appeared and home-new-observation went away |
| home | tab bar returns Home after home-new-observation | PASS | PASS | PASS | PASS | real tap on tab-home: home-app-bar-profile appeared |
| home | tap home-tasks | PASS | PASS | PASS | PASS | real tap on home-tasks: tab-home appeared and home-tasks went away |
| home | tab bar returns Home after home-tasks | PASS | PASS | PASS | PASS | real tap on tab-home: home-app-bar-profile appeared |
| home | tap home-app-bar-profile | PASS | PASS | PASS | PASS | real tap on home-app-bar-profile: app-bar-back appeared and home-app-bar-profile went away |
| profile | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| profile | collapsed: profile-device | PASS | PASS | PASS | PASS | section body not drawn before the tap |
| profile | expand profile-device-details-header | PASS | PASS | PASS | PASS | real tap: profile-device shown |
| profileopen | layout | PASS | PASS | PASS | PASS | 2 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| profile | collapse profile-device-details-header | PASS | PASS | PASS | PASS | second tap: profile-device gone |
| profile | tap profile-change-password | PASS | PASS | PASS | PASS | real tap on profile-change-password: change-password-new-input appeared |
| changepassword | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| changepassword | type into change-password-new-input | PASS | PASS | PASS | PASS | real tap focused the field and the keys were accepted |
| changepassword | password rules show | PASS | PASS | PASS | PASS | field focused by a real tap: requirement list shown |
| changepasswordfilled | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| changepassword | Android Back | PASS | PASS | PASS | PASS | Back key: profile-change-password shown |
| profile | tap profile-sign-out | PASS | PASS | PASS | PASS | real tap on profile-sign-out: profile-logout-dialog-confirm appeared |
| profile | Android Back closes the logout dialog | PASS | PASS | PASS | PASS | Back key: profile-sign-out shown |
| profile | Android Back | PASS | PASS | PASS | PASS | Back key: home-app-bar-profile shown |
| capture | tap tab-capture | PASS | PASS | PASS | PASS | real tap on tab-capture: capture-start appeared |
| capturestart | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| capturestart | collapsed: capture-how-it-works-body | PASS | PASS | PASS | PASS | section body not drawn before the tap |
| capturestart | expand capture-how-it-works-header | PASS | PASS | PASS | PASS | real tap: capture-how-it-works-body shown |
| capturestartopen | layout | PASS | PASS | PASS | PASS | 2 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| capturestart | collapse capture-how-it-works-header | PASS | PASS | PASS | PASS | second tap: capture-how-it-works-body gone |
| capturestart | open information capture-purpose-info | PASS | PASS | PASS | PASS | real tap on capture-purpose-info-trigger: capture-purpose-info-close appeared |
| capturepurposeinfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| capturestart | Android Back closes capture-purpose-info | PASS | PASS | PASS | PASS | Back key: capture-purpose-info-trigger shown |
| capturestart | open again capture-purpose-info | PASS | PASS | PASS | PASS | real tap on capture-purpose-info-trigger: capture-purpose-info-close appeared |
| capturestart | close button of capture-purpose-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| capturestart | tap capture-start | PASS | PASS | PASS | PASS | real tap on capture-start: capture-next appeared |
| locationempty | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| location | one Back on the wizard | PASS | PASS | PASS | PASS | footer Back present=True, App Bar arrow present=False |
| location | open information capture-not-saved-info | PASS | PASS | PASS | PASS | real tap on capture-not-saved-info-trigger: capture-not-saved-info-close appeared |
| capturenotsavedinfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| location | Android Back closes capture-not-saved-info | PASS | PASS | PASS | PASS | Back key: capture-not-saved-info-trigger shown |
| location | open again capture-not-saved-info | PASS | PASS | PASS | PASS | real tap on capture-not-saved-info-trigger: capture-not-saved-info-close appeared |
| location | close button of capture-not-saved-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| location | Android Back from the Location step | PASS | PASS | PASS | PASS | Back key: capture-continue shown |
| capturestart | tap capture-continue | PASS | PASS | PASS | PASS | real tap on capture-continue: capture-next appeared |
| location | network | PASS | PASS | PASS | PASS | non-loopback peers of the app: none |
| location | layout | PASS | PASS | PASS | PASS | 2 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| location | collapsed: capture-location-evidence | PASS | PASS | PASS | PASS | section body not drawn before the tap |
| location | expand capture-location-details-header | PASS | PASS | PASS | PASS | real tap: capture-location-evidence shown |
| locationopen | layout | PASS | PASS | PASS | PASS | 3 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| location | collapse capture-location-details-header | PASS | PASS | PASS | PASS | second tap: capture-location-evidence gone |
| location | open information capture-map-info | PASS | PASS | PASS | PASS | real tap on capture-map-info-trigger: capture-map-info-close appeared |
| capturemapinfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| location | Android Back closes capture-map-info | PASS | PASS | PASS | PASS | Back key: capture-map-info-trigger shown |
| location | open again capture-map-info | PASS | PASS | PASS | PASS | real tap on capture-map-info-trigger: capture-map-info-close appeared |
| location | close button of capture-map-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| location | open information capture-place-info | PASS | PASS | PASS | PASS | real tap on capture-place-info-trigger: capture-place-info-close appeared |
| captureplaceinfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| location | Android Back closes capture-place-info | PASS | PASS | PASS | PASS | Back key: capture-place-info-trigger shown |
| location | open again capture-place-info | PASS | PASS | PASS | PASS | real tap on capture-place-info-trigger: capture-place-info-close appeared |
| location | close button of capture-place-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| photos | Next to Photos | PASS | PASS | PASS | PASS | real tap on footer Next: now on photos |
| photos0 | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| location | Android Back from Photos | PASS | PASS | PASS | PASS | Back key: now on location |
| photos | Next to Photos again | PASS | PASS | PASS | PASS | real tap on footer Next: now on photos |
| photos | open the in-app camera | PASS | PASS | PASS | PASS | real tap on capture-open-camera: camera-screen appeared |
| camera | leaf words before the first photo | PASS | PASS | PASS | PASS | words shown=True, guide=True |
| camera | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| camera | leaf words gone after the first photo | PASS | PASS | PASS | PASS | words shown=False, guide square still there=True |
| photos | counter below the minimum | PASS | PASS | PASS | PASS | counter after 2 photos: 2 of 5 photos |
| photos2 | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| photos | camera reopens with 2 photos | PASS | PASS | PASS | PASS | real tap on capture-open-camera: camera-screen appeared |
| camera | leaf words stay gone when reopened | PASS | PASS | PASS | PASS | words shown=False |
| camera | real shutter taps up to 10 | PASS | PASS | PASS | PASS | photo counter went 1 to 10, one per real tap |
| camera | warning at 10 | PASS | PASS | PASS | PASS | warning: Maximum of 10 photos reached. Remove one to add another. |
| camera | shutter disabled at 10 | PASS | PASS | PASS | PASS | enabled=False; counter after another tap: 10 |
| camera10 | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| camera | Android Back closes the camera | PASS | PASS | PASS | PASS | Back key: capture-photos-count shown |
| photos | counter at 10 | PASS | PASS | PASS | PASS | counter: 10 photos (maximum 10) |
| photos10 | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| photos | camera button disabled at 10 | PASS | PASS | PASS | PASS | enabled=False, maximum text=True |
| photos | tap capture-review-photos | PASS | PASS | PASS | PASS | real tap on capture-review-photos: photo-preview-screen appeared |
| captured | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| captured | open information photo-preview-info | PASS | PASS | PASS | PASS | real tap on photo-preview-info-trigger: photo-preview-info-close appeared |
| photopreviewinfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| captured | Android Back closes photo-preview-info | PASS | PASS | PASS | PASS | Back key: photo-preview-info-trigger shown |
| captured | open again photo-preview-info | PASS | PASS | PASS | PASS | real tap on photo-preview-info-trigger: photo-preview-info-close appeared |
| captured | close button of photo-preview-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| captured | Add more disabled at 10 | PASS | PASS | PASS | PASS | enabled=False, maximum text=True |
| captured | Retake opens the camera at the cap | PASS | PASS | PASS | PASS | real tap on photo-preview-retake: camera-screen appeared |
| camera | retake: shutter enabled at the cap | PASS | PASS | PASS | PASS | enabled=True, retaking tag=True |
| camera | Android Back leaves retake | PASS | PASS | PASS | PASS | Back key: photo-preview-screen shown |
| captured | Retake again | PASS | PASS | PASS | PASS | real tap on photo-preview-retake: camera-screen appeared |
| camera | retake replaces one photo | PASS | PASS | PASS | PASS | returned to Captured photos after one shutter tap |
| captured | still 10 after retake | PASS | PASS | PASS | PASS | screen still says: ['Captured photos (10)'] |
| captured | tap photo-preview-remove | PASS | PASS | PASS | PASS | real tap on photo-preview-remove: remove-photo-dialog-confirm appeared |
| captured | Android Back closes the remove dialog | PASS | PASS | PASS | PASS | Back key: photo-preview-screen shown |
| captured | remove again | PASS | PASS | PASS | PASS | real tap on photo-preview-remove: remove-photo-dialog-confirm appeared |
| captured | tap remove-photo-dialog-confirm | PASS | PASS | PASS | PASS | real tap on remove-photo-dialog-confirm: photo-preview-screen appeared and remove-photo-dialog-confirm went away |
| captured | Add more enabled below the cap | PASS | PASS | PASS | PASS | enabled=True |
| camera | Add more takes the tenth photo again | PASS | PASS | PASS | PASS | counter back to 10 |
| camera | Android Back from Add more | PASS | PASS | PASS | PASS | Back key: photo-preview-screen shown |
| captured | Android Back from Captured photos | PASS | PASS | PASS | PASS | Back key: capture-photos-count shown |
| photos | reopen Captured photos | PASS | PASS | PASS | PASS | real tap on capture-review-photos: photo-preview-screen appeared |
| checking | running photo check reached | PASS | PASS | PASS | PASS | real tap on Check quality; running view on screen 5.4 s after the tap |
| checking | Android Back during the check | PASS | PASS | PASS | PASS | Back key left the running check for Captured photos |
| checking | Cancel during the check | PASS | PASS | PASS | PASS | real tap on the footer button left the running check |
| review | layout | PASS | PASS | PASS | PASS | 2 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| review | open information photo-quality-info | PASS | PASS | PASS | PASS | real tap on photo-quality-info-trigger: photo-quality-info-close appeared |
| photoqualityinfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| review | Android Back closes photo-quality-info | PASS | PASS | PASS | PASS | Back key: photo-quality-info-trigger shown |
| review | open again photo-quality-info | PASS | PASS | PASS | PASS | real tap on photo-quality-info-trigger: photo-quality-info-close appeared |
| review | close button of photo-quality-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| review | "Why" toggles on a tap | PASS | PASS | PASS | PASS | open before=True, after the tap=False |
| review | Android Back from the review | PASS | PASS | PASS | PASS | Back key: photo-preview-screen shown |
| captured | open the review again | PASS | PASS | PASS | PASS | real tap on photo-preview-check-quality: photo-quality-screen appeared |
| result1 | layout | PASS | PASS | PASS | PASS | 2 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| review | Retake from the review opens the camera | PASS | PASS | PASS | PASS | real tap on photo-quality-action-retake: camera-screen appeared |
| camera | Android Back from review retake | PASS | PASS | PASS | PASS | Back key: photo-quality-screen shown |
| review | Android Back closes the confirm dialog | PASS | - | - | PASS | dialog closed, photo not decided |
| result3 | layout | - | - | - | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| review | quality results on real photos | PASS | PASS | PASS | PASS | 10 decisions; result headings seen: ['This photo could be clearer', 'This photo may not be usable'] |
| reviewed | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| reviewed | open information photos-reviewed-info | PASS | PASS | PASS | PASS | real tap on photos-reviewed-info-trigger: photos-reviewed-info-close appeared |
| photosreviewedinfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| reviewed | Android Back closes photos-reviewed-info | PASS | PASS | PASS | PASS | Back key: photos-reviewed-info-trigger shown |
| reviewed | open again photos-reviewed-info | PASS | PASS | PASS | PASS | real tap on photos-reviewed-info-trigger: photos-reviewed-info-close appeared |
| reviewed | close button of photos-reviewed-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| reviewed | Continue | PASS | PASS | PASS | PASS | real tap left Photos reviewed |
| details | Next to Disease & Symptoms | PASS | PASS | PASS | PASS | real tap on footer Next: now on details |
| details | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| details | collapsed: details-form-notes | PASS | PASS | PASS | PASS | section body not drawn before the tap |
| details | expand details-form-more-header | PASS | PASS | PASS | PASS | real tap: details-form-notes shown |
| detailsopen | layout | PASS | PASS | PASS | PASS | 2 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| details | collapse details-form-more-header | PASS | PASS | PASS | PASS | second tap: details-form-notes gone |
| details | keyboard open: App Bar arrow shows | PASS | PASS | PASS | PASS | keyboard=True, App Bar arrow=True, footer Back=False |
| detailskeyboard | layout | PASS | PASS | PASS | PASS | no off-screen, ellipsis or overlapping text |
| details | keyboard closed: footer Back returns | PASS | PASS | PASS | PASS | keyboard=False, App Bar arrow=False, footer Back=True |
| details | App Bar arrow while typing goes back a step | PASS | PASS | PASS | PASS | real tap on the arrow: now on photos |
| details | Next to Disease & Symptoms again | PASS | PASS | PASS | PASS | real tap on footer Next: now on details |
| photos | Android Back from Disease & Symptoms | PASS | PASS | PASS | PASS | Back key: now on photos |
| details | Next again | PASS | PASS | PASS | PASS | real tap on footer Next: now on details |
| photos | footer Back from Disease & Symptoms | PASS | PASS | PASS | PASS | real tap on footer Back: now on photos |
| details | Next once more | PASS | PASS | PASS | PASS | real tap on footer Next: now on details |
| validation | Next to Validation | PASS | PASS | PASS | PASS | real tap on footer Next: now on validation |
| validation | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| validation | Edit opens Disease & Symptoms | PASS | PASS | PASS | PASS | now on details |
| validation | Next back to Validation | PASS | PASS | PASS | PASS | real tap on footer Next: now on validation |
| details | Android Back from Validation | PASS | PASS | PASS | PASS | Back key: now on details |
| validation | Next to Validation again | PASS | PASS | PASS | PASS | real tap on footer Next: now on validation |
| review | Next to Review | PASS | PASS | PASS | PASS | real tap on footer Next: now on review |
| reviewsubmit | layout | PASS | PASS | PASS | PASS | 2 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| reviewsubmit | "All entries" toggles on a tap | PASS | PASS | PASS | PASS | open before=True, after the tap=False |
| reviewsubmit | "All entries" toggles back | PASS | PASS | PASS | PASS | second tap restored it |
| validation | Android Back from Review | PASS | PASS | PASS | PASS | Back key: now on validation |
| details | Android Back from Validation again | PASS | PASS | PASS | PASS | Back key: now on details |
| photos | Android Back to Photos | PASS | PASS | PASS | PASS | Back key: now on photos |
| location | Android Back to Location | PASS | PASS | PASS | PASS | Back key: now on location |
| start | Android Back to the start screen | PASS | PASS | PASS | PASS | Back key: now on start |
| capture | tap capture-discard | PASS | PASS | PASS | PASS | real tap on capture-discard: discard-dialog-confirm appeared |
| capture | tap discard-dialog-confirm | PASS | PASS | PASS | PASS | real tap on discard-dialog-confirm: capture-start appeared and discard-dialog-confirm went away |
| discard | photos discarded | PASS | PASS | PASS | PASS | picture files in app storage: 41 before, 51 with photos, 41 after discard |
| tasks | tap tab-tasks | PASS | PASS | PASS | PASS | real tap on tab-tasks: task-row-sample-task-a appeared |
| tasks | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| tasks | open assignment a | PASS | PASS | PASS | PASS | real tap on task-row-sample-task-a: app-bar-back appeared and task-row-sample-task-a went away |
| taska | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| taska | collapsed: task-details-instructions-body | PASS | PASS | PASS | PASS | section body not drawn before the tap |
| taska | expand task-details-instructions-header | PASS | PASS | PASS | PASS | real tap: task-details-instructions-body shown |
| taskaopen | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| taska | collapse task-details-instructions-header | PASS | PASS | PASS | PASS | second tap: task-details-instructions-body gone |
| taska | open information task-details-info | PASS | PASS | PASS | PASS | real tap on task-details-info-trigger: task-details-info-close appeared |
| taskdetailsinfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| taska | Android Back closes task-details-info | PASS | PASS | PASS | PASS | Back key: task-details-info-trigger shown |
| taska | open again task-details-info | PASS | PASS | PASS | PASS | real tap on task-details-info-trigger: task-details-info-close appeared |
| taska | close button of task-details-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| taska | Android Back | PASS | PASS | PASS | PASS | Back key: task-row-sample-task-a shown |
| tasks | open assignment b | PASS | PASS | PASS | PASS | real tap on task-row-sample-task-b: app-bar-back appeared and task-row-sample-task-b went away |
| taskb | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| taskb | Android Back | PASS | PASS | PASS | PASS | Back key: task-row-sample-task-b shown |
| tasks | open assignment c | PASS | PASS | PASS | PASS | real tap on task-row-sample-task-c: app-bar-back appeared and task-row-sample-task-c went away |
| taskc | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| taskc | Android Back | PASS | PASS | PASS | PASS | Back key: task-row-sample-task-c shown |
| tasks | open assignment d | PASS | PASS | PASS | PASS | real tap on task-row-sample-task-d: app-bar-back appeared and task-row-sample-task-d went away |
| taskd | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| taskd | Android Back | PASS | PASS | PASS | PASS | Back key: task-row-sample-task-d shown |
| taskb | a Task opens Complete task | PASS | PASS | PASS | PASS | real tap on task-details-start: complete-task-summary appeared |
| complete | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| complete | requirements line | PASS | PASS | PASS | PASS | summary: |
| complete | no capture wizard for a Task | PASS | PASS | PASS | PASS | no wizard footer on Complete task |
| complete | Android Back | PASS | PASS | PASS | PASS | Back key: app-bar-back shown |
| taskb | started Task offers Continue | PASS | PASS | PASS | PASS | button after Back: Continue |
| taskb | Continue reopens Complete task | PASS | PASS | PASS | PASS | real tap on task-details-start: complete-task-summary appeared |
| complete | Android Back (second time) | PASS | PASS | PASS | PASS | Back key: app-bar-back shown |
| taska | blocked reason (a) | PASS | PASS | PASS | PASS | reason shown: Another assignment is in progress / Finish “Sample task B: check lower rows” before you start this one. |
| taska | blocked start (a) | PASS | PASS | PASS | PASS | button enabled=False; a real tap did nothing |
| taskablocked | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| taskc | blocked reason (c) | PASS | PASS | PASS | PASS | reason shown: Another assignment is in progress / Finish “Sample task B: check lower rows” before you start this one. |
| taskc | blocked start (c) | PASS | PASS | PASS | PASS | button enabled=False; a real tap did nothing |
| taskcblocked | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| taskd | blocked reason (d) | PASS | PASS | PASS | PASS | reason shown: Another assignment is in progress / Finish “Sample task B: check lower rows” before you start this one. |
| taskd | blocked start (d) | PASS | PASS | PASS | PASS | button enabled=False; a real tap did nothing |
| taskdblocked | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| taska | an Inspection opens the capture wizard | PASS | PASS | PASS | PASS | real tap on task-details-start: capture-next appeared |
| taska | wizard location step | PASS | PASS | PASS | PASS | location step shown after Start |
| wizard | Android Back leaves the wizard to the assignment | PASS | PASS | PASS | PASS | Back key: task-details-start shown |
| taska | Inspection offers Continue | PASS | PASS | PASS | PASS | button after Back: Continue |
| taskb | blocked reason (b) | PASS | PASS | PASS | PASS | reason shown: Another assignment is in progress / Finish “Sample task A: follow-up inspection” before you start this one. |
| taskb | blocked start (b) | PASS | PASS | PASS | PASS | button enabled=False; a real tap did nothing |
| taskbblockedbyinspection | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| tasks | tap tab-capture | PASS | PASS | PASS | PASS | real tap on tab-capture: capture-continue appeared |
| capturebusy | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| capture | Android Back closes the discard dialog | PASS | PASS | PASS | PASS | Back key: capture-continue shown |
| capture | discard again | PASS | PASS | PASS | PASS | real tap on capture-discard: discard-dialog-confirm appeared |
| taskb | not blocked (b) | PASS | PASS | PASS | PASS | Start enabled and no blocked reason |
| more | tap tab-more | PASS | PASS | PASS | PASS | real tap on tab-more: more-history appeared |
| more | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| more | tap more-history | PASS | PASS | PASS | PASS | real tap on more-history: app-bar-back appeared and more-history went away |
| historyempty | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| history | debug preview panel opens | PASS | PASS | PASS | PASS | real tap on observation-preview-toggle: observation-preview-body appeared |
| history | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| history | Android Back | PASS | PASS | PASS | PASS | Back key: more-history shown |
| more | tap more-drafts | PASS | PASS | PASS | PASS | real tap on more-drafts: app-bar-back appeared and more-history went away |
| drafts | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| drafts | open a draft row | PASS | PASS | PASS | PASS | real tap on draft-row-sample-draft-1: app-bar-back appeared and draft-row-sample-draft-1 went away |
| draft | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| draft | collapsed: draft-local-id | PASS | PASS | PASS | PASS | section body not drawn before the tap |
| draft | expand draft-technical-header | PASS | PASS | PASS | PASS | real tap: draft-local-id shown |
| draftopen | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| draft | collapse draft-technical-header | PASS | PASS | PASS | PASS | second tap: draft-local-id gone |
| draft | Android Back | PASS | PASS | PASS | PASS | Back key: draft-row-sample-draft-1 shown |
| drafts | Android Back | PASS | PASS | PASS | PASS | Back key: more-drafts shown |
| more | tap more-sync | PASS | PASS | PASS | PASS | real tap on more-sync: app-bar-back appeared and more-history went away |
| sync | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| sync | open information sync-caption-info | PASS | PASS | PASS | PASS | real tap on sync-caption-info-trigger: sync-caption-info-close appeared |
| synccaptioninfosheet | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| sync | Android Back closes sync-caption-info | PASS | PASS | PASS | PASS | Back key: sync-caption-info-trigger shown |
| sync | open again sync-caption-info | PASS | PASS | PASS | PASS | real tap on sync-caption-info-trigger: sync-caption-info-close appeared |
| sync | close button of sync-caption-info | PASS | PASS | PASS | PASS | real tap on the Close button |
| sync | Android Back | PASS | PASS | PASS | PASS | Back key: more-sync shown |
| more | open from more-scope | PASS | PASS | PASS | PASS | real tap on more-scope: app-bar-back appeared and more-scope went away |
| division | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| division | Android Back | PASS | PASS | PASS | PASS | Back key: more-scope shown |
| more | tap more-settings | PASS | PASS | PASS | PASS | real tap on more-settings: settings-language-note appeared and more-history went away |
| settings | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| settings | language row changes the language | PASS | PASS | PASS | PASS | header title changed on a real tap |
| settings | language row changes it back | PASS | PASS | PASS | PASS | header title restored on a real tap |
| settings | Android Back | PASS | PASS | PASS | PASS | Back key: more-settings shown |
| more | tap more-security | PASS | PASS | PASS | PASS | real tap on more-security: security-note appeared and more-history went away |
| security | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| security | collapsed: security-device | PASS | PASS | PASS | PASS | section body not drawn before the tap |
| security | expand security-details-header | PASS | PASS | PASS | PASS | real tap: security-device shown |
| securityopen | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| security | collapse security-details-header | PASS | PASS | PASS | PASS | second tap: security-device gone |
| security | open from security-change-password | PASS | PASS | PASS | PASS | real tap on security-change-password: app-bar-back appeared and security-change-password went away |
| security | Android Back | PASS | PASS | PASS | PASS | Back key: security-change-password shown |
| security | tap security-sign-out | PASS | PASS | PASS | PASS | real tap on security-sign-out: security-logout-dialog-confirm appeared |
| security | Android Back closes the logout dialog | PASS | PASS | PASS | PASS | Back key: security-sign-out shown |
| more | tap more-help | PASS | PASS | PASS | PASS | real tap on more-help: app-bar-back appeared and more-history went away |
| help | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| help | collapsed: help-step-location | PASS | PASS | PASS | PASS | section body not drawn before the tap |
| help | expand help-steps-header | PASS | PASS | PASS | PASS | real tap: help-step-location shown |
| helpopen | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| help | collapse help-steps-header | PASS | PASS | PASS | PASS | second tap: help-step-location gone |
| help | tap help-storage-network | PASS | PASS | PASS | PASS | real tap on help-storage-network: storage-help-a-header appeared |
| storage | layout | PASS | PASS | PASS | PASS | fits one screen: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| storage | expand storage-help-a | PASS | PASS | PASS | PASS | real tap on the header: answer shown=True |
| storage | expand storage-help-b | PASS | PASS | PASS | PASS | real tap on the header: answer shown=True |
| storage | expand storage-help-c | PASS | PASS | PASS | PASS | real tap on the header: answer shown=True |
| storage | expand storage-help-d | PASS | PASS | PASS | PASS | real tap on the header: answer shown=True |
| storage | expand storage-help-e | PASS | PASS | PASS | PASS | real tap on the header: answer shown=True |
| storageopen | layout | PASS | PASS | PASS | PASS | 2 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| storage | Android Back | PASS | PASS | PASS | PASS | Back key: help-storage-network shown |
| help | Android Back | PASS | PASS | PASS | PASS | Back key: more-help shown |
| more | tap more-profile | PASS | PASS | PASS | PASS | real tap on more-profile: app-bar-back appeared and more-history went away |
| profile | Android Back from Profile opened in More | PASS | PASS | PASS | PASS | Back key: more-profile shown |
| reviewwhy | layout | PASS | PASS | PASS | - | 2 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
| result2 | layout | PASS | - | - | - | 2 scroll positions: no off-screen, ellipsis, overlapping or header/tab-bar covering text |
