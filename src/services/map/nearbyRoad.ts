/**
 * "Nearby road (from map)": a road name read from the vector tiles that are ALREADY loaded and drawn, at the marker.
 *
 * It asks MapLibre which road labels are rendered in a small box around the marker (`queryRenderedFeatures`). That is a local
 * query of what is on screen:
 * - it makes NO network request, and it sends no coordinate anywhere (no reverse-geocoding service is used);
 * - it logs nothing;
 * - it is a label of the MAP, never an address: nothing here claims the worker is on that road.
 * If the map has not drawn any road label near the marker, or the query fails, the result is `null` and the screen shows nothing.
 *
 * This file imports nothing (the map object is passed in), so it can be tested without MapLibre.
 */

export type PixelPoint = [number, number];

/** The part of MapLibre's map handle this needs. */
export interface RoadQueryMap {
  project(lngLat: [number, number]): Promise<PixelPoint>;
  queryRenderedFeatures(bounds: [PixelPoint, PixelPoint], options: { layers: string[] }): Promise<RoadFeature[]>;
}

/** A rendered feature as MapLibre returns it (GeoJSON-like). */
export interface RoadFeature {
  geometry?: { type?: string; coordinates?: unknown } | null;
  properties?: Record<string, unknown> | null;
}

/** Half the side of the search box around the marker, in screen pixels (about 230 m at the preview zoom). */
export const ROAD_SEARCH_RADIUS_PX = 48;

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/** The name to show: the style's own rule for road labels (Latin and non-Latin name together, else English, else local). */
export function roadName(properties: Record<string, unknown> | null | undefined): string | null {
  if (!properties) {
    return null;
  }
  const nonLatin = text(properties['name:nonlatin']);
  if (nonLatin !== null) {
    const latin = text(properties['name:latin']);
    return latin !== null ? `${latin} ${nonLatin}` : nonLatin;
  }
  return text(properties.name_en) ?? text(properties.name);
}

/** A road number (for example "XY12"), used only when no feature near the marker has a name. */
export function roadRef(properties: Record<string, unknown> | null | undefined): string | null {
  return properties ? text(properties.ref) : null;
}

function vertices(coordinates: unknown, out: [number, number][]): void {
  if (!Array.isArray(coordinates)) {
    return;
  }
  if (coordinates.length >= 2 && typeof coordinates[0] === 'number' && typeof coordinates[1] === 'number') {
    out.push([coordinates[0], coordinates[1]]);
    return;
  }
  for (const part of coordinates) {
    vertices(part, out);
  }
}

/** Distance in metres from the marker to the nearest vertex of the feature (Infinity when it has no geometry). Local arithmetic only. */
function distanceTo(lng: number, lat: number, feature: RoadFeature): number {
  const points: [number, number][] = [];
  vertices(feature.geometry?.coordinates, points);
  const metresPerDegreeLng = 111320 * Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const [pointLng, pointLat] of points) {
    const dx = (pointLng - lng) * metresPerDegreeLng;
    const dy = (pointLat - lat) * 110540;
    best = Math.min(best, Math.hypot(dx, dy));
  }
  return best;
}

function nearest(features: RoadFeature[], lng: number, lat: number, pick: (f: RoadFeature) => string | null): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const feature of features) {
    const label = pick(feature);
    if (label === null) {
      continue;
    }
    const distance = distanceTo(lng, lat, feature);
    if (best === null || distance < bestDistance) {
      best = label;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The name (else the number) of the road label nearest to `lngLat` among the rendered labels in a small box around it, or
 * `null`. `layers` are the style's road label layer ids (`MAP_PROVIDER.roadLayers`); with none it returns `null` at once.
 */
export async function findNearbyRoad(
  map: RoadQueryMap,
  lngLat: [number, number],
  layers: { names: ReadonlyArray<string>; refs: ReadonlyArray<string> } | undefined,
): Promise<string | null> {
  const ids = layers ? [...layers.names, ...layers.refs] : [];
  if (ids.length === 0) {
    return null;
  }
  const [x, y] = await map.project(lngLat);
  const box: [PixelPoint, PixelPoint] = [
    [x - ROAD_SEARCH_RADIUS_PX, y - ROAD_SEARCH_RADIUS_PX],
    [x + ROAD_SEARCH_RADIUS_PX, y + ROAD_SEARCH_RADIUS_PX],
  ];
  const features = await map.queryRenderedFeatures(box, { layers: ids });
  const [lng, lat] = lngLat;
  return nearest(features, lng, lat, f => roadName(f.properties)) ?? nearest(features, lng, lat, f => roadRef(f.properties));
}
