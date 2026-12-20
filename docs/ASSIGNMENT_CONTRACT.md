# Assignment contract: Field Worker app and supervisor web app

**Version 0.9 (draft), 2026-12-20.** Not yet agreed by the web side. Nothing in it is implemented by this document.

Marks used on every item:

| Mark | Meaning |
|---|---|
| CONFIRMED | Seen in the source PDFs named in the Source column ([section 2](#2-sources)). It describes a demonstration web build, not an agreed API |
| ASSUMED | Our default, stated in the item. "Owner ruling" marks a default the project owner has decided; the PDFs do not show it |
| ASSUMED, owner-accepted | An ASSUMED default the project owner has accepted. The web side has not agreed it |
| STATED | Stated by the Review or Capture owners in a handoff. **The contract is not frozen and the project owner has not accepted it.** Built only against a fake port, and never with an invented endpoint |
| PARKED | Deliberately not decided or built in this version |
| PROPOSED | A rule written down in this version for joint review. Capture has only conditional P0 design approval. Not approved by Capture, Review, Identity or the project owner, and not implemented |

The PDFs show screens, not data formats. Field names, wire values and APIs are not defined by any CONFIRMED item.

## 1. Purpose and change rule

This is the shared description of what passes between the mobile Field Worker app and the supervisor web app: assignments, observations, review results and their statuses.

| # | Rule | Mark | Source or note |
|---|---|---|---|
| 1.1 | The supervisor web side owns definitions and decisions: assignments, catalogues, statuses, review and server IDs | ASSUMED | Owner ruling |
| 1.2 | The mobile app owns capture, drafts and upload | ASSUMED | Owner ruling |
| 1.3 | The app ignores fields it does not know | ASSUMED | Owner ruling |
| 1.4 | The app shows a status or value it does not know as the raw text received, and offers no action that depends on it | ASSUMED | Owner ruling for statuses |
| 1.5 | **Update this file before changing a field, a status or an ID rule.** Raise the version and add a line to the [change log](#12-change-log) | ASSUMED | Owner ruling |
| 1.6 | Versions are `0.x` while any web-side agreement is missing; `1.0` is the first version both sides accept | ASSUMED | |

## 1A. Pilot scope (P0 and P1)

Stated by the team lead in the team chat on 2026-12-12. Marked STATED: not accepted by the project owner, not agreed by the web side, nothing implemented.

| # | Item | Mark | Source or note |
|---|---|---|---|
| 1A.1 | **P0 (first pilot):** independent observations (no assignment) with exactly one photo each. The mobile pilot hides the assignment section | STATED | Team lead, 2026-12-12 |
| 1A.2 | Photo limits are configurable and enforced on both the mobile app and the backend. In P0 the minimum and the maximum are both 1 | STATED | Team lead, 2026-12-12; register C-26 |
| 1A.3 | **P1:** assignments (Task and Inspection) and multiple photos | STATED | Team lead, 2026-12-12 |
| 1A.4 | The rules in 4.7 to 4.11, 4.22, 5.10 and 5.13 (5 to 10 photos, assignment-driven minimum) describe P1 and are not used in P0 | STATED | Team lead, 2026-12-12 |

## 1B. Capture submission protocol (v0.9, proposed)

Added 2026-12-15 (v0.8), revised 2026-12-20 (v0.9). **Everything in this section is PROPOSED.** Capture has only conditional P0 design approval; nothing here is approved by Capture, Review, Identity or the project owner, and nothing is implemented in the app. v0.9 follows the Capture API contract, Revision 7.3 (P0 DTOs draft 6 and the state and concurrency design draft 4, including its 20 December rulings, which are themselves proposed and pending team confirmation). The state design holds the authoritative precedence list; the outcome of a request is decided by the first rule of that list that applies. Where an older row says otherwise, this section is the newer proposal and the older row carries a pointer to it.

### 1B.1 to 1B.5: identifiers, context, counters, routes, keys, states

| # | Rule | Mark |
|---|---|---|
| 1B.1 | **Identifiers.** `clientId` (the submission) and `clientImageId` (each photo) are UUID version 4, lowercase, created on the phone and immutable for the life of the draft. The Capture-owned ids `OBS`, `OBSR` and `IMG` are opaque strings (rule 10.13) and are never shown as business ids until finalize; until then the app shows "ID pending" (10.17) | PROPOSED |
| 1B.2 | **Capture context.** The phone stores and sends BOTH `estateId` and `divisionId` as the original requested capture context. They never change after the first create, in any generation. They are a request, not proof of authorization. P0 has no assignments: `assignmentId` is not sent | PROPOSED |
| 1B.3 | **Counters.** The phone persists three counters per draft, taken from every receipt: `generation` (starts at 1, increases only when an expired submission is restarted), `submissionVersion` (starts at 1, increases on every accepted metadata replacement) and `manifestVersion` (starts at 1, increases when the declared photo list changes) | PROPOSED |
| 1B.3a | **Initial create:** `PUT /api/v1/pending-submissions/{clientId}` with no `generation` and no `expectedSubmissionVersion`. Answers 201. Body: `estateId`, `divisionId`, `capturedAt` (with the device offset), `location` (`lat`, `lng`, `accuracyMeters`, `source` = `device` in P0), `catalogVersion`, `suspectedDiseaseId`, `symptomIds` (may be empty), `severity`, `images` (each `clientImageId`, `contentType`, `sizeBytes`, `sha256`; exactly one in P0); optional `details` and `notes` (up to 500 characters). A field the contract does not name is refused | PROPOSED |
| 1B.3b | **Replace:** the same `PUT`, with the full body plus `generation` and `expectedSubmissionVersion` from the last receipt. Answers 200. A `PUT` without `generation` never overwrites or restarts an existing submission | PROPOSED |
| 1B.3c | **Upload:** `PUT /api/v1/pending-submissions/{clientId}/images/{clientImageId}` with the raw bytes as the body; headers `X-Generation` and `X-Manifest-Version` from the last receipt; `Content-Type` equal to the declared type; `Content-Length` equal to the declared size. Answers 200 with `clientImageId`, `status` `validated`, `sizeBytes`, `sha256`, `generation`, `manifestVersion` | PROPOSED |
| 1B.3d | **Finalize:** `POST /api/v1/pending-submissions/{clientId}/finalize` with the body `{generation, manifestVersion, submissionVersion}`. Answers 201 the first time and 200 with the same ids on a repeat: `observationId`, `revisionId`, `revisionNumber`, `state`, `submittedAt`, `images` as `{clientImageId, imageId}` | PROPOSED |
| 1B.3e | **Restart an expired submission:** `POST /api/v1/pending-submissions/{clientId}/restart` (flow in [1B.11](#1b11-restart-flow)). This replaces the v0.8 rule that restarted with a `PUT` without `generation` | PROPOSED |
| 1B.3f | **Receipt:** `GET /api/v1/pending-submissions/{clientId}` ([1B.8](#1b7-to-1b8-offline-denial-and-receipts), [1B.13](#1b13-receipt-reconciliation)) | PROPOSED |
| 1B.3g | **History:** `GET /api/v1/observations` with `cursor` and `limit` (default 20, maximum 50, both proposed); newest `submittedAt` first; answers `items` and `nextCursor` (null on the last page) | PROPOSED |
| 1B.3h | **Detail:** `GET /api/v1/observations/{observationId}`. Photo links are short-lived signed links (15 minutes proposed): the phone does not persist or log them | PROPOSED |
| 1B.3i | These are the **seven P0 routes** the phone uses (3a and 3b share one). The correction resubmission route is P1 and out of scope | PROPOSED |
| 1B.4 | **Idempotency-Key.** 16 to 128 characters from `A-Z a-z 0-9 . _ -`; the phone uses a UUID version 4. Every write (create, replace, restart, upload, finalize) has its own key, generated and PERSISTED with the pending operation before the request is sent. One key per operation, not per try: every retry of the same request REUSES it unchanged. A new key is made ONLY when the request itself changes (a different body, photo declaration, `X-Generation` or `X-Manifest-Version`, or a new restart of a later expired generation). Never reuse a key for a different request. Signing in again does not change the request. Keep the keys until a finalized or expired receipt is confirmed | PROPOSED |
| 1B.4a | **Version headers.** `X-Generation` and `X-Manifest-Version` are plain decimal integers: digits only, no sign, no leading zeros | PROPOSED |
| 1B.4b | **Retention.** Capture keeps a key for 14 days. A pending operation older than that is reconciled from the receipt (1B.13) before anything is sent again | PROPOSED |
| 1B.5 | **Local states**, separate from the Review statuses (9.3): `draft`, `queued`, `uploading`, `uploaded`, `failed`. `failed` carries a sub-reason: `needs_user_action` (the worker or an authorization must change; no automatic retry) or `needs_restart` (the submission expired). A draft becomes `uploaded` ONLY after finalize answers 201 or 200, or a receipt says `finalized`. The original estate and division pair and the client ids are persisted securely. An account switch isolates drafts per account. Passwords and MFA secrets are never stored | PROPOSED |

### 1B.6 Error handling

An error body is `{code, correlationId, details}`. `details` is optional and may carry only: `clientId`, `restartAllowed`, `retryAfterSeconds`, `currentGeneration`, `currentSubmissionVersion`, `state`, `estateId`, `divisionId`, `clientImageId`. The phone relies on `code` (with the HTTP status), never on a message string, and never treats a missing detail as information. Wait times come only from the `Retry-After` response header; `retryAfterSeconds`, if present, is informational and ignored. Every response carries `X-Correlation-Id`. Codes are the proposed Capture and Identity names.

"Same key" below always means the same key with the unchanged request.

| # | Status and code | Phone does | What the phone does, in detail | Mark |
|---|---|---|---|---|
| 1B.6.1 | 400 `request_malformed` | Fix input | Block with a message; no automatic retry | PROPOSED |
| 1B.6.2 | 401 `auth.token_missing`, `auth.token_malformed`, `auth.token_invalid` | Block, then retry same key | Refresh or sign in again through Identity, then retry with the same key ([1B.15](#1b15-authentication-and-authorization-recovery)) | PROPOSED |
| 1B.6.3 | 401 `auth.token_expired` | Retry same key | Renew the token through Identity, retry once with the same key. If renewal fails, treat as `auth.session_invalid` | PROPOSED |
| 1B.6.4 | 401 `auth.session_invalid` | Block | Require a full sign-in; no automatic retry before it; keep drafts per account | PROPOSED |
| 1B.6.5 | 403 `auth.forbidden`, `auth.forbidden_role`, `auth.forbidden_scope` | Block | `failed` with `needs_user_action`; no retry; show a not-allowed state. Keep everything (1B.16) | PROPOSED |
| 1B.6.6 | 403 `auth.device_revoked` | Block | Stop sync for this device, keep local data, show a blocked state. Signing in again does not help | PROPOSED |
| 1B.6.7 | 404 `not_found` | Block | Treat as inaccessible. It is never proof that the record does not exist, and the phone does not recreate it by itself | PROPOSED |
| 1B.6.8 | 409 `manifest_changed` | Re-read receipt | Read the receipt, adopt the versions and re-declare if needed. A changed request takes a new key | PROPOSED |
| 1B.6.9 | 409 `submission_generation_stale` | Re-read receipt | Do NOT restart from the error alone. Read the receipt and act on its state (1B.13). If `restartAllowed` is true, follow 1B.11 | PROPOSED |
| 1B.6.10 | 409 `submission_version_conflict` | Re-read receipt | Read the receipt and re-apply the local metadata with the current `submissionVersion`, with a new key | PROPOSED |
| 1B.6.11 | 409 `submission_already_finalized` | Re-read receipt | Read the receipt and mark `uploaded`. Never recreate | PROPOSED |
| 1B.6.12 | 409 `request_in_progress` | Wait, retry same key | Retry after a short delay | PROPOSED |
| 1B.6.13 | 410 `submission_expired` | Re-read receipt, restart | Read the receipt; if it is `expired`, `failed` with `needs_restart` and follow 1B.11 | PROPOSED |
| 1B.6.14 | 413 `payload_too_large`, 415 `unsupported_media_type` | Fix input | Block with a message; the worker retakes or the app prepares an allowed photo, which is a changed request | PROPOSED |
| 1B.6.15 | 422 `validation_failed`, `photo_count_out_of_range` | Fix input | Block with a message; no automatic retry; the corrected request takes a new key | PROPOSED |
| 1B.6.16 | 422 `capture_context_immutable` | Block | The pair cannot change. No automatic retry; never rewrite the stored pair | PROPOSED |
| 1B.6.17 | 422 `idempotency_key_reused` | Block | A phone defect: stop, keep the data, record the `correlationId`. No automatic retry and no automatic new key | PROPOSED |
| 1B.6.18 | 422 `image_hash_mismatch` | Retry same key | Upload the declared photo again with the same key. If the local file no longer matches its declaration, the worker retakes it | PROPOSED |
| 1B.6.19 | 422 `submission_incomplete` | Re-read receipt | Upload the photos still missing, then send finalize again (same key if its body is unchanged) | PROPOSED |
| 1B.6.20 | 422 `submission_quarantined` | Fix input | Follow 1B.14. Never send the same bytes again | PROPOSED |
| 1B.6.21 | 429 `rate_limited` | Wait, retry same key | Honour `Retry-After` with bounded backoff. The code waits for an approved rate-limit package | PROPOSED |
| 1B.6.22 | 503 `auth.unavailable` | Wait, retry same key | Bounded exponential backoff with jitter, honouring `Retry-After`. It means "try later", never "denied" | PROPOSED |
| 1B.6.23 | Network error, lost answer, another 5xx | Wait, retry same key | As 1B.6.22. After the bound, `failed` with `needs_user_action` (this also ends 1B.6.21 and 1B.6.22) | PROPOSED |
| 1B.6.24 | A code the app does not know | Block | Keep the data, no automatic retry unless the status is 429 or 5xx | PROPOSED |

### 1B.7 to 1B.8: offline denial and receipts

| # | Rule | Mark |
|---|---|---|
| 1B.7 | **Offline transfer denial.** The original estate and division pair is kept and never rewritten. If current authorization no longer allows it at sync time (403), the draft stays unfinalized in `failed` with `needs_user_action`, nothing is finalized, and no transfer exception exists. A 503 means "try later", never "denied" | PROPOSED |
| 1B.8 | **Receipts.** `GET /api/v1/pending-submissions/{clientId}` answers 200 in every state to a currently authorized owner: `clientId`, `state`, `generation`, `submissionVersion`, `manifestVersion`, `estateId`, `divisionId`, `images` (`clientImageId`, `status` of `declared`, `validated`, `rejected` or `deleted`, `imageId`), `expiresAt`, `restartAllowed` (true only when `expired`), `observationId`, `revisionId` (both null until `finalized`). After Capture deletes an expired submission's tombstone the receipt is still answered, with `images` empty | PROPOSED |

### 1B.9 Mobile concurrence (Member 2, 2026-12-15)

The Mobile developer concurs, **as a PROPOSAL for joint review**, with: generation and version handling, expiry and restart, offline denial, quarantine and retry behaviour, finalize receipts and confirmed upload status, as written in v0.8 of this section 1B and in Capture proposal revision 7, P0 DTOs draft 3 and the state and concurrency design draft 1.

That concurrence was given on v0.8. The v0.9 changes have not been jointly reviewed; the one new Mobile position recorded is in 1B.10.

This is **not operational approval.** Capture has only conditional P0 design approval, and the contract stays a draft until it has been jointly reviewed by the Mobile, Capture, Review and Identity sides and the project owner.

### 1B.10 Open items

- **Fresh `PUT` on an expired submission** (**Mobile position, pending team lead confirmation**). A `PUT` without `generation`, with a new key, answers 409 `submission_generation_stale` with `restartAllowed` true and never creates a generation. Mobile accepts this code and treats `restartAllowed` true as the trigger for the restart flow (1B.11).
- The exact error names for `auth.session_invalid` and `auth.device_revoked`, and the final Identity evaluate contract, wait for the Identity owner.
- Whether Identity needs an estate and division pair to check an upload, finalize or read of an unknown `clientId` (Capture answers 404 `not_found` after an ALLOW) is open for the team lead.
- Tombstone retention (30 days) and the 7-day expiry are provisional, and the activity that extends the expiry is not settled.
- The maximum photo size, the accepted formats and the EXIF handling wait for security approval.
- The `catalogVersion` format, the `severity` values and the `details` keys wait for Cases (see C-32).

### 1B.11 Restart flow

| # | Rule | Mark |
|---|---|---|
| 1B.11.1 | **Trigger:** 410 `submission_expired` (upload, finalize, replace, or the repeat of an old create), or 409 `submission_generation_stale` with `restartAllowed` true. The phone first reads the receipt | PROPOSED |
| 1B.11.2 | Only if the receipt state is `expired`, after current authorization succeeds: `POST /api/v1/pending-submissions/{clientId}/restart` with a FRESH key, persisted before sending, the full metadata and manifest, and `expectedExpiredGeneration` equal to the `generation` just read. No `generation` and no `expectedSubmissionVersion` | PROPOSED |
| 1B.11.3 | **What the phone keeps** until finalization is confirmed, because Capture restores nothing: `clientId`, the estate and division pair, `capturedAt`, location, `catalogVersion`, disease, symptoms, severity, `details`, `notes`, the manifest (`clientImageId`, type, size, SHA-256) and the photo files themselves | PROPOSED |
| 1B.11.4 | The estate and division pair is the original one. A restart never changes it (422 `capture_context_immutable`) | PROPOSED |
| 1B.11.5 | A successful restart answers 201 with the receipt: `generation` one higher, both versions 1, every photo `declared`. The phone adopts it and uploads every photo again with the new `X-Generation` and new keys | PROPOSED |
| 1B.11.6 | A finalized submission is never restarted | PROPOSED |

### 1B.12 Lost response and idempotent restart recovery

| # | Situation | Phone action | Mark |
|---|---|---|---|
| 1B.12.1 | The answer to a restart is lost | Send the SAME key and the SAME body again. Capture replays the stored 201 while that generation and its versions are current, and never increments the generation a second time | PROPOSED |
| 1B.12.2 | 409 `request_in_progress` | Wait and send the same key again | PROPOSED |
| 1B.12.3 | 409 `submission_generation_stale` on a restart | The restart does not apply, typically because another one already won. Read the receipt and continue with the current generation | PROPOSED |
| 1B.12.4 | A repeated key answers 409 or 410 | The stored answer is obsolete. Read the receipt | PROPOSED |
| 1B.12.5 | Always | Never send two restarts with different keys for the same expired generation. A restart is pending, with its key, until a receipt shows it succeeded or no longer applies | PROPOSED |

The same "same key, same body" rule recovers a lost answer to a create, replace, upload or finalize.

### 1B.13 Receipt reconciliation

The phone reconciles from the receipt after any lost answer, any 409, any 410 and after the app restarts with unfinished work. A stored or replayed answer is never trusted over the latest receipt. It adopts the receipt's counters, then:

| # | Receipt state | Phone action | Mark |
|---|---|---|---|
| 1B.13.1 | `evidence_pending` | Compare with the local draft. Upload the photos still `declared` with the current counters; replace only if the local metadata is newer; finalize when all are `validated` | PROPOSED |
| 1B.13.2 | `quarantined` | Stop uploading and finalizing; follow 1B.14 | PROPOSED |
| 1B.13.3 | `expired` | `failed` with `needs_restart`; if `restartAllowed`, follow 1B.11. An empty `images` list does not mean the local photos may be removed | PROPOSED |
| 1B.13.4 | `finalized` | Mark `uploaded`; store `observationId`, `revisionId` and each `imageId` | PROPOSED |
| 1B.13.5 | 404 `not_found` | See 1B.6.7. If a create is still unconfirmed, send that same create again with the same key | PROPOSED |

### 1B.14 Quarantine

| # | Rule | Mark |
|---|---|---|
| 1B.14.1 | A photo that fails Capture's content check puts the submission in `quarantined`. Upload of that photo and finalize answer 422 `submission_quarantined`. A hash or size mismatch is not a quarantine, and an authorization denial never quarantines | PROPOSED |
| 1B.14.2 | **Recovery:** a replace whose manifest drops the quarantined photo and declares a different one (a new `clientImageId` and different bytes), then upload it with the new `manifestVersion` | PROPOSED |
| 1B.14.3 | A changed manifest that keeps that photo or declares the same SHA-256 is refused (the same bytes for as long as Capture keeps its record, 90 days proposed). A metadata-only replace with the manifest unchanged is accepted but the submission stays `quarantined` and its expiry is not extended | PROPOSED |
| 1B.14.4 | Without a replacement photo, the submission expires and can then be restarted, still with a different photo | PROPOSED |
| 1B.14.5 | The worker sees a message that the photo could not be accepted and an option to take it again. The original observation and its photos stay on the phone (1B.16) | PROPOSED |

### 1B.15 Authentication and authorization recovery

| # | Rule | Mark |
|---|---|---|
| 1B.15.1 | **Token problems** (401 `auth.token_*`): refresh or sign in again through Identity, then send the same request with the same key. Capture requires no device claim in the token | PROPOSED |
| 1B.15.2 | **Session ended** (401 `auth.session_invalid`): require sign-in; nothing syncs for that account before it | PROPOSED |
| 1B.15.3 | **Device revoked** (403 `auth.device_revoked`): stop sync for this device, keep local data, show a blocked state | PROPOSED |
| 1B.15.4 | **Not allowed** (403 `auth.forbidden`, `auth.forbidden_role`, `auth.forbidden_scope`): no retry; show a not-allowed state. A reason is shown only when the code gives one; the phone never invents one | PROPOSED |
| 1B.15.5 | **Cannot check now** (503 `auth.unavailable`): retry later with backoff, honouring `Retry-After`, same key | PROPOSED |

### 1B.16 Preserving the original

| # | Rule | Mark |
|---|---|---|
| 1B.16.1 | After ANY authorization denial or authentication failure the phone keeps the original observation, its capture context (estate, division, captured time, location, notes) and its photos unchanged and queued (held for sync, not sent while blocked) | PROPOSED |
| 1B.16.2 | Nothing is deleted, edited or marked `uploaded` because of a denial. A denial never quarantines | PROPOSED |

## 2. Sources

The PDFs are kept outside the repository. All show demonstration data, which is not copied here.

| Key | File | Shows |
|---|---|---|
| 12_1 | `12_1.pdf` | Create assignment, type Task |
| Scout1 | `TeaLeaf_Field_Scout1.pdf` | Observation Review queue |
| Scout2 | `TeaLeaf_Field_Scout2.pdf` | Create assignment, type Inspection, with the observation form |
| Scout3 | `TeaLeaf_Field_Scout3.pdf` | The queue a few minutes later |
| Scout4 | `TeaLeaf_Field_Scout4.pdf` | Observation detail, Flagged |
| Scout5 | `TeaLeaf_Field_Scout5.pdf` | Request Correction form |
| Scout6 | `TeaLeaf_Field_Scout6.pdf` | Observation detail, Verified |
| Scout7 | `TeaLeaf_Field_Scout7.pdf` | Observation detail, Resubmitted (version 2) |
| Scout8 | `TeaLeaf_Field_Scout8.pdf` | Compare Versions |
| Scout9 | `TeaLeaf_Field_Scout9.pdf` | Observation detail, status Decision, referred, with the expert decision |
| Scout10 | `TeaLeaf_Field_Scout10.pdf` | Observation detail, Referred, waiting for the expert |

Where the register mentions "requirements" (v1.3 to v1.9), it means the Field Worker requirements report, also kept outside the repository.

## 3. Assignment

| # | Item | Mark | Source or note |
|---|---|---|---|
| 3.1 | The assignment ID is not typed; the form shows "Generated on save" (labelled Task ID or Inspection ID) | CONFIRMED | 12_1, Scout2 |
| 3.2 | The server generates it, and the Task ID or Inspection ID on the form is the `ASG` ID of [section 10](#10-ids) | ASSUMED | |
| 3.3 | Type is Inspection ("inspects the division and submits an observation") or Task ("performs work and submits completion evidence") | CONFIRMED | 12_1, Scout2 |
| 3.4 | The type decides the capture mode: Inspection uses Specialized Tea Leaf Capture, Task uses Normal Capture. Category does not change it | ASSUMED | Register C-02 |
| 3.5 | Title: one text field | CONFIRMED | 12_1, Scout2 |
| 3.6 | Category: a drop-down on a Task. The Inspection form has none | CONFIRMED | 12_1, Scout2 |
| 3.7 | The web side owns the category list. The app displays the received text and depends on no particular value | ASSUMED | |
| 3.8 | Estate: one choice, shown as `EST-NNN` and a name | CONFIRMED | 12_1, Scout2 |
| 3.9 | Division: one choice, shown as `DIV-NNN` and a name | CONFIRMED | 12_1, Scout2 |
| 3.10 | The app shows the assignment's Division as sent. It never changes the worker's own Division, even if the two differ | ASSUMED | Register C-20 |
| 3.11 | Field workers: one or more can be selected; each is shown with a `USR-NNN` ID | CONFIRMED | 12_1, Scout2 |
| 3.12 | The server creates one assignment record per selected worker. A worker never sees another worker's record | ASSUMED | Register C-19 |
| 3.13 | Supervisor instructions: multi-line text | CONFIRMED | 12_1, Scout2 |
| 3.14 | Priority: a drop-down; the only value seen is `High` | CONFIRMED | 12_1, Scout2 |
| 3.15 | Other priority values are `Medium` and `Low` | ASSUMED, owner-accepted | Rule 1.4 applies |
| 3.16 | Due date: entered as MM/DD/YYYY, shown in the assignment summary as YYYY-MM-DD | CONFIRMED | 12_1, Scout2 |
| 3.17 | Due date is exchanged as an ISO 8601 date, `YYYY-MM-DD`, with no time or time zone | ASSUMED | Register C-06 |
| 3.18 | Title, type, estate, Division, at least one worker, instructions, priority and due date are all present on every assignment | ASSUMED | No required markers are shown |
| 3.19 | Statuses `Assigned` and `In progress` exist | CONFIRMED | 12_1, Scout2 |
| 3.20 | The other statuses are `Completed` and `Cancelled` | ASSUMED, owner-accepted | Register C-05 |
| 3.21 | The server moves `Assigned` to `In progress` when it learns the worker started, and to `Completed` when it accepts the required submission. An offline start reaches the server late | ASSUMED | |
| 3.22 | A worker with an `Assigned` or `In progress` assignment cannot receive another | CONFIRMED | 12_1, Scout2 |
| 3.23 | The web side enforces 3.22. The app still handles a list of assignments | ASSUMED | |
| 3.24 | The assignment summary shows type, Division, field workers, number of assignments, priority and due date; a Task adds category and requirements | CONFIRMED | 12_1, Scout2 |
| 3.25 | The web form offers "Save as draft" | CONFIRMED | 12_1, Scout2 |
| 3.26 | Draft assignments are never sent to the app | ASSUMED | |
| 3.27 | The app lets the worker have one active assignment: while one is active it starts no other. Active means started on this device, or reported `In progress` | ASSUMED | Owner ruling |
| 3.28 | The app offers Start or Continue only when the type is `Inspection` or `Task` and the status is `Assigned` or `In progress` (letter case ignored). Anything else is shown as received, with no action | ASSUMED | Follows rule 1.4 |
| 3.29 | A Task whose completion is queued on the device offers no Start or Continue and no longer counts as the active assignment | ASSUMED | Prevents a second, unrelated submission; the server status arrives later (3.21) |

## 4. Task requirements

| # | Item | Mark | Source or note |
|---|---|---|---|
| 4.1 | A Task has a list of inputs, each with a name and a Required flag; inputs can be added and removed | CONFIRMED | 12_1 |
| 4.2 | Every input is single-line text. There is no unit field; a unit is written inside the name | ASSUMED | Register C-03 |
| 4.3 | Each input has a stable server ID, and answers are sent against that ID | ASSUMED | |
| 4.4 | An empty Required input blocks submission; an empty optional one does not | ASSUMED | |
| 4.5 | The web side may pre-fill inputs, photos and notes from the category. The app renders only what the assignment carries | ASSUMED | Register C-04 |
| 4.6 | Photos mode is Required, Optional or Not required | CONFIRMED | 12_1 |
| 4.7 | A "Minimum photos" number is shown with mode Required | CONFIRMED | 12_1 |
| 4.8 | The minimum applies only when the mode is Required | ASSUMED | Owner ruling |
| 4.9 | The suggested default minimum is 5, set by the web side | ASSUMED | Owner ruling; register C-08 |
| 4.10 | The app enforces only what the assignment says; it adds no minimum of its own to a Task | ASSUMED | Owner ruling |
| 4.11 | The app's photo cap for a Task is 10, or the assignment's minimum if that is higher | ASSUMED | Owner ruling; register C-09 |
| 4.12 | Optional lets the worker add from zero photos up to the cap. Not required means the app does not ask for photos | ASSUMED | |
| 4.13 | Completion notes mode is Required, Optional or Not required | CONFIRMED | 12_1 |
| 4.14 | The summary line reads like `2 required / 1 optional inputs · 1+ photo required · completion notes optional` | CONFIRMED | 12_1 |
| 4.15 | The summary line is display text. The app builds its own from the fields and never parses it | ASSUMED | |
| 4.16 | The Task form sets location with Estate and Division only; it shows no GPS setting | CONFIRMED | 12_1 |
| 4.17 | A Task's location is the assignment's Division only. The app captures no GPS for a Task | ASSUMED | Owner ruling; register C-10 |
| 4.18 | A Task submission carries the assignment ID, input answers, photos, completion notes and completion time, and means the work was completed. There is no partial outcome | ASSUMED | Register C-11 |
| 4.19 | "Could not complete": outcome, reason and effect on the assignment | PARKED | Owner ruling |
| 4.20 | How the web side reviews a Task submission. No PDF shows it, so the review statuses of section 7 are applied to observations only | ASSUMED | |
| 4.21 | A photos or notes mode the app does not know, missing requirements or a missing Division block submitting; the raw value is shown | ASSUMED | Rule 1.4 |
| 4.22 | Photos mode Required with no minimum number asks for at least one photo | ASSUMED | The web form shows a number with Required (4.7) |
| 4.23 | Task photos are taken with the in-app camera in Normal Capture, with no photo quality check | ASSUMED | Register C-02 |
| 4.24 | A Task completion cannot be corrected or resubmitted in the app | ASSUMED, owner-accepted | Owner decision 2026-12-01, follows 4.20 |

## 5. Inspection: the fixed observation form

| # | Section | Captured by the field worker | Mark | Source or note |
|---|---|---|---|---|
| 5.1 | Observation details | Observation date and time | CONFIRMED | Scout2 |
| 5.2 | Location | Division, GPS coordinates, location accuracy | CONFIRMED | Scout2 |
| 5.3 | Disease details | Suspected disease | CONFIRMED | Scout2 |
| 5.4 | Symptoms | Observed symptoms | CONFIRMED | Scout2 |
| 5.5 | Severity | Severity level | CONFIRMED | Scout2 |
| 5.6 | Leaf details | Lesion colour, other description | CONFIRMED | Scout2 |
| 5.7 | Photos | Multiple tea leaf photos | CONFIRMED | Scout2 |
| 5.8 | Additional details | Observation notes | CONFIRMED | Scout2 |
| 5.9 | Submission | Review and submit, or save draft | CONFIRMED | Scout2 |

| # | Item | Mark | Source or note |
|---|---|---|---|
| 5.10 | Required to submit: date and time, Division, location, suspected disease, at least one symptom, severity, at least 5 photos (5.13). "Other description" is required when the lesion colour is Other. Notes are optional | ASSUMED | Photo minimum: owner ruling. **P1 only; P0 uses exactly one photo (see [1A](#1a-pilot-scope-p0-and-p1))** |
| 5.11 | Disease, symptom, severity and lesion colour choices come from a web-owned catalogue; the app invents none | ASSUMED | |
| 5.12 | The app fills date and time from the device clock and Division read-only | ASSUMED | |
| 5.13 | An Inspection observation, an observation made without an assignment, and every resubmission need at least 5 photos and allow at most 10, counted on the whole photo set of that revision | ASSUMED | Owner ruling; the requirements report gives no count ([decisions log](DECISIONS_LOG.md)). Both numbers are one app configuration value because the count is pending policy approval. **P1 only; P0 uses exactly one photo (minimum 1, maximum 1; see [1A](#1a-pilot-scope-p0-and-p1))** |
| 5.14 | A device GPS location is saved with `location_source = device` and its reported accuracy | ASSUMED | Register C-22 |
| 5.15 | Inspections only: if GPS fails, the worker may place a pin on the map. It is saved with `location_source = manual`, with no accuracy. Coordinates are never typed | ASSUMED, owner-accepted | Owner approval 2026-12-01; register C-12. The installed map is approved for development and pilot only |
| 5.16 | An observation made without an assignment uses the same form, without the manual pin; with no GPS location it stays a draft | ASSUMED | |
| 5.17 | An Inspection observation carries its assignment ID. One Inspection may have more than one observation | ASSUMED | Register C-13 |

## 6. Observation and revisions

ID patterns are in [section 10](#10-ids).

| # | Item | Mark | Source or note |
|---|---|---|---|
| 6.1 | The detail header shows Division, captured date, a `REV` ID and a version number | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.2 | The `REV` ID identifies the review record of the observation, not one revision | ASSUMED | |
| 6.3 | Each revision has an `OBSR` ID whose last part equals its version number; versions start at 1 | CONFIRMED | Scout4, Scout7, Scout8 |
| 6.4 | The latest revision's version number is the current one, whatever the header shows | ASSUMED | Register C-16 |
| 6.5 | Each revision shows its submission date and time and who submitted it | CONFIRMED | Scout8 |
| 6.6 | Times are exchanged in ISO 8601 with a UTC offset | ASSUMED | Register C-06 |
| 6.7 | The observation shows field worker and Division (name and `DIV` ID) | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.8 | Location accuracy is shown in metres (`±N m`) | CONFIRMED | Scout4, Scout6, Scout8, Scout9, Scout10 |
| 6.9 | Suspected disease is shown as a name and a `DIS` ID | CONFIRMED | Scout4, Scout6 to Scout10 |
| 6.10 | A catalog version number is stored with the observation | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10. Catalogue source: see C-32 |
| 6.11 | The app sends the disease ID and symptom IDs from the catalogue, with the catalog version it used | ASSUMED | No symptom IDs are shown. Catalogue source: see C-32 |
| 6.12 | Symptoms are a list of labels | CONFIRMED | Scout7, Scout8 |
| 6.13 | A free-text field note | CONFIRMED | Scout7, Scout8 |
| 6.14 | A Source field; the only value seen is "Independent observation" | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.15 | The web side derives Source; the value for an Inspection observation is its choice | ASSUMED | Register C-13 |
| 6.16 | A Submission field: "Original submission", or "Resubmission" with the version and `OBSR` ID | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.17 | Images have an `IMG` ID and a version | CONFIRMED | Scout7, Scout8 |
| 6.18 | The app sends an ordered list of photos, each with its own local ID; a new picture gets a new local ID. The server assigns `IMG` IDs and versions | ASSUMED | Register C-15 |
| 6.19 | Earlier revisions are preserved and immutable | CONFIRMED | Scout7 |
| 6.20 | A resubmission is the next version of the same observation | CONFIRMED | Scout5, Scout7, Scout8 |
| 6.21 | The correction draft is pre-filled from the revision being corrected; unchanged values are carried over | ASSUMED | |
| 6.22 | A "Division operations" field; the only value seen is "Normal Operations" | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 6.23 | The meaning of "Division operations" is unknown. The app neither sends it nor acts on it; if received, rule 1.4 applies | ASSUMED | Register C-07 |
| 6.24 | A "Mobile sync" field; the only value seen is "Synced" | CONFIRMED | Scout4, Scout6, Scout9, Scout10 |
| 6.25 | Compare Versions compares tea estate, Division, GPS location with accuracy, suspected disease, symptoms, photograph and field notes, marks each Changed or No change, and counts the changes | CONFIRMED | Scout8 |
| 6.26 | Its revision history lists version, revision ID, submitted time, changes, status and decisions on that revision | CONFIRMED | Scout8 |
| 6.27 | The server derives the tea estate from the Division | ASSUMED | **v0.8:** for a Capture submission the phone also sends both `estateId` and `divisionId` as the original requested capture context, a request and not proof ([1B.2](#1b-capture-submission-protocol-v09-proposed)) |
| 6.28 | The app sends severity, lesion colour, other description and observation time although the detail and compare screens do not show them | ASSUMED | Register C-14 |

## 7. Review statuses and actions

### 7.1 Statuses

| # | Status | Mark | Source |
|---|---|---|---|
| 7.1.1 | `Submitted` | CONFIRMED | Scout1, Scout3 |
| 7.1.2 | `In Review` | CONFIRMED | Scout1, Scout3 |
| 7.1.3 | `Verified` | CONFIRMED | Scout1, Scout3, Scout6 |
| 7.1.4 | `Flagged` | CONFIRMED | Scout1, Scout3, Scout4 |
| 7.1.5 | `Referred` | CONFIRMED | Scout1, Scout3, Scout10 |
| 7.1.6 | `Resubmitted` | CONFIRMED | Scout1, Scout3, Scout7, Scout8 |
| 7.1.7 | `Decision` | CONFIRMED | Scout1, Scout3, Scout9 |
| 7.1.8 | `Correction Requested` | CONFIRMED | Scout1, Scout3, Scout5 (also written "Correction requested": Scout7, Scout8) |

| # | Item | Mark | Source or note |
|---|---|---|---|
| 7.1.9 | The app matches status text without regard to letter case | ASSUMED | Register C-17 |
| 7.1.10 | The status after "End Process" is unknown. No name is assumed; rule 1.4 applies | ASSUMED | Register C-18 |

### 7.2 Reviewer actions and history

| # | Item | Mark | Source or note |
|---|---|---|---|
| 7.2.1 | An observation moved from `Submitted` to `In Review` between two queue captures | CONFIRMED | Scout1, Scout3 |
| 7.2.2 | Flagged offers Request Correction and End Process | CONFIRMED | Scout4 |
| 7.2.3 | Verified offers Refer to Expert and End Process | CONFIRMED | Scout6 |
| 7.2.4 | Resubmitted offers Compare and Start Review | CONFIRMED | Scout7 |
| 7.2.5 | Decision offers View decision history, View Decision and End Process | CONFIRMED | Scout9 |
| 7.2.6 | Referred waits for the expert and offers View decision history | CONFIRMED | Scout10 |
| 7.2.7 | History events: Submitted ("received from mobile"), Claimed for review, Flagged, Verified, Correction requested (on a version), Version 2 resubmitted, Referred to expert, Decision pending | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 7.2.8 | Decision history columns: date, revision, decision, status change, decided by, comment. Decisions seen: Flagged, Verified, Correction requested, Referred | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 7.2.9 | The app performs no reviewer action and computes no status transition; it displays what the server sends | ASSUMED | Rule 1.1 |

### 7.3 Expert referral

| # | Item | Mark | Source or note |
|---|---|---|---|
| 7.3.1 | A referral has a `REF` ID and is linked to a `CASE` ID | CONFIRMED | Scout9, Scout10 |
| 7.3.2 | The expert decision shows confirmed disease (name and `DIS` ID), expert, case and decided date | CONFIRMED | Scout9 |
| 7.3.3 | The decision is read-only for the reviewer and is labelled "Expert-reviewed demo diagnosis; not machine-generated" | CONFIRMED | Scout9 |
| 7.3.4 | The app shows the confirmed disease and decided date read-only, labelled as expert-reviewed, not machine-generated. It does not show the expert's identity | ASSUMED, owner-accepted | |
| 7.3.5 | The app makes no AI diagnosis | ASSUMED | Project rule, not shown as such in the PDFs |

## 8. Correction request

| # | Item | Mark | Source or note |
|---|---|---|---|
| 8.1 | A correction request has a `COR` ID | CONFIRMED | Scout8 |
| 8.2 | It carries the requested revision number (2 when version 1 is being corrected) and refers to the version corrected | CONFIRMED | Scout5, Scout7, Scout8 |
| 8.3 | The requester is recorded on submission; requester and date are shown afterwards | CONFIRMED | Scout5, Scout8 |
| 8.4 | Asked-for options: "Retake a clearer image", "Confirm symptom details", "Correct division", "Other"; more than one can be chosen | CONFIRMED | Scout5, Scout8 |
| 8.5 | A message to the field worker is required | CONFIRMED | Scout5 |
| 8.6 | The resulting status is `Correction Requested` | CONFIRMED | Scout5 |
| 8.7 | The request card shows a status, seen as "Resubmitted" | CONFIRMED | Scout8 |
| 8.8 | That is the observation's status; the request has no status of its own | ASSUMED | |
| 8.9 | At least one option is chosen | ASSUMED | |

What the mobile app lets the worker edit. Options add up. Everything not listed stays read-only.

| # | Option | Editable on mobile | Mark | Note |
|---|---|---|---|---|
| 8.10 | Always | Observation notes | ASSUMED, owner-accepted | |
| 8.11 | Retake a clearer image | Photos: add, retake, remove | ASSUMED, owner-accepted | The flagged photos are replaced, and the whole set must still hold at least the minimum (5.13) |
| 8.12 | Confirm symptom details | Symptoms; the worker may resubmit them unchanged | ASSUMED, owner-accepted | |
| 8.13 | Correct division | Nothing. Show a read-only message: the Division is set by a Supervisor or Administrator | ASSUMED, owner-accepted | **Conflict, register C-01** |
| 8.14 | Other | Suspected disease, symptoms, severity, lesion colour and its description, photos | ASSUMED, owner-accepted | Division, estate, location and observation time stay read-only |
| 8.15 | An option the app does not know | Nothing more; show its raw text and the message | ASSUMED, owner-accepted | Rule 1.4 |

### 8A. Correction handoff stated by the Review and Capture owners (2026-12-02)

Source: the web team's "Correction request handoff" (called handoff 1 below) and "Correction Workflow: Mobile and Backend Handoff Decisions" (decisions 2), compared line by line with their full text on 2026-12-02. **Mark STATED: said by the Review and Capture owners; the contract is not frozen; not accepted by the project owner.** The earlier items 8.4 to 8.15 stay as they are until the owner decides how they relate to this section (item 8.36).

| # | Item | Mark | Note |
|---|---|---|---|
| 8.16 | A correction request identifies exactly which image(s) or field(s) require correction. Review returns the request details, reason, target fields and images, status and version | STATED | Decisions 2, sections 2 and 5, final rule 2 |
| 8.17 | "Retake a clearer image": the worker replaces ONLY the specifically identified image(s), not the whole photo collection. The worker sees the original image and the supervisor's instruction, captures a replacement, and unaffected images carry forward | STATED | Decisions 2, section 2. The web form wording is singular ("Replace the observation photograph", 8.33) |
| 8.18 | A replacement is submitted as a NEW image with a new image id. The original image and its evidence history are preserved; original evidence is never overwritten or silently deleted | STATED | Fits 6.18 |
| 8.19 | The revised observation is a NEW revision (an immutable proposed revision) under the same observation id, never an overwrite. The original revision stays immutable, and the original observation stays locked until the correction workflow reaches an authorized terminal decision | STATED | Fits 6.19 and 6.20. Decisions 2, final rules 3 and 9 |
| 8.20 | For a correction (revision 2 and above), only the matching `RevisionApplied` event makes the new revision effective. Revision 1 becomes effective when the submission is finalized and all declared images are verified by Capture; `RevisionApplied` is only for revisions 2 and above, and applying a correction must not increase the observation count again (Review owner, 2026-12-12; see C-29). The app must not show the observation as verified or approved merely because the worker submitted a revision | STATED | Decisions 2, sections 3 and 5, final rule 10. Uploaded is not applied |
| 8.21 | **Division:** the worker must not be able to select any division. The original division is shown read-only; it is never reclassified, overwritten or changed in the historical capture metadata. Identity stays authoritative for the worker's estate and division scope. A genuinely wrong division follows a separate, authorized Supervisor or Operations reclassification process. A future workflow may allow a destination division, restricted to divisions Identity authorizes and subject to Supervisor approval | STATED | Decisions 2, section 1. This replaces the web handoff wording "select the correct division" (8.33). Fits 5.12 and 8.13 |
| 8.22 | A correction carries a `correction_version`. Optimistic concurrency on it prevents a stale submission | STATED | Decisions 2, section 4 |
| 8.23 | A correction request is not silently changed while the worker edits. The supervisor can withdraw it before the worker resubmits; a changed instruction is handled by cancelling the request and issuing a new one, which updates the `correction_version`. The app must detect that the request is no longer current, block submission against a cancelled or superseded request, **preserve the worker's local draft and captured images**, show a message that the request changed or was withdrawn, and refresh the correction details before allowing more work | STATED | Decisions 2, section 4 |
| 8.24 | Recommended words in the UI: navigation "Review Requests"; observation status "Correction Requested"; main action "Submit Corrected Observation"; after a successful submission "Revision Submitted" | STATED | Decisions 2, section 3 ("recommended terminology") |
| 8.25 | Ownership. Review: fetch the correction request, withdraw it, issue or change it, and (with Operations) approve or reject a resubmission. Capture: upload replacement images (the existing image ticket and finalization API family), submit the corrected revision (it creates the immutable proposed revision and emits `CorrectionResubmitted`), and apply an approved revision (it emits `RevisionApplied`) | STATED | Decisions 2, section 5 |
| 8.26 | Event sequence: Review creates `CorrectionRequested`; Capture/mobile receives it through its change feed; the worker prepares the revised observation and replacement evidence; Capture stores an immutable proposed revision and emits `CorrectionResubmitted`; Review and Operations evaluate it; Review records approval or rejection; on approval Capture applies the revision and emits `RevisionApplied`; Review returns the observation to `in_review` only after the matching `RevisionApplied` | STATED | Decisions 2, section 5. See C-28, C-31 |
| 8.27 | A submitted revision goes through the Operations decision process. The supervisor must not silently rewrite it | STATED | Decisions 2, section 4 and final rule 8 |
| 8.28 | No approved endpoint contract and no delivery date exist. `GET /v1/corrections/{correctionId}` (Review), `POST /v1/corrections/{correctionId}/resubmissions` (Capture) and the image and cancellation API families are proposed examples, not approved contracts. The contract should be frozen before mobile builds against production, with OpenAPI definitions, permissions, request and response schemas, event schemas, error responses, version checks and mock fixtures, and Review and Capture must agree it together. Mobile must not implement against invented endpoint behaviour | STATED | Decisions 2, section 5. See C-27, C-28 |
| 8.29 | Proposed mobile behaviour: show the request next to the observation: the observation ID, the correction ID, the selected items, the full supervisor message and the revision being corrected. Several items can be selected, so all stay visible while the worker edits | STATED, proposed | Handoff 1, "What to build" 1 |
| 8.30 | Proposed mobile behaviour: open an editable draft with the submitted values filled in; the selected items guide the worker to the photograph, symptoms or division; for "Other" the supervisor message stays visible; values the worker leaves are carried forward | STATED, proposed | Handoff 1, "What to build" 2. Fits 6.21 |
| 8.31 | Proposed mobile behaviour: offer resubmission only while the correction is Requested and the observation is Correction Requested; link the new revision to the correction it answers; the new revision carries the full observation values, including any replacement photo | STATED, proposed | Handoff 1, "What to build" 3 |
| 8.32 | On the web form at least one correction item and a "Message to field worker" are required; the form shows the revision number expected next; sending moves the observation to Correction Requested | STATED | Handoff 1. Matches 8.4 to 8.6 and 8.9 |
| 8.33 | Web wording of the four items. Retake a clearer image: replace the observation photograph with a clearer one. Confirm symptom details: check the symptom selections, update them, and record any requested detail in "Field notes". Correct division: select the correct division (**superseded by 8.21**). Other: follow the message, which names the field | STATED | Handoff 1, table. See C-25 and C-30 |
| 8.34 | After a successful resubmission the web shows the observation as "Resubmitted" in the supervisor's Review Queue, and the supervisor can choose Start Review to move it to In Review. A later correction can produce version 3, with versions 1 and 2 kept in history | STATED | Handoff 1, "What to build" 4. **Differs from 8.26: see C-31** |
| 8.35 | The checked-in web frontend demonstrates resubmission only through a fixture simulation. The app still needs an agreed backend contract for fetching the correction and submitting the new revision, including any replacement photo. The editing behaviour in 8.29 to 8.31 is a proposal based on the web workflow | STATED | Handoff 1, "Integration status" |
| 8.36 | The earlier mapping from the four options to editable fields (8.4, 8.10 to 8.15, owner-accepted) versus a request that names its own images and fields (8.16). Which one applies is not decided | OPEN | Needs the owner and the Review owner **For the app, owner ruling 2026-12-02 (Batch 8):** when a correction carries named image ids the worker replaces only those; when it carries only the four options the app falls back to 8.11. Both end at the whole-set photo count check. Whether Review sends image ids is still open. |

## 9. Status ownership and wording

| # | Item | Mark | Source or note |
|---|---|---|---|
| 9.1 | Upload Status belongs to the mobile app: `draft` (not submitted), `queued` (waiting to send), `uploading`, `uploaded`, `failed` (needs retry) | ASSUMED | Owner ruling; register C-21. **STATED (Review owner, 2026-12-12):** the app keeps its own Upload Status names (`draft`, `queued`, `uploading`, `uploaded`, `failed`); they do not need to be Review API statuses. **v0.8 (PROPOSED):** `failed` carries a sub-reason, `needs_user_action` or `needs_restart` ([1B.5](#1b-capture-submission-protocol-v09-proposed)) |
| 9.2 | `uploaded` only after the server has confirmed the record and all its photos | ASSUMED | |
| 9.3 | Assignment status and review status belong to the server. They are kept apart from Upload Status, and neither is derived from it | ASSUMED | `uploaded` does not mean `In Review` |
| 9.4 | The web side sets its own "Mobile sync: Synced" from what it received | ASSUMED | **STATED (Review owner, 2026-12-12):** the web shows "Mobile sync: Synced" from Capture's confirmed synchronization status |

STATED (Review owner, 2026-12-12), for information only: the Review owner's status values are `submitted`, `in_review`, `verified`, `flagged`, `correction_requested` (wire values). The worker-facing lookup in 9.5 to 9.13 is unchanged.

Worker-facing wording, provisional and owner-accepted. It is a display lookup only. Sinhala and Tamil need native review.

| # | Review status | The worker sees | Mark |
|---|---|---|---|
| 9.5 | `Submitted` | Sent. Waiting for review. | ASSUMED, owner-accepted |
| 9.6 | `In Review` | A reviewer is checking it. | ASSUMED, owner-accepted |
| 9.7 | `Verified` | Verified by a reviewer. | ASSUMED, owner-accepted |
| 9.8 | `Flagged` | Marked by a reviewer. Nothing to do yet. | ASSUMED, owner-accepted |
| 9.9 | `Referred` | Sent to a disease expert. Waiting for an answer. | ASSUMED, owner-accepted |
| 9.10 | `Resubmitted` | New version received. Waiting for review. | ASSUMED, owner-accepted |
| 9.11 | `Decision` | The expert has answered. | ASSUMED, owner-accepted |
| 9.12 | `Correction Requested` | Correction needed. Open the request. | ASSUMED, owner-accepted |
| 9.13 | Any other | The raw status text. | ASSUMED, owner-accepted |

## 10. IDs

`N` is a digit. Three digits are seen everywhere.

| # | Pattern | Identifies | Mark | Source |
|---|---|---|---|---|
| 10.1 | `ASG-NNN` | Assignment | CONFIRMED | 12_1, Scout2 |
| 10.2 | `OBS-NNN` | Observation | CONFIRMED | Scout1, Scout3 to Scout10 |
| 10.3 | `REV-NNN` | Review record (meaning: 6.2) | CONFIRMED | Scout4, Scout6, Scout7, Scout9, Scout10 |
| 10.4 | `OBSR-NNN-V` | Observation revision; `V` is the version | CONFIRMED | Scout4, Scout6 to Scout10 |
| 10.5 | `COR-NNN` | Correction request | CONFIRMED | Scout8 |
| 10.6 | `REF-NNN` | Expert referral | CONFIRMED | Scout9, Scout10 |
| 10.7 | `CASE-NNN` | Case | CONFIRMED | Scout9, Scout10 |
| 10.8 | `IMG-NNN` | Image | CONFIRMED | Scout7, Scout8 |
| 10.9 | `DIV-NNN` | Division | CONFIRMED | 12_1, Scout2, Scout4 to Scout10 |
| 10.10 | `EST-NNN` | Estate | CONFIRMED | 12_1, Scout1 to Scout3, Scout8 |
| 10.11 | `USR-NNN` | User (field worker) | CONFIRMED | 12_1, Scout2 |
| 10.12 | `DIS-NNN` | Disease | CONFIRMED | Scout4, Scout6 to Scout10 |
| 10.12a | `SYM-NNN` | Symptom (catalogue symptom) | STATED | Proposal, team chat 2026-12-12 |
| 10.12b | `DIAG-NNN` | Diagnosis (confirmed diagnosis) | STATED | Proposal, team chat 2026-12-12 |
| 10.12c | `DEV-NNN` | Device (registered device) | STATED | Proposal, team chat 2026-12-12 |

Ownership of the IDs (all STATED, team chat, 2026-12-12): `OBS`, `OBSR` and `IMG` belong to Capture. `USR`, `EST`, `DIV` and `DEV` belong to Identity. `ASG`, `REV`, `COR` and `REF` belong to Review (for `REF`, Review creates the referral and generates the ID; Cases links it). `CASE`, `DIS`, `SYM` and `DIAG` belong to Cases. The team proposes business IDs with six digits (for example `OBS-000123`); rule 10.13 is unchanged (opaque string, no fixed length), and the patterns above stay written as `NNN`.

| # | Rule | Mark | Source or note |
|---|---|---|---|
| 10.13 | All IDs above are server-owned. The app never creates one, and treats each as an opaque string: no parsing, no fixed length, no link inferred from equal digits | ASSUMED | |
| 10.14 | The app gives each new record and photo a local ID (random UUID) that never changes | ASSUMED | **v0.8:** for a Capture submission the ids are `clientId` and `clientImageId`, UUID v4, lowercase ([1B.1](#1b-capture-submission-protocol-v09-proposed)) |
| 10.15 | Each upload operation has an idempotency key, created once, reused on every retry with the same content; a new revision gets new keys | ASSUMED | As in the [local database proposal](LOCAL_DB_DESIGN.md). **v0.8:** key format, persistence and reuse rules are in [1B.4](#1b-capture-submission-protocol-v09-proposed) |
| 10.16 | The server answers a repeated key with the same result and creates no duplicate | ASSUMED | Needed from the web side |
| 10.17 | The server returns its IDs with the upload result, linked to the local ID. Until then the app shows "ID pending" | ASSUMED | |
| 10.18 | The signed-in worker is identified by the `USR` ID | ASSUMED | The app's "Worker ID" has no agreed format |

## 11. Conflicts and open items

Each default repeats the item named in the last column; marks are on those items.

| ID | Conflict or open item | Default we build on | Item |
|---|---|---|---|
| C-01 | The web can ask "Correct division"; requirements v1.8 fix one Division per worker, which the worker cannot change | Read-only message. Who corrects the record, and how the request then closes, is open | 8.13 |
| C-02 | Requirements v1.8 and v1.9: Task Category (Field Work or Disease Observation) decides the capture mode. The web has Assignment type (Inspection or Task) and a separate category. The local database proposal also puts capture mode on the category | Type decides the capture mode | 3.4 |
| C-03 | Input types and units are not shown | Single-line text; unit inside the name | 4.2 |
| C-04 | Unknown whether the category pre-fills the task template | Web side's choice; the app renders the assignment only | 4.5 |
| C-05 | Full assignment status list unknown | Add `Completed`, `Cancelled` (owner-accepted); others shown raw | 3.20 |
| C-06 | Date formats differ: MM/DD/YYYY, YYYY-MM-DD, and day-month-year with or without time; no time zone shown | ISO 8601 | 3.17, 6.6 |
| C-07 | Meaning of "Division operations" unknown | Not sent, not acted on | 6.23 |
| C-08 | The Task demo shows minimum 1; the ruling suggests 5 | Enforce the assignment's number | 4.9, 4.10 |
| C-09 | Requirements v1.7 set no photo count | Task cap 10 or the minimum if higher; Inspection 5 to 10 | 4.11, 5.13 |
| C-10 | Requirements v1.8 keep a configurable GPS requirement for tasks, and the local database proposal has one per category. The web Task form has none | Division only | 4.17 |
| C-11 | Requirements v1.9 list Completed, Partially Completed and Unable to Complete; the local database proposal stores them. No PDF shows an outcome | Completion only; "could not complete" parked | 4.18, 4.19 |
| C-12 | Requirements v1.3 require a manual pin generally; the ruling limits it to Inspections | **Approved 2026-12-01 for Inspections only**: offered when GPS fails, source `manual`, no accuracy; map approved for development and pilot only | 5.15 |
| C-13 | Every observation seen is "Independent observation"; none shows an assignment link | **ASSUMED** (not confirmed by web or Review): the app sends the assignment ID; web sets Source | 5.17, 6.15 |
| C-14 | The form collects severity, lesion colour and time; detail and compare screens do not show them | **ASSUMED** (not confirmed by web or Review): send them anyway | 6.28 |
| C-15 | A retake was requested and image versions 1 and 2 exist, yet Compare Versions marks the photograph "No change" with the same `IMG` ID | Server decides IDs and change marks | 6.18 |
| C-16 | A resubmitted observation's header says version 1 while its latest revision is version 2 | Latest revision wins; web side to check | 6.4 |
| C-17 | "Correction Requested" and "Correction requested" both appear | Case-insensitive match | 7.1.9 |
| C-18 | Result of "End Process" not shown | Unknown status, shown raw | 7.1.10 |
| C-19 | Requirements v1.5 describe one shared Team Task; the summary counts assignments | One record per worker | 3.12 |
| C-20 | Not shown whether workers are limited to the chosen Division | Show as sent | 3.10 |
| C-21 | Resolved in 0.2: the local database proposal used other upload status names | The five values here | 9.1 |
| C-22 | Resolved in 0.2: the local database proposal stored `auto` for a device location | `device` or `manual` | 5.14, 5.15 |
| C-23 | Resolved in 0.2: the local database proposal expected Review to send the editable fields; the web sends options and a message | The app maps options to fields | 8.10 to 8.15 |
| C-24 | Resolved in 0.2: the local database proposal said server status text is never branched on | Lookup for wording and for opening a correction only; unknown text is shown raw | 9.5 to 9.13 |
| C-25 | **Open (0.6)** "Correct division". Decision 1 settles that the worker never selects a division and the original division is shown read-only (8.21). Still open: what the app shows and does for a "Correct division" correction item (only a message? can the worker resubmit with the Division unchanged, and how does the item close?), and who reclassifies. Extends C-01. The web handoff text "select the correct division" is superseded | Read-only message; Division unchanged | 8.13, 8.21, 8.33 |
| C-26 | **Answered for P0 (0.7), still open for P1.** P0: exactly one photo, with minimum 1 and maximum 1, enforced on the app and the backend (STATED, team lead, 2026-12-12; see [1A](#1a-pilot-scope-p0-and-p1)). P1: the 5 to 10 range stays unconfirmed. The real photo-count rule. The decisions say the 5 to 10 requirement must be confirmed against the approved Capture requirements; the baseline specifies one image for P0 and several for P1 and does NOT establish 5 to 10. If 5 to 10 is approved it applies to the complete resulting photo collection on resubmission, not only to the new images. Our 5 to 10 is an owner ruling (5.13), not a confirmed clause | P0: 1 and 1. P1: keep 5 to 10, read through one function (`photoRequirementFor`), so a change needs no migration | 1A.2, 5.10, 5.13, 8.11, 8.17, C-09 |
| C-27 | **Open (0.6)** No approved contract, OpenAPI or mock fixtures exist for fetching a correction or submitting a resubmission; `GET /v1/corrections/{correctionId}` and `POST /v1/corrections/{correctionId}/resubmissions` are proposed examples only, and the web has a fixture simulation only (8.35). Review and Capture have not yet agreed a contract | Our own synthetic fake port; no wire format and no endpoint behaviour is invented | 8.28, 8.35 |
| C-28 | **Open (0.7)** How a correction reaches the phone. The event sequence said through Capture's change feed, with no schema and no delivery date. **STATED (Review owner, 2026-12-12):** the phone reads assignments, review status and the correction change feed directly from the Review API; Capture handles observation submission, image upload and sync receipts only, and does not proxy Review data. Schemas are still pending | Phone reads from the Review API; Capture is not a proxy for Review data. None built; the fake port is called by the app | 8.26, 8.28 |
| C-29 | **Resolved (0.7)** Does a first submission (version 1) also need a matching `RevisionApplied` before it is effective, or only a correction revision? **STATED (Review owner, 2026-12-12):** revision 1 becomes effective when the submission is finalized and all declared images are verified by Capture; `RevisionApplied` is only for revisions 2 and above; applying a correction must not increase the observation count again | Revision 1: effective when finalized and all declared images are verified by Capture. Revisions 2 and above: pending until the matching `RevisionApplied` | 8.20 |
| C-30 | **Open (0.6)** The web text says "Field notes"; the app's field is labelled "Additional Notes" (optional, 500 characters, Disease & Symptoms step). Contract 6.13 calls it "a free-text field note" | Keep "Additional Notes" until the owners choose the word | 6.13, 8.33 |
| C-31 | **Open (0.6)** The two documents differ on what happens after a resubmission: the web handoff says it appears as "Resubmitted" and the supervisor can Start Review to reach In Review (a fixture simulation); the decisions say the revision goes through Operations review, an approval, Capture applying it, and only the matching `RevisionApplied` returns the observation to `in_review` | The decisions are followed for what the app may claim: "Revision Submitted", never verified, until `RevisionApplied` | 8.20, 8.26, 8.34 |
| C-32 | **Open (0.7)** Where the phone gets the disease and symptom catalogue and its version. **STATED (Cases owner, 2026-12-12):** Cases will expose a read-only `GET /api/v1/catalog/active` (`catalogVersion`, `diseases`, `symptoms`). It is not implemented yet and the JSON contract is pending. Needed for the pilot | Keep using the current web-seeded catalogue source until the JSON contract exists | 6.10, 6.11 |

## 12. Change log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-28 | First draft from the eleven web PDFs and the owner's rulings |
| 0.2 | 2026-11-28 | Owner accepted the defaults in 3.15, 3.20, 7.3.4, 8.10 to 8.15 and 9.5 to 9.13. Inspection photos set to 5 to 10 (5.10, 5.13). Local database proposal aligned (C-13, C-21 to C-24) |
| 0.3 | 2026-11-28 | Owner ruling: the photo minimum and maximum (5.13) also apply to observations without an assignment and to resubmissions, counted on the whole set; a "Retake a clearer image" correction keeps at least the minimum (8.11) |
| 0.4 | 2026-11-28 | App behaviour added: one active assignment (3.27) and when Start or Continue is offered (3.28) |
| 0.5 | 2026-12-01 | Owner approved the manual pin for Inspections (C-12, 5.15) and limited corrections to Inspection observations; C-13 and C-14 marked ASSUMED; app behaviour added for Task completion (3.29, 4.21 to 4.24) |
| 0.6 | 2026-12-02 | Added section 8A: the correction handoff stated by the Review and Capture owners, compared line by line with the two documents (items 8.16 to 8.36, mark STATED, not accepted) and open items C-25 to C-31 (Correct division, the real photo-count rule, fixtures and OpenAPI, delivery of corrections, whether a first submission needs RevisionApplied, "Field notes" versus "Additional Notes", and the two documents' different after-resubmission flows). No other item changed |
| 0.6 note | 2026-12-02 | Batch 8 builds Review Requests on 8A as ASSUMED shapes against a labelled fake service (no endpoint, nothing sent). Wording: "Correction Requested", "Revision Submitted", "A reviewer is checking it." (9.6), label "Additional Notes". C-25 stays open |
| 0.7 | 2026-12-12 | Pilot scope P0/P1 and photo limits (1A, 5.10, 5.13, C-26); C-29 resolved; C-28 default; Upload Status note (9.1, 9.4); IDs: SYM, DIAG, DEV and ownership note (10); C-32 catalogue source. All STATED from the team lead, Review and Cases owners; nothing implemented. |
| 0.8 | 2026-12-15 | Section 1B, the Capture submission protocol (identifiers, capture context, counters, idempotency keys, local states, error handling, offline denial, receipts, written Mobile concurrence, open items), all PROPOSED; new mark PROPOSED; rows aligned: 6.27, 9.1, 10.14, 10.15. Nothing implemented; Capture has only conditional P0 design approval |
| 0.9 | 2026-12-20 | Section 1B aligned with the Capture API contract, Revision 7.3. Changed from 0.8: restart is now `POST .../restart` with `expectedExpiredGeneration` (was a `PUT` without `generation`); keys may also contain a period and the phone uses UUID v4; 403 `auth.forbidden` added; `auth.device_revoked` now stops sync for the device; an expired token is renewed and the request repeated; error table covers every code. Added: history and detail routes, version header format, receipt fields, restart flow, lost-response recovery, receipt reconciliation, quarantine recovery, authentication recovery, preserving the original (1B.11 to 1B.16). One Mobile position pending team lead confirmation (1B.10). All PROPOSED; nothing implemented |
