/**
 * @format
 *
 * Step 3, Image Quality Check, phase 3: the worker's REVIEW DECISIONS in the session (reducer) and the selectors that decide
 * "reviewed", "all reviewed" and "what next". Gating rules live here: a failed photo cannot be used without the explicit
 * override, an unchecked or still-running photo cannot be reviewed, and a decision never outlives the result it was made on.
 */
import { applyCaptureAction, captureReducer, initialCaptureState } from '../capture/captureReducer';
import type { CaptureAction } from '../capture/captureReducer';
import { allowedReviewKind } from '../capture/photoCheckStatus';
import { firstUnreviewedIndex, needsQualityReview, reviewItems, summarizeReview } from '../capture/photoReviewModel';
import type { CaptureSession, CaptureState, PhotoCheckState, PhotoReviewKind } from '../capture/session';
import type { QualityOutcome } from '../camera/quality/photoQualityTypes';
import { reportOf } from '../../../../test-utils/photoCheckFixtures';

const uri = (id: string) => `file:///photos/${id}.jpg`;
const photo = (id: string) => ({ id, uri: uri(id) });
const run = (actions: CaptureAction[], from: CaptureState = initialCaptureState) => actions.reduce<CaptureState>((state, action) => captureReducer(state, action), from);
const session = (state: CaptureState): CaptureSession => {
  if (state.kind !== 'active') throw new Error('expected active');
  return state.session;
};
const base = (...ids: string[]) =>
  run([{ type: 'start', sessionId: 's1', now: 1 }, ...ids.map((id, i): CaptureAction => ({ type: 'photoAdded', photo: photo(id), now: 2 + i }))]);
const done = (outcome: QualityOutcome): PhotoCheckState => ({ kind: 'completed', report: reportOf(outcome) });
const check = (state: CaptureState, id: string, result: PhotoCheckState) =>
  captureReducer(state, { type: 'photoCheckChanged', photoId: id, photoUri: uri(id), check: result, now: 20 });
const review = (state: CaptureState, id: string, kind: PhotoReviewKind) => applyCaptureAction(state, { type: 'photoReviewed', photoId: id, photoUri: uri(id), kind, now: 30 });
const reason = (t: ReturnType<typeof review>) => (t.accepted ? null : t.reason);

describe('which decision each result allows', () => {
  test.each([
    ['passed', 'used'],
    ['needsImprovement', 'used'],
    ['failed', 'overridden'],
    ['unableToCheck', 'acknowledged'],
  ] as const)('a %s result allows exactly %s', (outcome, kind) => {
    expect(allowedReviewKind(done(outcome))).toBe(kind);
  });

  test('a check that could not be carried out is acknowledged, a running or missing check allows nothing', () => {
    for (const kind of ['unavailable', 'deviceUnavailable', 'failed'] as const) {
      expect(allowedReviewKind({ kind } as PhotoCheckState)).toBe('acknowledged');
    }
    expect(allowedReviewKind({ kind: 'running' })).toBeNull();
    expect(allowedReviewKind(undefined)).toBeNull();
  });
});

