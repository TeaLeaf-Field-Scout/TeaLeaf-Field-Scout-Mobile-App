import { validateLocationEvidence } from '../../features/observations/capture/locationEvidence';
import type { LocationEvidence, LocationPort, LocationResult } from '../../features/observations/capture/ports';
import { WATCH_MIN_DISTANCE_M, WATCH_MIN_INTERVAL_MS, WATCH_NATIVE_INTERVAL_MS, createWatchThrottle } from './geo';

/**
 * The device-GPS adapter for the capture `LocationPort` (F3.3-C).
 *
 * This file contains NO native import: everything platform-specific arrives through
 * `NativeLocationDeps` (see `nativeLocationDeps.ts` for the real bindings), so the
 * adapter is tested with plain fakes and the capture feature never touches a native
 * library. FOREGROUND location only: one position per request, no tracking, no
 * background permission.
 *
 * WHAT IT DOES, per request (one call = one attempt; the session holder supplies the
 * attempt id and discards stale answers):
 * 1. Android: checks the location permission and asks the system only if it is not
 *    granted. Granted PRECISE allows high accuracy; granted APPROXIMATE only allows the
 *    network provider. Refused with "don't ask again" is `permissionBlocked`; any other
 *    refusal is `permissionDenied`.
 *    iOS: asks for when-in-use authorisation; a refusal is `permissionDenied` (iOS blocked
 *    permission is not told apart from denied for now).
 * 2. Asks the provider for ONE position, with a timeout.
 * 3. Maps the provider's answer to the existing results, never inventing a value:
 *    - the coordinates, accuracy and device fix time are exactly what the device reported;
 *    - `obtainedAt` is this app's clock when the answer arrived (never copied into
 *      `deviceFixTime`);
 *    - an accuracy of 0 is Android's value for "no accuracy", so it is left OUT, not shown
 *      as 0 m; a missing or non-positive fix time is left out too;
 *    - the evidence must pass `validateLocationEvidence`, otherwise the attempt is `failed`.
 *
 * The adapter does NOT judge accuracy (P3): it never returns `lowAccuracy` and holds no
 * threshold. A provider answer is `located` with the REAL accuracy, or with no accuracy
 * at all when the device gave none (missing, 0, negative, NaN or infinite are all left
 * out, never defaulted). The provisional accuracy policy is applied in ONE place, the
 * capture reducer (`captureReducer.ts`, using `locationAccuracy.ts`): it accepts
 * EXCELLENT, GOOD and FAIR fixes and holds POOR, VERY_POOR and UNKNOWN (no accuracy) fixes
 * as candidates for the worker to accept explicitly.
 */

/**
 * How long one attempt may take before it ends as `timeout` (milliseconds).
 * NOT an approved product value: the requirements give none. It is one named constant so
 * it is easy to change once the team decides.
 */
export const LOCATION_TIMEOUT_MS = 30_000;

/** Always a fresh position, never a cached one (0 = no cached position is acceptable). */
export const LOCATION_MAXIMUM_AGE_MS = 0;

/**
 * Extra time the adapter waits beyond the provider's own timeout before it gives up on a
 * provider that never answers at all (so an attempt can never hang forever).
 */
export const LOCATION_GUARD_GRACE_MS = 2_000;

export type AndroidPermissionOutcome = 'granted' | 'denied' | 'never_ask_again';

export interface AndroidLocationPermissions {
  /** Whether the permission is already granted (never shows a prompt). */
  isGranted(permission: 'precise' | 'approximate'): Promise<boolean>;
  /** Asks the system for both, once. Resolves with each outcome. */
  request(): Promise<{ precise: AndroidPermissionOutcome; approximate: AndroidPermissionOutcome }>;
}

export interface ProviderPosition {
  coords: { latitude: number; longitude: number; accuracy?: number | null };
  /** The device's own time for the fix, epoch milliseconds. */
  timestamp?: number | null;
}

export interface ProviderError {
  code: number;
  message?: string;
}

