# Mobile P0, slice 5: finalize (route 4), receipt (route 5) and the dev one-tap chain

Status: built, Jest/tsc green. **Not run on a device.** Synthetic data only. State is **in memory only**: the persistent outbox is slice 6, so nothing here survives closing the app. No background work, no persistence, no new non-dev screen.

## What is built
| Part | File |
| --- | --- |
| `finalizeSubmission`, finalize operation (key + body), lost-answer recovery, `getFinalizedState`, `progress` | `src/services/api/captureService.ts` |
| Finalize answer parser and the in-memory result model (`FinalizedState`) | `src/services/api/finalizeAnswer.ts` |
| Dev one-tap runner `runP0Chain` (create -> upload -> finalize -> receipt) | `src/services/api/p0Chain.ts` |
| Dev buttons "DEV: finalize + receipt" and "DEV: run whole P0 chain" | `src/dev/api/CreateReceiptDevPanel.tsx` (loaded only through the guarded `__DEV__` require on the Review step) |
| Test support (a stateful fake of the Capture API) | `test-support/fakeCaptureBackend.ts` |

## Wire format (from the backend code)
- **Route 4:** `POST /api/v1/pending-submissions/{clientId}/finalize` (`finalize.controller.ts:16,20`), `Idempotency-Key` required (`:23`), JSON body.
- **Body** (`finalize.request.ts:11,16-28`): exactly `{ generation, manifestVersion, submissionVersion }`, all integers >= 1. An unknown field is 400, a bad counter 422. A stale counter is not a shape error: it is the 409 of the precedence rules.
- **Answer** (`finalize.service.ts:18`, `docs/CAPTURE_B2_8_FINALIZE.md`): **201** first success, **200** on every replay, `{ observationId, revisionId, revisionNumber: 1, state: 'finalized', submittedAt, images: [{ clientImageId, imageId }] }`.
- **Refusals:** 404, 410 `submission_expired`, 409 `submission_generation_stale` / `manifest_changed` / `submission_version_conflict`, 422 `submission_quarantined` / `photo_count_out_of_range` / `submission_incomplete`, 409 `request_in_progress`, 422 `idempotency_key_reused`.
- **Receipt (route 5)** of a finalized submission: `state: 'finalized'`, `observationId`, `revisionId`, image `imageId`, `expiresAt` possibly `null`.

Differences from DTO draft 6: none in the shapes. The draft calls the ids opaque, so they are compared exactly and never parsed (the `OBS-` / `OBSR-` / `IMG-` prefixes are only what the harness happens to return). Behaviour the draft does not state: a finalized `clientId` finalized again with a **new** key answers 200 with the stored ids whatever the counters say; a refusal keeps its key reserved until the 30 s lease ends (so a definite error needs a fresh key); a create key replayed after finalize is 409 `submission_already_finalized`. The "observation business id (OBS-...)" is `observationId` itself: the backend sends no separate internal id.

## Rulings applied
1. **Not ready = no network call.** `finalizeSubmission` sends only when the kept state says `evidence_pending` and the image `validated` (from the verified upload, refreshed by every receipt read). Otherwise `notReady` (or `noCreate`).
2. **Idempotency.** One in-memory finalize operation per `clientId` keeps the key and the exact body. A retry, or pressing again after success, re-sends both (the replay, 200). A **definite** failure (`submission_incomplete`, `validation_failed`, `not_found`, `request_malformed`, `idempotency_key_reused`, `photo_count_out_of_range`...) drops it: the next call has a fresh key and a rebuilt body.
3. **Bounded retries** (3 sends, 1 s / 2 s backoff, `Retry-After` honoured, never a wait over 30 s), only for the `retryable` class. `auth` (401 `auth.session_invalid`, 403 `auth.device_revoked`, ...) stops at once and keeps the data; the same key finalizes after signing in again. A `stateConflict` is never retried.
4. **Lost-answer recovery.** After a network failure, a timeout, `request_in_progress`, a 5xx or a state conflict (such as `submission_already_finalized`) the receipt is read first. If it shows `finalized` with every id, the result is **success from the receipt** (`status: null`, `source: 'receipt'`). If it does not, a state conflict is returned with the receipt, and an ambiguous failure goes on with the bounded retry on the same key. If the receipt read itself fails the failure is returned with `receiptFailure`. Success is never claimed without a 2xx or a finalized receipt.
5. **After a 2xx** the receipt is read and must show the same finalized ids (`receiptCheck: 'confirmed'`); if it cannot be read the 2xx stands (`'unavailable'`); if it disagrees the result is `receipt_inconsistent`.
6. **Result model (memory):** `FinalizedState { clientId, state, observationId, revisionId, revisionNumber (null when from the receipt), submittedAt (null when from the receipt), images [{clientImageId, imageId}], source: 'created' | 'replay' | 'receipt' }`. The receipt parser still accepts `expiresAt: null`.
7. **No sensitive data** in any result or report (no token, coordinate, note or path), and nothing is logged.
8. **The chain runner** runs the four steps in order and stops at the first failure, reporting that step with status codes and ids. It adds no loop. A re-run skips what is already done in memory ("kept"): after a success it does **not** create a second submission; finalize re-sends the same key and body (HTTP 200 replay) and the receipt is read again. After a failure it resumes at the failed step.

