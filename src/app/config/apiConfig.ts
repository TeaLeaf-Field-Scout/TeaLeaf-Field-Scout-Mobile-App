/**
 * The Capture API base URL (mobile P0, slice 1).
 *
 * RELEASE: `null`. A release build has no API base URL, and the transport refuses to send while it is `null`.
 * DEBUG: the address of the development harness reached through `adb reverse`. The address itself lives in `src/dev/api` and is
 * loaded with `require` inside the `__DEV__` check (the same pattern as the Design Kit and the demo sign-in), so a release bundle
 * contains neither the address nor the module.
 */
export const API_BASE_URL: string | null = __DEV__
  ? (require('../../dev/api/devApiConfig') as typeof import('../../dev/api/devApiConfig')).DEV_API_BASE_URL
  : null;
