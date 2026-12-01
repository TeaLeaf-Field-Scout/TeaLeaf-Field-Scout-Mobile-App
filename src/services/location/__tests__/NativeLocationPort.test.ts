/**
 * F3.3-C: the device-GPS adapter, tested with fake bindings only. No GPS, permission
 * dialog or device is involved.
 */

import {
  LOCATION_GUARD_GRACE_MS,
  LOCATION_MAXIMUM_AGE_MS,
  LOCATION_TIMEOUT_MS,
  createNativeLocationPort,
  mapProviderError,
  positionToResult,
} from '../NativeLocationPort';
import type {
  AndroidPermissionOutcome,
  NativeLocationDeps,
  PositionOptions,
  ProviderError,
  ProviderPosition,
} from '../NativeLocationPort';
import { applyCaptureAction } from '../../../features/observations/capture/captureReducer';
import type { LocationResult } from '../../../features/observations/capture/ports';
import { setCapturePorts } from '../../../features/observations/capture/ports';
import {
  dispatchCapture,
  getCaptureState,
  requestDeviceLocation,
  resetCaptureSession,
  startCaptureSession,
} from '../../../features/observations/capture/useCaptureSession';

declare const __dirname: string;
const NOW = 1_700_000_000_000;
const FIX = NOW - 4_000;
const POSITION: ProviderPosition = { coords: { latitude: 6.9271, longitude: 79.8612, accuracy: 8 }, timestamp: FIX };

interface Harness {
  deps: NativeLocationDeps;
  calls: { options: PositionOptions }[];
  requests: () => number;
  checks: string[];
  answer: (value: ProviderPosition | ProviderError) => void;
}

/** Fake bindings. `provider` decides what the position request does. */
function harness(
  config: {
    platform?: string;
    granted?: { precise?: boolean; approximate?: boolean };
    request?: { precise: AndroidPermissionOutcome; approximate: AndroidPermissionOutcome };
    provider?: 'success' | 'hang' | 'throw' | { error: ProviderError };
    position?: ProviderPosition;
    iosAuthorization?: 'granted' | 'denied';
  } = {},
): Harness {
  const platform = config.platform ?? 'android';
  const calls: { options: PositionOptions }[] = [];
  const checks: string[] = [];
  let requestCount = 0;
  let onSuccess: (p: ProviderPosition) => void = () => {};
  let onError: (e: ProviderError) => void = () => {};
  const deps: NativeLocationDeps = {
    platform,
    now: () => NOW,
    androidPermissions: {
      isGranted: async permission => {
        checks.push(permission);
        return !!config.granted?.[permission];
      },
      request: async () => {
        requestCount += 1;
        return config.request ?? { precise: 'granted', approximate: 'granted' };
      },
    },
    requestIosAuthorization: async () => {
      if (config.iosAuthorization === 'denied') throw new Error('denied');
    },
    getCurrentPosition: (options, success, error) => {
      calls.push({ options });
      onSuccess = success;
      onError = error;
      const mode = config.provider ?? 'success';
      if (mode === 'success') success(config.position ?? POSITION);
      else if (mode === 'throw') throw new Error('native failure');
      else if (typeof mode === 'object') error(mode.error);
    },
  };
  return {
    deps,
    calls,
    requests: () => requestCount,
    checks,
    answer: value => ('coords' in value ? onSuccess(value) : onError(value)),
  };
}
const ask = (h: Harness) => createNativeLocationPort(h.deps).requestLocation();

