# DB-1 foundation: real-device verification (2026-12-02)

**Result: the arms that were run passed. The upgrade arm was skipped (owner decision) and is UNPROVEN. This is a debug build only.**
The release build of this storage stack has never run and is still unproven; it needs a check before the pilot.

Written for: the owner and anyone reviewing DB-1 before DB-2 starts. Synthetic data only; no key, reference or real location appears here.

## What ran

Redmi 13C (23106RN0DA, Android 15), debug build of the test app `com.tealeaf.fieldscout.c68`, served by Metro from the build mirror `C:\TLB`.

| Item | Value |
|---|---|
| APK | `C:\TLB\android\app\build\outputs\apk\debug\app-debug.apk`, 290,931,591 bytes |
| SHA-256 (verified before install) | `5EE8F5A6D978565129A69DE5E4422B64787E060EB4BBF7B89114DF68AB0348D1` |
| Build | `assembleDebug`, 21 min 23 s, BUILD SUCCESSFUL. Only native/resource change: `res/xml/data_extraction_rules.xml` and the manifest attribute `android:dataExtractionRules` (checked in the built manifest with aapt2) |
| Install | `adb install -r` of this one APK over the existing test app (owner approved; the install succeeded). No other app, no uninstall, no data clear |
| Synthetic workspace | references `debug-account-1` / `debug-company-1` (never printed); random workspace id (prefix `a4ee`), generation 1 |
| Stop rules | battery below 30 %, temperature 44 C or more, or the app not in the foreground. Never reached: battery 46-49 %, temperature 35-40 C |

After the APK was built, three JS-only buttons were added to the debug panel (Soak 15 min, Soak 3 min) and synced to the build mirror; Metro served them. No rebuild, no native change.

## Results

| Arm | Result | Evidence |
|---|---|---|
| 1. Create | **PASS** | the workspace file (database, WAL, SHM) appeared after the first press; status: active, generation 1, registry 1 record ACTIVE, 4 retained handles. (The panel text of that very first press was not captured: a harness bug, see below. The files and the status are the evidence.) |
| 1. Restart (force-stop, relaunch) | **PASS** | reconcile ok, 0 blockers; the same workspace unlocked, nothing created; registry persisted across the restart; the database file hash unchanged |
| 2. Wrong key x20 | **PASS** | 20 of 20 attempts on the real file fail with code 26; database, WAL and SHM hashes identical before and after |
| 2. Keystore level | **FINDING** | `SECURE_SOFTWARE`: the key is protected by software, not hardware-backed, on this phone |
| 2. Lock and reuse | **PASS** | after lock every call is refused (`LOCKED`); unlock reused the open connection (0 new handles); identity row readable |
| 3. Screen off/on x20 | **PASS (pause/resume safe, database intact afterwards)**; writes while off **NOT PROVEN** | same process id throughout, 0 fatal, 0 ANR, lock screen showed after all 20 wakes; the 3-minute soak running around the cycles verified afterwards: 87 transactions, 435 items, 0 partial, totals match, `integrity_check` ok, 0 cipher problems. Only 87 transactions in 3 minutes: the JS-paced loop is paused while the activity is not resumed, so continued writing was not shown. Owner ruling: keep NOT PROVEN, move to DB-4 (sync worker) |
| 4. Soak 15 min (08:31-08:47) | **PASS** | one process, one connection, 23 samples all in the foreground. This run: 18,383 transactions (the last beat showed 53,358 reads checked, 0 errors); **counter 18,470** (cumulative: 87 from the 3-minute soak plus 18,383), items 92,350 (= 18,470 x 5), 0 partial, totals match, 0 errors, 2 periodic `quick_check` ok, `integrity_check` ok, `cipher_integrity_check` 0 problems. No fatal signal, no ANR. Temperature 38-40 C, battery 48-49 % |
| 5. Reboot (cold boot, owner restarted by hand) | **PASS** | uptime 29 minutes at the check; database and WAL byte-identical to the hashes saved before the reboot, before the app was opened; after sign-in the same workspace (id prefix `a4ee`, generation 1) unlocked, nothing created, registry 1 record ACTIVE |
| 5. Wrong key x20 again, Keystore level again | **PASS** / same finding | 20 of 20 code 26; db and WAL hashes unchanged (SHM changed when the app opened the file: it is a volatile index); level `SECURE_SOFTWARE` |

The soak is the DB-0 ledger workload on the **production adapter** (`OpSqliteDriver` + `SqlCipherDatabase` + `WorkspaceManager`) and the real workspace file, with the real key from the Keychain, every statement awaited and every transaction through the adapter's queue. Its throughput (about 19 transactions a second) matches DB-0.

## A void row and a harness fault (recorded, not hidden)

- **Void result row:** the first 15-minute watcher read the previous (3-minute) soak's DONE line 42 seconds after the 15-minute soak started and logged a PASS. That row (08:32:25) is **VOID** in `db1_results.jsonl`, with the reason, and a separate VOID row explains it. The 15-minute soak itself was never interrupted (the button was pressed once). The valid result is the row at 08:47.
- **First press not captured:** my first read of the panel scrolled the page before tapping and so tapped the wrong button once (a soak button, which refused because no workspace was open yet, so nothing ran). The driver was fixed (read, then find, then tap) and the lock/open steps were repeated.
- The driver script and results file live outside the repository (`device-check-resume\db1_run.py`, `db1_results.jsonl`).

## Not run, and what is unproven

- **Upgrade arm: NOT RUN** (owner decision, to save time). The second debug build and `adb install -r` over an installed build were skipped. It is **unproven that the workspace, key and registry survive an app upgrade**, and the synthetic migration path on SQLCipher v1 -> v2 was not run on the device (it is unit tested on sql.js). **To be done before DB-2.**
- **Release build:** persistence is debug-only (D-6); nothing of this stack has run in a release build.
- **Writes while the screen is off:** NOT PROVEN, moved to DB-4.
- **Data-extraction rules:** present in the built manifest; the effect on a real cloud backup or device transfer was not tested. Unsent data does not move to a new phone; the sign-out and Help wording comes with DB-2.
- **A different worker in the same process:** allowed for now (debug only); revisit before DB-2.
- **Keystore:** `SECURE_SOFTWARE` means software-protected keys on this phone. Whether that is acceptable for the pilot is a security-owner decision (design D-9 covers photo files; this covers the database key).
- One phone, one OS build, on a charger with the screen timeout set to "never".
- Not measured: low storage, long idle (Doze) with the screen off, other devices.

## Phone and PC state afterwards

App stopped (still installed); `adb reverse` removed; Metro stopped (port 8081 free); screenshots none; temporary logs deleted. Settings read and **not changed by me**: font scale 1.0, screen timeout never, stay-awake 0, rotation 0. Brightness reads 255 (it was 123 earlier in the session and 18 at the DB-0 baseline; changed outside these runs). Bluetooth reads off (it read on at the start of this session, before the reboot; I did not touch it). Airplane mode off, Wi-Fi off, mobile data on, as before. The hotspot was switched back on by the owner after the reboot.

## Automated gate (2026-12-02)

TypeScript, ESLint (`src`, `__tests__`, `test-utils`) clean; Jest 199 suites, 5,743 tests passed; privacy and secrets scan 0 hits. (Two JS-only debug buttons were added afterwards; typecheck and lint were rerun for them.)
