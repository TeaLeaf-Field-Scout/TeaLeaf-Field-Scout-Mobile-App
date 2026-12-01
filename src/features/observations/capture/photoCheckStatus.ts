import type { QualityOutcome } from '../camera/quality/photoQualityTypes';
import type { PhotoCheckState, PhotoReviewKind } from './session';

/**
 * What the screens and the reducer need to know about one photo's check (Step 3, Image Quality Check). PURE: types and one
 * function, no React, no store, no port.
 */

/** What is shown for one photo. `notChecked` has no state yet; `running` is in progress. */
export type PhotoCheckStatus = QualityOutcome | 'notChecked' | 'running';

/**
 * The status of one photo's check state: a completed report gives its overall outcome; a check that could not be carried
 * out (`unavailable`, `deviceUnavailable`, `failed`) is `unableToCheck`, never a pass; no state is `notChecked`.
 */
export function outcomeOfCheck(check: PhotoCheckState | undefined): PhotoCheckStatus {
  if (check === undefined) {
    return 'notChecked';
  }
  switch (check.kind) {
    case 'running':
      return 'running';
    case 'completed':
      return check.report.outcome;
    default:
      return 'unableToCheck';
  }
}

/**
 * The ONLY review decision a finished check result allows (see `photoReviewed` in the reducer): a good or improvable result
 * may simply be used; a result that did not pass needs the worker's explicit override; a check that did not run needs an
 * explicit acknowledgement. `null` while the check has not finished (or does not exist): nothing can be reviewed yet.
 */
export function allowedReviewKind(check: PhotoCheckState | undefined): PhotoReviewKind | null {
  switch (outcomeOfCheck(check)) {
    case 'passed':
    case 'needsImprovement':
      return 'used';
    case 'failed':
      return 'overridden';
    case 'unableToCheck':
      return 'acknowledged';
    default:
      return null;
  }
}