describe('Android permission', () => {
  test('already granted (precise): no prompt, high accuracy requested', async () => {
    const h = harness({ granted: { precise: true } });
    const result = await ask(h);
    expect(result.kind).toBe('located');
    expect(h.requests()).toBe(0);
    expect(h.calls[0].options.enableHighAccuracy).toBe(true);
  });

  test('already granted (approximate only): no prompt, and high accuracy is NOT requested', async () => {
    const h = harness({ granted: { approximate: true } });
    expect((await ask(h)).kind).toBe('located');
    expect(h.requests()).toBe(0);
    expect(h.calls[0].options.enableHighAccuracy).toBe(false);
  });

  test('not granted: the system is asked once, and a grant continues to the position', async () => {
    const h = harness({ request: { precise: 'granted', approximate: 'granted' } });
    expect((await ask(h)).kind).toBe('located');
    expect(h.requests()).toBe(1);
    expect(h.calls).toHaveLength(1);
  });

  test('the worker chooses approximate in the dialog: located, without high accuracy', async () => {
    const h = harness({ request: { precise: 'denied', approximate: 'granted' } });
    expect((await ask(h)).kind).toBe('located');
    expect(h.calls[0].options.enableHighAccuracy).toBe(false);
  });

  test('refused: permissionDenied and the position is never requested', async () => {
    const h = harness({ request: { precise: 'denied', approximate: 'denied' } });
    expect(await ask(h)).toEqual({ kind: 'permissionDenied' });
    expect(h.calls).toHaveLength(0);
  });

  test('refused with "don\'t ask again": permissionBlocked (a different outcome from denied)', async () => {
    const h = harness({ request: { precise: 'never_ask_again', approximate: 'never_ask_again' } });
    expect(await ask(h)).toEqual({ kind: 'permissionBlocked' });
    expect(h.calls).toHaveLength(0);
    const mixed = harness({ request: { precise: 'denied', approximate: 'never_ask_again' } });
    expect(await ask(mixed)).toEqual({ kind: 'permissionBlocked' });
  });

  test('permission is checked on every request, so a permission revoked in settings is noticed (and not assumed)', async () => {
    const h = harness({ granted: {}, request: { precise: 'denied', approximate: 'denied' } });
    expect((await ask(h)).kind).toBe('permissionDenied');
    expect(h.checks).toEqual(['precise', 'approximate']);
  });

  test('permission revoked while the position is being acquired: the provider\'s refusal is permissionDenied', async () => {
    const h = harness({ granted: { precise: true }, provider: { error: { code: 1, message: 'revoked' } } });
    expect(await ask(h)).toEqual({ kind: 'permissionDenied' });
  });
});

describe('iOS', () => {
  test('authorised: the position is requested', async () => {
    const h = harness({ platform: 'ios' });
    expect((await ask(h)).kind).toBe('located');
    expect(h.calls).toHaveLength(1);
  });

  test('refused (blocked is not told apart from denied): permissionDenied, no position request', async () => {
    const h = harness({ platform: 'ios', iosAuthorization: 'denied' });
    expect(await ask(h)).toEqual({ kind: 'permissionDenied' });
    expect(h.calls).toHaveLength(0);
  });

  test('a platform with no binding says "unavailable" and asks for nothing', async () => {
    const h = harness({ platform: 'web' });
    expect(await ask(h)).toEqual({ kind: 'unavailable' });
    expect(h.calls).toHaveLength(0);
  });
});

