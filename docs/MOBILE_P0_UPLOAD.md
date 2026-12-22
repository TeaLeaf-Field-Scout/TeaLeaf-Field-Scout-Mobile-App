# Mobile P0, slice 4: upload the one photo (route 3) and read the receipt

Status: built, Jest/tsc green. **Not run on a device.** Synthetic data only. No finalize, no persistence, no outbox, no background transfer. State is in memory only (the persistent outbox is slice 6).

## What is built
| Part | File |
| --- | --- |
| File body in the transport (XHR `send({uri})`); JSON path unchanged | `src/services/api/apiClient.ts` (`file`, `headers`, `xhr` dependency) |
| Pre-send checks (read only) | `src/services/api/uploadPrecheck.ts` |
| `uploadPhoto`, upload keys, bounded retry, receipt verification, `UploadedState` | `src/services/api/captureService.ts` |
| Dev "Upload" action (DEBUG only) | `src/dev/api/CreateReceiptDevPanel.tsx` |
| Doc | this file |

## Wire format (from the backend code)
- **Route 3:** `PUT /api/v1/pending-submissions/{clientId}/images/{clientImageId}` (`upload.controller.ts:14,18`).
- **Required headers** (`:21`): `Idempotency-Key`, `X-Generation`, `X-Manifest-Version`, plus `Authorization` and `X-Correlation-Id`. `Content-Type` is exactly `image/jpeg` (no parameters, `upload.request.ts:15`). `Content-Length` must be one canonical integer (else 400 `request_malformed`), at most 15 MiB (else 413), and equal to the declared `sizeBytes` (else 422 `image_hash_mismatch`).
- **Body:** the raw file. The backend measures size and SHA-256 (mismatch: 422 `image_hash_mismatch`) and checks the first bytes `FF D8 FF`.
- **200 answer:** `{clientImageId, status:'validated', sizeBytes, sha256, generation, manifestVersion}`.
- **Refusals:** 404, 409 `submission_generation_stale` / `manifest_changed` / `submission_already_finalized`, 410 `submission_expired`, 422 `submission_quarantined`, 413, 415, 400.

Differences from DTO draft 6: `Content-Length` must also be present and canonical; a `Content-Type` with parameters is 415; any header type/length that differs from the declaration is 422 `image_hash_mismatch`; the error matrix says a hash mismatch is retryable with the same key, but the backend keeps a failed key reserved until its lease ends (120 s for uploads, 30 s for JSON), so a fresh key is used after a definite error; the route 3 key format is looser (16-128 characters) than route 1 (UUID v4), a UUID v4 is sent either way; re-uploading a validated photo replaces the evidence (backend open item 5).

## How the file is sent, and the transport change
The React Native `fetch` polyfill cannot send a file body (it turns `{uri}` into text). So `apiClient.request` takes an optional `file: {uri, contentType}` and, only then, sends with `XMLHttpRequest.send({uri})`, wrapped so the same response path serves both: same base URL and path rules, `Authorization` from the session, `X-Correlation-Id`, `Idempotency-Key`, timeout (the deadline aborts the XHR), and the same classification by response `code`. Only the two version headers are accepted as extra headers, as plain integers. A `body` together with a `file`, a non-`file://` uri or a `..` in it is refused with no send. The JSON path and every existing `apiClient` test are unchanged.

## Rulings applied
1. **Pre-send checks, no network:** file exists, size equals the manifest and is within 15 MiB, JPEG signature, and the SHA-256 is unchanged since the create. Typed failures: `file_missing`, `size_mismatch`, `too_large`, `not_jpeg`, `hash_changed`, `hash_unavailable`, `photo_unreadable`.
2. **Idempotency:** one upload key per (clientId, clientImageId, generation, manifestVersion), kept in memory. A retry reuses it. A `definite` failure (413, 415, `image_hash_mismatch`, 400, 404...) rotates it, used by the next explicit call.
3. **Bounded retries:** at most 3 sends per call, only for the `retryable` class (network, timeout, `request_in_progress`, `rate_limited`, `auth.unavailable`), waiting `Retry-After` or 1 s / 2 s, never more than 30 s (a longer wait is returned to the caller). `auth` and `generic` are not retried.
4. **A state conflict is never retried:** `manifest_changed`, stale generation, `submission_expired`, `submission_quarantined`, `submission_already_finalized`. The receipt is read and returned with the failure.
5. **401/403:** `auth` class (sign in again / not allowed), no retry, all data kept.
6. **A network failure or timeout mid-upload:** retryable; the file is never deleted, moved or written (the code only reads it; a test and the static test pin this).
7. **After a 200:** the answer must match the manifest and the kept state; then the receipt is read and must show the image `validated`, state `evidence_pending`, the same generation, manifest version and submission version. Otherwise `answer_inconsistent` / `receipt_inconsistent`. On success `UploadedState` keeps `clientId`, `clientImageId`, generation, manifest version, submission version, state, images and `readyToFinalize` for slice 5. The image `imageId` stays `null` until finalize.
8. **Dev panel:** an "Upload photo + receipt" button, enabled after a successful create; it shows status, state and ids, never a token.

## Tests
`apiClientFile`, `uploadPrecheck`, `uploadPhoto` (new), and extensions of `apiReleasePath` (upload only in `services/api` and `src/dev`; harness strings; read-only file access). The release build still has no API base URL, no dev panel and no harness strings.

## Verify on the phone (in this order)
1. **Does `xhr.send({uri})` send a `Content-Length` equal to the file size** (not chunked)? If not, the backend answers 400 `request_malformed`. Check this first.
2. The sent `Content-Type` is exactly `image/jpeg` (no `; charset` added), or the answer is 415.
3. `RNFS.hash(path, 'sha256')` and the 3-byte `read(..., 'base64')` work on the staged file (the pre-check needs both; the hash was already the first check of slice 3).
4. A real photo of up to a few MiB finishes within the 120 s timeout over the `adb reverse` link.
5. Upload, then the receipt shows the image `validated` with generation, manifest and submission version unchanged.
6. Pressing Upload again replays the stored 200 (same key) and the receipt check passes again.
7. A mid-upload interruption (harness stopped) leaves the photo file in place, and a later press succeeds or reports a retryable failure.

## Open items
- Unverified `Content-Length` behaviour of `xhr.send({uri})` (above). If it fails, the transport needs another way to know the length, which would need an owner decision.
- Upload retry waits are provisional (3 attempts, 1/2 s backoff, 30 s cap).
- A timed-out upload followed by a same-key retry can meet 409 `request_in_progress` until the 120 s lease ends; the bounded retry may not outlast it, so the user presses again later.
- Slice 5 reads `UploadedState`.
- Approved catalogue ids, a DTO key for the three omitted details fields and the one-photo vs 5-10 decision stay open (see `MOBILE_P0_CREATE.md`).
