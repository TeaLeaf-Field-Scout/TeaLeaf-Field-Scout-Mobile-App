import { applyCaptureAction, captureReducer, initialCaptureState } from '../capture/captureReducer';
import type { CaptureAction } from '../capture/captureReducer';
import {
  acceptedLocationAccuracyClass,
  accuracyClassOfEvidence,
  candidateLocationAccuracyClass,
  isAutoAcceptedClass,
} from '../capture/locationPolicy';
import { LOCATION_ACCURACY_CLASSES } from '../capture/locationAccuracy';
import type { CapturedPhoto, LocationEvidence, LocationResult } from '../capture/ports';
import type { CaptureSession, CaptureState } from '../capture/session';

/**
 * P2: accepted locations and low-accuracy candidates (provisional policy). Pure reducer tests with fixed timestamps.
 */

const T0 = 1000;
const fix = (accuracyMeters: number | undefined, extra: Partial<LocationEvidence> = {}): LocationEvidence => ({
  latitude: 6.9271,
  longitude: 79.8612,
  ...(accuracyMeters === undefined ? {} : { accuracyMeters }),
  obtainedAt: 2000,
  deviceFixTime: 1900,
  source: 'device',
  ...extra,
});
const photo = (id: string): CapturedPhoto => ({ id, uri: `ref-${id}` });

// A manual pin needs an observation that an Inspection started (contract 5.15), so these sessions carry an assignment ID.
const start: CaptureAction = { type: 'start', sessionId: 's1', assignmentId: 'sample-inspection', now: T0 };
const run = (actions: CaptureAction[], from: CaptureState = initialCaptureState) =>
  actions.reduce<CaptureState>((state, action) => captureReducer(state, action), from);
const active = (state: CaptureState): CaptureSession => {
  if (state.kind !== 'active') throw new Error(`expected active, got ${state.kind}`);
  return state.session;
};
let n = 0;
const attempt = (result: LocationResult, now = 3000): CaptureAction[] => {
  n += 1;
  const attemptId = `a${n}`;
  return [
    { type: 'locationAttemptStarted', attemptId, now: now - 1 },
    { type: 'locationAttemptResolved', attemptId, result, now },
  ];
};
const located = (accuracy: number | undefined, extra?: Partial<LocationEvidence>): LocationResult => ({
  kind: 'located',
  evidence: fix(accuracy, extra),
});
const accept: CaptureAction = { type: 'locationCandidateAccepted', now: 7000 };

describe('A. automatically accepted fixes', () => {
  test.each([
    [0.5, 'EXCELLENT'],
    [10, 'EXCELLENT'],
    [10.0001, 'GOOD'],
    [20, 'GOOD'],
    [20.0001, 'FAIR'],
    [50, 'FAIR'],
  ] as const)('%p m is accepted and classified %s', (accuracy, expectedClass) => {
    const session = active(run([start, ...attempt(located(accuracy))]));
    expect(session.location).toEqual({ kind: 'located' });
    expect(session.locationEvidence).toEqual(fix(accuracy));
    expect(acceptedLocationAccuracyClass(session)).toBe(expectedClass);
    expect(candidateLocationAccuracyClass(session)).toBeNull();
  });

  test('a FAIR fix keeps its class so a later UI can show the moderate warning', () => {
    const session = active(run([start, ...attempt(located(35))]));
    expect(acceptedLocationAccuracyClass(session)).toBe('FAIR');
    expect(session.locationEvidence?.accuracyMeters).toBe(35); // the real value, never banded
  });
});

