/**
 * The accuracy circle of a device position: a GeoJSON polygon of radius = the accuracy the device REPORTED (metres), drawn around the
 * position the app already holds (its own `LocationPort` evidence; MapLibre's built-in user-location layer is not used, so there is
 * one location source only).
 *
 * Nothing is invented: with an unknown, zero, negative or non-finite accuracy, or an invalid position, there is NO circle (`null`).
 * This file is pure geometry; it imports no map library, so it can be tested without a map and used by any renderer.
 *
 * GEODESIC APPROXIMATION: each point is the destination point on a sphere (R = 6,371,008.8 m) at a bearing from the centre. The error
 * against the WGS84 ellipsoid is well under 0.5% at these radii, far below the accuracy value itself.
 */

const EARTH_RADIUS_M = 6371008.8;
/** Points on the ring (the ring is closed, so the polygon has this many + 1 coordinates). */
export const ACCURACY_CIRCLE_POINTS = 64;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** A GeoJSON Polygon feature: one closed ring of [longitude, latitude] pairs (GeoJSON order, NOT lat/lon). */
export interface AccuracyCirclePolygon {
  type: 'Feature';
  properties: { accuracyMeters: number };
  geometry: { type: 'Polygon'; coordinates: [Array<[number, number]>] };
}

export function accuracyCircle(
  latitude: number,
  longitude: number,
  accuracyMeters: number | undefined,
  points: number = ACCURACY_CIRCLE_POINTS,
): AccuracyCirclePolygon | null {
  if (
    accuracyMeters === undefined ||
    !Number.isFinite(accuracyMeters) ||
    accuracyMeters <= 0 ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }
  const lat1 = toRad(latitude);
  const lon1 = toRad(longitude);
  const angular = accuracyMeters / EARTH_RADIUS_M;
  const ring: Array<[number, number]> = [];
  for (let i = 0; i < points; i += 1) {
    const bearing = (2 * Math.PI * i) / points;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing));
    const lon2 =
      lon1 +
      Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1), Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2));
    // Normalise the longitude to -180..180.
    const lon = ((toDeg(lon2) + 540) % 360) - 180;
    ring.push([lon, toDeg(lat2)]);
  }
  ring.push([ring[0][0], ring[0][1]]); // closed ring: the last coordinate equals the first
  return {
    type: 'Feature',
    properties: { accuracyMeters },
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

export { distanceMeters } from '../location/geo';
