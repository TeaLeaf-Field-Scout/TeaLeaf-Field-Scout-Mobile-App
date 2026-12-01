import { applyCaptureAction, captureReducer, initialCaptureState } from '../capture/captureReducer';
import type { CaptureAction } from '../capture/captureReducer';
import { createManualLocationEvidence, isValidLocationEvidence, validateLocationEvidence } from '../capture/locationEvidence';
import type { CapturedPhoto, LocationEvidence, LocationResult } from '../capture/ports';
import type { CaptureSession, CaptureState } from '../capture/session';
import { passedReport } from '../../../../test-utils/photoCheckFixtures';

/**
 * F3.3-A: location evidence and location attempt state. Pure reducer tests with
 * fixed timestamps: no GPS, device, permission or clock is involved.
 */

const T0 = 1000;
const DEVICE: LocationEvidence = { latitude: 6.9271, longitude: 79.8612, accuracyMeters: 8, obtainedAt: 2000, deviceFixTime: 1900, source: 'device' };
const DEVICE_2: LocationEvidence = { latitude: 7.2906, longitude: 80.6337, accuracyMeters: 5, obtainedAt: 9000, deviceFixTime: 8800, source: 'device' };
const photo = (id: string): CapturedPhoto => ({ id, uri: `ref-${id}` });

// A manual pin needs an observation that an Inspection started (contract 5.15), so these sessions carry an assignment ID.
const start: CaptureAction = { type: 'start', sessionId: 's1', assignmentId: 'sample-inspection', now: T0 };
/** A fix with no usable accuracy is held as a candidate (P2); this explicit acceptance makes it the evidence. */
const ACCEPT_CANDIDATE: CaptureAction = { type: 'locationCandidateAccepted', now: 9800 };
const run = (actions: CaptureAction[], from: CaptureState = initialCaptureState) =>
  actions.reduce<CaptureState>((state, action) => captureReducer(state, action), from);
const active = (state: CaptureState): CaptureSession => {
  if (state.kind !== 'active') throw new Error(`expected active, got ${state.kind}`);
  return state.session;
};
const attempt = (result: LocationResult, now = 3000): CaptureAction[] => [
  { type: 'locationAttemptStarted', attemptId: 'a1', now: now - 1 },
  { type: 'locationAttemptResolved', attemptId: 'a1', result, now },
];
/** An active session that already holds valid device evidence and two photos with a check. */
const withEvidence = (): CaptureState =>
  run([
    start,
    { type: 'photoAdded', photo: photo('a'), now: 1 },
    { type: 'photoAdded', photo: photo('b'), now: 2 },
    { type: 'photoCheckChanged', photoId: 'a', check: { kind: 'completed', report: passedReport() }, now: 3 },
    ...attempt({ kind: 'located', evidence: DEVICE }, 2500),
  ]);

