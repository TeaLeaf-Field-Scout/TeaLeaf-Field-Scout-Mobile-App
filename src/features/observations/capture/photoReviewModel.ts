import { outcomeOfCheck } from './photoCheckStatus';
import type { PhotoCheckStatus } from './photoCheckStatus';
import type { CaptureSession, PhotoReviewKind } from './session';

/**
 * Selectors for the photo quality review (Step 3, Image Quality Check). PURE: they read a session and answer plain
 * values, so the rules of "reviewed", "all reviewed" and "what next" are testable on their own.
 *
 * A photo is REVIEWED only when the worker settled the check result it has now (a `PhotoReview` exists). There is no
 * minimum or maximum photo count: with no photos there is nothing to review and nothing is required.
 */

export interface PhotoReviewItem {
  id: string;
  uri: string;
  /** Where the photo's check stands. */
  status: PhotoCheckStatus;
  /** The worker's decision on the current result, or `null` when none was made. */
  review: PhotoReviewKind | null;
  /** True when `review` is not null. */
  reviewed: boolean;
}

export interface PhotoReviewSummary {
  total: number;
  /** Photos with a finished check state (any outcome, including unable to check). */
  checked: number;
  reviewed: number;
  passed: number;
  needsImprovement: number;
  failed: number;
  unableToCheck: number;
  running: number;
  notChecked: number;
  /** Reviewed photos kept after a Failed result (explicit override). */
  overridden: number;
  /** Reviewed photos continued without a check (explicit acknowledgement). */
  acknowledged: number;
  /** Every photo has a finished check state (vacuously true with no photos). */
  allChecked: boolean;
  /** Every photo is reviewed (vacuously true with no photos). */
  allReviewed: boolean;
}

/** One item per photo, in the session's order. */
export function reviewItems(session: Pick<CaptureSession, 'photos' | 'checks' | 'reviews'>): PhotoReviewItem[] {
  return session.photos.items.map(photo => {
    const status = outcomeOfCheck(session.checks[photo.id]);
    // A decision only counts while the photo's check is finished (a defensive read: the reducer already drops stale ones).
    const finished = status !== 'notChecked' && status !== 'running';
    const review = finished ? (session.reviews[photo.id]?.kind ?? null) : null;
    return { id: photo.id, uri: photo.uri, status, review, reviewed: review !== null };
  });
}

export function summarizeReview(items: readonly PhotoReviewItem[]): PhotoReviewSummary {
  const count = (status: PhotoCheckStatus) => items.filter(item => item.status === status).length;
  const notChecked = count('notChecked');
  const running = count('running');
  const reviewed = items.filter(item => item.reviewed).length;
  return {
    total: items.length,
    checked: items.length - notChecked - running,
    reviewed,
    passed: count('passed'),
    needsImprovement: count('needsImprovement'),
    failed: count('failed'),
    unableToCheck: count('unableToCheck'),
    running,
    notChecked,
    overridden: items.filter(item => item.review === 'overridden').length,
    acknowledged: items.filter(item => item.review === 'acknowledged').length,
    allChecked: notChecked === 0 && running === 0,
    allReviewed: reviewed === items.length,
  };
}

/** The index of the first photo that is not reviewed, looking from `from` and then wrapping round. `-1` when all are reviewed. */
export function firstUnreviewedIndex(items: readonly PhotoReviewItem[], from = 0): number {
  const count = items.length;
  for (let step = 0; step < count; step += 1) {
    const at = (Math.max(0, from) + step) % count;
    if (!items[at].reviewed) {
      return at;
    }
  }
  return -1;
}

/** True when the worker has photos whose quality review is not finished (so the Photos step cannot be left yet). */
export function needsQualityReview(session: Pick<CaptureSession, 'photos' | 'checks' | 'reviews'>): boolean {
  const items = reviewItems(session);
  return items.length > 0 && !summarizeReview(items).allReviewed;
}