export interface PositionOptions {
  timeout: number;
  maximumAge: number;
  enableHighAccuracy: boolean;
}

export interface WatchOptions {
  enableHighAccuracy: boolean;
  /** Metres between native updates (a hint to the provider; the adapter throttles again itself). */
  distanceFilter: number;
  /** Milliseconds between native updates (a hint). */
  interval: number;
  fastestInterval: number;
}

export interface NativeLocationDeps {
  platform: string;
  /** This app's clock, epoch milliseconds. */
  now: () => number;
  /** Android only. */
  androidPermissions?: AndroidLocationPermissions;
  /** iOS only: resolves when authorised, rejects when refused. */
  requestIosAuthorization?: () => Promise<void>;
  getCurrentPosition(
    options: PositionOptions,
    onSuccess: (position: ProviderPosition) => void,
    onError: (error: ProviderError) => void,
  ): void;
  /** Optional: live updates. Returns the id for `clearWatch`. */
  watchPosition?(
    options: WatchOptions,
    onSuccess: (position: ProviderPosition) => void,
    onError: (error: ProviderError) => void,
  ): number;
  clearWatch?(id: number): void;
}

/** The provider's error codes (the W3C ones, as `@react-native-community/geolocation` reports them). */
const PERMISSION_DENIED = 1;
const POSITION_UNAVAILABLE = 2;
const TIMEOUT = 3;

/** Maps a provider error to an existing result. Anything not recognised is `failed`. */
export function mapProviderError(error: ProviderError | null | undefined): LocationResult {
  const message = typeof error?.message === 'string' ? error.message : '';
  switch (error?.code) {
    case PERMISSION_DENIED:
      return { kind: 'permissionDenied' };
    case TIMEOUT:
      return { kind: 'timeout' };
    case POSITION_UNAVAILABLE:
      if (/no location provider|location services disabled/i.test(message)) {
        return { kind: 'gpsDisabled' };
      }
      if (/unable to retrieve location|location unknown/i.test(message)) {
        return { kind: 'noFix' };
      }
      return { kind: 'deviceUnavailable' };
    default:
      return { kind: 'failed' };
  }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Turns a provider position into a result, or `failed` when it cannot be valid evidence. */
export function positionToResult(position: ProviderPosition | null | undefined, obtainedAt: number): LocationResult {
  const coords = position?.coords;
  if (!coords) {
    return { kind: 'failed' };
  }
  const evidence: LocationEvidence = {
    latitude: coords.latitude,
    longitude: coords.longitude,
    obtainedAt,
    source: 'device',
  };
  // 0 means "no accuracy" on Android, so it is not a measurement and is left out.
  if (isNumber(coords.accuracy) && coords.accuracy > 0) {
    evidence.accuracyMeters = coords.accuracy;
  }
  if (isNumber(position?.timestamp) && position.timestamp > 0) {
    evidence.deviceFixTime = position.timestamp;
  }
  return validateLocationEvidence(evidence) === null ? { kind: 'located', evidence } : { kind: 'failed' };
}

type PermissionStep = { granted: true; precise: boolean } | { granted: false; result: LocationResult };

async function androidPermission(permissions: AndroidLocationPermissions): Promise<PermissionStep> {
  const precise = await permissions.isGranted('precise');
  const approximate = precise ? true : await permissions.isGranted('approximate');
  if (precise || approximate) {
    return { granted: true, precise };
  }
  const outcome = await permissions.request();
  if (outcome.precise === 'granted') {
    return { granted: true, precise: true };
  }
  if (outcome.approximate === 'granted') {
    return { granted: true, precise: false };
  }
  const blocked = outcome.precise === 'never_ask_again' || outcome.approximate === 'never_ask_again';
  return { granted: false, result: { kind: blocked ? 'permissionBlocked' : 'permissionDenied' } };
}

function acquire(deps: NativeLocationDeps, precise: boolean): Promise<LocationResult> {
  return new Promise<LocationResult>(resolve => {
    let settled = false;
    let guard: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: LocationResult) => {
      if (settled) {
        return;
      }
      settled = true;
      if (guard !== undefined) {
        clearTimeout(guard);
      }
      resolve(result);
    };
    guard = setTimeout(() => finish({ kind: 'timeout' }), LOCATION_TIMEOUT_MS + LOCATION_GUARD_GRACE_MS);
    try {
      deps.getCurrentPosition(
        { timeout: LOCATION_TIMEOUT_MS, maximumAge: LOCATION_MAXIMUM_AGE_MS, enableHighAccuracy: precise },
        position => finish(positionToResult(position, deps.now())),
        error => finish(mapProviderError(error)),
      );
    } catch {
      finish({ kind: 'failed' });
    }
  });
}