describe('B. POOR and VERY_POOR candidates', () => {
  test.each([
    [50.0001, 'POOR'],
    [75, 'POOR'],
    [100, 'POOR'],
    [100.0001, 'VERY_POOR'],
    [900, 'VERY_POOR'],
  ] as const)('a located %p m fix is held as a %s candidate and not accepted', (accuracy, expectedClass) => {
    const session = active(run([start, ...attempt(located(accuracy))]));
    expect(session.location).toEqual({ kind: 'lowAccuracy', candidate: fix(accuracy) });
    expect(session.locationEvidence).toBeNull();
    expect(candidateLocationAccuracyClass(session)).toBe(expectedClass);
    expect(acceptedLocationAccuracyClass(session)).toBeNull();
  });

  test('a lowAccuracy result from the port is always held as a candidate', () => {
    const session = active(run([start, ...attempt({ kind: 'lowAccuracy', evidence: fix(5) })]));
    expect(session.location).toEqual({ kind: 'lowAccuracy', candidate: fix(5) });
    expect(session.locationEvidence).toBeNull();
  });

  test('explicit acceptance makes the candidate the accepted location with its real accuracy', () => {
    const held = run([start, ...attempt(located(116.6))]);
    const result = applyCaptureAction(held, accept);
    expect(result.accepted).toBe(true);
    const session = active(result.state);
    expect(session.location).toEqual({ kind: 'located' });
    expect(session.locationEvidence).toEqual(fix(116.6));
    expect(acceptedLocationAccuracyClass(session)).toBe('VERY_POOR'); // class preserved for a later warning
    expect(candidateLocationAccuracyClass(session)).toBeNull();
    expect(session.updatedAt).toBe(7000);
  });

  test('acceptance does not touch photos, checks, step or camera', () => {
    const base = run([
      start,
      { type: 'photoAdded', photo: photo('a'), now: 1 },
      { type: 'photoCheckChanged', photoId: 'a', check: { kind: 'running' }, now: 2 },
      { type: 'goToStep', step: 'location', now: 3 },
      ...attempt(located(80)),
    ]);
    const after = active(captureReducer(base, accept));
    const before = active(base);
    expect(after.photos).toBe(before.photos);
    expect(after.checks).toBe(before.checks);
    expect(after.step).toBe('location');
    expect(after.id).toBe(before.id);
  });

  test('a candidate cannot be accepted twice (it is consumed)', () => {
    const accepted = run([start, ...attempt(located(80)), accept]);
    const again = applyCaptureAction(accepted, accept);
    expect(again.accepted).toBe(false);
    if (!again.accepted) expect(again.reason).toBe('noLocationCandidate');
    expect(again.state).toBe(accepted);
  });

  test.each([
    ['no session', initialCaptureState, 'noActiveSession'],
    ['a fresh session', run([start]), 'noLocationCandidate'],
    ['an attempt still requesting', run([start, { type: 'locationAttemptStarted', attemptId: 'x', now: 5 }]), 'noLocationCandidate'],
    ['an accepted good fix', run([start, ...attempt(located(5))]), 'noLocationCandidate'],
    ['a failed attempt', run([start, ...attempt({ kind: 'noFix' })]), 'noLocationCandidate'],
  ] as const)('accepting with %s is rejected and changes nothing', (_label, state, reason) => {
    const result = applyCaptureAction(state, accept);
    expect(result.accepted).toBe(false);
    if (!result.accepted) expect(result.reason).toBe(reason);
    expect(result.state).toBe(state);
  });

  test('a new attempt or a manual selection drops the candidate; accepting afterwards is rejected', () => {
    const held = run([start, ...attempt(located(300))]);
    const retrying = run([{ type: 'locationAttemptStarted', attemptId: 'r1', now: 6000 }], held);
    expect(active(retrying).location).toEqual({ kind: 'requesting', attemptId: 'r1' });
    expect(applyCaptureAction(retrying, accept).accepted).toBe(false);

    const pinned = run([{ type: 'manualLocationSelected', latitude: 7, longitude: 80, now: 6500 }], held);
    expect(active(pinned).location).toEqual({ kind: 'located' });
    expect(applyCaptureAction(pinned, accept).accepted).toBe(false);
  });

  test('a candidate of an invalid or manual evidence is never held (attempt fails, nothing stored)', () => {
    const manual = active(run([start, ...attempt({ kind: 'lowAccuracy', evidence: fix(undefined, { source: 'manual', deviceFixTime: undefined }) })]));
    expect(manual.location).toEqual({ kind: 'failed' });
    expect(manual.locationEvidence).toBeNull();
    const bad = active(run([start, ...attempt({ kind: 'located', evidence: fix(-3) })]));
    expect(bad.location).toEqual({ kind: 'failed' });
    expect(bad.locationEvidence).toBeNull();
  });
});

describe('C. retry preservation', () => {
  const accepted = () => run([start, ...attempt(located(8))]);

  test.each([
    [{ kind: 'noFix' }],
    [{ kind: 'timeout' }],
    [{ kind: 'gpsDisabled' }],
    [{ kind: 'permissionDenied' }],
    [{ kind: 'deviceUnavailable' }],
    [{ kind: 'failed' }],
  ] as unknown as LocationResult[])('a failed retry (%j) keeps the accepted location', result => {
    const before = accepted();
    const after = run(attempt(result, 6000), before);
    expect(active(after).locationEvidence).toBe(active(before).locationEvidence);
  });

  test.each([60, 100, 100.5, 500])('a %p m retry does not overwrite the accepted location; it waits as a candidate', accuracy => {
    const before = accepted();
    const after = active(run(attempt(located(accuracy), 6000), before));
    expect(after.locationEvidence).toBe(active(before).locationEvidence);
    expect(after.location).toEqual({ kind: 'lowAccuracy', candidate: fix(accuracy) });
  });

  test('explicitly accepting the poor retry then replaces the accepted location', () => {
    const after = active(run([...attempt(located(150), 6000), accept], accepted()));
    expect(after.locationEvidence).toEqual(fix(150));
  });

  test('a better retry replaces the accepted location (latest accepted fix wins)', () => {
    const first = run([start, ...attempt(located(40))]);
    const after = active(run(attempt(located(4, { latitude: 7.1, obtainedAt: 9000 }), 6000), first));
    expect(after.locationEvidence?.accuracyMeters).toBe(4);
    expect(after.locationEvidence?.latitude).toBe(7.1);
    expect(after.location).toEqual({ kind: 'located' });
  });

  test('a poor candidate then a failed retry: the accepted location is still the original', () => {
    const state = run([...attempt(located(300), 5000), ...attempt({ kind: 'timeout' }, 6000)], accepted());
    expect(active(state).locationEvidence).toEqual(fix(8));
    expect(active(state).location).toEqual({ kind: 'timeout' });
  });

  test('a stale answer cannot create a candidate or accepted location', () => {
    const base = run([start, { type: 'locationAttemptStarted', attemptId: 'old', now: 10 }, { type: 'locationAttemptStarted', attemptId: 'new', now: 11 }]);
    const result = applyCaptureAction(base, { type: 'locationAttemptResolved', attemptId: 'old', result: located(300), now: 12 });
    expect(result.accepted).toBe(false);
    expect(result.state).toBe(base);
  });
});

