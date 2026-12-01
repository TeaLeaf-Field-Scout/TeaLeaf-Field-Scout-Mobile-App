import { findNearestPlace, isValidCoordinate, parseGazetteer } from './gazetteer';
import type { Gazetteer, PlaceLanguage } from './gazetteer';

/**
 * The approximate place name for a recorded location (F3.3-D1).
 *
 * DISPLAY-ONLY metadata derived from coordinates. It is not part of `LocationEvidence`, it is
 * never stored with it, and a failed or empty lookup never affects the evidence or blocks the
 * worker. It is an APPROXIMATE NEARBY populated place, not a verified town or address.
 *
 * LANGUAGE RULES. The result says exactly which language each piece of text is in:
 * - the name in the REQUESTED language when the data has one (`inRequestedLanguage`);
 * - otherwise `requestedLanguageUnavailable`, carrying the Latin-script name so the UI can show it
 *   LABELLED as such. A Sinhala or Tamil name is never guessed, transliterated or replaced silently;
 * - district and province names are English only (the sources' Sinhala and Tamil versions are
 *   missing or defective), so for Sinhala and Tamil the area is `unavailableInRequestedLanguage`.
 */

export type { PlaceLanguage } from './gazetteer';

export interface PlaceNameQuery {
  latitude: number;
  longitude: number;
  language: PlaceLanguage;
}

export type PlaceNameText =
  | { status: 'inRequestedLanguage'; language: PlaceLanguage; text: string }
  | { status: 'requestedLanguageUnavailable'; requestedLanguage: 'si' | 'ta'; latinText: string };

export type PlaceAreaLabels =
  | { status: 'available'; language: 'en'; district: string | null; province: string | null }
  | { status: 'unavailableInRequestedLanguage'; requestedLanguage: 'si' | 'ta' };

export type PlaceNameResult =
  | {
      kind: 'found';
      placeId: string;
      /** Which dataset the place came from. */
      source: 'geonames' | 'wikidata';
      /** Great-circle distance to the matched place's point. Not shown: place points are not exact. */
      distanceKm: number;
      name: PlaceNameText;
      area: PlaceAreaLabels;
    }
  /** No known populated place within the search radius: nothing is named. */
  | { kind: 'noNearbyPlace'; maxRadiusKm: number }
  | { kind: 'invalidCoordinates' }
  /** The data could not be loaded. */
  | { kind: 'unavailable' };

/** Future or alternative source of place names. */
export interface PlaceNamePort {
  lookup(query: PlaceNameQuery): Promise<PlaceNameResult>;
}

/** The pure lookup over loaded data. */
export function lookupInGazetteer(gazetteer: Gazetteer, query: PlaceNameQuery): PlaceNameResult {
  if (!isValidCoordinate(query.latitude, query.longitude)) {
    return { kind: 'invalidCoordinates' };
  }
  const nearest = findNearestPlace(gazetteer, query.latitude, query.longitude);
  if (nearest === null) {
    return { kind: 'noNearbyPlace', maxRadiusKm: gazetteer.meta.maxRadiusKm };
  }
  const { place, distanceKm } = nearest;
  let name: PlaceNameText;
  if (query.language === 'en') {
    name = { status: 'inRequestedLanguage', language: 'en', text: place.latinName };
  } else {
    const native = query.language === 'si' ? place.siName : place.taName;
    name =
      native !== null
        ? { status: 'inRequestedLanguage', language: query.language, text: native }
        : { status: 'requestedLanguageUnavailable', requestedLanguage: query.language, latinText: place.latinName };
  }
  const area = gazetteer.areas[place.areaIndex];
  return {
    kind: 'found',
    placeId: place.id,
    source: place.id.startsWith('wd:') ? 'wikidata' : 'geonames',
    distanceKm,
    name,
    area:
      query.language === 'en'
        ? { status: 'available', language: 'en', district: area?.district ?? null, province: area?.province ?? null }
        : { status: 'unavailableInRequestedLanguage', requestedLanguage: query.language },
  };
}

/** A port over a gazetteer loader. The data is loaded once, on the first lookup, and kept in memory. */
export function createGazetteerPlaceNamePort(load: () => unknown): PlaceNamePort {
  let loaded: Gazetteer | null = null;
  return {
    async lookup(query) {
      try {
        if (loaded === null) {
          loaded = parseGazetteer(load());
        }
        return lookupInGazetteer(loaded, query);
      } catch {
        return { kind: 'unavailable' };
      }
    },
  };
}

/** The bundled Sri Lanka gazetteer, required lazily so the file is read only when a name is first needed. */
const bundledPlaceNamePort: PlaceNamePort = createGazetteerPlaceNamePort(() =>
  require('./data/lkGazetteer.json'),
);

let active: PlaceNamePort | null = null;

export function getPlaceNamePort(): PlaceNamePort {
  return active ?? bundledPlaceNamePort;
}

/** Registers a port, or restores the bundled gazetteer when given `null`. Used by tests. */
export function setPlaceNamePort(next: PlaceNamePort | null): void {
  active = next;
}