/** Permission step shared by one request and a watch: how to go on, or the result to report. */
async function ensurePermission(deps: NativeLocationDeps): Promise<{ precise: boolean } | { result: LocationResult }> {
  if (deps.platform === 'android' && deps.androidPermissions) {
    const step = await androidPermission(deps.androidPermissions);
    return step.granted ? { precise: step.precise } : { result: step.result };
  }
  if (deps.platform === 'ios' && deps.requestIosAuthorization) {
    try {
      await deps.requestIosAuthorization();
      return { precise: true };
    } catch {
      return { result: { kind: 'permissionDenied' } };
    }
  }
  return { result: { kind: 'unavailable' } };
}

/** Builds the device-GPS `LocationPort` from its platform bindings. */
export function createNativeLocationPort(deps: NativeLocationDeps): LocationPort {
  return {
    watchLocation: deps.watchPosition
      ? handlers => {
          let stopped = false;
          let watchId: number | undefined;
          const stop = () => {
            stopped = true;
            if (watchId !== undefined) {
              try {
                deps.clearWatch?.(watchId);
              } catch {
                // Stopping must never throw into the screen.
              }
              watchId = undefined;
            }
          };
          const problem = (result: LocationResult) => {
            if (stopped) {
              return;
            }
            stop(); // a problem ENDS the watch: the screen shows it with a Retry
            handlers.onProblem(result as Parameters<typeof handlers.onProblem>[0]);
          };
          const accept = createWatchThrottle();
          ensurePermission(deps).then(
            step => {
              if (stopped) {
                return;
              }
              if ('result' in step) {
                problem(step.result);
                return;
              }
              try {
                watchId = deps.watchPosition!(
                  {
                    enableHighAccuracy: step.precise,
                    distanceFilter: WATCH_MIN_DISTANCE_M,
                    interval: WATCH_NATIVE_INTERVAL_MS,
                    fastestInterval: WATCH_MIN_INTERVAL_MS,
                  },
                  position => {
                    if (stopped) {
                      return;
                    }
                    const result = positionToResult(position, deps.now());
                    if (result.kind !== 'located') {
                      problem(result);
                    } else if (accept(result.evidence.latitude, result.evidence.longitude, deps.now())) {
                      handlers.onPosition(result);
                    }
                  },
                  error => problem(mapProviderError(error)),
                );
              } catch {
                problem({ kind: 'failed' });
              }
            },
            () => problem({ kind: 'failed' }),
          );
          return stop;
        }
      : undefined,
    async requestLocation(): Promise<LocationResult> {
      try {
        let precise = true;
        if (deps.platform === 'android' && deps.androidPermissions) {
          const step = await androidPermission(deps.androidPermissions);
          if (!step.granted) {
            return step.result;
          }
          precise = step.precise;
        } else if (deps.platform === 'ios' && deps.requestIosAuthorization) {
          try {
            await deps.requestIosAuthorization();
          } catch {
            return { kind: 'permissionDenied' };
          }
        } else {
          // No binding for this platform: nothing can be asked, so say so honestly.
          return { kind: 'unavailable' };
        }
        return await acquire(deps, precise);
      } catch {
        return { kind: 'failed' };
      }
    },
  };
}