## Tests
`finalizeSubmission` (request construction, 201 vs 200, not-ready, lost-answer recovery, every failure class, keys, bounds, no sensitive data), `p0Chain` (order, replay after success, stop at the first failure, resume, lost answer, no leaks), plus `apiReleasePath` extensions (finalize and the runner only in `services/api` and `src/dev`; no harness strings). Release builds still have no API base URL, no dev panel and no harness strings.

## Verify on the phone
Slice 3 and 4 checks still come first: `RNFS.hash` works, and **`xhr.send({uri})` sends a correct `Content-Length`** (else the upload is 400). Then, new in this slice: finalize answers 201 with `OBS-` / `OBSR-` / `IMG-` ids; the receipt then shows `finalized` with the same ids; pressing again gives HTTP 200 replay and no second observation.

## The Friday phone test (exact steps)
Preparation (on the PC, by you): start the Capture dev harness (`CAPTURE_DEV_HARNESS=1`, loopback only, `capture_db` prepared as in `CAPTURE_B2_D_DEV_ENTRYPOINT.md`), then run `adb reverse tcp:3002 tcp:3002`. Install the debug build. Do not toggle airplane mode, mobile data or the hotspot.

1. Sign in with Worker ID `dev-user-1` (any password). A wrong Worker ID is the demo sign-in and has no session.
2. Start a new observation. Location step: get a **device GPS fix with accuracy** (a manual point is refused: `locationNotDeviceFix`).
3. Photos step: take **exactly one** photo (the one-photo rule is on).
4. Disease & Symptoms: choose a Suspected Issue and a Severity (required), anything else optional.
5. Go to Validation, then Review & Submit. At the bottom of the Review step find the **DEV** block.
6. Tap **DEV: run whole P0 chain**. Expect four lines: `PASS create` (HTTP 201 `evidence_pending`), `PASS upload` (HTTP 200 `image=validated`), `PASS finalize` (HTTP 201 created, an `OBS-` observation, an `OBSR-` revision, an `IMG-` image), `PASS receipt` (state `finalized`, the same observation), then `CHAIN: ALL PASS`.
7. Tap it **again**: expect create and upload `(kept)`, finalize `HTTP 200 replay` with the **same** ids, receipt PASS. No second observation.
8. If a step fails, note its line (class, code, status) and stop. The first suspects, in order: `not sent (hash_unavailable)` (RNFS hash), upload HTTP 400 `request_malformed` (Content-Length), upload 415 (Content-Type).
9. Optional step-by-step check instead of step 6: the buttons **DEV: create + receipt**, **DEV: upload photo + receipt**, **DEV: finalize + receipt**, in that order.
10. Optional: stop the harness during step 6's upload or finalize, restart it, and tap the chain again: it resumes at the failed step with the same keys (a lost finalize answer is recovered from the receipt).

## Open items
- Unverified on a device: RNFS hash and read, `xhr.send({uri})` `Content-Length` and `Content-Type`, upload time of a real photo, the receipt-after-finalize on the phone.
- The retry values (3 attempts, 1/2 s, 30 s cap) are provisional. A same-key retry can meet `request_in_progress` until the lease ends (30 s for finalize, 120 s for upload).
- `revisionNumber` and `submittedAt` are unknown when the result is recovered from the receipt (ids are never parsed).
- Persistence of any of this state (a restart loses the keys and ids) is slice 6.
- Earlier open items stand: approved catalogue ids, a DTO key for the three omitted details fields, one photo vs 5-10 (`MOBILE_P0_CREATE.md`).
