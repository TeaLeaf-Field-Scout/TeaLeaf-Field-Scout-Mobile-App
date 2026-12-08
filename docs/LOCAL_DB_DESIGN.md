# Local database: Phase 0 investigation and design

Date: 2026-11-26. Status (updated 2026-12-02): **DB-0 finished as a conditional pass ([report](../../_TeaLeaf-RN088-Compatibility/db0-spike/DB0_SPIKE_REPORT.md)); the owner approved the DB-1 decisions listed in section 5; DB-1 is in progress (code and tests; device arms pending).** A2′ stays NOT ACCEPTED until the DB-1 device arms pass.
Every payload shape, status word, limit and constant below is **provisional** (the backend contract is not decided).
Items marked **[D-n]** need a decision (section 5).
Updated 2026-11-28 to follow [assignment contract](ASSIGNMENT_CONTRACT.md) 0.2 on upload status names, location source, correction requests, `assignment_id` and the use of server status text.
Updated again 2026-11-28 (contract 0.3): assignment cache and completion report keyed by `assignment_id`, no partial or unable outcome (parked), capture mode from the assignment type, no GPS on a Task completion report, photo cap from the contract. Nothing else was realigned.

Evidence labels: **observed** (a run recorded in an earlier stage report), **source** (read in code or a package), **inferred** (reasoning, not executed).

---

## 1. A2′ investigation

### 1.1 What A2′ is and what crashed

A2′ is the workspace foundation: Keychain key store, `WorkspaceManager`, `db_identity` (`src/services/workspace/*`) on top of the SQLCipher adapter (`src/services/storage/*`). It is implemented, Jest-green, used by no feature, and not accepted because of a native abort.

The crash is **not in SQLCipher**. It is in op-sqlite's own C++ wrapper (`cpp/OPWorkerThread.cpp`).

```
Fatal signal 6 (SIGABRT)
terminating due to uncaught exception of type std::__ndk1::system_error:
[op-sqlite] WorkerThread::shutdown() called from its own thread: Resource deadlock would occur
```

### 1.2 Environment

| Item | Value |
|---|---|
| Libraries | `@op-engineering/op-sqlite` 19.0.5 (exact pin, `"sqlcipher": true`), SQLCipher 4.19.0 community, SQLite 3.53.4, OpenSSL `io.github.ronickg:openssl:3.6.2-3` |
| App stack | React Native 0.88.1, React 19.3.0, New Architecture, Hermes (Hades concurrent GC), NDK 27.1.12297006 |
| Emulator | Android 15, x86_64: 22 identical abort tombstones, 6–33 s after process start; scratch lifecycle harness crashed 4/4 after 14–22 s (about 80–93 cycles) |
| Phone | Redmi 13C, Android 15, arm64-v8a, debug build: stock library crashed **3/3** in 12–13 s, before cycle 100 |
| Not tested | any release or minified build |

### 1.3 Root cause (source, plus observed in the real runtime)

1. `open()` creates one `WorkerThread`. Its constructor caches `thread_id = thread.get_id()`; nothing ever resets it.
2. `close()` calls `shutdown()`, which joins the thread. Android may now give the same `pthread_t` to a new thread.
3. The `WorkerThread` object lives on until the JS database object (and every async promise executor holding a `shared_ptr` to it) is garbage collected.
4. Hermes finalises those on its own thread. `~WorkerThread()` calls `shutdown()`, which compares the current thread id with the cached one **before** the `call_once` guard.
5. If the finaliser thread received the recycled id, `shutdown()` throws inside a destructor, so `std::terminate` aborts the process.

Observed with diagnostic builds on the emulator: the destroying thread's id equalled an exited worker's id in 65/65 destructions (stock, fatal) and 1,032/1,032 (patched, harmless). Thread identity was not measured on the phone; only the signature was.

In app terms the trigger is **open, close, later garbage collection**. The A2′ flows open and close many short-lived handles (unkeyed probes, create, verify), which is why A2′ hit it.

### 1.4 Reproduction

