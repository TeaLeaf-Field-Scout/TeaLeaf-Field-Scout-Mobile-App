# Batch 3 — Backend Readiness (Stage 3)

Status: **proposed requirements only.** Nothing here describes an existing backend, and nothing was implemented or faked. Every item is a decision the backend and product teams must finalise. Derived from reading the current source (ports and types under `src/features/**`, `src/services/**`).

## 0. Where the app is today (facts from source)

| Area | Current state |
|---|---|
| Auth | `authStore`: in-memory `signedIn`, demo sign-in, Worker ID kept only with "Remember me", only in memory. Change-password port answers "unavailable". |
| Tasks | `TasksSource` port (`createOwnedTasksSource`): Task and Assignment are separate types; ownership enforced at the source; `statusLabel` is an opaque string. Only a DEV sample source exists. |
| Observations | In-memory single capture session. Photos staged on disk (`files/photos/staging`), referenced by nothing durable. Repositories (`history`, `drafts`, `syncQueue`) are read-only ports defaulting to `unavailable`. No write path. |
| Persistence | None. Encrypted DB (op-sqlite) is blocked by an intermittent native SIGABRT (not accepted). |
| Sync | `SyncCenterScreen` renders a queue over a read-only port; no uploader. |
| Connectivity | `ConnectivityPort` defaults to `unknown`; only a DEV demo source exists. |

## 1. Authentication

**Needed API**
- `POST /auth/login {workerId, password, deviceId}` → `{accessToken, refreshToken, expiresAt, worker{id, displayName, role, estateId, divisionIds[]}}`
- `POST /auth/refresh`, `POST /auth/logout` (revokes refresh token), `POST /auth/change-password`, forgot/verify/reset (screens exist, port unavailable).

**Required entities/fields:** Worker (id, displayName, role, estate, divisions, status), Session (id, deviceId, issuedAt, expiresAt, lastVerifiedAt).

**State transitions:** signedOut → signedIn → (expired → refreshing → signedIn | signedOut) → signedOut.

**Errors:** invalid credentials, locked account, expired session, network unreachable, server error, password policy rejection.

**Offline policy (must be decided):** whether an offline unlock exists (profile shows "Offline unlock: Not available"), how long a cached identity is valid, and what an expired token does to unsent data (it must never delete it).

**Sign-out contract:** sign-out with unsent/unsynced local data must keep that data for the same worker only; a different worker signing in on the device must not see it. Today (Batch 3) sign-out during an in-memory observation requires explicit discard because nothing is persisted.

**Decisions for the team:** token storage (Keychain package exists), refresh strategy, session lifetime, multi-device policy, lockout rules, whether Worker ID may be remembered.

## 2. Task assignments

**Entities**
- `Task` (shared): id, title, reference, type, instructions, dueDate, division/section, priority, createdBy, version.
- `Assignment` (per worker): id, taskId, workerId, status, assignedAt, dueOverride?, reassignedFrom?, version.
- `AssignmentProgress` (per worker): assignmentId, state, startedAt, completedAt, linked observation ids.

**API:** `GET /me/assignments?since=&cursor=` (Task + own Assignment only), `GET /me/assignments/{id}`.