describe('evidence creation and validation', () => {
  test('valid device evidence with both timestamps and accuracy', () => {
    expect(validateLocationEvidence(DEVICE)).toBeNull();
    expect(isValidLocationEvidence(DEVICE)).toBe(true);
  });

  test('device evidence without deviceFixTime is valid and the field stays missing', () => {
    const evidence: LocationEvidence = { latitude: 1, longitude: 2, obtainedAt: 5, source: 'device' };
    expect(validateLocationEvidence(evidence)).toBeNull();
    const state = run([start, ...attempt({ kind: 'located', evidence }), ACCEPT_CANDIDATE]); // no accuracy -> UNKNOWN -> candidate (P2)
    const stored = active(state).locationEvidence;
    expect(stored).toEqual(evidence);
    expect(stored && 'deviceFixTime' in stored).toBe(false);
    expect(stored?.deviceFixTime).toBeUndefined();
    expect(stored?.obtainedAt).toBe(5);
  });

  test('device evidence without accuracy is valid and accuracy stays missing (not 0)', () => {
    const evidence: LocationEvidence = { latitude: 1, longitude: 2, obtainedAt: 5, deviceFixTime: 4, source: 'device' };
    expect(validateLocationEvidence(evidence)).toBeNull();
    const stored = active(run([start, ...attempt({ kind: 'located', evidence }), ACCEPT_CANDIDATE])).locationEvidence;
    expect(stored?.accuracyMeters).toBeUndefined();
    expect(stored && 'accuracyMeters' in stored).toBe(false);
  });

  test('the two timestamps are stored independently and are never copied into each other', () => {
    const stored = active(run([start, ...attempt({ kind: 'located', evidence: DEVICE })])).locationEvidence;
    expect(stored?.obtainedAt).toBe(2000);
    expect(stored?.deviceFixTime).toBe(1900);
    // The reducer's own clock (`now`) is not used as either timestamp for a device result.
    expect(stored?.obtainedAt).not.toBe(3000);
  });

  test('valid manual evidence: manual provenance, obtainedAt from the action, no accuracy and no deviceFixTime', () => {
    const state = run([start, { type: 'manualLocationSelected', latitude: 6.5, longitude: 80.1, now: 4242 }]);
    const stored = active(state).locationEvidence;
    expect(stored).toEqual({ latitude: 6.5, longitude: 80.1, obtainedAt: 4242, source: 'manual' });
    expect(stored && 'deviceFixTime' in stored).toBe(false);
    expect(stored && 'accuracyMeters' in stored).toBe(false);
    expect(createManualLocationEvidence(6.5, 80.1, 4242)).toEqual(stored);
  });

  test('provenance is exactly what the source was: device stays device and manual stays manual', () => {
    expect(active(run([start, ...attempt({ kind: 'located', evidence: DEVICE })])).locationEvidence?.source).toBe('device');
    expect(active(run([start, { type: 'manualLocationSelected', latitude: 1, longitude: 2, now: 5 }])).locationEvidence?.source).toBe('manual');
  });

  test.each([
    [{ ...DEVICE, latitude: 90.0001 }, 'invalidLatitude'],
    [{ ...DEVICE, latitude: -91 }, 'invalidLatitude'],
    [{ ...DEVICE, latitude: Number.NaN }, 'invalidLatitude'],
    [{ ...DEVICE, latitude: '6.9' }, 'invalidLatitude'],
    [{ ...DEVICE, longitude: 180.5 }, 'invalidLongitude'],
    [{ ...DEVICE, longitude: -181 }, 'invalidLongitude'],
    [{ ...DEVICE, longitude: Number.POSITIVE_INFINITY }, 'invalidLongitude'],
    [{ ...DEVICE, obtainedAt: Number.NaN }, 'invalidObtainedAt'],
    [{ ...DEVICE, deviceFixTime: Number.NaN }, 'invalidDeviceFixTime'],
    [{ ...DEVICE, accuracyMeters: -1 }, 'invalidAccuracy'],
    [{ ...DEVICE, accuracyMeters: Number.NaN }, 'invalidAccuracy'],
    [{ ...DEVICE, source: 'gps' }, 'unknownSource'],
    [{ latitude: 1, longitude: 2, obtainedAt: 3, source: 'manual', accuracyMeters: 5 }, 'manualWithDeviceData'],
    [{ latitude: 1, longitude: 2, obtainedAt: 3, source: 'manual', deviceFixTime: 3 }, 'manualWithDeviceData'],
    [null, 'invalidLatitude'],
  ])('%j is not valid evidence (%s)', (value, problem) => {
    expect(validateLocationEvidence(value)).toBe(problem);
    expect(isValidLocationEvidence(value)).toBe(false);
  });

  test('the coordinate limits themselves are valid', () => {
    for (const [latitude, longitude] of [[90, 180], [-90, -180], [0, 0]]) {
      expect(validateLocationEvidence({ latitude, longitude, obtainedAt: 1, source: 'device' })).toBeNull();
    }
  });

  test('createManualLocationEvidence never repairs invalid coordinates', () => {
    expect(createManualLocationEvidence(91, 0, 1)).toBeNull();
    expect(createManualLocationEvidence(0, 181, 1)).toBeNull();
    expect(createManualLocationEvidence(Number.NaN, 0, 1)).toBeNull();
  });
});

