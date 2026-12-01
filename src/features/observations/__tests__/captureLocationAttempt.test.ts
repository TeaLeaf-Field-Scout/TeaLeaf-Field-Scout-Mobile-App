import { applyCaptureAction, captureReducer, initialCaptureState } from '../capture/captureReducer';
import type { CaptureAction } from '../capture/captureReducer';
import type { CapturedPhoto, LocationEvidence, LocationResult } from '../capture/ports';
import type { CaptureSession, CaptureState } from '../capture/session';
import {
  getCaptureState,
  resetCaptureSession,
  resolveLocationAttempt,
  startCaptureSession,
  startLocationAttempt,
} from '../capture/useCaptureSession';
import { passedReport } from '../../../../test-utils/photoCheckFixtures';

/**
 * F3.3-A1: location attempt identity and stale-result protection. Deterministic
 * ids and times; no GPS, permission, timer or network.
 */

const DEVICE_A: LocationEvidence = { latitude: 6.9, longitude: 79.8, accuracyMeters: 8, obtainedAt: 2000, deviceFixTime: 1900, source: 'device' };
const DEVICE_B: LocationEvidence = { latitude: 7.3, longitude: 80.6, accuracyMeters: 5, obtainedAt: 9000, deviceFixTime: 8800, source: 'device' };
const photo = (id: string): CapturedPhoto => ({ id, uri: `ref-${id}` });

// A manual pin needs an observation that an Inspection started (contract 5.15), so these sessions carry an assignment ID.
const start: CaptureAction = { type: 'start', sessionId: 's1', assignmentId: 'sample-inspection', now: 1000 };
const run = (actions: CaptureAction[], from: CaptureState = initialCaptureState) =>
  actions.reduce<CaptureState>((state, action) => captureReducer(state, action), from);
const active = (state: CaptureState): CaptureSession => {
  if (state.kind !== 'active') throw new Error(`expected active, got ${state.kind}`);
  return state.session;
};
const begin = (attemptId: string, now = 10): CaptureAction => ({ type: 'locationAttemptStarted', attemptId, now });
const resolve = (attemptId: string, result: LocationResult, now = 20): CaptureAction => ({
  type: 'locationAttemptResolved',
  attemptId,
  result,
  now,
});
const located = (evidence: LocationEvidence): LocationResult => ({ kind: 'located', evidence });
const manual = (latitude = 5, longitude = 6, now = 15): CaptureAction => ({ type: 'manualLocationSelected', latitude, longitude, now });
/** A session with photos, a check and valid device evidence from a finished attempt "base". */
const withEvidence = (): CaptureState =>
  run([
    start,
    { type: 'photoAdded', photo: photo('a'), now: 1 },
    { type: 'photoCheckChanged', photoId: 'a', check: { kind: 'completed', report: passedReport() }, now: 2 },
    begin('base'),
    resolve('base', located(DEVICE_A)),
  ]);

describe('attempt identity', () => {
  test('the requesting state retains the attempt id it was started with', () => {
    expect(active(run([start, begin('a1')])).location).toEqual({ kind: 'requesting', attemptId: 'a1' });
    expect(active(run([start, begin('a2')])).location).toEqual({ kind: 'requesting', attemptId: 'a2' });
  });

  test('a result with the correct id is accepted', () => {
    const result = applyCaptureAction(run([start, begin('a1')]), resolve('a1', located(DEVICE_A)));
    expect(result.accepted).toBe(true);
    expect(active(result.state).location).toEqual({ kind: 'located' });
    expect(active(result.state).locationEvidence).toEqual(DEVICE_A);
  });

  test('a result with an incorrect id is ignored: the state is the same object', () => {
    const before = run([start, begin('a1')]);
    const result = applyCaptureAction(before, resolve('other', located(DEVICE_A)));
    expect(result).toMatchObject({ accepted: false, reason: 'staleLocationAttempt' });
    expect(result.state).toBe(before);
  });

  test('a result with no matching active request is ignored (never started, already answered, or a different id)', () => {
    const fresh = run([start]);
    const never = applyCaptureAction(fresh, resolve('a1', { kind: 'failed' }));
    expect(never).toMatchObject({ accepted: false, reason: 'noLocationAttempt' });
    expect(never.state).toBe(fresh);
    const answered = run([start, begin('a1'), resolve('a1', { kind: 'failed' })]);
    const again = applyCaptureAction(answered, resolve('a1', located(DEVICE_A)));
    expect(again).toMatchObject({ accepted: false, reason: 'noLocationAttempt' });
    expect(again.state).toBe(answered);
  });

  test('an empty id, or the id already running, cannot start an attempt', () => {
    const running = run([start, begin('a1')]);
    for (const attemptId of ['', 'a1']) {
      const result = applyCaptureAction(running, begin(attemptId));
      expect(result).toMatchObject({ accepted: false, reason: 'invalidAttemptId' });
      expect(result.state).toBe(running);
    }
    const noId = applyCaptureAction(running, { type: 'locationAttemptStarted', now: 1 } as unknown as CaptureAction);
    expect(noId).toMatchObject({ accepted: false, reason: 'invalidAttemptId' });
  });

  test('the reducer generates no id and reads no clock: same actions, same state', () => {
    const actions = [start, begin('a1'), begin('a2'), resolve('a2', located(DEVICE_B))];
    expect(run(actions)).toEqual(run(actions));
  });
});

