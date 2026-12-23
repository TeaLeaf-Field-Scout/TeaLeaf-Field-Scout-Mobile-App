import { API_BASE_URL } from '../../../app/config/apiConfig';

/**
 * Whether the real "Submit observation" action is offered (mobile P0 Submit slice). It is available ONLY when the app has an API base
 * URL, which today means a development build talking to the harness: a release build has no base URL (`API_BASE_URL` is null), so its
 * Review step is unchanged. This module imports no API layer, so it is safe to load everywhere; the Submit UI itself is loaded
 * through a `__DEV__` guarded `require` (see `CaptureStepScreens.tsx`).
 */
export const isSubmitAvailable = (): boolean => API_BASE_URL !== null;
