# Mobile P0, slices 1 and 2: API transport and the development sign-in

Date: 2026-12-22. Synthetic data only. **Nothing is sent automatically**: no route 1-5 call exists, and no screen calls the transport yet.

## What is built

| Piece | File | Notes |
|---|---|---|
| API base URL | `src/app/config/apiConfig.ts` | `null` in release. In debug it is loaded with a `__DEV__` `require` of `src/dev/api/devApiConfig.ts` (`http://127.0.0.1:3002`, the harness through `adb reverse`). The address string exists only under `src/dev`. |
| Transport | `src/services/api/apiClient.ts` | One JSON request, typed result `{ok, status, data}` or `{ok:false, failure}`. Uses the platform `fetch` and `AbortController`; no dependency. Refuses to send (`notSent`) when the base URL is null, the path is unsafe, or an authenticated call has no session. Timeout default 15 s (per call override). Sends `Authorization: Bearer` (from the session), `X-Correlation-Id` (a new UUID), `Idempotency-Key` only when the caller gives one. No retry, queue, timer, storage or logging. |
| Error classification | `src/services/api/apiErrors.ts` | Classes: `auth`, `definite`, `stateConflict`, `retryable`, `generic`, `notSent`. Decided from the response body `code` only. |
| Session holder | `src/features/auth/sessionPort.ts` | In memory only. `getSession()` is the public part (expiry, estate id, division id, user label), frozen, without the token. The token is available only through `getAccessToken()` (null once expired). |
| Sign-out | `src/features/auth/authStore.ts` | The store clears the session from its own subscription on any change from signed in to signed out (so `signOut` stays the pinned one-flag change `set({ signedIn: false })`, as `__tests__/homeProfile.test.tsx` requires), and `reset` clears it too. A sign-in the gate refuses (`restartRequired`) clears it too. Drafts, photos and the database are not touched (`localWork.ts` and the persistence code are unchanged). |
| Dev sign-in | `src/dev/auth/harnessAuthAdapter.ts`, installed by `installAuthDemo.ts` | Worker ID `dev-user-...` (a harness user) -> `POST /dev/token {user}`; any other Worker ID keeps the existing demo answer. The password is typed (the screen requires it) but never read, sent or stored. |

### Why a separate session port and no change to `SignInResult`
`SignInResult` stays `success | failed | unavailable | restartRequired`: the existing Login states already show every outcome, a token must not travel through a result object that screens and tests pass around, and release code keeps `unavailable`. The dev provider fills the session port and answers `success`. Mapping: harness 404/400 (unknown user) -> `failed`; harness down, timeout, 403, 5xx or an unusable answer -> `unavailable`.

## Error mapping (from the backend `error-registry.ts`; the backend code is the source of truth)

| Class | Codes | Rule for slice 6 |
|---|---|---|
| `auth`, `signInAgain` | `auth.session_invalid`, `auth.device_revoked`, `auth.token_missing`, `auth.token_malformed`, `auth.token_invalid`, `auth.token_expired` | Sign in again, no retry, keep the unsent data. No refresh endpoint is assumed. |
| `auth`, `notAllowed` | `auth.forbidden`, `auth.forbidden_role`, `auth.forbidden_scope` | Not allowed; no retry. |
| `definite` | `request_malformed`, `not_found`, `payload_too_large`, `unsupported_media_type`, `validation_failed`, `photo_count_out_of_range`, `capture_context_immutable`, `idempotency_key_reused`, `image_hash_mismatch`, `submission_incomplete` | The same request cannot succeed. |
| `stateConflict` | `manifest_changed`, `submission_generation_stale`, `submission_version_conflict`, `submission_already_finalized`, `submission_expired`, `submission_quarantined` | Read the receipt before doing anything (later slice). |
| `retryable` | `request_in_progress` (409), `rate_limited` (429), `auth.unavailable` (503), network failure, timeout | Same idempotency key, backoff; `retryAfterMs` from `Retry-After` (whole seconds), else `details.retryAfterSeconds`, capped at 5 minutes. |
| `generic` | unknown, missing, non-string or non-JSON code; `internal_error` (500); a 2xx whose body is not JSON (`bad_response`) | Not retried automatically. |
| `notSent` | `api_unavailable` (no base URL, unsafe path, no `fetch`), `no_session` | Nothing left the phone. |

## Rulings applied
- Backend code over the DTO draft. Differences: the draft mentions `auth.rate_limited` and `image_too_large` (renamed to `payload_too_large` in Rev 7.3); the backend registry has neither and uses `rate_limited`, which the draft calls "proposed" (no throttler is active); `internal_error` (500) is outside the registry; the harness `/dev/*` errors are `{error}`, not `{code}`, so only the dev sign-in looks at the status, for that one call.
- Release: no base URL, no dev provider, no `/dev/token`, no loopback address outside `src/dev` (checked by `__tests__/apiReleasePath.test.ts`). The existing guard in `__tests__/designKit.test.tsx` lists every file that loads or lives in `src/dev`; I added `apiConfig.ts`, `devApiConfig.ts` and `harnessAuthAdapter.ts` to it (a deliberate, reviewed list change).
- Estate and division come only from the session. The token and the password are never logged, stored or put into an error; a thrown platform error is dropped, never passed on.

## Open items
- Whether a metro release bundle really drops the two `__DEV__` branches was **not** checked (no Metro or Gradle run was allowed); it uses the same pattern the app already relies on.
- On-device check pending: `adb reverse tcp:3002 tcp:3002`, then sign in as `dev-user-1` with any password (harness running, `CAPTURE_DEV_HARNESS=1`).
- The session has an expiry but nothing reacts to it yet (no renewal; a refresh endpoint is not assumed). A 401 `auth.token_expired` is classified `signInAgain`; the screen behaviour belongs to a later slice.
- `getSession()` is not yet shown anywhere (no user label or scope on screen); no screen reads it.
- Upload, create, finalize, receipt, the outbox and the retry loop are later slices.