describe('consecutive attempts', () => {
  const twoStarted = () => run([start, begin('A', 10), begin('B', 11)]);

  test('B replaces A as the active attempt', () => {
    expect(active(twoStarted()).location).toEqual({ kind: 'requesting', attemptId: 'B' });
  });

  test('A resolving late is ignored', () => {
    const before = twoStarted();
    const result = applyCaptureAction(before, resolve('A', located(DEVICE_A)));
    expect(result).toMatchObject({ accepted: false, reason: 'staleLocationAttempt' });
    expect(result.state).toBe(before);
    expect(active(result.state).locationEvidence).toBeNull();
  });

  test('B resolving afterwards is accepted', () => {
    const state = run([resolve('A', located(DEVICE_A)), resolve('B', located(DEVICE_B))], twoStarted());
    expect(active(state).location).toEqual({ kind: 'located' });
    expect(active(state).locationEvidence).toEqual(DEVICE_B);
  });

  test('a late FAILURE from A cannot replace B\'s state', () => {
    const before = twoStarted();
    const after = run([resolve('A', { kind: 'permissionDenied' })], before);
    expect(after).toBe(before);
    expect(active(after).location).toEqual({ kind: 'requesting', attemptId: 'B' });
  });

  test('a late SUCCESS from A cannot replace B\'s evidence (or the evidence B already stored)', () => {
    const after = run([resolve('B', located(DEVICE_B)), resolve('A', located(DEVICE_A))], twoStarted());
    expect(active(after).locationEvidence).toEqual(DEVICE_B);
    expect(active(after).location).toEqual({ kind: 'located' });
  });

  test('an old id can never resolve a later attempt, even after several restarts', () => {
    const state = run([start, begin('A'), begin('B'), begin('C')]);
    for (const old of ['A', 'B']) {
      const result = applyCaptureAction(state, resolve(old, located(DEVICE_A)));
      expect(result).toMatchObject({ accepted: false, reason: 'staleLocationAttempt' });
    }
    expect(active(run([resolve('C', located(DEVICE_B))], state)).locationEvidence).toEqual(DEVICE_B);
  });

  test('starting B keeps existing evidence, photos and checks', () => {
    const before = withEvidence();
    const after = run([begin('A', 30), begin('B', 31)], before);
    expect(active(after).locationEvidence).toBe(active(before).locationEvidence);
    expect(active(after).photos).toBe(active(before).photos);
    expect(active(after).checks).toBe(active(before).checks);
  });
});

describe('manual selection invalidates the active attempt', () => {
  const pending = () => run([start, begin('A'), manual()]);

  test('the active attempt ends: nothing is requesting any more', () => {
    expect(active(pending()).location).toEqual({ kind: 'located' });
    expect(active(pending()).locationEvidence).toEqual({ latitude: 5, longitude: 6, obtainedAt: 15, source: 'manual' });
  });

  test('a late GPS success after the selection is ignored', () => {
    const before = pending();
    const result = applyCaptureAction(before, resolve('A', located(DEVICE_A)));
    expect(result).toMatchObject({ accepted: false, reason: 'noLocationAttempt' });
    expect(result.state).toBe(before);
  });

  test('a late GPS failure after the selection is ignored', () => {
    const before = pending();
    for (const result of [{ kind: 'failed' }, { kind: 'noFix' }, { kind: 'gpsDisabled' }, { kind: 'permissionDenied' }] as LocationResult[]) {
      expect(applyCaptureAction(before, resolve('A', result)).state).toBe(before);
    }
  });

  test('the manual evidence is unchanged after every stale result', () => {
    const base = pending();
    const manualEvidence = active(base).locationEvidence;
    const after = run(
      [resolve('A', located(DEVICE_A)), resolve('A', { kind: 'failed' }), resolve('A', { kind: 'lowAccuracy', evidence: DEVICE_A })],
      base,
    );
    expect(active(after).locationEvidence).toBe(manualEvidence);
    expect(active(after).locationEvidence?.source).toBe('manual');
  });

  test('an attempt started BEFORE the selection stays stale when a new attempt starts after it', () => {
    const state = run([start, begin('A'), manual(), begin('B')]);
    const stale = applyCaptureAction(state, resolve('A', located(DEVICE_A)));
    expect(stale).toMatchObject({ accepted: false, reason: 'staleLocationAttempt' });
    expect(active(stale.state).locationEvidence?.source).toBe('manual');
    // The new attempt B is still valid and may replace the pin, by its own result.
    expect(active(run([resolve('B', located(DEVICE_B))], state)).locationEvidence?.source).toBe('device');
  });

  test('an invalid manual selection does not end the active attempt', () => {
    const running = run([start, begin('A')]);
    const rejected = applyCaptureAction(running, manual(999, 6));
    expect(rejected).toMatchObject({ accepted: false, reason: 'invalidLocation' });
    expect(rejected.state).toBe(running);
    expect(active(run([resolve('A', located(DEVICE_A))], running)).locationEvidence).toEqual(DEVICE_A);
  });
});

