/**
 * Location accuracy classification (Phase 2C, P1). PROVISIONAL.
 *
 * PURE: it reads one number and returns one class. No clock, device, network, storage, permission, session, reducer,
 * React or UI code is used or imported, and nothing here is wired to any of them yet (P1 adds only the classifier).
 *
 * WHAT IT CLASSIFIES. The device-reported horizontal accuracy radius in metres, as `LocationEvidence.accuracyMeters`
 * holds it (Android reports about 68% confidence). The input is the RAW value the device reported:
 * - it is NEVER rounded, truncated or otherwise adjusted before it is compared. Display rounding (the Location screen
 *   shows at most two decimals) must never influence the class: 10.004 is GOOD even though it is displayed as "10";
 * - a value is compared exactly: 10 is EXCELLENT and the next representable number above 10 is GOOD.
 *
 * THE PROVISIONAL BANDS (upper bound inclusive, so every valid value falls in exactly one band):
 *
 *   EXCELLENT   accuracy <= 10 m
 *   GOOD        accuracy >  10 m and <= 20 m
 *   FAIR        accuracy >  20 m and <= 50 m
 *   POOR        accuracy >  50 m and <= 100 m
 *   VERY_POOR   accuracy > 100 m
 *   UNKNOWN     accuracy unavailable or invalid
 *
 * These thresholds are PROVISIONAL (decision record P0, PD-1 and PD-11): they must be validated in a field pilot
 * before they are considered final. They live in this one place so they can change without touching stored data.
 *
 * UNKNOWN. Anything that is not a finite, strictly positive `number` is UNKNOWN: `null`, `undefined`, `NaN`, `Infinity`,
 * `-Infinity`, zero, negative values, and every non-number (a string, boolean, object, array, function, bigint or symbol: a
 * numeric string is NOT converted). An unavailable or invalid accuracy is NEVER classified as EXCELLENT, GOOD, FAIR,
 * POOR or VERY_POOR (P0, PD-10).
 *
 * ZERO (project lead decision): `0` is UNKNOWN, never EXCELLENT. Zero is not a meaningful measured accuracy radius and
 * may mean the accuracy is unavailable (Android uses 0 for "no accuracy"). Both 0 and -0 are UNKNOWN. The smallest
 * positive value is EXCELLENT.
 *
 * NOT IN THIS FILE: what a class means for the worker (candidate or accepted, warnings, retry advice), replacement of a
 * recorded location, the "Use this location anyway" action, wording, translations and persistence. Those are later phases.
 */

/** Every class, from best to worst, then UNKNOWN. */
export const LOCATION_ACCURACY_CLASSES = ['EXCELLENT', 'GOOD', 'FAIR', 'POOR', 'VERY_POOR', 'UNKNOWN'] as const;

export type LocationAccuracyClass = (typeof LOCATION_ACCURACY_CLASSES)[number];

/**
 * PROVISIONAL upper bounds in metres, each INCLUSIVE. EXCELLENT is up to `excellent`; GOOD is above that and up to
 * `good`; FAIR above that and up to `fair`; POOR above that and up to `poor`; VERY_POOR is above `poor`. Frozen, so
 * nothing can change them at run time.
 */
export const PROVISIONAL_ACCURACY_LIMITS_METERS = Object.freeze({
  excellent: 10,
  good: 20,
  fair: 50,
  poor: 100,
});

/**
 * The class of a RAW reported accuracy in metres. Total and side-effect free: it accepts any value, never throws, never
 * mutates anything and returns the same class for the same input.
 */
export function classifyLocationAccuracy(accuracyMeters: unknown): LocationAccuracyClass {
  if (typeof accuracyMeters !== 'number' || !Number.isFinite(accuracyMeters) || accuracyMeters <= 0) {
    return 'UNKNOWN';
  }
  if (accuracyMeters <= PROVISIONAL_ACCURACY_LIMITS_METERS.excellent) {
    return 'EXCELLENT';
  }
  if (accuracyMeters <= PROVISIONAL_ACCURACY_LIMITS_METERS.good) {
    return 'GOOD';
  }
  if (accuracyMeters <= PROVISIONAL_ACCURACY_LIMITS_METERS.fair) {
    return 'FAIR';
  }
  if (accuracyMeters <= PROVISIONAL_ACCURACY_LIMITS_METERS.poor) {
    return 'POOR';
  }
  return 'VERY_POOR';
}