**Rules:** one Task → many Assignments. Progress and completion are per Assignment; one worker's completion never satisfies another's. A worker only ever receives their own Assignment (the server must enforce this; the app's source-level guard is a second line, not the first). After submission the Assignment is read-only unless a Supervisor reassigns (new Assignment version or id: to be decided).

**States (to be defined by the team; the app treats status as opaque text today):** e.g. assigned, in progress, submitted, reviewed, reassigned, cancelled.

**Errors/offline:** cached list with last-refreshed time (UI exists); assignment withdrawn or reassigned while the worker holds local work; version conflicts.

**Checklist:** removed from worker-facing requirements (Decision C). If it returns, it needs its own entity (items, answers per Assignment).

## 3. Task-linked observation workflow (NOT implemented — Decision D)

Needed before any "Start observation" on Task Details:
1. **Contract:** does an Observation carry `assignmentId` (and `taskId`)? Can one Assignment have several Observations? Is a linked observation's capture mode different (Normal vs Specialized; the app currently has only independent Specialized capture)?
2. **Validation:** server checks the Assignment belongs to the worker, is open, and the division/scope matches.
3. **State transition:** which event moves the Assignment (first observation saved? submit? supervisor approval?).
4. **Offline:** an assignment id captured offline must survive reassignment; define conflict handling when the Assignment is withdrawn before upload.
5. **UI:** entry point on Task Details and the carry-through of task context into the capture session (a new field in `CaptureSession`; none exists, and no fabricated ids may be passed).

## 4. Observation persistence

**Entity `Observation`:** id (client-generated idempotency key), workerId, assignmentId?, status (draft, ready, queued, uploaded, failed), capturedAt, location (lat, lon, accuracy, source, capturedAt, mapPinConfirmed), divisionId, sectionId?, disease/symptom fields (current wizard step 4 fields), notes, language, photos[], validation result, appVersion, schemaVersion.

**Entity `Photo`:** id, observationId, localUri, width, height, bytes, sha256, quality metrics, capturedAt, uploadState, serverId.

**Storage requirements:** encrypted at rest (rules A2: six key/database rules); the SIGABRT in op-sqlite must be resolved first; per-worker partitioning; crash-safe save at each wizard step; recovery of an interrupted session; orphaned staged photos (31 currently) reconciled with records through the existing dry-run scan; no silent deletion.

**Draft semantics:** save/resume/delete rules, one active draft or many, retention period, what Sign-out does to drafts of another worker.

**Errors:** disk full, DB corruption, migration failure, photo missing.

## 5. History

**API:** `GET /me/observations?q=&status=&from=&to=&cursor=&limit=` → page of summaries; `GET /me/observations/{id}`.

**Needs:** worker-scoped results, search fields (disease, division, date), filters (status, date range), pagination (cursor), details (read-only, photos via signed URLs), offline cache with last-refreshed time, merge of local unsent records with server records (dedupe by client id).

**Errors:** unavailable (today), empty, partial, stale cache.

## 6. Synchronization

**API:** `POST /observations` with `Idempotency-Key = client observation id`; photo upload (multipart or presigned URL, resumable) then commit; `GET /observations/{id}/status`.

**Needs:** durable queue table (state, attempts, nextAttemptAt, lastError), retry with exponential backoff and jitter, max attempts then "failed" with a worker action (retry/contact), conflict handling (server version newer, assignment withdrawn, duplicate detected), server acknowledgement stored before local data is marked uploaded, duplicate prevention (idempotency key plus photo hashes), partial upload resume, bandwidth/battery policy (Wi-Fi only option?), token-expiry handling mid-upload.

**Sync Center UI:** exists over the read-only port; needs the writable queue and real counts (Home/Profile counts are sample today).

## 7. Connectivity

Needs a real `ConnectivityPort` implementation (NetInfo or equivalent; **new dependency, requires approval**), distinguishing "no network" from "server unreachable". Offline banners already exist in Home but cannot show on a device today.

## 8. Cross-cutting

- API versioning and a minimum-app-version check.
- Time: server time vs device time for capturedAt (skew handling).
- Localization of server-supplied status text (opaque strings must arrive in the worker's language or as codes).
- Privacy: GPS and photo retention, logging rules (no tokens/Worker IDs in logs).
- Division/scope: a source for the division list and the worker's assigned scope (the ScopeSelect screen says "not available" until then; whether a worker may change division at all is a product decision, as Home's scope card is read-only by design).

## 9. Decisions the backend/product team must finalise

1. Task status vocabulary and assignment state machine.
2. Task-to-observation link (cardinality, capture mode, completion trigger).
3. Reassignment and post-submission edit rules.
4. Offline authentication policy and session lifetime.
5. Draft retention, per-worker partitioning, sign-out behaviour with persisted data.
6. Division selection: allowed or read-only.
7. Sync conflict policy and duplicate detection rules.
8. Checklist: permanently removed or only deferred.
9. Notification and Review Requests (Figma reference missing).

## 10. Integration order (suggested)

Identity → Persistence (after op-sqlite fix) → Tasks read → History read → Sync write → Task-linked observation.
