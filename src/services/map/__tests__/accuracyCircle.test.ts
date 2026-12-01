/**
 * @format
 */
import { ACCURACY_CIRCLE_POINTS, accuracyCircle, distanceMeters } from '../accuracyCircle';

// Synthetic position (a point in the sea south-west of Sri Lanka), never a recorded location.
const LAT = 5.5;
const LON = 79.5;

describe('accuracyCircle', () => {
  test('radius: every ring point is the reported accuracy from the centre (within 0.5%)', () => {
    for (const meters of [5, 25, 120, 1500]) {
      const circle = accuracyCircle(LAT, LON, meters)!;
      for (const point of circle.geometry.coordinates[0]) {
        expect(Math.abs(distanceMeters([LON, LAT], point) - meters) / meters).toBeLessThan(0.005);
      }
    }
  });

  test('GeoJSON order: coordinates are [longitude, latitude]', () => {
    const circle = accuracyCircle(LAT, LON, 100)!;
    for (const [lon, lat] of circle.geometry.coordinates[0]) {
      expect(Math.abs(lon - LON)).toBeLessThan(0.01);
      expect(Math.abs(lat - LAT)).toBeLessThan(0.01);
    }
    // A swapped pair would put the longitude (79.5) where the latitude belongs.
    expect(circle.geometry.coordinates[0][0][0]).toBeGreaterThan(70);
    expect(circle.geometry.coordinates[0][0][1]).toBeLessThan(10);
  });

  test('the ring is closed, has 64 distinct points + the closing one, and is a Polygon feature', () => {
    const circle = accuracyCircle(LAT, LON, 50)!;
    const ring = circle.geometry.coordinates[0];
    expect(circle.type).toBe('Feature');
    expect(circle.geometry.type).toBe('Polygon');
    expect(ring).toHaveLength(ACCURACY_CIRCLE_POINTS + 1);
    expect(ring[ring.length - 1]).toEqual(ring[0]);
    expect(new Set(ring.slice(0, -1).map(p => p.join(','))).size).toBe(ACCURACY_CIRCLE_POINTS);
  });

  test('it is centred on the position', () => {
    const ring = accuracyCircle(LAT, LON, 80)!.geometry.coordinates[0].slice(0, -1);
    const meanLon = ring.reduce((a, p) => a + p[0], 0) / ring.length;
    const meanLat = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    expect(meanLon).toBeCloseTo(LON, 5);
    expect(meanLat).toBeCloseTo(LAT, 5);
  });

  test.each([undefined, 0, -3, NaN, Infinity])('accuracy %p gives no circle: nothing is invented', value => {
    expect(accuracyCircle(LAT, LON, value as number | undefined)).toBeNull();
  });

  test('an invalid position gives no circle', () => {
    expect(accuracyCircle(91, LON, 10)).toBeNull();
    expect(accuracyCircle(LAT, 181, 10)).toBeNull();
    expect(accuracyCircle(NaN, LON, 10)).toBeNull();
  });
});
