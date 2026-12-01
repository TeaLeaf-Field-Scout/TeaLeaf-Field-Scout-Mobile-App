/**
 * Resource limits of the Layout C v2 decoder.
 *
 * THE FIVE VALUES BELOW ARE PROVISIONAL. They are engineering resource-protection limits approved on
 * 2026-11-18, NOT constraints of the binary format, and they have NOT been validated on the target device
 * (Redmi 13C). They must not be raised silently, and the decoder is not claimed safe on a phone until they
 * are validated there. They are parameters: every call can inject its own (smaller or larger) values.
 *
 * The STRUCTURAL bounds at the bottom are different: they follow from the format itself (a record needs at
 * least 8 bytes, a vertex at least 2) and are not provisional.
 */

export interface LayoutCLimits {
  /** The largest cell (input length) accepted, in bytes. */
  readonly maxCellBytes: number;
  readonly maxRecordsPerCell: number;
  /** The largest vertex count of one ring (or of a line). */
  readonly maxVerticesPerRing: number;
  readonly maxRingsPerPolygon: number;
  readonly maxStringBytes: number;
}

/** PROVISIONAL (see the note above). */
export const PROVISIONAL_LIMITS: Readonly<LayoutCLimits> = Object.freeze({
  maxCellBytes: 4194304,
  maxRecordsPerCell: 100000,
  maxVerticesPerRing: 1000000,
  maxRingsPerPolygon: 65535,
  maxStringBytes: 65535,
});

const LIMIT_NAMES: readonly (keyof LayoutCLimits)[] = [
  'maxCellBytes',
  'maxRecordsPerCell',
  'maxVerticesPerRing',
  'maxRingsPerPolygon',
  'maxStringBytes',
];

/**
 * The provisional limits with any overrides applied. A bad override (not a positive safe integer) is a
 * PROGRAMMING error in the caller, not malformed data, so it throws a `RangeError`.
 */
export function withLimits(overrides?: Partial<LayoutCLimits>): LayoutCLimits {
  if (overrides === undefined) {
    return PROVISIONAL_LIMITS;
  }
  const merged: { -readonly [K in keyof LayoutCLimits]: number } = { ...PROVISIONAL_LIMITS };
  for (const name of LIMIT_NAMES) {
    const value = overrides[name];
    if (value === undefined) {
      continue;
    }
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new RangeError('Layout C limit ' + name + ' must be a positive safe integer');
    }
    merged[name] = value;
  }
  return merged;
}

// ---- structural bounds (derived from the format, not provisional) ----

/** The smallest possible record: byte0, byte1, id, sub, name length, geometry type and a 2-byte point. */
export const MIN_RECORD_BYTES = 8;
/** Every vertex needs at least two bytes (one zigzag varint per axis). */
export const MIN_VERTEX_BYTES = 2;

/** The coordinate range in quanta (1e-5 degree): |longitude| <= 180 degrees, |latitude| <= 90 degrees. */
export const MAX_ABS_X = 18000000;
export const MAX_ABS_Y = 9000000;
