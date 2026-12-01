/** Plain geometry for the location code. No map, no native import. */

const EARTH_RADIUS_M = 6371008.8;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in metres between two [longitude, latitude] pairs. */
export function distanceMeters(a: [number, number], b: [number, number]): number {
  const [lon1, lat1] = [toRad(a[0]), toRad(a[1])];
  const [lon2, lat2] = [toRad(b[0]), toRad(b[1])];
  const h = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The live-location throttle (battery): the first position is always taken; after that a position is taken only when at least
 * `WATCH_MIN_INTERVAL_MS` have passed AND (the device moved at least `WATCH_MIN_DISTANCE_M`, or `WATCH_MAX_SILENCE_MS` have passed
 * so the accuracy circle can still refresh while standing still). Pure and in memory only: it keeps the last accepted point,
 * nothing is stored.
 */
export const WATCH_MIN_INTERVAL_MS = 2_000;
export const WATCH_MIN_DISTANCE_M = 10;
export const WATCH_MAX_SILENCE_MS = 30_000;
/** The interval hint given to the native watch (the provider may ignore it; the throttle above is what the app relies on). */
export const WATCH_NATIVE_INTERVAL_MS = 5_000;

export function createWatchThrottle() {
  let last: { point: [number, number]; at: number } | null = null;
  return (latitude: number, longitude: number, now: number): boolean => {
    const point: [number, number] = [longitude, latitude];
    if (last !== null) {
      const elapsed = now - last.at;
      if (elapsed < WATCH_MIN_INTERVAL_MS) {
        return false;
      }
      if (distanceMeters(last.point, point) < WATCH_MIN_DISTANCE_M && elapsed < WATCH_MAX_SILENCE_MS) {
        return false;
      }
    }
    last = { point, at: now };
    return true;
  };
}
