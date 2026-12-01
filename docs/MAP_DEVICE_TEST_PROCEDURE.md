# Map preview: device test procedure (D-G)

Status: **RUN on 2026-11-23 under the owner's authorisation of A1 to A4 with limits; results in section 7.** The run was partial: see "Not verified" in section 7. This procedure makes real map requests from the phone to a third party and reads the phone's real GPS. Test device: Redmi 13C, test app `com.tealeaf.fieldscout.c68`.

## 1. What the owner must authorise (all of it, or say which items are excluded)
| # | Action | Why it is needed | Effect |
|---|---|---|---|
| A1 | Run `scripts/sync-to-tlb.ps1` for real (a dry run first) | Metro serves the JavaScript from `C:\TLB`, which does not have the map change yet | Overwrites `C:\TLB` from the repo (the script refuses if `C:\TLB` holds newer or extra work) and re-applies the `.c68` and TEST overrides. JavaScript only: no native change, no rebuild |
| A2 | Re-add `adb reverse tcp:8081 tcp:8081` | It was empty after the phone reconnected | An ADB setting change, with Metro left running as it is |
| A3 | **External map requests** from the phone to `tiles.openfreemap.org` (style, TileJSON, tiles, sprite, fonts; behind Cloudflare) over the phone's mobile data | The test is a real map load | The provider and Cloudflare see the phone's IP address and the area viewed |
| A4 | **One or two real GPS reads** (Capture Location step "Update my location"; Map tab "Show my location"), and, only if Android asks, granting location "while using the app" | The map needs a location; the app has no test location | The area where the phone is will be visible to the provider as map tiles. Do the test somewhere you are comfortable disclosing, or accept this |
| A5 | Temporary device setting changes only if listed: none planned (font scale stays 1.0, display size unchanged) | | None |
Not requested: app data clear, uninstall, mobile data or hotspot change, Metro restart, any native change, any photo or observation capture or submission.

## 2. Before the test (read-only)
1. Staged photos: SHA-256 check, expect 31 of 31 match, no extras.
2. `dumpsys activity exit-info` and `dumpsys dropbox --print data_app_crash` for the app: record the counts (baseline: 4 crash entries, all from the earlier font-scale crash).
3. Save logcat to a file. Phone upright, font scale 1.0, app in the foreground, signed in with dummy values. Metro running on 8081.

## 3. Steps and what to look for
| # | Step | Expected | Record |
|---|---|---|---|
| 1 | Capture > Start observation > Location. Do **not** tap anything on the map card yet | Card "Location preview" with no recorded location says to record one (the old "Map preview is not available yet" notice is gone); no map, no request | screenshot |
| 2 | Tap "Update my location" (A4); allow the permission if asked | Coordinates card appears; the map card **loads the map by itself** (no "Show map" button) with the **blue ring and dot**, the "Map privacy" link under the map, the marker caption, the attribution line and both links | screenshot (do not keep it: it shows the location) |
| 3 | Tap the "Map privacy" link under the map | A bottom sheet opens with the full notice (provider and CDN, IP address and viewed area visible; name, Worker ID, photos and GPS coordinates not sent); Close and the dimmed area close it | observation |
| 4 | Pinch to zoom; try to drag and rotate | Zoom works; drag, rotate and tilt do **nothing**; the page still scrolls | observation |
| 5 | Compare the marker with the coordinates card | Same place; accuracy shown as the device reported | observation |
| 6 | Tap "Update my location" again | Recorded location and marker update only if a new fix differs; the map stays shown (no second "Show map") | observation |
| 7 | Tap one attribution link (optional) | Opens the browser; nothing else changes | observation |
| 8 | Back, then Map tab > "Show my location" | The map loads **by itself**; the same "Map privacy" link; latitude and longitude shown with **5 decimals**; a **"Nearby place"** card; and, if a road label is drawn near the marker, a **"Nearby road (from map)"** line (check it is plausible and never presented as an address) | observation |
| 9 | Switch to Sinhala, then Tamil (Settings), revisit the Location step and the Map tab | The link, the sheet, "Nearby place" and "Nearby road (from map)" are in the language; text wraps without clipping; **record for native-speaker review** | observation |
| 10 | Leave the Capture step and come back | The map loads again by itself (no extra tap) | observation |
| 11 | Leave the app on the map for 2 minutes, then Home and return | No crash; map recovers or shows its failure state with "Try again" | observation |

