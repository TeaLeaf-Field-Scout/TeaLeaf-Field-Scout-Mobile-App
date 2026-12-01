/**
 * Offline place gazetteer (F3.3-D1): parsing, validation and nearest-place search.
 *
 * PURE and OFFLINE: no network, storage, clock or randomness. The data is a bundled asset
 * (`data/lkGazetteer.json`, built by `scripts/buildGazetteer.js`; sources, licences and
 * statistics are in its `meta` and in `README.md`). A place name is DISPLAY-ONLY information
 * derived from coordinates: it is never part of `LocationEvidence` and never evidence.
 */

export type PlaceLanguage = 'en' | 'si' | 'ta';

export interface GazetteerSource {
  name: string;
  url: string;
  snapshotDate: string;
  license: string;
  licenseUrl: string;
  role: string;
}

export interface GazetteerCounts {
  places: number;
  latin: number;
  si: number;
  ta: number;
  [key: string]: number;
}

export interface GazetteerMeta {
  formatVersion: 1;
  country: string;
  sources: readonly GazetteerSource[];
  /** The search radius derived from the data itself; see `radiusBasis`. */
  maxRadiusKm: number;
  radiusBasis: string;
  counts: GazetteerCounts;
}

/** One place. A missing native name is `null`: it is never replaced by another language. */
export interface GazetteerPlace {
  /** `gn:<geonameId>` (GeoNames) or `wd:<QID>` (Wikidata). */
  id: string;
  latitude: number;
  longitude: number;
  /** The Latin-script name (GeoNames' name, or Wikidata's English label). */
  latinName: string;
  siName: string | null;
  taName: string | null;
  /** Index into `areas`. */
  areaIndex: number;
}

export interface GazetteerArea {
  /** English, as GeoNames gives it, or `null` when unknown. */
  district: string | null;
  province: string | null;
}

export interface Gazetteer {
  meta: GazetteerMeta;
  areas: readonly GazetteerArea[];
  places: readonly GazetteerPlace[];
  /** Records that were malformed and left out (never repaired). */
  skippedPlaces: number;
}

export class GazetteerFormatError extends Error {}

const SINHALA = /[඀-෿]/;
const TAMIL = /[஀-௿]/;
const EARTH_RADIUS_KM = 6371.0088;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
export const isValidCoordinate = (latitude: unknown, longitude: unknown): boolean =>
  isNumber(latitude) && isNumber(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;

/** A native name must be in its own script; anything else is treated as missing, never as a name. */
const nativeOrNull = (value: unknown, script: RegExp): string | null =>
  typeof value === 'string' && value.trim() !== '' && script.test(value) ? value : null;

/**
 * Validates the raw JSON. Malformed PLACE records are skipped and counted; a malformed file
 * (no metadata, no usable place) throws `GazetteerFormatError`.
 */
export function parseGazetteer(raw: unknown): Gazetteer {
  const file = raw as { meta?: Record<string, unknown>; areas?: unknown; places?: unknown } | null;
  if (!file || typeof file !== 'object' || !file.meta || !Array.isArray(file.places) || !Array.isArray(file.areas)) {
    throw new GazetteerFormatError('gazetteer: missing meta, areas or places');
  }
  const meta = file.meta;
  if (meta.formatVersion !== 1 || !isNumber(meta.maxRadiusKm) || meta.maxRadiusKm <= 0 || !Array.isArray(meta.sources)) {
    throw new GazetteerFormatError('gazetteer: unsupported or malformed meta');
  }
  const areas: GazetteerArea[] = file.areas.map(entry => {
    const [district, province] = Array.isArray(entry) ? entry : [];
    return { district: isText(district) ? district : null, province: isText(province) ? province : null };
  });
  const places: GazetteerPlace[] = [];
  const seen = new Set<string>();
  let skippedPlaces = 0;
  for (const record of file.places) {
    const [id, latitude, longitude, latin, si, ta, areaIndex] = Array.isArray(record) ? record : [];
    if (
      !isText(id) ||
      seen.has(id) ||
      !isValidCoordinate(latitude, longitude) ||
      !isText(latin) ||
      !Number.isInteger(areaIndex) ||
      areaIndex < 0 ||
      areaIndex >= areas.length
    ) {
      skippedPlaces += 1;
      continue;
    }
    seen.add(id);
    places.push({
      id,
      latitude,
      longitude,
      latinName: latin,
      siName: nativeOrNull(si, SINHALA),
      taName: nativeOrNull(ta, TAMIL),
      areaIndex,
    });
  }
  if (places.length === 0) {
    throw new GazetteerFormatError('gazetteer: no valid places');
  }
  return {
    meta: meta as unknown as GazetteerMeta,
    areas,
    places,
    skippedPlaces,
  };
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle distance in kilometres (haversine, mean Earth radius). */
export function haversineKm(aLatitude: number, aLongitude: number, bLatitude: number, bLongitude: number): number {
  const dLat = toRadians(bLatitude - aLatitude);
  const dLon = toRadians(bLongitude - aLongitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(aLatitude)) * Math.cos(toRadians(bLatitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface NearestPlace {
  place: GazetteerPlace;
  distanceKm: number;
}

/** Distances closer than this (1 mm) are treated as equal, so the tie-break rule is stable. */
const TIE_KM = 1e-6;

/**
 * The nearest place to a point, within `maxRadiusKm` (default: the gazetteer's own radius), or
 * `null`. DETERMINISTIC: the same input and data always give the same place. Ties (equal
 * distance, for example two places with identical coordinates) go to the place with the smaller
 * `id` in plain string order.
 */
export function findNearestPlace(
  gazetteer: Gazetteer,
  latitude: number,
  longitude: number,
  maxRadiusKm: number = gazetteer.meta.maxRadiusKm,
): NearestPlace | null {
  if (!isValidCoordinate(latitude, longitude)) {
    return null;
  }
  // Cheap box filter first (1 degree of latitude is about 111 km), then the exact distance.
  const latitudeDelta = maxRadiusKm / 111;
  const longitudeDelta = maxRadiusKm / (111 * Math.max(0.01, Math.cos(toRadians(latitude))));
  let best: NearestPlace | null = null;
  for (const place of gazetteer.places) {
    if (Math.abs(place.latitude - latitude) > latitudeDelta || Math.abs(place.longitude - longitude) > longitudeDelta) {
      continue;
    }
    const distanceKm = haversineKm(latitude, longitude, place.latitude, place.longitude);
    if (distanceKm > maxRadiusKm) {
      continue;
    }
    if (
      best === null ||
      distanceKm < best.distanceKm - TIE_KM ||
      (Math.abs(distanceKm - best.distanceKm) <= TIE_KM && place.id < best.place.id)
    ) {
      best = { place, distanceKm };
    }
  }
  return best;
}
