# Service base URLs (A-1, PROPOSED, local, not approved)

Synthetic values only. Nothing here is approved by the Team Leader; it may be adjusted or discarded.

## What exists
| Piece | File | Notes |
|---|---|---|
| Validator | `src/app/config/baseUrlPolicy.ts` | `validateBaseUrl(raw, { debug, debugHttpHosts })` returns the normalised address or `null`. Pure: no network, no storage, no host name of a development machine. |
| Configuration | `src/app/config/apiConfig.ts` | Exports `identityBaseUrl` and `captureBaseUrl` (each `string \| null`) and `API_BASE_URL = captureBaseUrl`. Each value is validated once, at load. |
| Debug addresses | `src/dev/api/devApiConfig.ts` | `DEV_API_BASE_URL`, `DEV_IDENTITY_BASE_URL`, `DEV_ALLOWED_HTTP_HOSTS`. Loaded only through the `__DEV__` `require`, so a release bundle holds none of them. |

## Rules
- Release: `https` with a host only. Anything else, and every missing value, is `null`. The transport then answers `notSent` / `api_unavailable` (the existing fail-closed path) and nothing leaves the phone.
- Debug: `https` is accepted; plain `http` only for the hosts listed in `DEV_ALLOWED_HTTP_HOSTS`.
- The scheme and the host are lower-cased before validation (`HTTPS://API.Example.test` is accepted as `https://api.example.test`). The path keeps its case; a trailing `/` is removed.
- Refused: user info, query, fragment, a port outside 1 to 65535, `..` or an empty segment in the path, whitespace or control characters, a host that starts or ends with `-` or `.`, any value that is not a string.
- An address injected into `createApiClient({ baseUrl })` is used as given (tests only). The app's own client always uses the validated `API_BASE_URL`.

## What the module expects (nothing is built for it)
A release build has no source for a real address yet. Choosing one (a build-time value, and who supplies it) needs the owner's approval. Whatever it is, its raw string must be passed to `validateBaseUrl` in `apiConfig.ts` with `debug: false`. A value that is not `https` stays `null`.

## Tests
`__tests__/baseUrlPolicy.test.ts` (table, including upper-case input and the release path with debug off, and the default client with `__DEV__` off and on). `__tests__/apiReleasePath.test.ts` still forbids loopback host names outside `src/dev`.
