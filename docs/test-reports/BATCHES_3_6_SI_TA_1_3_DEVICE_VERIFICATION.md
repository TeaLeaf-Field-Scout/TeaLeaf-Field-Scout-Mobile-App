# Batches 3-6 in Sinhala and Tamil at font scale 1.3, and the Map tab: real-device verification

**Result:** every counted run passed. Sinhala and Tamil at 1.3 (auth, home, capture wizard, more, map) and the Map tab in English,
Sinhala and Tamil at 1.0 and 1.3: 0 failing checks in the counted runs. No app defect, no code change, no string change.
Test app `com.tealeaf.fieldscout.c68` only, synthetic data, no repository code touched (so no typecheck, lint or Jest run was needed).

## Counted runs (checks per segment)

| Segment | si 1.3 | ta 1.3 | en 1.0 | en 1.3 | si 1.0 | ta 1.0 |
|---|---|---|---|---|---|---|
| Auth: Login, Forgot worker ID, Verify code, Set new password, Reset success | 37 pass | 37 pass | | | | |
| Home: Home, Profile, Change password, language and logout dialogs, information sheets | 42 pass | 42 pass | | | | |
| Capture: start, Location, Camera, Captured photos, Photos, review, Details, Validation, Review, Discard dialog (real shutter taps) | 140 pass | 140 pass | | | | |
| More: menu, History, Drafts, Draft details, Sync Center, My Division, Settings, Security, Help, Storage and network help | 64 pass | 64 pass | | | | |
| Map tab | 37 pass | 37 pass | 37 pass | 37 pass | 37 pass | 37 pass |
| Autosave and database probes (reported separately below) | 11 pass | 11 pass | | | | |

Every segment also records the logcat check (no FATAL EXCEPTION, ANR, SIGABRT, SIGSEGV or red box). Pass criteria were those of the Batch 7
and 8 runs: reachable, no text off screen, clipped, ellipsised or overlapping at any scroll position, primary actions visible and tappable,
Back works, no crash. Pictures of every scroll position were looked at for Tamil and Sinhala (Map, wizard, details): nothing cut off.

### Map tab checks (each run)
Empty state; the four problem messages (no fix, permission with Open settings, location services off, unavailable); a position with the map
and details card; the card scrolled to every position inside itself; card expanded and collapsed; the credit sheet (opens, Back closes,
button closes); Follow my location on and off (a problem while following shows it with Retry); a failed update keeps the last position and
says so; low-accuracy warning; "accuracy not reported" message; the tab bar leaves the Map tab; network peers of the app.
Positions were SYNTHETIC (a point in the sea, injected through the debugger as the location port). The real GPS was never asked, so no real
location was shown, pictured or logged. Map tiles of the sea point show only water.

## Runs that are not counted (and why)

| Run | What happened |
|---|---|
| en 1.0 Map, first trial | A script error of mine (a debugger call returned nothing). Fixed, rerun; the rerun is counted. |
| si 1.3 wizard, first attempt | **The app left the foreground** (a Truecaller messaging screen came to the front) during the Disease & Symptoms step; the harness stopped sending input as designed. One check, the "Photos reviewed" information sheet, failed in that attempt, and validation, review and discard had not run. 10 photos stayed in staging. Per the rule (retry once) the segment was rerun after the series: 140 of 140 passed, including that information sheet and the discard. The failed row was therefore a consequence of the interruption, not an app defect (the same sheet passed in all other runs, and in the rerun). The 10 leftover photos of that attempt (dated today, all mine) were deleted from the phone. |

A floating avatar bubble of another app (a chat head) is drawn over the top-left of the screen in every picture. It belongs to the phone,
not to the app, and it covers a few words in the pictures (for example "Not saved yet" on the Details step). The layout audit reads the app's
own UI dump, so it is not affected. It is the likely cause of the interruption above.

## Autosave and database (reported separately)

| Check | Result (si and ta runs) |
|---|---|
| Persistence flag on in this debug build | yes |
| Draft stores registered (workspace opened over the SQLCipher database) | yes, at the start and after the end-of-run restart |
| `PRAGMA user_version` | **1**, at the start and at the end of each run; the workspace still opens after a restart |
| Autosave status with no observation in progress | `none` |
| Logcat: error or warning lines about autosave, draft, SQLite, SQLCipher, op-sqlite, database, migration or workspace | **none**, after each of auth, home, wizard, more and after the restart, in both languages |

The capture wizard ran (location, ten photos, details, validation, review, discard) in both languages on the real database without any
autosave or database error. Kill-and-resume was not tested (it belongs to the DB-2 device arms).

## Staged photos
Before: 46 (the older files of 21 and 22 November and 1 December, not touched). After: **46**. The wizard discards its own photos; the
10 left by the interrupted attempt were deleted by me.

## Defects found
None in the app. Observations for the design pass (not fixed, they need a design or string decision):
- Tamil at 1.3: narrow labels wrap in the middle of a word, for example the "Follow my location" label on the Map card ("என் இருப் / பிடத்தைப் / பின்தொடர்"). Nothing is cut; it is a wording and layout question.
- Sinhala and Tamil: the map credit sheet shows the provider text ("OpenFreeMap © OpenMapTiles Data from OpenStreetMap", "© OpenStreetMap") in English; it comes from the provider configuration.- Locale check (no change made): 7 values in `si.json` and `ta.json` equal the English ones; all are formats or names (`map.summary`, `map.creditShort`, `profile.unsentValue`, `photoQuality.checking.rowLabel`, `camera.hdChip`, `camera.zoomOption`, `details.review.percent`). No key is missing.

## Fixes
None. No file in the repository was changed by this run except this report.

## Not run
- The known Map offline-pan defect: needs the network switched off, which this run must not do (the phone is the hotspot). Still not verified on a device.
- The real GPS button and the real Follow my location (positions were synthetic).
- The original photos tiles, kill-and-resume, a landscape camera, release builds.
- Sinhala and Tamil at 1.3 for Tasks and Batch 8 were done in their own runs earlier.

## Cleanup
Font scale 1.0, app language English, `adb reverse` removed, Metro stopped, the app stopped, screenshots, sheets and logs deleted.
Nothing was committed or staged; no git command was run.