describe('photoReviewed', () => {
  test.each([
    ['passed', 'used'],
    ['needsImprovement', 'used'],
    ['failed', 'overridden'],
    ['unableToCheck', 'acknowledged'],
  ] as const)('a %s photo can be settled as %s', (outcome, kind) => {
    const state = check(base('a'), 'a', done(outcome));
    const result = review(state, 'a', kind);
    expect(result.accepted).toBe(true);
    expect(session(result.state).reviews.a).toEqual({ kind });
  });

  test('a decision the result does not allow is rejected: a failed photo cannot simply be "used"', () => {
    const failed = check(base('a'), 'a', done('failed'));
    expect(reason(review(failed, 'a', 'used'))).toBe('invalidReview');
    expect(reason(review(failed, 'a', 'acknowledged'))).toBe('invalidReview');
    const unable = check(base('a'), 'a', done('unableToCheck'));
    expect(reason(review(unable, 'a', 'used'))).toBe('invalidReview');
    expect(reason(review(unable, 'a', 'overridden'))).toBe('invalidReview');
    const passed = check(base('a'), 'a', done('passed'));
    expect(reason(review(passed, 'a', 'overridden'))).toBe('invalidReview');
    expect(reason(review(passed, 'a', 'acknowledged'))).toBe('invalidReview');
    expect(session(failed).reviews).toEqual({});
  });

  test('a photo with no finished check cannot be reviewed (no check yet, or still running)', () => {
    expect(reason(review(base('a'), 'a', 'used'))).toBe('noPhotoCheck');
    expect(reason(review(check(base('a'), 'a', { kind: 'running' }), 'a', 'acknowledged'))).toBe('noPhotoCheck');
  });

  test('a check that did not run is settled by acknowledgement, whatever the port answered', () => {
    for (const kind of ['unavailable', 'deviceUnavailable', 'failed'] as const) {
      const state = check(base('a'), 'a', { kind } as PhotoCheckState);
      expect(review(state, 'a', 'acknowledged').accepted).toBe(true);
    }
  });

  test('an unknown photo is rejected, and so is a decision for a picture that was replaced (stale reference)', () => {
    const state = check(base('a'), 'a', done('passed'));
    expect(reason(applyCaptureAction(state, { type: 'photoReviewed', photoId: 'zzz', kind: 'used', now: 3 }))).toBe('unknownPhoto');
    expect(reason(applyCaptureAction(state, { type: 'photoReviewed', photoId: 'a', photoUri: uri('other'), kind: 'used', now: 3 }))).toBe('stalePhoto');
  });

  test('is rejected without an active session, leaving the state as it was', () => {
    const result = applyCaptureAction(initialCaptureState, { type: 'photoReviewed', photoId: 'a', kind: 'used', now: 1 });
    expect(result.accepted).toBe(false);
    expect(result.state).toBe(initialCaptureState);
  });

  test('never changes the photo list, the checks or the step', () => {
    const state = check(base('a', 'b'), 'a', done('passed'));
    const after = session(review(state, 'a', 'used').state);
    expect(after.photos).toEqual(session(state).photos);
    expect(after.checks).toEqual(session(state).checks);
    expect(after.step).toBe(session(state).step);
  });
});

describe('a decision belongs to the result it was made on', () => {
  const reviewed = () => review(check(base('a', 'b'), 'a', done('passed')), 'a', 'used').state;

  test('a new check state for the photo (a retry) drops the decision', () => {
    const next = check(reviewed(), 'a', { kind: 'running' });
    expect(session(next).reviews.a).toBeUndefined();
    expect(session(check(reviewed(), 'a', done('failed'))).reviews.a).toBeUndefined();
  });

  test('clearing the check, a retake (replace) and a removal drop it', () => {
    expect(session(captureReducer(reviewed(), { type: 'photoCheckCleared', photoId: 'a', now: 40 })).reviews.a).toBeUndefined();
    expect(session(captureReducer(reviewed(), { type: 'photoReplaced', photoId: 'a', photo: { id: 'a', uri: uri('a-retake') }, now: 40 })).reviews.a).toBeUndefined();
    expect(session(captureReducer(reviewed(), { type: 'photoRemoved', photoId: 'a', now: 40 })).reviews.a).toBeUndefined();
  });

  test('other photos keep their decisions', () => {
    let state = review(check(base('a', 'b'), 'b', done('failed')), 'b', 'overridden').state;
    state = check(state, 'a', done('passed'));
    state = review(state, 'a', 'used').state;
    state = captureReducer(state, { type: 'photoReplaced', photoId: 'a', photo: { id: 'a', uri: uri('a2') }, now: 50 });
    expect(session(state).reviews).toEqual({ b: { kind: 'overridden' } });
  });

  test('discarding the session leaves nothing behind', () => {
    expect(JSON.stringify(captureReducer(reviewed(), { type: 'discard', now: 60 }))).not.toMatch(/reviews|overridden/);
  });

  test('a new session starts with no decisions', () => {
    expect(session(base('a')).reviews).toEqual({});
  });
});