## 4. After the test
Staged photos SHA-256 again (31 of 31). Exit-info and dropbox counts again (expect no new crash). Logcat: look for map or network errors and any line that prints coordinates (there must be none from the app). Report each step PASS, FAIL or NOT TESTED, with screenshots (kept outside the repo).

## 5. What this test cannot show
- **Which hosts were really contacted and whether the request policy blocked anything.** The laptop cannot see the phone's own traffic, and the policy is only exercised by mocks. A real check needs a hook that logs the transformed URLs (a code change) or a network capture; neither is part of this test unless the owner asks.
- **Offline, slow and failure states on a real network.** Forcing them needs changing mobile data or hotspot settings, which are off limits. They are covered by unit tests only.
- **OS-level HTTPS-only enforcement.** The debug build allows cleartext traffic (needed for Metro); this is the open item for the release build (`docs/MAP_SIGNOFF.md`).

## 6. Stop conditions
Stop and report if: the app crashes; the phone is not in the foreground app or a notification shade is open (no screenshots then); the map shows any place other than where the phone is; coordinates appear in logcat; the privacy notice is missing before the map loads.

## 7. Results of the run (2026-11-23)

No coordinates, place names or map content of the test location are recorded in this document, on purpose.

### 7.1 Authorisation, limits and deviations
- **A1 done:** `scripts/sync-to-tlb.ps1` ran for real after a dry run; its guard passed; the `.c68` and TEST overrides were re-applied.
- **A2 done:** `adb reverse tcp:8081 tcp:8081` only. The adb server also had to start itself when first queried (no setting changed).
- **A3 changed by a decision:** the phone's Wi-Fi was OFF (its Wi-Fi radio ran the hotspot, its only internet was mobile LTE), so "use the phone's Wi-Fi without changing hotspot or mobile data" could not be met. The owner chose to **use mobile data** as it was. No network setting was changed.
- **Metro had stopped** before the test (nothing listening on 8081). With the owner's approval it was **started** (not restarted) from `C:\TLB` with `npx react-native start --port 8081`, no configuration change. It is still running.
- **A4:** two real GPS reads (Capture step, then Map tab), no permission prompt appeared (permission was already granted). No third read. No observation, photo or submission was created. The app was force-stopped at the end so the recorded location, which lives only in memory, was discarded.

