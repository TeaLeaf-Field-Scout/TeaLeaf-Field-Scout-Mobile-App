import type { LocationEvidence } from './ports';

/**
 * Location evidence validation (F3.3-A).
 *
 * PURE: no clock, device, network or storage. It decides only whether a value
 * CAN be evidence, and never repairs one: an invalid value is refused, never
 * clamped, rounded, defaulted or replaced, and a missing optional value stays
 * missing. It applies no accuracy threshold (none is approved) and no policy.
 *
 * Rules:
 * - latitude is a finite number from -90 to 90, longitude a finite number from
 *   -180 to 180 (a string, NaN, Infinity or an out-of-range value is invalid);
 * - `obtainedAt` is a finite number (epoch milliseconds, supplied by the caller);
 * - `deviceFixTime`, when present, is a finite number. It is never derived from
 *   `obtainedAt`;
 * - `accuracyMeters`, when present, is a finite number that is not negative;
 * - a MANUAL selection carries no device-reported data: no `accuracyMeters` and no
 *   `deviceFixTime`. Otherwise a pin could be mistaken for a GPS reading.
 */

export type LocationEvidenceProblem =
  | 'invalidLatitude'
  | 'invalidLongitude'
  | 'invalidObtainedAt'
  | 'invalidDeviceFixTime'
  | 'invalidAccuracy'
  | 'unknownSource'
  | 'manualWithDeviceData';

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** The first problem that stops `value` being evidence, or `null` when it is valid. */
export function validateLocationEvidence(value: unknown): LocationEvidenceProblem | null {
  if (value === null || typeof value !== 'object') {
    return 'invalidLatitude';
  }
  const evidence = value as Partial<Record<keyof LocationEvidence, unknown>>;
  if (!isFiniteNumber(evidence.latitude) || evidence.latitude < -90 || evidence.latitude > 90) {
    return 'invalidLatitude';
  }
  if (!isFiniteNumber(evidence.longitude) || evidence.longitude < -180 || evidence.longitude > 180) {
    return 'invalidLongitude';
  }
  if (!isFiniteNumber(evidence.obtainedAt)) {
    return 'invalidObtainedAt';
  }
  if (evidence.source !== 'device' && evidence.source !== 'manual') {
    return 'unknownSource';
  }
  if (evidence.deviceFixTime !== undefined && !isFiniteNumber(evidence.deviceFixTime)) {
    return 'invalidDeviceFixTime';
  }
  if (evidence.accuracyMeters !== undefined && (!isFiniteNumber(evidence.accuracyMeters) || evidence.accuracyMeters < 0)) {
    return 'invalidAccuracy';
  }
  if (evidence.source === 'manual' && (evidence.accuracyMeters !== undefined || evidence.deviceFixTime !== undefined)) {
    return 'manualWithDeviceData';
  }
  return null;
}

export function isValidLocationEvidence(value: unknown): value is LocationEvidence {
  return validateLocationEvidence(value) === null;
}

/**
 * Evidence for a point the worker selected: manual provenance, the coordinates as
 * given, `obtainedAt` as supplied, and NO accuracy and NO device fix time. Returns
 * `null` for invalid coordinates (it never fixes them).
 */
export function createManualLocationEvidence(latitude: number, longitude: number, obtainedAt: number): LocationEvidence | null {
  const evidence: LocationEvidence = { latitude, longitude, obtainedAt, source: 'manual' };
  return validateLocationEvidence(evidence) === null ? evidence : null;
}