describe('acquisition and evidence', () => {
  test('a position becomes device evidence with the accuracy and the DEVICE fix time, and obtainedAt is the app clock', async () => {
    const result = await ask(harness({ granted: { precise: true } }));
    expect(result).toEqual({
      kind: 'located',
      evidence: { latitude: 6.9271, longitude: 79.8612, accuracyMeters: 8, obtainedAt: NOW, deviceFixTime: FIX, source: 'device' },
    });
    if (result.kind === 'located') {
      expect(result.evidence.deviceFixTime).not.toBe(result.evidence.obtainedAt);
      expect(result.evidence.source).toBe('device');
    }
  });

  test('the request uses the named timeout and asks for a fresh position', async () => {
    const h = harness({ granted: { precise: true } });
    await ask(h);
    expect(h.calls[0].options).toEqual({ timeout: LOCATION_TIMEOUT_MS, maximumAge: LOCATION_MAXIMUM_AGE_MS, enableHighAccuracy: true });
    expect(LOCATION_TIMEOUT_MS).toBe(30_000);
    expect(LOCATION_MAXIMUM_AGE_MS).toBe(0);
  });

  test('missing accuracy stays missing (never 0); an accuracy of 0 is Android\'s "none" and is left out too', () => {
    for (const accuracy of [undefined, null, 0, Number.NaN, -3]) {
      const result = positionToResult({ coords: { latitude: 1, longitude: 2, accuracy }, timestamp: FIX }, NOW);
      expect(result.kind).toBe('located');
      expect(result.kind === 'located' && 'accuracyMeters' in result.evidence).toBe(false);
    }
  });

  test('a missing device fix time stays missing: obtainedAt is never copied into it', () => {
    for (const timestamp of [undefined, null, 0, Number.NaN]) {
      const result = positionToResult({ coords: { latitude: 1, longitude: 2, accuracy: 5 }, timestamp }, NOW);
      expect(result.kind).toBe('located');
      if (result.kind === 'located') {
        expect('deviceFixTime' in result.evidence).toBe(false);
        expect(result.evidence.obtainedAt).toBe(NOW);
      }
    }
  });

  test.each([
    [{ latitude: 91, longitude: 0 }],
    [{ latitude: 0, longitude: -181 }],
    [{ latitude: Number.NaN, longitude: 0 }],
    [{ latitude: 0, longitude: Number.POSITIVE_INFINITY }],
    [{ latitude: '6.9' as unknown as number, longitude: 0 }],
  ])('invalid coordinates %j never become evidence: the attempt is "failed"', async coords => {
    const h = harness({ granted: { precise: true }, position: { coords: { ...coords, accuracy: 5 }, timestamp: FIX } });
    expect(await ask(h)).toEqual({ kind: 'failed' });
  });

  test('a position with no coordinates at all is "failed"', () => {
    expect(positionToResult(undefined, NOW)).toEqual({ kind: 'failed' });
    expect(positionToResult({} as unknown as ProviderPosition, NOW)).toEqual({ kind: 'failed' });
  });

  test('the adapter applies no accuracy policy: even a very imprecise reading is just "located" with its real accuracy (the reducer decides, P2)', async () => {
    const h = harness({ granted: { precise: true }, position: { coords: { latitude: 1, longitude: 2, accuracy: 5000 }, timestamp: FIX } });
    const result = await ask(h);
    expect(result.kind).toBe('located');
    expect(result.kind === 'located' && result.evidence.accuracyMeters).toBe(5000);
  });
});

describe('provider errors', () => {
  test.each([
    [{ code: 1, message: 'User denied access to location services.' }, 'permissionDenied'],
    [{ code: 3, message: 'Location request timed out' }, 'timeout'],
    [{ code: 2, message: 'No location provider available.' }, 'gpsDisabled'],
    [{ code: 2, message: 'Location services disabled.' }, 'gpsDisabled'],
    [{ code: 2, message: 'Unable to retrieve location.' }, 'noFix'],
    [{ code: 2, message: 'Provider gps is out of service.' }, 'deviceUnavailable'],
    [{ code: 2 }, 'deviceUnavailable'],
    [{ code: 4, message: 'activity null' }, 'failed'],
    [{ code: -1, message: 'internal' }, 'failed'],
    [{ code: 99 }, 'failed'],
  ] as [ProviderError, LocationResult['kind']][])('%j is "%s"', async (error, kind) => {
    expect(mapProviderError(error)).toEqual({ kind });
    expect(await ask(harness({ granted: { precise: true }, provider: { error } }))).toEqual({ kind });
  });

  test('garbage errors are "failed"', () => {
    expect(mapProviderError(undefined)).toEqual({ kind: 'failed' });
    expect(mapProviderError(null)).toEqual({ kind: 'failed' });
    expect(mapProviderError({ code: 2, message: 5 as unknown as string })).toEqual({ kind: 'deviceUnavailable' });
  });

  test('a provider that throws is "failed"', async () => {
    expect(await ask(harness({ granted: { precise: true }, provider: 'throw' }))).toEqual({ kind: 'failed' });
  });

  test('a permission binding that throws is "failed"', async () => {
    const h = harness();
    h.deps.androidPermissions = {
      isGranted: async () => {
        throw new Error('boom');
      },
      request: async () => ({ precise: 'granted', approximate: 'granted' }),
    };
    expect(await ask(h)).toEqual({ kind: 'failed' });
  });
});