describe('attempt transitions', () => {
  test('a new session has no attempt and no evidence', () => {
    const session = active(run([start]));
    expect(session.location).toEqual({ kind: 'notInitialized' });
    expect(session.locationEvidence).toBeNull();
  });

  test('idle -> requesting', () => {
    const state = run([start, { type: 'locationAttemptStarted', attemptId: 'a1', now: 5 }]);
    expect(active(state).location).toEqual({ kind: 'requesting', attemptId: 'a1' });
    expect(active(state).locationEvidence).toBeNull();
    expect(active(state).updatedAt).toBe(5);
  });

  test('requesting -> successful: attempt "located" and the evidence stored', () => {
    const session = active(run([start, ...attempt({ kind: 'located', evidence: DEVICE })]));
    expect(session.location).toEqual({ kind: 'located' });
    expect(session.locationEvidence).toEqual(DEVICE);
  });

  test.each([
    ['permissionDenied'],
    ['gpsDisabled'],
    ['noFix'],
    ['deviceUnavailable'],
    ['failed'],
    ['unavailable'],
  ] as const)('requesting -> %s is its own attempt state and stores no evidence', kind => {
    const session = active(run([start, ...attempt({ kind })]));
    expect(session.location).toEqual({ kind });
    expect(session.locationEvidence).toBeNull();
  });

  test('requesting -> low accuracy is distinguishable from success: a candidate only, not evidence', () => {
    const session = active(run([start, ...attempt({ kind: 'lowAccuracy', evidence: { ...DEVICE, accuracyMeters: 900 } })]));
    expect(session.location).toEqual({ kind: 'lowAccuracy', candidate: { ...DEVICE, accuracyMeters: 900 } });
    expect(session.location.kind).not.toBe('located');
    expect(session.locationEvidence).toBeNull();
  });

  test('P2 policy supersedes "no threshold": a very poor located fix is held as a candidate, not accepted', () => {
    const held = active(run([start, ...attempt({ kind: 'located', evidence: { ...DEVICE, accuracyMeters: 900 } })]));
    expect(held.location.kind).toBe('lowAccuracy');
    expect(held.locationEvidence).toBeNull();
  });

  test('all outcomes are distinct kinds', () => {
    const kinds = ['permissionDenied', 'gpsDisabled', 'noFix', 'deviceUnavailable', 'failed', 'unavailable'] as const;
    const seen = kinds.map(kind => active(run([start, ...attempt({ kind })])).location.kind);
    seen.push(active(run([start, ...attempt({ kind: 'lowAccuracy', evidence: DEVICE })])).location.kind);
    seen.push(active(run([start, ...attempt({ kind: 'located', evidence: DEVICE })])).location.kind);
    expect(new Set(seen).size).toBe(8);
  });
});

describe('evidence preservation', () => {
  test.each([
    [{ kind: 'permissionDenied' }],
    [{ kind: 'gpsDisabled' }],
    [{ kind: 'noFix' }],
    [{ kind: 'deviceUnavailable' }],
    [{ kind: 'failed' }],
    [{ kind: 'unavailable' }],
  ] as unknown as LocationResult[])('existing valid evidence survives %j', result => {
    const before = withEvidence();
    const after = run(attempt(result, 6000), before);
    expect(active(after).locationEvidence).toBe(active(before).locationEvidence);
    expect(active(after).location).toEqual({ kind: result.kind });
  });

  test('existing evidence survives a low-accuracy reading and the reading does not replace it', () => {
    const before = withEvidence();
    const after = run(attempt({ kind: 'lowAccuracy', evidence: { ...DEVICE_2, accuracyMeters: 700 } }, 6000), before);
    expect(active(after).locationEvidence).toEqual(DEVICE);
  });

  test('existing evidence survives the start of a retry', () => {
    const before = withEvidence();
    const after = run([{ type: 'locationAttemptStarted', attemptId: 'a1', now: 5000 }], before);
    expect(active(after).location).toEqual({ kind: 'requesting', attemptId: 'a1' });
    expect(active(after).locationEvidence).toEqual(DEVICE);
  });

  test('a retry that fails after starting keeps the evidence', () => {
    const after = run(attempt({ kind: 'failed' }, 7000), withEvidence());
    expect(active(after).locationEvidence).toEqual(DEVICE);
  });

  test('a successful later result replaces the evidence with the new valid evidence (and its own timestamps)', () => {
    const after = run(attempt({ kind: 'located', evidence: DEVICE_2 }, 9500), withEvidence());
    expect(active(after).locationEvidence).toEqual(DEVICE_2);
    expect(active(after).locationEvidence?.obtainedAt).toBe(9000);
    expect(active(after).locationEvidence?.deviceFixTime).toBe(8800);
    expect(active(after).location).toEqual({ kind: 'located' });
  });

  test('a later device result without deviceFixTime does not inherit the previous one', () => {
    const noFixTime: LocationEvidence = { latitude: 3, longitude: 4, obtainedAt: 9100, source: 'device' };
    const after = run([...attempt({ kind: 'located', evidence: noFixTime }, 9500), ACCEPT_CANDIDATE], withEvidence());
    expect(active(after).locationEvidence).toEqual(noFixTime);
    expect(active(after).locationEvidence?.deviceFixTime).toBeUndefined();
  });

  test('a manual selection replaces the evidence with manual provenance (never labelled as device GPS)', () => {
    const after = run([{ type: 'manualLocationSelected', latitude: 5, longitude: 6, now: 8000 }], withEvidence());
    expect(active(after).locationEvidence).toEqual({ latitude: 5, longitude: 6, obtainedAt: 8000, source: 'manual' });
    expect(active(after).locationEvidence?.source).toBe('manual');
  });

  test('a later device result replaces manual evidence with device provenance', () => {
    const manual = run([start, { type: 'manualLocationSelected', latitude: 5, longitude: 6, now: 8000 }]);
    const after = run(attempt({ kind: 'located', evidence: DEVICE }, 9000), manual);
    expect(active(after).locationEvidence?.source).toBe('device');
  });

  test('evidence survives moving between steps', () => {
    const after = run(
      [
        { type: 'goToStep', step: 'location', now: 10 },
        { type: 'goToStep', step: 'photos', now: 11 },
        { type: 'goToStep', step: 'location', now: 12 },
      ],
      withEvidence(),
    );
    expect(active(after).locationEvidence).toEqual(DEVICE);
  });
});

