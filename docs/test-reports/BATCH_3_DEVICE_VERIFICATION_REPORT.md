# Batch 3 — Device Verification Report

Device: Redmi 13C · App: `.c68` · Metro on 8081 (running throughout) · 2026-11-22
Setup notes: `adb reverse tcp:8081 tcp:8081` was re-added with your approval after it had disappeared; the app was restarted (no active observation) and signed in with the DEV demo adapter using dummy values. Orientation was portrait for all checks (phone held upright). No photos were taken; no observation was saved, submitted or uploaded.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Capture opens without creating a session | PASS | Home → New observation → Capture shows the **Start observation** button and no Continue/Discard (`B3_v1_capture_start_no_session.png`) |
| 2 | Leaving before Start does not create a session | PASS | Home ↔ Capture round trip: still Start, no Continue |
| 3 | Start creates one session | PASS | After Start: Location, "Step 2 of 6"; back on the Capture tab: **Continue observation** shown |
| 4 | Rapid tapping creates no duplicate | PASS | Two simultaneous taps on Start gave one Location screen; one Back returned to Capture (no duplicate screen); one session |
| 5 | Capture navigation still works | PASS | Start → Location → Back → Capture tab |
| 6 | Sign-out during an active observation warns | PASS | Home logout: "Observation in progress… not saved as a draft… may be permanently lost" (`B3_v6_home_logout_warning.png`); Profile and Security dialogs show the same buttons |
| 7 | Continue Observation preserves the session | PASS | Home dialog Continue: dialog closed, still signed in, Capture shows Continue |
| 8 | Cancel preserves the session | PASS | Profile dialog closed with hardware Back: still on Profile, signed in; Security second-step Continue: session still present |
| 9 | Confirmed discard clears the session | PASS | Security → Discard → "Discard and sign out?" (`B3_v9_second_confirm.png`) → confirm: signed out; after signing in again Capture shows **Start** |
| 10 | Entry points consistent | PASS | Home, Profile, Security show the same warning; the no-session Home dialog is the original "Sign out?" with "Stay signed in" |
| 11 | Tasks show no misleading status | PASS | No "Status from Tasks service" and no assignment row on the three rows (`B3_v11_tasks.png`) |
| 12 | Task Details has no obsolete checklist | PASS | Banner, shared task, "Your assignment: Status not available yet" (`B3_v12_task_details.png`); no checklist |
| 13 | ScopeSelect reachable | PASS | More → Select division shows "Divisions aren't available yet" and the sample current scope (`B3_v13_scopeselect.png`) |
| 14 | Back navigation | PASS | Scope → More; Task Details → My Tasks; Profile/Security → More |
| 15 | Profile and Home work | PASS | Profile opened and its sign-out dialog worked; Home loads, New observation works |
| 16 | No crash, ANR or JS error | PASS, one dev error noted | After the clean restart, logcat showed no ReactNativeJS/AndroidRuntime errors. Before the restart, Fast Refresh logged "Should have a queue… calling Hooks conditionally" in `LogoutDialog` because the edit added hooks to a mounted component; not present after restart |

## Additional observations
- The Capture screen's Start button is below the "Not saved" notice and needs a scroll (unchanged).
- The scrim accessibility label showed "Stay signed in" while an observation was active; fixed to "Continue Observation" after this was seen. Automated tests pass; not re-checked on the device (TalkBack not used).
- The second-confirmation wording was shortened (removed "on this screen") after the device run; verified by automated tests only.

## Not tested
- Completing a real sign-out with no active observation (dialog opened and cancelled only; covered by unit tests).
- Closing the app with an active observation (not authorised).
- Sinhala/Tamil rendering of the new dialogs on the device (native-speaker review pending).
- Offline behaviour (hotspot must stay on).

## Integrity
Staging after the sign-out run and at the end: 31 files, match=31 mismatch=0 missing=0, no extras. Mobile data/hotspot untouched; Metro untouched.