### 7.2 Results
| Check | Result | Evidence |
|---|---|---|
| Capture step, before any location: no map, message to record a location | PASS | UI dump, screenshot `DG_01` |
| Capture step, after read #1: privacy notice (names OpenFreeMap and Cloudflare) and a "Show map" button; **no map view** on screen, still none after about 90 seconds without a tap | PASS at the screen level. **Historical:** the opt-in ("Show map") was removed by the owner on 2026-11-23 (the Capture step now loads the map automatically) | UI dumps |
| **(1) No map request before the tap, at network level** | **SUPERSEDED by owner decision 2026-11-23** (the Capture step now loads the map automatically, so there is no "before the tap" state to check). Not established, and no longer required. My first connection watcher had a decoding bug, so its "0 connections" result was invalid and was discarded | |
| (2) After "Show map": the map loads, with the privacy notice, the marker caption, the attribution text and both links visible; blue ring and dot marker at the centre | PASS. The first check 3 seconds after the tap already showed the map; no loading, slow or failed state was observed | UI dumps, `DG_03` |
| Interaction on the Capture-step map | Drag does nothing (screenshot byte-identical before and after); double-tap zooms in; **pinch not tested** (adb cannot send two-finger touches); the page itself scrolls | `DG_04a-c` |
| (3) Map tab: before a location, the ready state ("See where you are") with the `map` icon; after "Show my location" (read #2) the map **loads by itself**, no "Show map" button, notice, attribution links and the blue ring and dot visible, the "Your location" card shows the position and accuracy as reported | PASS | `DG_05`, `DG_06` |
| Failed, slow and offline states | **None observed.** Offline, weak signal and failure were not authorised, so they are **not tested** | |
| Crash or error | None: app crash records 4 before and 4 after, exit-info 3 and 3; no JavaScript error lines | before and after dumps |
| Staged photos | 31 of 31 SHA-256 match before and after, no extras | hash check |

### 7.3 Hosts actually contacted (compared with `docs/MAP_HOSTS.md`)
- **Method.** The laptop cannot see the phone's own traffic, so connections opened by the app's user id were read from the phone (`/proc/net/tcp` and `tcp6`, every 0.5 seconds, loopback to Metro ignored). This gives **IP addresses, not host names or URLs.**
- **Observed:** exactly one remote endpoint, **`172.67.74.56:443`**, one persistent connection (the same local port throughout) opened by the Capture-step map and reused by the Map-tab map. This is one of the Cloudflare addresses that `tiles.openfreemap.org` resolves to (checked from the laptop). **No other remote address was seen** in a 100-second watch of the Map tab or in the snapshots.
- **Logs:** the app's own OkHttp thread is named `https://tiles.openfreemap.org/...`; the app process's log lines name no other host and no analytics or tracking service.
- **Conclusion:** no host outside `tiles.openfreemap.org` (through Cloudflare) was observed. This is evidence, not proof: see the limits below.

### 7.4 Not verified, and why
1. **No request before the tap, at network level: superseded by owner decision 2026-11-23** (the opt-in was replaced by automatic loading; the owner also declined a third GPS read for it). It was not established. For the record: my first watcher decoded IPv4-mapped sockets wrongly, so its results for the opt-in window and for the Capture-step map load are invalid and were discarded; the corrected watcher was validated on the live connection and used for the Map tab.
2. **Transient connections during the Capture-step load** to any other address cannot be excluded (no valid watcher data; 0.5-second sampling also misses very short connections).
3. **The request policy (host allow-list) was never exercised on the device:** no blocked request occurred, and none can be triggered without a code hook or a network capture. Its behaviour against the real MapLibre, including retries of a refused request, is **still tested with mocks only**.
4. **Network conditions:** offline, weak signal, slow and failure states on a real network (not authorised).
5. **Pinch zoom, TalkBack, Sinhala and Tamil rendering of the notice, large font, attribution link opening, a long idle (2 minutes) on the map.** Not run in this authorisation.
6. **Open item unchanged:** OS-level HTTPS-only enforcement for the release build (`docs/MAP_SIGNOFF.md`).

### 7.5 Privacy handling and environment changes
- The app logged **no coordinates** (no `ReactNativeJS` lines at all in the window, and no app line with coordinates).
- **The test itself stored coordinates in places I created, and they were cleaned up on 2026-11-23 with the owner's authorisation.** Android's accessibility dumper (triggered by my UI-automation dumps) had logged the recorded coordinates in the system log, so my saved copies of that log, some screenshots and a UI-dump temp file on the phone contained them. **Deleted (only files created for this test):** the three scratch logcat copies (`before_logcat.txt`, `after_logcat.txt`, `test_window_logcat.txt`, in the session scratch folder, outside the repository), the accessibility-dump temp file on the phone (`/sdcard/ui_c68.xml`), and screenshots `DG_02`, `DG_03`, `DG_04a`, `DG_04b`, `DG_04c` and `DG_06`; the on-device logcat buffers were cleared with `adb logcat -b all -c`. **Kept:** `DG_01` and `DG_05` (no location on screen) and the IP-level connection-watch outputs and crash-record dumps (no coordinates). App data, staged photos and everything else were not touched. A check of `git ls-files` and of every commit on every branch found no screenshot, evidence image or recorded coordinate ever committed; the only coordinate-like substring hits are inside the public GeoNames gazetteer data file (`lkGazetteer.json`, baseline commit `79aec99`), which is unrelated to the recorded location. This document and commit `0e4c780` contain no coordinates or place labels.
- **Environment changes:** Metro started (running), `adb reverse` added, `C:\TLB` synced, the test app force-stopped and restarted (twice before the test, once after). Wi-Fi, mobile data, hotspot, font scale, display density and "Don't keep activities" were not changed.