describe('data integrity', () => {
  test('a manual selection with an invalid latitude or longitude is rejected whole', () => {
    const before = withEvidence();
    for (const [latitude, longitude] of [[91, 0], [-90.1, 0], [0, 180.1], [0, -181], [Number.NaN, 0], [0, Number.POSITIVE_INFINITY]]) {
      const result = applyCaptureAction(before, { type: 'manualLocationSelected', latitude, longitude, now: 6000 });
      expect(result).toMatchObject({ accepted: false, reason: 'invalidLocation' });
      expect(result.state).toBe(before);
    }
  });

  test('a device result with invalid coordinates is never stored: the attempt ends as failed and the old evidence stays', () => {
    const before = withEvidence();
    for (const evidence of [{ ...DEVICE_2, latitude: 123 }, { ...DEVICE_2, longitude: -500 }, { ...DEVICE_2, accuracyMeters: -3 }]) {
      const after = run(attempt({ kind: 'located', evidence }, 6000), before);
      expect(active(after).locationEvidence).toEqual(DEVICE);
      expect(active(after).location).toEqual({ kind: 'failed' });
    }
    const empty = run([start, ...attempt({ kind: 'located', evidence: { ...DEVICE, latitude: Number.NaN } })]);
    expect(active(empty).locationEvidence).toBeNull();
    expect(active(empty).location).toEqual({ kind: 'failed' });
  });

  test('manual evidence can never arrive as a device result', () => {
    const manualAsDevice: LocationEvidence = { latitude: 1, longitude: 2, obtainedAt: 5, source: 'manual' };
    const state = run([start, ...attempt({ kind: 'located', evidence: manualAsDevice })]);
    expect(active(state).locationEvidence).toBeNull();
    expect(active(state).location).toEqual({ kind: 'failed' });
    const low = run([start, ...attempt({ kind: 'lowAccuracy', evidence: manualAsDevice })]);
    expect(active(low).location).toEqual({ kind: 'failed' });
  });

  test('manual evidence carrying device data is not valid evidence', () => {
    const forged = { latitude: 1, longitude: 2, obtainedAt: 5, source: 'manual', deviceFixTime: 4, accuracyMeters: 3 } as LocationEvidence;
    expect(isValidLocationEvidence(forged)).toBe(false);
  });

  test('a missing device timestamp is not fabricated from obtainedAt or the clock', () => {
    const manual = active(run([start, { type: 'manualLocationSelected', latitude: 1, longitude: 2, now: 777 }])).locationEvidence;
    expect(manual?.deviceFixTime).toBeUndefined();
    const device = active(run([start, ...attempt({ kind: 'located', evidence: { latitude: 1, longitude: 2, obtainedAt: 55, source: 'device' } }, 9999), ACCEPT_CANDIDATE])).locationEvidence;
    expect(device?.deviceFixTime).toBeUndefined();
    expect(device?.obtainedAt).toBe(55);
  });

  test('a late device result after a manual selection is ignored and never replaces the pin', () => {
    const state = run([
      start,
      { type: 'locationAttemptStarted', attemptId: 'a1', now: 10 },
      { type: 'manualLocationSelected', latitude: 5, longitude: 6, now: 11 },
    ]);
    const late = applyCaptureAction(state, { type: 'locationAttemptResolved', attemptId: 'a1', result: { kind: 'located', evidence: DEVICE }, now: 12 });
    expect(late).toMatchObject({ accepted: false, reason: 'noLocationAttempt' });
    expect(late.state).toBe(state);
    expect(active(late.state).locationEvidence?.source).toBe('manual');
  });

  test('a result with no attempt waiting (never started, or already answered) is ignored', () => {
    const fresh = run([start]);
    const first = applyCaptureAction(fresh, { type: 'locationAttemptResolved', attemptId: 'a1', result: { kind: 'failed' }, now: 5 });
    expect(first).toMatchObject({ accepted: false, reason: 'noLocationAttempt' });
    expect(first.state).toBe(fresh);
    const answered = run([start, ...attempt({ kind: 'failed' })]);
    const again = applyCaptureAction(answered, { type: 'locationAttemptResolved', attemptId: 'a1', result: { kind: 'located', evidence: DEVICE }, now: 9 });
    expect(again).toMatchObject({ accepted: false, reason: 'noLocationAttempt' });
    expect(again.state).toBe(answered);
  });

  test('photos, checks and the unrelated session fields are unchanged by every location outcome', () => {
    const before = withEvidence();
    const outcomes: LocationResult[] = [
      { kind: 'permissionDenied' },
      { kind: 'gpsDisabled' },
      { kind: 'noFix' },
      { kind: 'deviceUnavailable' },
      { kind: 'failed' },
      { kind: 'unavailable' },
      { kind: 'lowAccuracy', evidence: DEVICE_2 },
      { kind: 'located', evidence: DEVICE_2 },
      { kind: 'located', evidence: { ...DEVICE_2, latitude: 1000 } },
    ];
    for (const result of outcomes) {
      const after = active(run(attempt(result, 6000), before));
      const was = active(before);
      expect(after.photos).toBe(was.photos);
      expect(after.checks).toBe(was.checks);
      expect(after.id).toBe(was.id);
      expect(after.step).toBe(was.step);
      expect(after.createdAt).toBe(was.createdAt);
    }
    const manual = active(run([{ type: 'manualLocationSelected', latitude: 2, longitude: 3, now: 6000 }], before));
    expect(manual.photos).toBe(active(before).photos);
    expect(manual.checks).toBe(active(before).checks);
  });

  test('the session keeps only its known fields (Step 4 keeps its entries in `details`, as stable codes and raw text)', () => {
    expect(Object.keys(active(withEvidence())).sort()).toEqual(['assignmentId', 'checks', 'createdAt', 'details', 'id', 'location', 'locationEvidence', 'photos', 'reviews', 'step', 'updatedAt']);
  });

  test('a location failure never claims anything was saved or submitted: the state has no such field', () => {
    const json = JSON.stringify(run([start, ...attempt({ kind: 'failed' })]));
    expect(json).not.toMatch(/saved|submitted|synced|persist|draft/i);
  });

  test('location actions change nothing without an active session', () => {
    for (const action of [
      { type: 'locationAttemptStarted', attemptId: 'a1', now: 1 },
      { type: 'locationAttemptResolved', attemptId: 'a1', result: { kind: 'failed' }, now: 1 },
      { type: 'manualLocationSelected', latitude: 1, longitude: 1, now: 1 },
    ] as CaptureAction[]) {
      for (const from of [initialCaptureState, { kind: 'discarded', sessionId: 's', discardedAt: 1 } as CaptureState]) {
        const result = applyCaptureAction(from, action);
        expect(result).toMatchObject({ accepted: false, reason: 'noActiveSession' });
        expect(result.state).toBe(from);
      }
    }
  });

  test('the reducer stays pure: frozen states and actions never throw and inputs are not mutated', () => {
    const freeze = <T,>(value: T): T => {
      if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value as object).forEach(freeze);
      }
      return value;
    };
    let state: CaptureState = freeze(initialCaptureState);
    const actions: CaptureAction[] = [
      start,
      { type: 'locationAttemptStarted', attemptId: 'a1', now: 2 },
      { type: 'locationAttemptResolved', attemptId: 'a1', result: { kind: 'located', evidence: { ...DEVICE } }, now: 3 },
      { type: 'locationAttemptStarted', attemptId: 'a1', now: 4 },
      { type: 'locationAttemptResolved', attemptId: 'a1', result: { kind: 'lowAccuracy', evidence: { ...DEVICE_2 } }, now: 5 },
      { type: 'manualLocationSelected', latitude: 1, longitude: 2, now: 6 },
    ];
    for (const action of actions) {
      expect(() => {
        state = freeze(captureReducer(state, freeze(action)));
      }).not.toThrow();
    }
    expect(active(state).locationEvidence?.source).toBe('manual');
  });
});
