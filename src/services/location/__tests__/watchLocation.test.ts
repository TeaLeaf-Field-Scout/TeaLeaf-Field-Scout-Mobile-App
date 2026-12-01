/**
 * @format
 *
 * Live location (Map tab, foreground only): the adapter's watch, tested with fake bindings. No GPS, permission dialog or device.
 * Synthetic positions only (a point in the sea south-west of Sri Lanka).
 */

import { createNativeLocationPort } from '../NativeLocationPort';
import type { NativeLocationDeps, ProviderError, ProviderPosition, WatchOptions } from '../NativeLocationPort';
import { WATCH_MAX_SILENCE_MS, WATCH_MIN_DISTANCE_M, WATCH_MIN_INTERVAL_MS, createWatchThrottle, distanceMeters } from '../geo';
import type { LocationResult } from '../../../features/observations/capture/ports';

let clock = 1_700_000_000_000;
const pos = (lat: number, lon: number, accuracy = 8): ProviderPosition => ({ coords: { latitude: lat, longitude: lon, accuracy }, timestamp: clock });

function harness(config: { granted?: boolean; throwOnWatch?: boolean } = {}) {
  let onSuccess: (p: ProviderPosition) => void = () => {};
  let onError: (e: ProviderError) => void = () => {};
  const log = { watches: 0, cleared: [] as number[], options: [] as WatchOptions[], oneShot: 0 };
  const deps: NativeLocationDeps = {
    platform: 'android',
    now: () => clock,
    androidPermissions: {
      isGranted: async () => config.granted !== false,
      request: async () => ({ precise: 'denied', approximate: 'denied' }),
    },
    getCurrentPosition: () => {
      log.oneShot += 1;
    },
    watchPosition: (options, success, error) => {
      if (config.throwOnWatch) {
        throw new Error('native failure');
      }
      log.watches += 1;
      log.options.push(options);
      onSuccess = success;
      onError = error;
      return 1000 + log.watches;
    },
    clearWatch: id => {
      log.cleared.push(id);
    },
  };
  return { deps, log, emit: (p: ProviderPosition) => onSuccess(p), fail: (e: ProviderError) => onError(e) };
}

const flush = async () => {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
};

function start(h: ReturnType<typeof harness>) {
  const positions: LocationResult[] = [];
  const problems: LocationResult[] = [];
  const port = createNativeLocationPort(h.deps);
  const stop = port.watchLocation!({ onPosition: r => positions.push(r), onProblem: r => problems.push(r) });
  return { positions, problems, stop };
}

describe('NativeLocationPort.watchLocation', () => {
  beforeEach(() => {
    clock = 1_700_000_000_000;
  });

  test('a port without watch bindings has no watchLocation (the screen then offers no Follow)', () => {
    const deps = harness().deps;
    delete deps.watchPosition;
    expect(createNativeLocationPort(deps).watchLocation).toBeUndefined();
  });

  test('nothing is watched until it is started, and starting does not make a one-shot request', async () => {
    const h = harness();
    createNativeLocationPort(h.deps);
    expect(h.log.watches).toBe(0);
    start(h);
    await flush();
    expect(h.log.watches).toBe(1);
    expect(h.log.oneShot).toBe(0);
  });

  test('the native watch is asked for a distance and time filter (battery) and high accuracy with precise permission', async () => {
    const h = harness();
    start(h);
    await flush();
    expect(h.log.options[0]).toEqual({ enableHighAccuracy: true, distanceFilter: 10, interval: 5000, fastestInterval: 2000 });
  });

  test('positions are passed on as located evidence with exactly what the device reported', async () => {
    const h = harness();
    const w = start(h);
    await flush();
    h.emit(pos(5.5, 79.5, 12));
    expect(w.positions).toHaveLength(1);
    const evidence = (w.positions[0] as Extract<LocationResult, { kind: 'located' }>).evidence;
    expect(evidence).toMatchObject({ latitude: 5.5, longitude: 79.5, accuracyMeters: 12, source: 'device' });
  });

  test('the throttle drops updates that are too soon, or too close and too recent', async () => {
    const h = harness();
    const w = start(h);
    await flush();
    h.emit(pos(5.5, 79.5)); // taken (first)
    clock += 500;
    h.emit(pos(5.6, 79.6)); // too soon
    clock += 3_000;
    h.emit(pos(5.50001, 79.50001)); // ~1.5 m: too close
    expect(w.positions).toHaveLength(1);
    clock += 1_000;
    h.emit(pos(5.5002, 79.5)); // ~22 m: taken
    expect(w.positions).toHaveLength(2);
    clock += WATCH_MAX_SILENCE_MS;
    h.emit(pos(5.5002, 79.5)); // same place but silent for long enough: refreshes the circle
    expect(w.positions).toHaveLength(3);
  });

  test('stop clears the native watch once, and nothing is reported after it', async () => {
    const h = harness();
    const w = start(h);
    await flush();
    w.stop();
    w.stop();
    expect(h.log.cleared).toEqual([1001]);
    h.emit(pos(5.5, 79.5));
    expect(w.positions).toHaveLength(0);
  });

  test('stopping before the permission step ends never starts the native watch', async () => {
    const h = harness();
    const w = start(h);
    w.stop();
    await flush();
    expect(h.log.watches).toBe(0);
    expect(w.positions).toHaveLength(0);
    expect(w.problems).toHaveLength(0);
  });

  test('permission refused: one problem, no native watch', async () => {
    const h = harness({ granted: false });
    const w = start(h);
    await flush();
    expect(h.log.watches).toBe(0);
    expect(w.problems).toEqual([{ kind: 'permissionDenied' }]);
  });

  test('permission lost / location off while watching: the watch ENDS with the matching problem, reported once', async () => {
    const h = harness();
    const w = start(h);
    await flush();
    h.fail({ code: 1 });
    h.fail({ code: 2, message: 'No location provider available.' });
    expect(w.problems).toEqual([{ kind: 'permissionDenied' }]);
    expect(h.log.cleared).toEqual([1001]);
    const h2 = harness();
    const w2 = start(h2);
    await flush();
    h2.fail({ code: 2, message: 'No location provider available.' });
    expect(w2.problems).toEqual([{ kind: 'gpsDisabled' }]);
  });

  test('a native failure to start is a failed problem', async () => {
    const h = harness({ throwOnWatch: true });
    const w = start(h);
    await flush();
    expect(w.problems).toEqual([{ kind: 'failed' }]);
  });

  test('no coordinates are logged', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(k => jest.spyOn(console, k).mockImplementation(() => {}));
    const h = harness();
    const w = start(h);
    await flush();
    h.emit(pos(5.5, 79.5));
    w.stop();
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});

describe('watch throttle (pure)', () => {
  test('the first position is always taken; the constants are the documented ones', () => {
    const accept = createWatchThrottle();
    expect(accept(5.5, 79.5, 1_000)).toBe(true);
    expect([WATCH_MIN_INTERVAL_MS, WATCH_MIN_DISTANCE_M, WATCH_MAX_SILENCE_MS]).toEqual([2000, 10, 30000]);
  });

  test('distanceMeters is about 111 km per degree of latitude', () => {
    expect(distanceMeters([79.5, 5], [79.5, 6]) / 1000).toBeCloseTo(111.2, 0);
  });
});
