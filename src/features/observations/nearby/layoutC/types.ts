import type { CellCoord } from './cellKey';

/**
 * The decoded form of a Layout C v2 cell (specification 1.3, `decodedGeometryRepresentation`).
 *
 * GEOMETRY is one flat `Int32Array` per record:
 *   - `coords` holds every vertex of every ring back to back, x and y interleaved: [x0, y0, x1, y1, ...];
 *   - `ringOffsets` has ringCount + 1 entries; ring i occupies vertices ringOffsets[i] .. ringOffsets[i + 1] - 1,
 *     that is coords[2 * ringOffsets[i]] .. coords[2 * ringOffsets[i + 1] - 1], and ringOffsets[0] is 0.
 *   - a point has ringOffsets [0, 1], a line [0, n], a polygon [0, n1, n1 + n2, ...] with the first ring the OUTER
 *     ring and the others holes. Rings are stored open (the closing vertex is not stored).
 * Values are ABSOLUTE coordinates in quanta of 1e-5 degree. After the range check (|x| <= 18,000,000,
 * |y| <= 9,000,000) every value fits an Int32 exactly.
 *
 * The typed arrays are READ-ONLY by contract: treat them as immutable.
 */

export type IdType = 'n' | 'w' | 'r';
/** 0 point, 1 line, 2 polygon. */
export type GeometryType = 0 | 1 | 2;
/** [minLon, minLat, maxLon, maxLat] of the whole parent feature, in quanta. */
export type BoundingBox = readonly [number, number, number, number];

export interface Geometry {
  readonly type: GeometryType;
  readonly coords: Int32Array;
  readonly ringOffsets: Int32Array;
}

export interface FeatureRecord {
  /** The stable OSM id, "n123", "w123" or "r123". */
  readonly id: string;
  readonly idType: IdType;
  readonly idNumber: number;
  readonly classIndex: number;
  readonly className: string;
  readonly sub: string;
  readonly generic: boolean;
  readonly tea: boolean;
  /** This record is a clipped piece of a larger geometry. */
  readonly clipped: boolean;
  /** A weak named area (one independent identifier group). */
  readonly weak: boolean;
  /** The identifier groups of a named area, or `null` when the record has no id-mask. */
  readonly idMask: number | null;
  readonly name: string;
  readonly wikidata: string;
  readonly nameSi: string;
  readonly nameTa: string;
  readonly nameEn: string;
  /** The ORIGINAL bounding box of the whole parent feature (equal to the record's own box when it was omitted). */
  readonly bbox: BoundingBox;
  readonly geometry: Geometry;
}

export interface DecodedCell {
  readonly coord: CellCoord;
  readonly records: readonly FeatureRecord[];
}