describe('evidence and session preservation', () => {
  test('starting a retry preserves existing evidence', () => {
    const before = withEvidence();
    expect(active(run([begin('retry')], before)).locationEvidence).toEqual(DEVICE_A);
  });

  test('stale results preserve existing evidence', () => {
    const before = run([begin('retry')], withEvidence());
    for (const result of [located(DEVICE_B), { kind: 'failed' }, { kind: 'noFix' }] as LocationResult[]) {
      expect(applyCaptureAction(before, resolve('base', result)).state).toBe(before);
    }
    expect(active(before).locationEvidence).toEqual(DEVICE_A);
  });

  test('a failed CURRENT attempt preserves existing evidence', () => {
    const after = run([begin('retry'), resolve('retry', { kind: 'failed' })], withEvidence());
    expect(active(after).locationEvidence).toEqual(DEVICE_A);
    expect(active(after).location).toEqual({ kind: 'failed' });
  });

  test('photos, checks and unrelated session fields are unchanged by attempts, stale results and selections', () => {
    const base = withEvidence();
    const before = active(base);
    const after = active(
      run(
        [begin('A', 30), begin('B', 31), resolve('A', located(DEVICE_B)), resolve('B', { kind: 'noFix' }), begin('C', 32), manual(1, 2, 33), resolve('C', located(DEVICE_B))],
        base,
      ),
    );
    expect(after.photos).toBe(before.photos);
    expect(after.checks).toBe(before.checks);
    expect(after.id).toBe(before.id);
    expect(after.step).toBe(before.step);
    expect(after.createdAt).toBe(before.createdAt);
  });

  test('manual evidence validation and timestamps are unchanged', () => {
    const state = run([start, begin('A'), manual(6.5, 80.1, 4242)]);
    expect(active(state).locationEvidence).toEqual({ latitude: 6.5, longitude: 80.1, obtainedAt: 4242, source: 'manual' });
    expect(active(state).locationEvidence && 'deviceFixTime' in (active(state).locationEvidence as object)).toBe(false);
    expect(applyCaptureAction(state, manual(91, 0))).toMatchObject({ accepted: false, reason: 'invalidLocation' });
  });
});

describe('the session holder allocates the ids', () => {
  beforeEach(() => resetCaptureSession());
  afterEach(() => resetCaptureSession());

  test('every started attempt gets a distinct id, and the requesting state carries it', () => {
    startCaptureSession('sample-inspection');
    const first = startLocationAttempt();
    const second = startLocationAttempt();
    expect(first).toEqual(expect.any(String));
    expect(second).toEqual(expect.any(String));
    expect(first).not.toBe(second);
    const state = getCaptureState();
    expect(active(state).location).toEqual({ kind: 'requesting', attemptId: second });
  });

  test('ids are not reused across sessions in the same run', () => {
    startCaptureSession('sample-inspection');
    const a = startLocationAttempt();
    resetCaptureSession();
    startCaptureSession('sample-inspection');
    const b = startLocationAttempt();
    expect(a).not.toBe(b);
  });

  test('with no active session no attempt starts and no id is returned', () => {
    expect(startLocationAttempt()).toBeNull();
    expect(getCaptureState()).toEqual({ kind: 'idle' });
  });

  test('the id returned at the start is the one that resolves: the first (late) result is ignored, the second accepted', () => {
    startCaptureSession('sample-inspection');
    const first = startLocationAttempt() as string;
    const second = startLocationAttempt() as string;
    const lateFirst = resolveLocationAttempt(first, located(DEVICE_A));
    expect(lateFirst).toMatchObject({ accepted: false, reason: 'staleLocationAttempt' });
    expect(active(getCaptureState()).locationEvidence).toBeNull();
    expect(resolveLocationAttempt(second, located(DEVICE_B)).accepted).toBe(true);
    expect(active(getCaptureState()).locationEvidence).toEqual(DEVICE_B);
  });
});