Scratch app only (outside this repository, under `_TeaLeaf-RN088-Compatibility\stage3-runtime\`): open one of 16 SQLCipher files with a raw key, write and read, then in four patterns (close then drop; queue inserts then close; drop without close; pending reads then drop), with GC pressure every 25 cycles, for 1,000 cycles. After the loop: row reconciliation and `PRAGMA integrity_check`. Stock 19.0.5 aborts within the first hundred cycles.

### 1.5 What was tried

| Work | Result (observed) |
|---|---|
| Tombstone symbolication, isolated native experiments | root cause established |
| Candidate fix: heap-owned state, thread-local worker identity, non-throwing destructor (two files replaced) | emulator: more than 9,000 cycles, no crash; phone: 3 × 1,000 + 5,000 cycles clean, rows matched, integrity ok |
| Wrong-key and missing-key checks | fail safely; database and WAL byte-identical; no plaintext fallback |
| 22 deterministic concurrency tests; TSan (Linux), ASan (Linux, Android) | candidate clean; stock fails 8; ten deliberately broken variants all caught |
| Side finding: prepared statement use-after-free (`OPPreparedStatementHostObject.cpp:104`) | **confirmed by ASan, unfixed**; app code does not call `prepareStatement` |
| Upstream | issue and patch texts drafted, **never submitted** |
| Team decisions (stage 3.6b) | F-1 upstream-first, **no local patch**; F-2 reproduce the statement defect on stock before submitting; F-3 no dev integration entry yet; F-4 A2′ stays not accepted; F-5 physical ARM64 deferred; F-6 schema work (A3′) only after owner questions A-1…A-7, C-1, C-3 are answered |

### 1.6 Checked today (2026-11-26)

- **19.0.6** (2026-11-23) is newer. Its release note: `delete()` also removes `-wal`, `-shm`, `-journal`. Diffing the downloaded package against the installed one: `OPWorkerThread.{cpp,hpp}`, `OPDatabase.cpp` and `OPPreparedStatementHostObject.cpp` are unchanged. **Not fixed.**
- Upstream `main` (commit `f7df9b55`): the same four files have identical hashes. **Not fixed.**
- Upstream search (public GitHub API; the `gh` CLI is not installed): no issue found describing this abort. Related: issue #469 and PRs #470/#471, which introduced `WorkerThread`.

### 1.7 Still unknown

- Whether the containment in 1.9 holds on a device (**never run**; it rests on source reading).
- Release/minified builds.
- Whether an abort in the middle of a write can damage data (earlier verify runs were intact; not tested deliberately).
- Real-driver behaviour of the adapter when `close()` meets pending calls or a running transaction.
- For the candidate fix: no concurrency suite or sanitizer on ARM64; Android TSan and HWASan blocked; destroying a database while a statement runs was inconclusive.
- Whether any hardware-backed Keystore level is available on the phone (only `SECURE_SOFTWARE` seen, on the emulator).

### 1.8 Options

Facts: npm registry, downloaded packages read in a scratch folder (not installed), upstream GitHub. "Stability" means evidence about this app's stack.

| Option | Encryption at rest | Stability evidence | Maintenance / licence / New Arch | Effort | Risk |
|---|---|---|---|---|---|
| **(a)** op-sqlite 19.0.6 or `main` | SQLCipher 4.19.0 | same crashing code (source) | active; MIT; runs in our New-Arch app | S | **does not fix it** |
| (a) op-sqlite 18.2.5 (older `ThreadPool`) | SQLCipher 4.19.0, OpenSSL 3.3.2 | no cached-id check (source). Upstream #469: one idle thread per closed database until GC, and a self-join abort path. Source also shows the stop flag set without the lock and queued work abandoned at shutdown. Never run here | older major line; MIT | S–M (API differences not assessed) | trades one native defect for others |
| (a) other SQLCipher version | n/a | the defect is not in SQLCipher | | | irrelevant |
| **(b1)** use only the synchronous API | SQLCipher | **does not help**: `open()` still creates the worker, and `close()` + GC still destroys it (source) | | S | false safety; blocks the JS thread |
| **(b2)** keep every handle strongly referenced; one long-lived connection | SQLCipher, unchanged | inferred: the destructor never runs while the runtime lives, so the bad comparison cannot happen. Not run | no dependency or native change; fits F-1 | **S** | depends on library internals; must be proven and guarded by tests |
| (b3) the verified candidate as a local patch (`patch-package` or similar) | unchanged | **strongest**: section 1.5 | our own patch to re-verify on every upgrade; a new dev dependency; **reverses F-1** | S–M | statement defect remains |
| (c) `react-native-quick-sqlite` 8.2.8 | — | — | **deprecated** by its authors | — | excluded |
| (c) `react-native-nitro-sqlite` 10.4.0 | only with SQLite **SEE** (paid licence); no SQLCipher (source) | not run | active; MIT wrapper; Nitro | L | licence cost; excluded unless SEE is bought |
| (c) `@nozbe/watermelondb` 0.28.0 | no encryption found in the package | not run | last publish 2025; MIT; no codegen config found | L | excluded |
| (c) `expo-sqlite` 58.0.18 | SQLCipher 4.17.0, SQLite 3.53.3 | not run; its concurrency code not reviewed | active; MIT; needs Expo modules | M–L | requirements say **no Expo**; excluded |
| (c) `react-native-turbo-sqlite` 0.7.0 | SQLCipher opt-in (README only) | not run, source not reviewed | MIT; small project | M | unknown quality |
| (c) 2022-era `react-native-sqlcipher*` | — | — | unmaintained | — | excluded |
| **(d)** own thin Kotlin TurboModule over `net.zetetic:sqlcipher-android` (4.20.0 on Maven) | official SQLCipher Android library | library widely used; **our** bridge would be new, untested code | Zetetic maintained, BSD-style; New Arch by construction; Android only at first | L | we own threading, types, errors, iOS later |

A different library would also replace `OpSqliteDriver.ts`; the `SqliteDriver` port keeps that change to one file.

### 1.9 Recommendation

**Stay on op-sqlite 19.0.5 and add the containment (b2).** Proven by DB-0 (conditional pass, 2026-12-02): the stock pattern crashes (5/5), the contained pattern did not crash in any arm. Reporting the defect upstream is **not decided [D-3]**; nothing is filed or drafted. The fallback (b3) is not needed **[D-4]**.

Containment rules (permanent, from the DB-0 result):

1. `OpSqliteDriver` pushes **every** handle it opens (probes and transient handles included) into a module-level array that is never cleared. A closed handle stays referenced.
2. **One long-lived workspace connection per process, never closed during the app's life**, held by a module-level strong reference. Sign-out *locks* use of the database (the key reference is released and every call is refused); it does not close it. Only handles that never ran queued work (probes, a failed unlock) may be closed, and they stay retained.
3. **Every statement is awaited and all transactions go through one serial queue.** Never call `close()` while statements are queued: DB-0 run 8 showed partial transactions in that case (12 of 600).
4. If a close is unavoidable (key change, wipe): **drain the queue first, then restart the process.**
5. No `prepareStatement`, `reactiveExecute` or `executeBatch` (the hygiene test enforces it).
6. Only `OpSqliteDriver` imports op-sqlite (tested); the A4′ preferences store follows rules 1 and 5.

Why it holds (observed in DB-0): retained handles never run `~WorkerThread`. Cost: about 10 KB of memory per retained handle. Residual risk: JS runtime teardown (a development reload) destroys retained handles and could still abort (not tested). DB-0 proved this on a scratch app, not on the production adapter and not on a release build.

### 1.10 Spike DB-0 (for approval; not run)

**Build.** A copy of the existing scratch app (not this repository), op-sqlite 19.0.5 with SQLCipher, arm64, the real adapter files copied from this repository and identified by SHA-256, plus the containment change. A synthetic harness only. Release build as well as debug.

**Device rules.** Redmi 13C only, scratch application id, serial pinned in every command, app-uid-scoped logcat, no screenshots, no uninstall or data clear of other apps. Needs F-5 lifted for this spike **[D-2]**.

| Arm | What | Amount | Pass |
|---|---|---|---|
| S0 control | stock, no containment | up to 3 runs of 1,000 cycles | **must crash**; otherwise the harness proves nothing and the spike is invalid |
| S1 churn | open, write, read, close, with retention and GC pressure | 5 × 1,000 + 1 × 10,000 cycles | no fatal signal; rows equal resolved inserts; integrity ok; memory and thread count recorded |
| S2 app flow | adapter: probe, create, verify, unlock | 100 cold starts (force-stop between) | no fatal signal; every start unlocks |
| S3 soak | one connection: transactions, reads, GC and allocation pressure | **2 hours**, at least 50,000 transactions | no crash or hang; counts reconcile |
| S4 kill | process killed at random moments while writing | 200 kills | integrity ok; every acknowledged transaction present; no partial transaction |
| S5 keys | wrong, missing and empty key | 200 opens | all fail safely; files byte-identical |
| S6 lifecycle | background/foreground, Activity recreation, memory trim | 50 each | no fatal signal |
| S7 close races | `close()` with pending calls and during a transaction | 500 | every promise settles; behaviour written down |
| S8 release | S1 (1 × 5,000), S2 (30 starts), S3 (30 min) on the release build | | as above |

**Fail:** any SIGABRT or other fatal signal, ANR, lost or partial transaction, or a wrong-key surprise in S1–S8. A failure stops the spike; no retry until it passes.
**Duration:** about 1 day of harness work, then about 5 hours of runs.
**Not covered even on pass:** other devices, long-term field use, the statement defect.

---

## 2. What the repository already has

### 2.1 Storage and key layer (built, no feature uses it)

| Seam | File | State |
|---|---|---|
| `LocalDatabase` (execute, transaction) | `src/services/storage/LocalDatabase.ts`, `UnavailableDatabase.ts` | ready |
| `SqlCipherDatabase`, key validation, statement guard, errors | `src/services/storage/*` | fail-closed; serialised queue; `BEGIN IMMEDIATE`, WAL, `synchronous=FULL` |
| `SqliteDriver` / `OpSqliteDriver` | `sqliteDriver.ts`, `OpSqliteDriver.ts` | only importer of op-sqlite |
| `KeyStore` / `KeychainKeyStore` | `src/services/workspace/ports.ts`, `KeychainKeyStore.ts` | no delete, no overwrite |
| `WorkspaceRegistry` | `ports.ts`, `PersistentWorkspaceRegistry.ts` | async port; persistent version (one AsyncStorage value, validated, fail-closed) added in DB-1 (2026-12-02), debug builds only; the in-memory one stays in `test-utils` |
| `OfflineAccessGate` | `ports.ts`, `src/dev/db/debugRuntime.ts` | `DenyAllGate` in release; a provisional debug gate allows only two synthetic reference pairs (DB-1). No real policy |
| `WorkspaceManager`, `db_identity` | `WorkspaceManager.ts`, `dbIdentity.ts` | one database per (account, company) |
| Test fakes | `test-utils/FakeSqlCipherDriver.ts` (sql.js), `fakeKeychain.ts`, `workspaceTestKit.ts` | reuse |

### 2.2 Sources and in-memory state the database must serve

| Data | Port / holder | Today | Write side | Database work |
|---|---|---|---|---|
| History, details | `ObservationHistoryRepository`, `src/features/observations/repositories.ts` (`types.ts`, `hooks.ts`) | `unavailable`; sample `mock/sampleObservations.ts` | **missing** | read model |
| Drafts | `DraftRepository`, same file; `features/drafts/screens/*` | `unavailable` / sample | **missing** | draft store |
| Sync queue | `SyncQueueRepository`; `features/sync/screens/SyncCenterScreen.tsx`; `src/services/sync/README.md` (empty) | `unavailable` / sample | **missing** | outbox, worker |
| Capture session | `observations/capture/session.ts`, `captureReducer.ts`, `useCaptureSession.ts` | memory; ids like `capture-session-1` | has actions, no persistence | persist and restore |
| Captured photos | files in `photos/staging` (`services/camera/photoStaging.ts`); metadata in a `Map` (`photoMetadataStore.ts`); `observations/camera/cameraCaptureSink.ts` | files survive, references do not | partial | photo table |
| Photo deletion | `services/camera/photoCleanup.ts`; `orphanStagingScan.ts` (dry run) | deletes files when a session is discarded **or reset** | n/a | must become draft-aware (hazard, 3.3) |
| Catalogues | `capture/stepDetailsCatalogue.ts` (`dev-1`) | hard-coded; `setCatalogues` | n/a | config cache later |
| Tasks (assignments) | `TasksSource`, `features/tasks/tasksSource.ts` (read-only) | debug sample, release `unavailable` | **missing** (cache, progress, completion report) | assignment cache, completion report |
| Home | `HomeSource`, `features/home/homeSource.ts`; `mock/sampleHome.ts`; `src/dev/home/installHomeSample.ts` | `unavailable` / sample | read-only is enough | counters and recent from DB |
| Profile, My Division | no port: `profile/profileInfo.ts` and the scope screen read `HomeSummary` | derived | **missing** | profile cache |
| Notifications | none (a bell icon only) | — | — | no contract **[D-15]** |
| Remembered Worker ID | `services/preferences/rememberedWorkerId.ts` (AsyncStorage) | persisted | has it | **stays outside the database** |
| Language | `services/preferences/languagePreference.ts` (AsyncStorage) | persisted | has it | stays outside |
| Auth | `features/auth/authPort.ts`, `authStore.ts` | memory; release cannot sign in | n/a | not stored here; no account or company reference exists yet |
| Connectivity | `services/connectivity/*` (NetInfo adapter, committed 2026-11-26) | real | n/a | input to the sync worker |
| Query cache | `services/api/queryClient.ts` | memory | n/a | not persisted |

---

## 3. Design (proposal)

### 3.1 Ground rules

- One encrypted database per (account, company), as already approved (D1) **[D-5]**. The file boundary is the tenant boundary, so tables carry **no `company_id` column** (this amends the draft data model, never approved) **[D-7]**.
- Until Identity exists, persistence runs only in debug builds with synthetic references **[D-6]**.
- Division is read-only. No AI diagnosis, tree identifiers or GIS polygons: **no column for any of them**.
- Server-owned text (review status, assignment and task status) is stored raw. It is only used for wording and for opening corrections; unknown text is shown raw.
- Times are epoch milliseconds. Ids are random UUIDs. Booleans are 0/1.

### 3.2 Tables

`db_identity` exists. Each phase creates only its own tables.

| Table (phase) | Key columns |
|---|---|
| `capture_draft` (DB-2) | `id` PK; `step`; `capture_mode` (`normal`\|`specialized`, from the assignment type: Inspection is `specialized`, Task is `normal`; without an assignment `specialized`); `assignment_id` NULL; `session_json`, `session_version`; `created_at`, `updated_at` |
| `observation_photo` (DB-2) | `id` PK; exactly one owner of `draft_id`, `observation_id`, `report_assignment_id` (CHECK); `position`; `file_name` (relative); `sha256`; `size_bytes`; `width`, `height`; `mime`; `captured_at`; `orientation`; `quality_json` (automatic result and threshold version); `manual_check_json` NULL; `file_state` (`present`\|`missing`); `thumb_name` NULL |
| `observation` (DB-3) | `id` PK (client UUID); `server_id` NULL; `capture_mode`; `assignment_id` NULL; `division_id`, `division_label` (snapshot, never edited); `catalogue_version`; `details_json` (codes and raw text); `suspected_issue`, `severity` (copied out for queries); `latitude`, `longitude` NULL; `location_source` (`device`\|`manual`); `location_accuracy_m` NULL; `location_obtained_at`; `device_fix_time` NULL; `captured_at`, `submitted_at`; `revision` (starts at 1); `duplicate_flag`; `duplicate_match_json` NULL; `review_status_raw` NULL; `review_updated_at` NULL; `correction_json` NULL (the correction request as received: `COR` ID, requested revision, options as raw text, message) |
| `observation_revision` (DB-3) | PK (`observation_id`, `revision`); `snapshot_json`; `changed_fields_json`; `created_at`. Insert only |
| `outbox` (DB-3) | `seq` PK autoincrement; `id` UNIQUE; `kind`; `entity_id`; `photo_id` NULL; `idempotency_key` UNIQUE; `payload_json`, `payload_version`; `state` (`pending`\|`in_flight`\|`done`\|`failed`); `attempts`; `counted_failures`; `next_attempt_at`; `last_error_code`; `last_error_at`; `receipt_json` NULL; `created_at`, `updated_at` |
| `assignment_cache` (DB-5) | `assignment_id` PK; `type_raw` (Inspection or Task, as received); `assignment_json` (title, category text, Division, priority, due date, instructions, requirements); `status_raw`; `fetched_at`; `withdrawn_at` NULL (never deleted while referenced) |
| `completion_report` (DB-5) | `assignment_id` PK (one report per assignment); `answers_json` (by input ID); `notes`; `completed_at`; `rules_snapshot_json` (the assignment's requirements as saved); `state` (`draft`\|`queued`). No outcome and no location columns: submitting means completed, and the location is the assignment's Division |
| `profile_cache` (DB-5) | one row: display name, estate text, `division_id`, `division_label`, `last_verified_at` |
| `config_snapshot` (DB-5) | `version_token` PK; `payload_json`; `fetched_at`; `is_current` |
| `history_cache` (DB-5) | `server_id` PK; `client_id` NULL; `summary_json`; `fetched_at` |
| `notification` (deferred) | `id`, `kind_code`, `params_json`, `related_id`, `created_at`, `read_at` |

Constraints: `location_source = 'manual'` implies no accuracy and no device fix time (the existing `validateLocationEvidence` rule); latitude and longitude are both set or both NULL; photos reference their owner with a foreign key. `location_source` holds the same values as the app: `device` or `manual`. Without a cached assignment there is no Task form and the app says so; nothing is defaulted. The category is display text and decides nothing.

### 3.3 Capture sessions that survive a process kill

`session_json` version 1: `step`, `createdAt`, `updatedAt`, `locationEvidence`, the last **finished** location outcome, ordered photo ids, finished photo checks, reviews, `details`, `catalogueVersion`.

- Save after every accepted reducer change (writes queued and coalesced in order). The screen may say "saved" only after the commit.
- Restore through one new reducer action. Transient states reset: `requesting` to `notInitialized`, camera to `notInitialized`, `running` checks dropped (their reviews with them).
- Validate on load with the existing validators. A draft that fails validation or has a newer `session_version` is listed as unreadable and **kept**.
- A missing photo file is marked `missing` and shown; the draft is not silently changed.
- Session ids become UUIDs.
- Offer resume; do not open a draft automatically.
- **Hazard:** `createSessionPhotoCleanupWatcher` deletes photo files when a session is discarded or reset. Once drafts persist, only an explicit "Discard" may delete, after the database transaction that removes the draft. `LogoutDialog`'s "Discard Observation & Sign Out" and `startupStagingScan` (must count database photos as referenced) change in the same phase.

### 3.4 Status vocabularies

| Upload Status (observation) | Derived from, checked in this order |
|---|---|
| `draft` | not submitted: still a `capture_draft` row, with no outbox rows |
| `failed` | any outbox row `failed` |
| `uploaded` | all outbox rows `done` (server receipt and all evidence confirmed) |
| `uploading` | any outbox row `in_flight` |
| `queued` | otherwise (including partly done and idle) |

It is a SQL view, not a stored column, so it cannot disagree with the draft table or the queue. A photo's status is its own row. `done` rows are kept.
**Review Status** is separate: `review_status_raw` from the Review contract, NULL until supplied; an unknown value is shown as raw text; never invented, never derived from upload.

### 3.5 Outbox state machine

```
submit (one transaction: draft -> observation + photos + outbox rows, draft removed)
   pending ──claim──▶ in_flight ──receipt stored──▶ done
      ▲                  │
      ├─ retryable ──────┤  next_attempt_at = backoff
      ├─ app restart ────┤  every in_flight returns to pending
      │                  └─ terminal, or retry limit ─▶ failed
      └──────────────── worker taps Retry ───────────── failed
```

- Operations: `observation_create`, `photo_upload` (one per photo), `observation_finalize`; later `observation_revision`, `completion_report`.
- Order: a row is claimable only when every earlier row of the same entity is `done`. A failed observation does not block others. One upload at a time.
- **Idempotency:** the key is generated once at enqueue and the payload is frozen. Every retry sends the same key and bytes. A revision gets new keys.
- **Crash mid-upload:** on start, `in_flight` returns to `pending` and is resent with the same key. If the server had accepted it, it must answer with the same receipt. **This is a requirement on the backend**; without it, duplicates are possible.
- `done` is set only in the transaction that stores the receipt.
- Photo upload verifies the file's SHA-256 first; missing or changed file is `failed` (`photo_missing`, `photo_changed`).

| Outcome (provisional classes) | Effect |
|---|---|
| no response, timeout, offline | retry without limit; not counted as failure |
| server temporary error, rate limit | counted; after 10 counted failures `failed` |
| validation or permanent rejection | `failed` at once |
| sign-in required or revoked | back to `pending`, whole queue pauses, not counted, nothing deleted |
| conflict | `failed` with `conflict`; never overwrite silently |

Backoff: `random(0.5–1.0) × min(30 s × 2^(n−1), 60 min)`; reset when connectivity returns or the worker taps Retry. Connectivity `offline` means no claim; `unknown` may try. Triggers: submit, app foreground, connectivity change, manual retry. No background service at first **[D-13]**.

### 3.6 Photos

- Path: `<app documents>/photos/<workspace_id>/<photo_id>.jpg`; the database stores the file name only. Camera staging takes the workspace folder as its target (approved D1).
- Write order: file first, database row second. Delete order: row first, file second. Leftovers are found by the existing dry-run scan; no automatic deletion.
- Hash: `hash(path, 'sha256')` from the installed `@dr.pogodin/react-native-fs`.
- Thumbnails: none at first; render a downscaled original. `thumb_name` is reserved **[D-11]**.
- Limits (provisional): 5 to 10 photos per observation (contract 5.13); for a completion report a cap of max(10, the assignment's minimum) (contract 4.11); reject a file above 15 MB; report, never delete, existing files **[D-10]**.
- EXIF: capture passes no location to the camera library (source), so no GPS tag is expected. **Verify on a real file in DB-2**; strip location tags before upload if found.
- **Photo files are not encrypted by SQLCipher.** They rely on the app sandbox and Android file-based encryption **[D-9]**.
- Retention after confirmed upload **[D-8]**: (A) keep until an explicit, confirmed purge; (B) delete the original after N days, keep a thumbnail; (C) delete at confirmation. Recommended A at first: revisions and duplicate review may still need the evidence.

### 3.7 Keys, logout, backups

- Key: existing design. 32 random bytes per workspace generation, raw SQLCipher form, stored through `react-native-keychain` 11.0.0 (installed; Android Keystore plus DataStore). **No new library.** No biometrics. Missing or corrupt key never recreates or deletes; a new generation is explicit and empty.
- Per workspace, therefore per user and company, not per device.

| On sign-out | |
|---|---|
| Locked (stays open, never closed; the key reference is released and every call is refused) | database connection |
| Cleared from memory | capture store, photo metadata, query cache |
| Kept | database, key, photos, drafts, outbox, registry entry |
| Kept outside the database | language; Worker ID only while Remember is on (existing rules) |
| Never at sign-out | any deletion. Purge is separate: after unlock and explicit confirmation (approved D7), not built here |

A key change or wipe means: drain the queue, then restart the process (never `close()` while the app runs). Another worker gets another workspace and sees nothing of the first. **Decision 2026-12-02 (debug-only for now):** a different worker may sign in later in the same process; the first workspace's connection then stays open and locked, with its key held in native memory until the process ends. **Revisit before DB-2:** a release build may need "restart on workspace change". An unsent queue waits until its owner signs in again **[D-12]**; the sign-out text must say so.
Backups: `allowBackup="false"` is set, but per Android's documentation (not tested here) on Android 12+ that does not by itself stop device-to-device transfer; add data-extraction rules that exclude databases and photos **[D-14]**.
**Done in DB-1 (2026-12-02, owner-confirmed scope):** `res/xml/data_extraction_rules.xml` excludes the `database`, `file`, `sharedpref` and `external` domains for both cloud-backup and device-transfer, and the manifest points to it with `android:dataExtractionRules`. **Consequence for workers: unsent data does not move to a new phone** (the Keystore keys cannot be restored there either), so unsent records must be uploaded before a phone change. The sign-out and Help text must say so; that wording (with Sinhala and Tamil native review) comes with DB-2, when real unsent data exists. Not yet proven on a device: the rules only affect a real backup or transfer.

### 3.8 Migrations

- No new library. `PRAGMA user_version` plus an ordered list of `{version, statements}`. Version 0 is today's `db_identity` only.
- Runs after unlock and the identity check, one transaction per version, with `user_version` set inside it.
- Database newer than the app: refuse to open it for writing, change nothing, say so.
- Failure: rollback, workspace stays closed with a clear state, files untouched.
- **Never destructive:** additive statements only. A change that needs a rebuild creates a new table, copies, verifies counts and keeps the old table. A test rejects `DROP`, `DELETE` and `TRUNCATE` in migration SQL.
- Released migrations are immutable (a test pins their hash).
- Tests: on sql.js, from empty and from every earlier version with synthetic rows, rows preserved; injected failure at each statement leaves the old version. sql.js is not SQLCipher or SQLite 3.53.4, so each release also runs the upgrade on the device.

### 3.9 Ports

Same pattern as today (`get…` / `set…`, `unavailable` default, no sample in release). Read ports stay unchanged.

```ts
interface DraftStore {
  save(draft: PersistedSession): Promise<WriteResult>;
  load(draftId: string): Promise<LoadResult<PersistedSession>>;   // found | notFound | unreadable
  discard(draftId: string): Promise<WriteResult>;                  // row first, then files
}
interface PhotoStore {
  add(owner: PhotoOwner, photo: StagedPhoto): Promise<WriteResult>;
  remove(photoId: string): Promise<WriteResult>;
  markMissing(photoId: string): Promise<WriteResult>;
  referencedFiles(): Promise<readonly string[]>;
}
interface SubmissionPort { submit(draftId: string): Promise<SubmitResult>; } // saved(observationId, duplicate) | invalid | storageFull | failed
interface RevisionPort  { revise(observationId: string, patch: DetailsPatch): Promise<ReviseResult>; } // notEditable | saved
interface OutboxStore {
  recoverInFlight(): Promise<number>;
  claimNext(now: number): Promise<OutboxItem | null>;
  complete(id: string, receipt: Receipt): Promise<void>;
  retryLater(id: string, error: ErrorCode, at: number, counted: boolean): Promise<void>;
  fail(id: string, error: ErrorCode): Promise<void>;
  retryNow(id: string): Promise<void>;
  counts(): Promise<QueueCounts>;
}
interface UploadTransport { send(item: OutboxItem): Promise<UploadOutcome>; } // the only backend seam; faked until a contract exists
interface AssignmentCacheStore  { upsertFromSource(assignments: MyTask[], fetchedAt: number): Promise<void>; }
interface CompletionReportStore { saveDraft(report: CompletionReportDraft): Promise<WriteResult>; submit(assignmentId: string): Promise<SubmitResult>; }
interface ProfileCacheStore { put(profile: CachedProfile): Promise<void>; get(): Promise<CachedProfile | null>; }
interface ConfigStore { putSnapshot(snapshot: ConfigSnapshot): Promise<void>; current(): Promise<ConfigSnapshot | null>; }
```

`WriteResult` distinguishes `saved`, `unavailable`, `storageFull` and `failed`. No method takes a worker or company argument. UI tests use small in-memory fakes; repository tests run the real SQL on the existing sql.js fake driver; one shared contract test per port keeps both honest. No notification port until a contract exists.

### 3.10 Duplicates, revisions, completion report

- **Duplicate (flag only, never block or delete).** At submit, compare with the local queue (observations not yet `uploaded`). Provisional `dup-provisional-1`: same suspected issue, same division, captured within 24 h, distance at most 25 m. If either side has no location, no flag. Store the flag, matched ids and rule version; show a warning and let the worker continue. The requirements assume no threshold, so these numbers need approval **[D-16]**.
- **Revisions.** A correction opens only when `review_status_raw` reads Correction Requested (any letter case) and `correction_json` is stored. The app maps the stored options to editable fields ([contract section 8](ASSIGNMENT_CONTRACT.md#8-correction-request)); the message is shown as received, and the mapping is not stored. In one transaction: insert the previous snapshot (with the request it answers), update, `revision + 1`, enqueue with new keys. Upload Status returns to `queued` by derivation.
- **Completion report.** The inputs, the photos mode with its minimum and the notes mode come from the assignment ([contract section 4](ASSIGNMENT_CONTRACT.md#4-task-requirements)) and are snapshotted onto the report, so a later change does not invalidate a saved one **[D-17]**. A Task report carries no GPS. There is no partial or unable outcome (parked). Submitted is not supervisor-verified.

### 3.11 Storage limits and the Storage & Network Help screen

- Free space from `getFSInfo()` (installed library). Provisional: warn below 500 MB, refuse to **start** a new capture below 200 MB. Never block saving what is already entered, and never auto-delete.
- A full disk rolls the transaction back and reports `storageFull`; nothing is shown as saved.
- The screen needs: photo and database bytes used, free space, drafts and unsent counts, oldest unsent date, last successful upload, connectivity state, and what sign-out keeps.
- Its current text (`storageHelp.*` in `src/i18n/locales`) says drafts and photos are not saved (photos already are) and that there is no real connection check (NetInfo is now wired). It must change with DB-2; new Sinhala and Tamil strings need native review.

### 3.12 DB-2 rulings and rules (2026-12-02, owner-approved plan)

Scope: `capture_draft` and `observation_photo` (migration version 1), persistent `DraftStore` and `PhotoStore`, autosave and restore, the Drafts read model, draft-aware cleanup, the workspace photo folder, sign-out that locks and keeps drafts, the restart-required gate, and the DB-1 upgrade arm. Out: observation, revisions, outbox, status view and submit (DB-3), the sync worker (DB-4), Task completion persistence and the assignment-driven photo count (DB-5).

Rulings: **D2-1** photos live in `photos/<workspace_id>/<photo_id>.jpg`; earlier `photos/staging` files are not moved and are only reported. **D2-2** a workspace other than the first one unlocked in this process is refused with `RESTART_REQUIRED` (sign-in text in en, si, ta; native review). **D2-3** "save as draft and sign out" replaces "Discard Observation & Sign Out", but only when the database is available; when it is not (release build, locked) the old "Discard" wording stays, so no screen says "saved" when nothing was saved. **D2-4** autosave after every accepted change, coalesced; "saved" only after the commit. **D2-5** `sha256` stays NULL until submit (DB-3). **D2-6** the free-space guard is deferred, but a `storageFull` result must be handled so a draft is never lost silently. **D2-7** orphan files: dry-run report only, no automatic deletion. **D2-8** Task photos and Task entries stay in memory; the Task flow text must say they are not saved. **D2-9** the contract has no clause that allows only one draft per assignment (the nearest are 5.9, 5.16 and 3.26, none says that), so `capture_draft.assignment_id` gets a normal, NON-unique index. **D2-10** a corrupt or newer draft is listed as unreadable and kept. **D2-11** Resume and Discard on Draft Details have no Figma yet (the Drafts and Offline States design task is open): a minimal layout from the design kit, listed as needing a design pass. **D2-12** session ids are random UUIDs.

Photo cleanup rules (the hazard): **R1** a file in the photo folder is deleted only through `PhotoStore.deleteIfUnreferenced`, which checks "no row references this file" inside the database queue. **R2** if the database cannot answer (locked, unavailable, error) the file is NOT deleted; it stays an orphan and is reported. **R3** the order is row first (committed), then file; a new photo is the reverse (file, then row), so a crash leaves at worst an orphan file, never a row pointing at nothing. **R4** lock, sign-out and `reset` only drop memory and never delete files. **R5** only when persistence is off (release builds) does today's immediate delete remain, because no row can exist. No autosave or persistence is wired to the screens until the draft-aware cleanup (step 5) is finished and tested.

**Step 5 done (draft-aware cleanup).** The rule is decided by an explicit persistence flag (`services/drafts/persistenceFlag.ts`), not by whether the store is available: flag OFF (every build until step 6) deletes at once (R5); flag ON deletes only through `PhotoStore.deleteIfUnreferenced` and deletes NOTHING when the store is unavailable, locked or failing (R2). Every staged-photo delete goes through `services/camera/photoFiles.ts` (`deleteStagedPhotoFile`, `releaseRemovedFiles`); `photoFileDeletionScan.test.ts` lists every file allowed to call `unlink` or the low-level deletes. Notes for later steps: **step 6** turns the flag on before any save can happen, and must commit the row change first (DraftStore.discard, PhotoStore.remove, a save that drops photos) and only then dispatch the session change or call `releaseRemovedFiles`, because the session watcher deletes through the same check and a row that still exists keeps its file. **Step 8**: sign-out empties the in-memory Task queue and deletes its (unreferenced) photo files through the same check, so it must run BEFORE the workspace is locked; a file left because the store was locked is an orphan that the start-up dry run reports. A delete that never returns would hold the database queue (the delete runs inside one transaction); `removeFile` is bounded by the OS, and no timeout is added because abandoning a running delete could let a later row reference a deleted file.

**Step 6 done (autosave, restore, flag on in debug).** `src/dev/db/installPersistence.ts`, loaded from `index.js` under `if (__DEV__)`, turns the persistence flag on FIRST and synchronously, starts the autosave, opens the synthetic debug workspace (created the first time) and registers the draft stores over it; a release build cannot turn the flag on (`setPersistenceEnabled(true)` is ignored and `isPersistenceEnabled()` reads `__DEV__ && enabled`). Autosave (`capture/draftAutosave.ts`): immediate on a step change, a photo added, removed or replaced, the app going to the background and the session ending; otherwise after a 600 ms quiet moment, coalesced into one save of the latest state; blank sessions are not saved; reset saves and KEEPS the draft, only the explicit Discard removes it. Status (`saved` only after a committed save; `unavailable`, `storageFull`, `failed` keep the change pending and are retried) is exposed for the screens (step 9). The row change commits first, then `releaseRemovedFiles` frees the files through the choke point. Resume (`capture/resumeDraft.ts`) loads, validates (`draftSessionCodec.restoreDraft`), marks missing files `missing` (kept in the session, listed in the result, and kept across later saves), puts the photo facts back, then dispatches the new `restore` reducer action; it is never automatic and never replaces a running session. What is saved: `session_json` (step, times, assignment id, location evidence, last finished location outcome, details, ordered photo ids) plus, per photo row, the file name, facts, finished check (`quality_json`, with the mirrored and flash facts) and review (`manual_check_json`); transient states are reset on restore. **Limit:** the store marks a draft unreadable only for a newer version or JSON that does not parse (`json_valid`); a draft that parses but fails the stricter session checks is listed as readable and reported `unreadable` when resumed (it is kept either way). Step 9 should show that answer. **Call sites of the photo count:** all seven now read `photoRequirementFor()` (`CameraRoute`, `CapturedPhotosRoute`, `cameraCaptureSink`, `CaptureStepScreens`, `detailsReviewText`, `assignmentRules`, `photoPolicy`); a test forbids any other reader of the constants. Task photos and the Task flow are untouched and stay in memory.

**Step 7 done (workspace photo folder, D2-1).** `services/camera/photoFolder.ts` holds the folder in force: `photos/<workspace_id>/` while a workspace is open (set by `installPersistence` after unlock, 32 hex characters only), otherwise the legacy `photos/staging/` (release builds, no workspace). `stagePhoto`, the delete helpers and `resumeDraft` all read it; a file in another folder (the legacy one, another workspace) is never a deletable staged photo of the current folder (R1 still applies). The draft codec accepts a file name from either folder shape. Rows keep the file NAME only. The start-up dry run lists the legacy folder (entries marked `legacy`, reported as `folder=legacy-staging`) and the workspace folder, treats a file a photo row references as active, and is SKIPPED when persistence is on and the database cannot answer (it could not tell a draft file from an orphan); in a debug build it starts after the draft stores are known. Nothing is moved or deleted. Known gap: a draft saved before step 7 would point at files in `photos/staging`; resume looks only in the workspace folder, so such a draft comes back with its photos marked missing (kept). No such draft is expected: persistence was debug-only and its test drafts were discarded.

**Step 8 done (sign-in, sign-out, lock; D2-2, D2-3).** The debug installer no longer opens the workspace at start-up: the app starts signed out and no key sits in memory behind the sign-in screen. It registers (a) a workspace session (`services/workspaceRuntime/workspaceSession.ts`: `unlock`, `lock`) and (b) a sign-in gate (`features/auth/signInGate.ts`, a generic port so the auth feature still contains no storage code). A successful sign-in runs the gate: it opens (or, the first time, creates) the synthetic debug workspace, points the photo folder and the draft stores at it and starts the orphan dry run once per process. `WorkspaceManager` refuses a workspace other than the first one this process unlocked with `RESTART_REQUIRED` (nothing changed, the first stays usable); the gate turns that into `restartRequired`, the worker is NOT signed in and Login says (en, si, ta) to close and reopen the app. Any other failure never blocks the sign-in; drafts are simply unavailable. **Sign-out order** (`features/sync/localWork.ts`, `afterSignOut`): (1) the in-memory Task, revision and queued photos are deleted through the choke point and the sequence WAITS for those deletions (`SessionCleanupWatcher.settled()`), because every delete asks the database, and a locked database would leave the files behind as orphans (rule R2; a test shows the control case); (2) pending draft saves finish; (3) `lockWorkspaceSession`: the stores become unavailable first, the photo folder returns to the legacy one, then the database is locked (never closed). The lock deletes no file and no row (R4). **Sign-out dialog:** with an observation in progress and real stores registered, "Save as draft & sign out" saves (`saveActiveDraftNow`: true only for a COMMITTED save or nothing to save), then signs out and RESETS the session (a reset keeps the draft); if the save does not commit the worker stays signed in with a message and nothing is removed. Without the database (release build, locked) the old "Discard Observation & Sign Out" wording stays, so no screen says saved when nothing was saved. Not exercisable through the demo sign-in: it accepts any worker and the debug workspace is ONE synthetic workspace, so a second worker is not a second workspace; the `RESTART_REQUIRED` gate is proven at the manager level (unit tests and the step 10 device hook). Task entries and the queue are still memory-only and are still thrown away at sign-out (DB-3, DB-5).

**Step 9 done (Drafts with real data).** `features/drafts/persistentDraftRepository.ts` is the read model the Drafts screens already read (`DraftRepository`), answered from the saved drafts; the debug installer registers it at unlock and clears it at lock, so a release build keeps `unavailable`. A store that cannot answer stays `unavailable` (never "no drafts"); a draft that cannot be used is listed as unreadable and kept (D2-10) with no Resume. `DraftDisplay.saved` marks a draft saved on this phone: ONLY such a draft gets **Resume** (`resumeDraft`, never automatic, opens the Capture tab, refused with a message while another observation is open) and **Discard** (`discardSavedDraft`: a confirmation first, the draft row and its photo rows in one transaction, and only after that commit the files through the choke point; if that draft is the observation in progress, that session is discarded too). Minimal layout from the design kit, no Figma: **needs a design pass** (D2-11). The list reloads when the screen regains focus. The notice on every capture step (`SaveStatusNotice.tsx`) now follows the autosave: "Saved on this phone" ONLY after a committed save, "Saving…", or "Not saved" with the reason (phone full, saving failed); with persistence off the old "Not saved yet" words are unchanged. `useDraftSaveStatus` follows an autosave that is created later. Strings live under `drafts.*` and `localData.*` in en, si and ta (`docs/i18n/NATIVE_REVIEW_DB2_STEP8_STRINGS.md`, `..._STEP9_STRINGS.md`).

**Step 10 done (debug device hooks).** `src/dev/db/draftDevActions.ts`, shown in the database panel and callable from the harness: counts (drafts, photo rows, rows marked missing, `user_version`), create a synthetic draft, 100 real autosaves, integrity and cipher checks, storage full injected in JavaScript (draft saves answer `storageFull`; nothing is written), the autosave status, and the photo-file consistency (rows without a file, workspace files without a row, legacy staging files; READ ONLY). Debug builds only.

**Follow-up after step 10 (security review).** (1) The workspace id is checked with `WORKSPACE_ID_PATTERN` (`photoFolder.isWorkspaceFolderId`) before it becomes part of a path; the draft codec, the stager, the delete helpers, the lister and the resume all go through the same folder. (2) **Who removes the old files in `photos/staging`:** nobody, for now. They are only REPORTED by the start-up dry run (`folder=legacy-staging`). Proposal: a later explicit clean-up step, started by the worker or a support action, that lists the files, checks each one against the database (`deleteIfUnreferenced`, so a file a draft references is never removed) and asks for confirmation; never automatic, never at start-up. (3) **One name check, one limit.** `services/camera/photoNames.ts` is the only definition of a photo id and file name (`<1-64 of A-Za-z0-9_->.jpg`) and of a valid stored capture time; staging, the draft validators and the restore all use it, and a stored name becomes a path only through `photoPathIn`. The restore re-validates every row (id, name, time, sizes) and answers DAMAGED for a bad one: the draft is KEPT, listed as unreadable, never used as a path, and never crashes the restore (`SqlDraftStores.load` does the same, so the Drafts screens show it as unreadable). Hostile-row tests: `hostileDraftRows.test.ts`. (4) The start-up report counts a file a photo row references as active (step 7) and now also the photos of the open Task and revision sessions, which have a file and no row; it only reports. (5) Sign-out order is: confirm the commit of the observation (`saveActiveDraftNow`), sign out, empty the memory-only work and delete its unreferenced files through the choke point, finish the pending saves, then lock; `signOutLifecycle.test.ts` covers a sign-out during an in-flight save (the lock waits, the draft is whole). (6) Resume and Discard check that the database is available at the tap and answer with the real result; Discard writes the row first and touches the observation in progress only after the row is gone.

**Batch 8 (Review Requests) and the draft store.** A revision in progress is NOT a draft row: `src/features/corrections/reviseDraft.ts` and `revisionPhotos.ts` are in-memory instances (a third capture-reducer instance for the new photos, like the Task photos). The draft autosave subscribes to the observation capture session only; `revisionIsolation.test.ts` proves that nothing the Task photos or a revision do reaches the draft store or the save status. After an app restart the files of an unsent revision are unreferenced, so the start-up orphan scan lists them as candidates; it is a dry run and deletes nothing (`revisionOrphanScan.test.ts`). DB-3 gives the revision a table (`correction_request`, observation-owned photos with a revision link table, nullable `ALTER ... ADD COLUMN` on `capture_draft`; see the migration rule above).

The photo count plugs in at `photoRequirementFor()` (`photoPolicy.ts`); no row or saved session stores a minimum or maximum, so a supervisor-set count needs no migration.

**Migration rule (additive columns).** Never `ALTER TABLE ... ADD COLUMN ... NOT NULL` without a `DEFAULT`. The validator accepts it, but SQLite fails it on any table that already has rows, so the migration would be reported `failed` on a real device (the old version stays intact; tested in `draftsMigration`). New columns are nullable, or carry a constant default.

---

## 4. Phased plan

Sizes are judgement: S up to 2 days, M 3–5, L more than 5. Each phase starts only after approval and ends with all tests, typecheck, lint and the privacy scan clean.

| Phase | Scope | Tests | Exit criteria | Size |
|---|---|---|---|---|
| **DB-0** spike | section 1.10; upstream report if approved | device arms S0–S8 | all pass, written report; A2′ decision recorded | S–M |
| **DB-1** foundation (in progress 2026-12-02; async registry port approved) | containment in `OpSqliteDriver`; persistent registry (A4′); provisional debug-only gate and references; migration runner; data-extraction rules; dev integration entry (needs F-3 lifted) | unit: containment and hygiene, registry validation; migration suite; device: create, restart, reboot, upgrade, wrong key, Keystore level | workspace survives restart and reboot on the Redmi; A2′ accepted; release build has no fake | M |
| **DB-2** drafts and photos | `capture_draft`, `observation_photo`; restore action; `DraftStore`, `PhotoStore`; draft-aware cleanup; help text | unit with fakes and sql.js: resume from every step, corrupt and newer drafts, delete order; device: kill at each step, camera interrupted, disk full, EXIF check | AT-05 draft half: create offline, kill, resume with photos and location; no file lost | L |
| **DB-3** outbox | `observation`, revisions, `outbox`, status view; submit; duplicate rule; real Sync Center and counters | every state transition; submit atomicity with injected failure; key stability; duplicate cases | queued records and Upload Status correct after kill; nothing can say Uploaded | M |
| **DB-4** sync worker | worker against a **fake** transport; backoff; triggers; Retry | fake backend: each error class, duplicate delivery, crash between accept and commit; device: airplane-mode toggling, kill mid-upload, 500 synthetic records | zero duplicates and zero losses against an idempotent fake | M |
| **DB-5** history and caches | history, assignment cache, completion reports, profile and config caches, Home from DB | merge by client id, stale-cache labels, report rules; migration from DB-4 | offline History, Tasks and Home show cached data with its age | M–L |
| DB-6 (blocked) | real transport and server adapters | contract tests | Capture, Identity, Tasks and Review contracts approved | — |

DB-3 to DB-5 build no release behaviour that claims an upload until DB-6.

---

## 5. Decisions needed

**Recorded 2026-12-02 (owner):** approved as recommended: D-1 (containment b2), D-2 (done), D-5, D-6, D-7, D-14, D-18 (sections 3.1 to 3.8 provisional, local-only tables), D-19 (F-3 lifted for one debug-only integration entry). **D-3 not decided** (no upstream issue is filed or drafted). **D-4 not needed** (DB-0 was a conditional pass). The rows below keep the original wording.

| # | Decision | Recommendation and why |
|---|---|---|
| D-1 | Approve containment (b2) and spike DB-0 | **Approve.** Smallest change, no dependency or native edit, consistent with F-1; unproven until the spike |
| D-2 | Lift F-5 for this spike on the Redmi 13C | **Yes, this scratch app only.** The crash reproduced there 3/3; the emulator is not enough |
| D-3 | Submit the WorkerThread report and patch upstream (F-1 left submission deferred); statement defect only after the stock reproduction (F-2) | **Submit the first now.** Upstream still has the bug and no matching issue was found |
| D-4 | If the spike fails | **Allow the verified patch (b3)**, reversing F-1. It has far more evidence than any library switch; own module (d) only if the patch fails too |
| D-5 | Database scope | **Keep one per (account, company)** (already approved and built) |
| D-6 | Persistence before Identity exists | **Debug builds, synthetic references only.** Data saved under invented owners cannot be moved safely; release cannot sign in anyway |
| D-7 | Drop `company_id` columns from the draft model | **Drop.** One tenant per file plus the identity check; columns add composite keys and no real second barrier |
| D-8 | Photo retention after upload | **Keep (option A)** until storage figures from the pilot justify B |
| D-9 | Encrypt photo files too? | **Sandbox and Android encryption for the pilot**, with security-owner sign-off; app-level file encryption needs more code or a library |
| D-10 | Photo limits | **Counts as in the contract (4.11, 5.13); 15 MB per file**, then tune from real files |
| D-11 | Thumbnails | **None yet**; add if lists are slow on the Redmi |
| D-12 | Sign-out with unsent data | **Keep and lock; never wipe.** Requirements: preserve unsynchronised records |
| D-13 | Background upload when the app is closed | **Not at first.** Needs native scheduling or a dependency |
| D-14 | Android data-extraction rules | **Add in DB-1.** Keeps encrypted files and photos out of device transfer |
| D-15 | Notifications table | **Defer**: no contract and no Figma reference |
| D-16 | Duplicate constants (issue, division, 24 h, 25 m) | **Accept as provisional**, owner is Member 02 with the Review owner |
| D-17 | Completion-report rules | **From the assignment, snapshotted** (contract section 4); replaces the earlier per-category proposal |
| D-18 | F-6: schema work waits for A-1…A-7, C-1, C-3 | **Record provisional answers by approving sections 3.1–3.8** for local-only tables; keep wire formats open. The team, not this document, must lift the condition |
| D-19 | A2′ acceptance and F-3 | **Lift F-3 in DB-1** (one debug-only entry): acceptance needs evidence from the real app |

---

## 6. Risks

1. Containment is untested and relies on library internals; any upgrade must rerun the spike's core arms.
2. The statement use-after-free stays in the library; a future caller of `prepareStatement` (or an ORM that uses it) would expose it.
3. No release build of this storage stack has ever been tested.
4. All key-store items share one file; if it is corrupted, every workspace is unreadable and unsent data cannot be recovered. Show the unsent count and upload early.
5. Uninstalling the app or clearing its data destroys unsent work.
6. Without server idempotency, retries can create duplicates.
7. Backend, Identity, Tasks and Review contracts are missing; payload tables may need further additive migrations.
8. Photo files have weaker protection than the database (D-9).
9. Low storage on entry-level phones; photos dominate.
10. Device clock changes affect backoff, duplicate windows and timestamps.
11. Evidence is from one developer machine, one phone model and one emulator image.
12. The requirements copy in the workspace is report v1.0; code comments cite a v1.9 PDF that was not found here. Fields said to be "already decided" were taken from the Phase 0 request.

## 7. Sources

Stage reports under `_TeaLeaf-RN088-Compatibility\` (`m2-0\a2\crash-investigation\`, `m2-0\design\`, `stage3-runtime\`); this repository's `src/`, `docs/`, `docs/test-reports/BATCH_3_BACKEND_READINESS.md`; installed `node_modules`; npm registry and public GitHub on 2026-11-26. No app, test, build or device command was run for this document.