describe('D. UNKNOWN accuracy', () => {
  test.each([
    ['missing', undefined],
    ['zero', 0],
  ])('a device fix with %s accuracy is held as an UNKNOWN candidate, never accepted or EXCELLENT', (_label, accuracy) => {
    expect(accuracyClassOfEvidence(fix(accuracy))).toBe('UNKNOWN');
    const session = active(run([start, ...attempt(located(accuracy))]));
    expect(session.location).toEqual({ kind: 'lowAccuracy', candidate: fix(accuracy) });
    expect(session.locationEvidence).toBeNull();
    expect(candidateLocationAccuracyClass(session)).toBe('UNKNOWN');
    expect(acceptedLocationAccuracyClass(session)).toBeNull();
  });

  test('an UNKNOWN fix preserves a previously accepted location', () => {
    const before = run([start, ...attempt(located(8))]);
    const after = active(run(attempt(located(undefined), 6000), before));
    expect(after.locationEvidence).toBe(active(before).locationEvidence);
    expect(after.location).toEqual({ kind: 'lowAccuracy', candidate: fix(undefined) });
  });

  test('an UNKNOWN candidate can be explicitly accepted; the class stays UNKNOWN and accuracy is not defaulted', () => {
    const session = active(run([start, ...attempt(located(undefined)), accept]));
    expect(session.location).toEqual({ kind: 'located' });
    expect('accuracyMeters' in (session.locationEvidence as LocationEvidence)).toBe(false);
    expect(acceptedLocationAccuracyClass(session)).toBe('UNKNOWN');
    expect(candidateLocationAccuracyClass(session)).toBeNull();
  });

  test('the auto-acceptance rule per class', () => {
    const rule = Object.fromEntries(LOCATION_ACCURACY_CLASSES.map(c => [c, isAutoAcceptedClass(c)]));
    expect(rule).toEqual({ EXCELLENT: true, GOOD: true, FAIR: true, POOR: false, VERY_POOR: false, UNKNOWN: false });
  });
});

describe('E. state consistency', () => {
  test('a manual selection has no accuracy class (the policy covers device GPS only)', () => {
    const session = active(run([start, { type: 'manualLocationSelected', latitude: 7, longitude: 80, now: 5 }]));
    expect(acceptedLocationAccuracyClass(session)).toBeNull();
  });

  test('candidate and accepted state cannot disagree: a candidate exists only while the attempt is lowAccuracy', () => {
    const sequences: CaptureAction[][] = [
      [start, ...attempt(located(300))],
      [start, ...attempt(located(300)), accept],
      [start, ...attempt(located(5)), ...attempt(located(300))],
      [start, ...attempt(located(300)), ...attempt({ kind: 'noFix' })],
    ];
    for (const actions of sequences) {
      const session = active(run(actions));
      const hasCandidate = candidateLocationAccuracyClass(session) !== null;
      expect(hasCandidate).toBe(session.location.kind === 'lowAccuracy');
      if (session.location.kind === 'lowAccuracy') {
        expect(session.locationEvidence).not.toBe(session.location.candidate);
      }
    }
  });

  test('rejected and no-op transitions return the same state object; inputs are never mutated', () => {
    const held = run([start, ...attempt(located(300))]);
    const snapshot = JSON.stringify(held);
    run([accept], held);
    expect(JSON.stringify(held)).toBe(snapshot);
    const idle = applyCaptureAction(initialCaptureState, accept);
    expect(idle.state).toBe(initialCaptureState);
  });

  test('the reducer stays deterministic: the same actions give the same state', () => {
    const actions: CaptureAction[] = [
      start,
      { type: 'locationAttemptStarted', attemptId: 'd1', now: 1 },
      { type: 'locationAttemptResolved', attemptId: 'd1', result: located(200), now: 2 },
      accept,
    ];
    expect(run(actions)).toEqual(run(actions));
  });
});