describe('the selectors', () => {
  const settled = (outcomes: Record<string, QualityOutcome | 'running' | 'none'>, reviewedIds: string[] = []) => {
    let state = base(...Object.keys(outcomes));
    for (const [id, outcome] of Object.entries(outcomes)) {
      if (outcome === 'none') continue;
      state = check(state, id, outcome === 'running' ? { kind: 'running' } : done(outcome));
    }
    for (const id of reviewedIds) {
      const allowed = allowedReviewKind(session(state).checks[id]);
      if (allowed) state = review(state, id, allowed).state;
    }
    return session(state);
  };

  test('reviewItems lists the photos in the session order with their status and decision', () => {
    const items = reviewItems(settled({ a: 'passed', b: 'failed', c: 'none', d: 'running' }, ['a']));
    expect(items.map(i => [i.id, i.status, i.review, i.reviewed])).toEqual([
      ['a', 'passed', 'used', true],
      ['b', 'failed', null, false],
      ['c', 'notChecked', null, false],
      ['d', 'running', null, false],
    ]);
    expect(items[0].uri).toBe(uri('a'));
  });

  test('summarizeReview counts every status and decision', () => {
    const summary = summarizeReview(reviewItems(settled({ a: 'passed', b: 'needsImprovement', c: 'failed', d: 'unableToCheck', e: 'none', f: 'running' }, ['a', 'b', 'c', 'd'])));
    expect(summary).toEqual({
      total: 6,
      checked: 4,
      reviewed: 4,
      passed: 1,
      needsImprovement: 1,
      failed: 1,
      unableToCheck: 1,
      running: 1,
      notChecked: 1,
      overridden: 1,
      acknowledged: 1,
      allChecked: false,
      allReviewed: false,
    });
  });

  test('allReviewed only when EVERY photo has its decision; allChecked when none is waiting or running', () => {
    const all = summarizeReview(reviewItems(settled({ a: 'passed', b: 'failed' }, ['a', 'b'])));
    expect(all).toMatchObject({ allChecked: true, allReviewed: true, reviewed: 2 });
    const partly = summarizeReview(reviewItems(settled({ a: 'passed', b: 'failed' }, ['a'])));
    expect(partly).toMatchObject({ allChecked: true, allReviewed: false });
  });

  test('with no photos there is nothing to review and nothing is required (no minimum photo count)', () => {
    const empty = session(base());
    const summary = summarizeReview(reviewItems(empty));
    expect(summary).toMatchObject({ total: 0, allChecked: true, allReviewed: true });
    expect(needsQualityReview(empty)).toBe(false);
  });

  test('needsQualityReview is true while any photo is unreviewed, and false once all are settled', () => {
    expect(needsQualityReview(settled({ a: 'passed' }))).toBe(true);
    expect(needsQualityReview(settled({ a: 'passed', b: 'none' }, ['a']))).toBe(true);
    expect(needsQualityReview(settled({ a: 'passed', b: 'unableToCheck' }, ['a', 'b']))).toBe(false);
  });

  test('a decision never counts for a photo whose check is not finished (defensive read)', () => {
    const odd: Pick<CaptureSession, 'photos' | 'checks' | 'reviews'> = {
      photos: { camera: { kind: 'notInitialized' }, items: [photo('a')] },
      checks: { a: { kind: 'running' } },
      reviews: { a: { kind: 'used' } },
    };
    expect(reviewItems(odd)[0]).toMatchObject({ status: 'running', reviewed: false, review: null });
  });

  test('firstUnreviewedIndex starts at the given position, wraps round, and is -1 when everything is reviewed', () => {
    const items = reviewItems(settled({ a: 'passed', b: 'passed', c: 'passed', d: 'passed' }, ['a', 'c']));
    expect(firstUnreviewedIndex(items, 0)).toBe(1);
    expect(firstUnreviewedIndex(items, 2)).toBe(3);
    expect(firstUnreviewedIndex(items, 4)).toBe(1); // wraps round past the end
    expect(firstUnreviewedIndex(items, -3)).toBe(1);
    const all = reviewItems(settled({ a: 'passed' }, ['a']));
    expect(firstUnreviewedIndex(all, 0)).toBe(-1);
    expect(firstUnreviewedIndex([], 0)).toBe(-1);
  });
});
