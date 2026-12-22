# Mobile P0, slice 3: create the pending submission and read its receipt

Status: built, Jest/tsc green. **Not run on a device.** Synthetic data only. No upload, no finalize, no retry loop, no outbox, no persistence.

## What is built
| Part | File |
| --- | --- |
| Request mapper (pure) | `src/services/api/pendingSubmissionRequest.ts` |
| PROVISIONAL catalogue mapping (ONE file) | `src/services/api/provisionalCatalogueMapping.ts` |
| Receipt parser | `src/services/api/receipt.ts` |
| Service: `createPendingSubmission`, `getReceipt`, in-memory `PendingOperation` and `CreatedState` | `src/services/api/captureService.ts` |
| Read-only SHA-256 on the file wrapper (`sha256?`) | `src/services/camera/cameraFs.ts`, `loadCameraFs.ts` |
| One-photo switch `P0_SINGLE_PHOTO` | `src/app/config/photoPolicy.ts` |
| Dev trigger (DEBUG only) | `src/dev/api/CreateReceiptDevPanel.tsx`, loaded by `CaptureReviewScreen` through `__DEV__ ? require(...) : null` |

State is **in memory only** (lost on app close). The persistent outbox is slice 6.

## Wire format (from the backend code, not the DTO draft)
- **Route 1:** `PUT /api/v1/pending-submissions/{clientId}`. The `clientId` is in the **path only**; it must not be in the body (an unknown body key is 400).
- **Headers:** `Authorization: Bearer`, `Content-Type: application/json`, `Idempotency-Key` (lowercase UUID v4, required), `X-Correlation-Id`.
- **Body (initial create):** `estateId`, `divisionId`, `capturedAt`, `location{lat,lng,accuracyMeters,source:'device'}`, `catalogVersion`, `suspectedDiseaseId`, `symptomIds`, `severity`, optional `details`, optional `notes`, `images[1]{clientImageId,contentType:'image/jpeg',sizeBytes,sha256}`. No `generation`, no `expectedSubmissionVersion`.
- **Route 5:** `GET /api/v1/pending-submissions/{clientId}`. No body, no idempotency key. Same receipt shape as route 1 (201/200).
- Differences from DTO draft 6: scope ids are UUIDs (draft examples `EST-...`); route 1 requires a strict UUID v4 key; `expiresAt` can be `null` (finalized, pending row gone); expired receipts show image status `deleted`; no future check on `capturedAt`; no content-type allow-list at route 1; `details`/`notes` may be `null`; body errors are 400 (malformed) vs 422 (rule) per the DTO matrix.

## Rulings applied
1. Provisional catalogue mapping approved, kept in ONE file, pinned by a test, marked PROVISIONAL.
2. `severity` and the `details` values are lowercase (the draft example form); `suspectedDiseaseId` and `symptomIds` are the app codes verbatim; `catalogVersion` is `DEV-PROVISIONAL-0`.
3. `suspectedIssueOther`, `lesionColourOther`, `affectedAreaInput` are **not sent** (no DTO key).
4. `capturedAt` = submit-time now with the **submit-time** device offset (`Date#getTimezoneOffset`, `+05:30`, `Z` for UTC). It is **not** the capture-time offset. PROVISIONAL.
5. A manual location or a fix with no accuracy is refused (`locationNotDeviceFix`). The phone test needs a real device fix with accuracy.
6. Photo policy: `P0_SINGLE_PHOTO = true` makes the rule exactly 1 photo (replaces 5-10 for now, compat item 14). `false` restores 5-10. `TASK_PHOTO_CAP` stays 10. The mapper requires exactly one photo regardless of the switch (the backend rejects any other count).
7. Idempotency: one in-memory `PendingOperation` per session (`clientId`, `clientImageId`, key, body). A retry re-sends the same key and the same body. After a `definite` failure the key is fresh and the body rebuilt (`clientId` kept). Other classes keep the key. A `stateConflict` is never retried; read the receipt.
8. The receipt parser accepts `expiresAt: null`.
9. A missing or failing hash is the typed `hash_unavailable`. No JS hashing, no dependency.
10. `clientId` is in the path only.

## Tests
- Jest suites: `pendingSubmissionRequest`, `captureService` (mocked transport and a mocked `fetch` through the real client), `loadCameraFsHash`, `photoPolicySwitch`, `photoPolicyP0`, plus extensions of `apiReleasePath`, `designKit` and `capturePorts` (allow-lists).
- `jest.setup.js` mocks the policy to 5-10 for the older camera, capture and corrections UI suites (they test multi-photo UI). The shipped 1/1 value is tested in `photoPolicySwitch` and `photoPolicyP0`, which do not use that mock. Remove the block when 5-10 returns or those suites are rewritten.

## Release builds
No API base URL, no dev trigger, no harness strings: the panel is behind the guarded `require`, the service and mapper are imported only from `src/dev`, and `apiReleasePath.test.ts` pins this.

## Verify on the phone (in this order)
1. **`RNFS.hash(path, 'sha256')` works on the device.** It is unverified. If it fails, the panel shows `not sent (hash_unavailable)`. This is the first thing to check.
2. Real device fix with accuracy, one photo, a chosen issue and severity, then the dev action on the Review step (harness running, `adb reverse tcp:3002 tcp:3002`, signed in as a harness user): expect create 201 `evidence_pending`, then receipt 200 with the same generation and versions.
3. Press again: the same key and body replay (idempotent) with the same answer.
4. The hash and size match the file the later upload will send (slice 4).

## Open items
- **Approved catalogue ids needed** (`catalogVersion`, `suspectedDiseaseId`, `symptomIds`, `severity`, `details` values). Owner: Senuthi / the catalogue owner. Replace `provisionalCatalogueMapping.ts` and its pinning test.
- **A DTO key is needed** for `suspectedIssueOther`, `lesionColourOther` and the affected area.
- `capturedAt` has no capture-time source in the session (provisional: submit time).
- Compat item 14 (one photo vs 5-10) stays open until the owners decide.
- Slice 4 reads `CreatedState` (generation, manifest version, submission version, expiry, per-image state and ids, `clientImageId`).