describe('a provider that never answers', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('the attempt ends as "timeout" after the timeout plus a short grace, and never hangs', async () => {
    const h = harness({ granted: { precise: true }, provider: 'hang' });
    let settled: LocationResult | null = null;
    const pending = ask(h).then(result => {
      settled = result;
    });
    await jest.advanceTimersByTimeAsync(LOCATION_TIMEOUT_MS);
    expect(settled).toBeNull();
    await jest.advanceTimersByTimeAsync(LOCATION_GUARD_GRACE_MS);
    await pending;
    expect(settled).toEqual({ kind: 'timeout' });
  });

  test('an answer after the guard gave up is ignored, and an answer in time cancels the guard', async () => {
    const hang = harness({ granted: { precise: true }, provider: 'hang' });
    const late = ask(hang);
    await jest.advanceTimersByTimeAsync(LOCATION_TIMEOUT_MS + LOCATION_GUARD_GRACE_MS);
    expect(await late).toEqual({ kind: 'timeout' });
    expect(() => hang.answer(POSITION)).not.toThrow();

    const quick = harness({ granted: { precise: true }, provider: 'hang' });
    const early = ask(quick);
    await jest.advanceTimersByTimeAsync(1_000);
    quick.answer(POSITION);
    expect((await early).kind).toBe('located');
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('with the capture session (attempt identity and late results)', () => {
  const active = () => {
    const state = getCaptureState();
    if (state.kind !== 'active') throw new Error(`expected active, got ${state.kind}`);
    return state.session;
  };
  const installPort = (h: Harness) => setCapturePorts({ location: createNativeLocationPort(h.deps) });
  const tick = async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  };

  beforeEach(() => {
    resetCaptureSession();
    startCaptureSession('sample-inspection');
  });
  afterEach(() => {
    setCapturePorts(null);
    resetCaptureSession();
  });

  test('a real-looking success becomes device evidence in the session through the holder', async () => {
    installPort(harness({ granted: { precise: true } }));
    await requestDeviceLocation();
    expect(active().location).toEqual({ kind: 'located' });
    expect(active().locationEvidence).toMatchObject({ source: 'device', latitude: 6.9271, deviceFixTime: FIX, obtainedAt: expect.any(Number) });
  });

  test('every outcome reaches the session as its own attempt state and stores no evidence', async () => {
    const cases: [ProviderError, string][] = [
      [{ code: 1 }, 'permissionDenied'],
      [{ code: 3 }, 'timeout'],
      [{ code: 2, message: 'No location provider available.' }, 'gpsDisabled'],
      [{ code: 2, message: 'Unable to retrieve location.' }, 'noFix'],
      [{ code: 2 }, 'deviceUnavailable'],
      [{ code: 7 }, 'failed'],
    ];
    for (const [error, kind] of cases) {
      installPort(harness({ granted: { precise: true }, provider: { error } }));
      await requestDeviceLocation();
      expect(active().location).toEqual({ kind });
      expect(active().locationEvidence).toBeNull();
    }
    installPort(harness({ request: { precise: 'never_ask_again', approximate: 'never_ask_again' } }));
    await requestDeviceLocation();
    expect(active().location).toEqual({ kind: 'permissionBlocked' });
  });

  test('previous evidence and photos survive every failed retry', async () => {
    installPort(harness({ granted: { precise: true } }));
    dispatchCapture({ type: 'photoAdded', photo: { id: 'p1', uri: 'ref' }, now: 1 });
    await requestDeviceLocation();
    const evidence = active().locationEvidence;
    const photos = active().photos;
    for (const error of [{ code: 1 }, { code: 3 }, { code: 2, message: 'No location provider available.' }, { code: 9 }]) {
      installPort(harness({ granted: { precise: true }, provider: { error } }));
      await requestDeviceLocation();
      expect(active().locationEvidence).toBe(evidence);
      expect(active().photos).toBe(photos);
    }
  });

  test('retry after a failure starts a new attempt and can succeed', async () => {
    installPort(harness({ granted: { precise: true }, provider: { error: { code: 3 } } }));
    await requestDeviceLocation();
    expect(active().location).toEqual({ kind: 'timeout' });
    installPort(harness({ granted: { precise: true } }));
    await requestDeviceLocation();
    expect(active().location).toEqual({ kind: 'located' });
  });

  test('no duplicate request: a second call while one is running does not reach the provider', async () => {
    const h = harness({ granted: { precise: true }, provider: 'hang' });
    installPort(h);
    const first = requestDeviceLocation();
    await tick();
    await requestDeviceLocation();
    await requestDeviceLocation();
    expect(h.calls).toHaveLength(1);
    h.answer(POSITION);
    await first;
    expect(active().location).toEqual({ kind: 'located' });
  });

  test('a manual selection while GPS is requesting is protected from the late GPS result', async () => {
    const h = harness({ granted: { precise: true }, provider: 'hang' });
    installPort(h);
    const pending = requestDeviceLocation();
    await tick();
    dispatchCapture({ type: 'manualLocationSelected', latitude: 5.5, longitude: 6.5, now: 10 });
    h.answer(POSITION);
    await pending;
    expect(active().locationEvidence?.source).toBe('manual');
    expect(active().locationEvidence?.latitude).toBe(5.5);
  });

  test('a discarded session is not updated by a late GPS result', async () => {
    const h = harness({ granted: { precise: true }, provider: 'hang' });
    installPort(h);
    const pending = requestDeviceLocation();
    await tick();
    dispatchCapture({ type: 'discard', now: 9 });
    h.answer(POSITION);
    await pending;
    expect(getCaptureState().kind).toBe('discarded');
  });

  test('a late result from an OLD attempt cannot overwrite the newer attempt', async () => {
    const first = harness({ granted: { precise: true }, provider: 'hang' });
    installPort(first);
    const oldRequest = requestDeviceLocation();
    await tick();
    // The old attempt is replaced by a newer one (for example after the screen was reopened).
    const newer = applyCaptureAction(getCaptureState(), { type: 'locationAttemptStarted', attemptId: 'newer', now: 5 });
    expect(newer.accepted).toBe(true);
    dispatchCapture({ type: 'locationAttemptStarted', attemptId: 'newer', now: 5 });
    first.answer(POSITION);
    await oldRequest;
    expect(active().location).toEqual({ kind: 'requesting', attemptId: 'newer' });
    expect(active().locationEvidence).toBeNull();
  });

  test('the session never claims saved or submitted because of a location result', async () => {
    installPort(harness({ granted: { precise: true } }));
    await requestDeviceLocation();
    expect(JSON.stringify(getCaptureState())).not.toMatch(/saved|submitted|synced|persist/i);
  });
});

describe('P3: adapter -> session holder -> reducer accuracy policy (real adapter, fake provider)', () => {
  const active = () => {
    const state = getCaptureState();
    if (state.kind !== 'active') throw new Error(`expected active, got ${state.kind}`);
    return state.session;
  };
  const withAccuracy = (accuracy: number | null | undefined): Harness =>
    harness({ granted: { precise: true }, position: { coords: { latitude: 6.9271, longitude: 79.8612, accuracy }, timestamp: FIX } });
  const install = (h: Harness) => setCapturePorts({ location: createNativeLocationPort(h.deps) });
  const fix = async (accuracy: number | null | undefined) => {
    install(withAccuracy(accuracy));
    await requestDeviceLocation();
  };

  beforeEach(() => {
    resetCaptureSession();
    startCaptureSession('sample-inspection');
  });
  afterEach(() => {
    setCapturePorts(null);
    resetCaptureSession();
  });

  test.each([4.3, 10, 10.5, 20, 35.25, 50])('a %p m fix is accepted with its real accuracy', async accuracy => {
    await fix(accuracy);
    expect(active().location).toEqual({ kind: 'located' });
    expect(active().locationEvidence?.accuracyMeters).toBe(accuracy);
  });

  test.each([50.5, 100, 116.6, 145.5, 5000])('a %p m fix is held as a candidate with its real accuracy, not accepted', async accuracy => {
    await fix(accuracy);
    const session = active();
    expect(session.locationEvidence).toBeNull();
    expect(session.location.kind).toBe('lowAccuracy');
    expect(session.location.kind === 'lowAccuracy' && session.location.candidate.accuracyMeters).toBe(accuracy);
  });

  test.each([undefined, null, 0, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -3])(
    'a fix whose accuracy is %p has no accuracy in the evidence (never defaulted) and is held as an UNKNOWN candidate',
    async accuracy => {
      await fix(accuracy);
      const session = active();
      expect(session.locationEvidence).toBeNull();
      expect(session.location.kind).toBe('lowAccuracy');
      if (session.location.kind === 'lowAccuracy') {
        expect('accuracyMeters' in session.location.candidate).toBe(false);
        expect(session.location.candidate.source).toBe('device');
      }
    },
  );

  test('a held candidate is accepted only by the explicit action, with its real accuracy', async () => {
    await fix(116.6);
    expect(active().locationEvidence).toBeNull();
    expect(dispatchCapture({ type: 'locationCandidateAccepted', now: 9 }).accepted).toBe(true);
    expect(active().location).toEqual({ kind: 'located' });
    expect(active().locationEvidence?.accuracyMeters).toBe(116.6);
  });

  test('an accepted location survives a poor, an unknown and every failed retry', async () => {
    await fix(8);
    const accepted = active().locationEvidence;
    expect(accepted?.accuracyMeters).toBe(8);
    for (const accuracy of [150, 60, undefined, 0]) {
      await fix(accuracy);
      expect(active().locationEvidence).toBe(accepted);
      expect(active().location.kind).toBe('lowAccuracy');
    }
    for (const error of [{ code: 1 }, { code: 3 }, { code: 2, message: 'Unable to retrieve location.' }, { code: 9 }]) {
      installPort2(error);
      await requestDeviceLocation();
      expect(active().locationEvidence).toBe(accepted);
    }
  });

  test('a better retry replaces the accepted location; a worse accepted-class fix also replaces it (latest wins)', async () => {
    await fix(40);
    await fix(5);
    expect(active().locationEvidence?.accuracyMeters).toBe(5);
    await fix(45);
    expect(active().locationEvidence?.accuracyMeters).toBe(45);
  });

  test('permission outcomes are unchanged and keep the accepted location', async () => {
    await fix(8);
    const accepted = active().locationEvidence;
    setCapturePorts({ location: createNativeLocationPort(harness({ request: { precise: 'never_ask_again', approximate: 'never_ask_again' } }).deps) });
    await requestDeviceLocation();
    expect(active().location).toEqual({ kind: 'permissionBlocked' });
    expect(active().locationEvidence).toBe(accepted);
  });

  function installPort2(error: ProviderError) {
    install(harness({ granted: { precise: true }, provider: { error } }));
  }
});

describe('P3: the adapter keeps no accuracy policy of its own', () => {
  test('no classifier import and no threshold numbers in the adapter source', () => {
    const fs = (require as unknown as (id: string) => { readFileSync(f: string, e: string): string })('fs');
    const path = (require as unknown as (id: string) => { join(...p: string[]): string })('path');
    const source: string = fs.readFileSync(path.join(__dirname, '..', 'NativeLocationPort.ts'), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/locationAccuracy|locationPolicy|classifyLocationAccuracy|isAutoAccepted/);
    expect(code).not.toMatch(/'lowAccuracy'|\b(?:10|20|50|100)\b\s*[;,)]/);
  });
});
