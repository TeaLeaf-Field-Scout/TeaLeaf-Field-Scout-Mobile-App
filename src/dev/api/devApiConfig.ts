// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see src/app/config/apiConfig.ts).
/** The development harness, reached from the phone with `adb reverse tcp:3002 tcp:3002`. Loopback only, synthetic data only. */
export const DEV_API_BASE_URL = 'http://127.0.0.1:3002';

/** The development stand-in for the Identity service: the same harness (it answers `/dev/token`). */
export const DEV_IDENTITY_BASE_URL = 'http://127.0.0.1:3002';

/** The only hosts for which a debug build accepts plain `http` (the base URL policy takes this list; production code names none). */
export const DEV_ALLOWED_HTTP_HOSTS: readonly string[] = ['127.0.0.1', 'localhost'];
