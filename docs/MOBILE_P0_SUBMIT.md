# Mobile P0, Submit slice: "Submit observation" on the Review step

Status: built, Jest/tsc green, **not run on a device**. Development builds only. State is in memory (outbox is slice 6).

## What the worker sees (Review & Submit, dev build with an API base URL)
- **Ready:** "Submit observation" button. Disabled, with the reasons listed, until details are valid, the photo count is right and a device location is recorded.
- **Running:** one live-announced line: Creating your observation… / Uploading the photo… / Finalizing… / Confirming… Back (footer, App Bar, Android system Back, swipe) and Discard are blocked.
- **Success:** "Observation submitted" (or "Already submitted" on a replay), the `OBS-` id, the `OBSR-` id, receipt state "Finalized", and **Done**. Done discards the session and its staged photo, and is offered only after a confirmed finalized receipt.
- **Error:** a sentence chosen by the failure kind (`submitErrors.ts`), never a code, status, token, coordinate, note or path. The session, photo and details are kept.

| Kind | Retry button | Notes |
| --- | --- | --- |
| signIn | no | "Your sign-in has ended. Sign out and sign in again to continue. Unsent work in this build may be cleared." |
| notAllowed | no | |
| fix (definite, local refusals) | yes | next send uses a fresh key (service behaviour) |
| conflict (expired, quarantined, finalized, stale) | no | start a new observation |
| tryAgain (network, timeout, 5xx) | yes | same key and body |
| unavailable | no | no base URL / not sent |
| verify (answer or receipt mismatch) | yes | the next press reads the receipt first |

## Files
- `src/features/observations/submit/`: `submitGate.ts` (plain import, no API layer), `submitUi.ts` (types), `submitErrors.ts`, `useSubmitObservation.ts`, `SubmitHost.tsx` (the last three import the API layer).
- `CaptureStepScreens.tsx`: loads `SubmitHost` only through `__DEV__ ? require(...) : null`; the DEV panel stays below the real button.
- `captureWizard.tsx`: additive `primaryAction`, `locked`, `hideBack` props; a locked layout swallows every Back.
- `p0Chain.ts`: additive `onProgress`, typed `failure` per failed step, `finalized`/`finalizeStatus`/`receiptState` on success. `captureService.ts`: `finalizedFor(sessionId)`.
- i18n: `submit.*` in en, si, ta.

## Release exclusion
The gate is `API_BASE_URL !== null` (null in release). `SubmitHost`, the hook and the error map are reachable only through the guarded `require`, so a release bundle contains neither the API layer nor the provisional catalogue through this path. `__tests__/apiReleasePath.test.ts` checks: the guarded require shape; no unguarded import of the three API-importing modules outside `submit/`; the screens import only `submitGate` and `submitUi`; `submit/` imports nothing from `src/dev` and has no harness string, loopback address, dev token path, logging or storage.

## Known limitations
- si/ta copy is a draft and needs native review.
- A restart loses keys, ids and the operation (slice 6); a submit killed mid-way can only be checked by submitting again (the receipt is read).
- Expired sign-in has no keep-the-draft re-auth path; sign-out may clear unsent work.
- Not verified on a device: the footer with the keyboard open (the Review step has no text field, so the keyboard-open layout is unchanged), Android Back during a run, the `Content-Length` and hash checks from slices 3-4.
- Jest turns the gate off by default (`jest.setup.js`) so the older Review tests keep describing the read-only view.
