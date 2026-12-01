/* eslint-disable no-bitwise -- the flag fields are single BYTES (at most 255), where masking is exact and safe */
import { cellOrigin } from './cellKey';
import type { CellCoord } from './cellKey';
import { DecodeFailure } from './errors';
import type { DecodeResult, LayoutCError } from './errors';
import { MAX_ABS_X, MAX_ABS_Y, MIN_RECORD_BYTES, MIN_VERTEX_BYTES, withLimits } from './limits';
import type { LayoutCLimits } from './limits';
import type { CellDecodeContext } from './manifest';
import { ByteReader } from './reader';
import type { BoundingBox, DecodedCell, FeatureRecord, Geometry, GeometryType, IdType } from './types';

/**
 * The Layout C v2 cell decoder (specification 1.3, `decoderPolicy.checkOrder`).
 *
 * STRICT, FAIL-CLOSED, ALL-OR-NOTHING: any problem discards the whole cell and returns an error; a partial list of
 * records is never returned. The check order is the specification's, so the same input always gives the same code:
 *
 *   1. input length above the cell-size cap                         -> LIMIT_EXCEEDED
 *   2. header: fewer than 3 bytes -> TRUNCATED; magic -> BAD_MAGIC; version -> UNSUPPORTED_VERSION
 *   3. record count: varint -> BAD_VARINT; above the cap -> LIMIT_EXCEEDED; above remaining / 8 -> TRUNCATED;
 *      differs from a supplied expected count -> COUNT_MISMATCH   (all BEFORE any record is read)
 *   4. each record in READ order, the first violated rule deciding:
 *      reserved bits -> class -> id type -> id varint -> sub-class -> strings (cap, fit, UTF-8) -> id-mask bit 128
 *      -> bounding-box corners (range-checked IMMEDIATELY when read) -> geometry type -> counts (cap, fit, minimum)
 *      -> each vertex range-checked as it accumulates -> bounding-box containment after the geometry
 *   5. bytes after the last record                                  -> TRAILING_BYTES
 *
 * ALLOCATION. Every array is allocated only after the cap AND the structural bound (from the remaining input) have
 * passed: a rejected input never allocates geometry. Geometry is one flat Int32Array per record (single ring: exact
 * size; several rings: grown by doubling, never beyond the structural bound, trimmed once at the end).
 *
 * ITERATIVE: loops only; no recursion; no spread-argument calls; the own bounding box is a loop.
 */

export interface DecodeOptions {
  /** PROVISIONAL limits to use instead of the defaults (a partial override). */
  readonly limits?: Partial<LayoutCLimits>;
  /**
   * The record count the manifest promises for this cell (the loader passes the listed count, or 0 for an unlisted
   * key). When present, a different declared count is COUNT_MISMATCH. When absent the check is skipped.
   */
  readonly expectedCount?: number;
}

interface State {
  readonly reader: ByteReader;
  readonly context: CellDecodeContext;
  readonly limits: LayoutCLimits;
  readonly ox: number;
  readonly oy: number;
}

const ID_TYPES: readonly IdType[] = ['n', 'w', 'r'];

function checkX(reader: ByteReader, x: number): void {
  if (x > MAX_ABS_X || x < -MAX_ABS_X) {
    reader.fail('COORD_RANGE');
  }
}

function checkY(reader: ByteReader, y: number): void {
  if (y > MAX_ABS_Y || y < -MAX_ABS_Y) {
    reader.fail('COORD_RANGE');
  }
}

/** Reads the vertices of one ring into `coords` starting at `start`, and widens the running box. */
function readRing(state: State, n: number, coords: Int32Array, start: number, box: number[]): void {
  const reader = state.reader;
  // INLINED for speed (the calls dominate this loop). Each delta below is read as a complete one-byte varint when the byte
  // at `reader.pos` is below 128 (position advances by 1, zigzag mapping identical to `ByteReader.zigzag`), and with
  // `reader.zigzag()` otherwise (multi-byte, malformed, or at the end of the data: TRUNCATED, BAD_VARINT as before).
  // The range checks are `checkX` / `checkY` written out; the failure offset is `reader.pos` at that moment, i.e. just
  // after the coordinate that failed, and x is read AND checked before y is read.
  const bytes = reader.bytes;
  let b = bytes[reader.pos];
  let step: number;
  if (b < 128) {
    reader.pos += 1;
    step = b % 2 === 0 ? b / 2 : -(b + 1) / 2;
  } else {
    step = reader.zigzag();
  }
  let x = step + state.ox;
  if (x > MAX_ABS_X || x < -MAX_ABS_X) {
    reader.fail('COORD_RANGE');
  }
  b = bytes[reader.pos];
  if (b < 128) {
    reader.pos += 1;
    step = b % 2 === 0 ? b / 2 : -(b + 1) / 2;
  } else {
    step = reader.zigzag();
  }
  let y = step + state.oy;
  if (y > MAX_ABS_Y || y < -MAX_ABS_Y) {
    reader.fail('COORD_RANGE');
  }
  let minX = box[0];
  let minY = box[1];
  let maxX = box[2];
  let maxY = box[3];
  let at = start;
  coords[at] = x;
  coords[at + 1] = y;
  at += 2;
  if (x < minX) {
    minX = x;
  }
  if (x > maxX) {
    maxX = x;
  }
  if (y < minY) {
    minY = y;
  }
  if (y > maxY) {
    maxY = y;
  }
  for (let i = 1; i < n; i += 1) {
    b = bytes[reader.pos];
    if (b < 128) {
      reader.pos += 1;
      step = b % 2 === 0 ? b / 2 : -(b + 1) / 2;
    } else {
      step = reader.zigzag();
    }
    x += step;
    if (x > MAX_ABS_X || x < -MAX_ABS_X) {
      reader.fail('COORD_RANGE');
    }
    b = bytes[reader.pos];
    if (b < 128) {
      reader.pos += 1;
      step = b % 2 === 0 ? b / 2 : -(b + 1) / 2;
    } else {
      step = reader.zigzag();
    }
    y += step;
    if (y > MAX_ABS_Y || y < -MAX_ABS_Y) {
      reader.fail('COORD_RANGE');
    }
    coords[at] = x;
    coords[at + 1] = y;
    at += 2;
    if (x < minX) {
      minX = x;
    }
    if (x > maxX) {
      maxX = x;
    }
    if (y < minY) {
      minY = y;
    }
    if (y > maxY) {
      maxY = y;
    }
  }
  box[0] = minX;
  box[1] = minY;
  box[2] = maxX;
  box[3] = maxY;
}

/** A vertex count: the cap, then the structural bound, then the minimum (2 for a line, 3 for a ring). */
function readVertexCount(state: State, minimum: number): number {
  const reader = state.reader;
  const at = reader.pos;
  const n = reader.uvarint();
  if (n > state.limits.maxVerticesPerRing) {
    return reader.fail('LIMIT_EXCEEDED', at);
  }
  if (n > Math.floor(reader.remaining / MIN_VERTEX_BYTES)) {
    return reader.fail('TRUNCATED', at);
  }
  if (n < minimum) {
    return reader.fail('INVALID_GEOMETRY', at);
  }
  return n;
}

function readGeometry(state: State, type: GeometryType, box: number[]): Geometry {
  const reader = state.reader;
  if (type === 0) {
    const coords = new Int32Array(2);
    readRing(state, 1, coords, 0, box);
    const pointOffsets = new Int32Array(2);
    pointOffsets[1] = 1;
    return { type, coords, ringOffsets: pointOffsets };
  }
  if (type === 1) {
    const n = readVertexCount(state, 2);
    const coords = new Int32Array(n * 2);
    readRing(state, n, coords, 0, box);
    const lineOffsets = new Int32Array(2);
    lineOffsets[1] = n;
    return { type, coords, ringOffsets: lineOffsets };
  }
  // polygon
  const ringsAt = reader.pos;
  const ringCount = reader.uvarint();
  if (ringCount > state.limits.maxRingsPerPolygon) {
    return reader.fail('LIMIT_EXCEEDED', ringsAt);
  }
  if (ringCount > reader.remaining) {
    return reader.fail('TRUNCATED', ringsAt);
  }
  if (ringCount < 1) {
    return reader.fail('INVALID_GEOMETRY', ringsAt);
  }
  const ringOffsets = new Int32Array(ringCount + 1);
  let coords = new Int32Array(0);
  let used = 0; // Int32 entries in use
  for (let ring = 0; ring < ringCount; ring += 1) {
    const n = readVertexCount(state, 3);
    const needed = used + n * 2;
    if (needed > coords.length) {
      // growth never exceeds the structural bound (every remaining byte can add at most one Int32 entry)
      let capacity = ring === ringCount - 1 || ring === 0 ? needed : Math.max(needed, coords.length * 2);
      capacity = Math.min(capacity, used + reader.remaining);
      if (capacity < needed) {
        capacity = needed;
      }
      const next = new Int32Array(capacity);
      next.set(coords.subarray(0, used));
      coords = next;
    }
    readRing(state, n, coords, used, box);
    used += n * 2;
    ringOffsets[ring + 1] = used / 2;
  }
  if (coords.length > used) {
    coords = coords.slice(0, used);
  }
  return { type, coords, ringOffsets };
}

function readRecord(state: State): FeatureRecord {
  const reader = state.reader;
  const byte0 = reader.u8();
  const byte1 = reader.u8();
  if ((byte1 & 0xc0) !== 0) {
    reader.fail('RESERVED_BITS', reader.pos - 1);
  }
  const classIndex = byte0 & 15;
  if (classIndex >= state.context.classes.length) {
    reader.fail('INVALID_CLASS', reader.pos - 2);
  }
  const idTypeBits = (byte1 >> 2) & 3;
  if (idTypeBits === 3) {
    reader.fail('INVALID_ID_TYPE', reader.pos - 1);
  }
  const idType = ID_TYPES[idTypeBits];
  const idNumber = reader.uvarint();
  const subAt = reader.pos;
  const subIndex = reader.uvarint();
  if (subIndex >= state.context.subs.length) {
    reader.fail('INVALID_SUB', subAt);
  }
  const maxString = state.limits.maxStringBytes;
  const name = reader.string(maxString);
  const wikidata = (byte0 & 0x80) !== 0 ? reader.string(maxString) : '';
  let nameSi = '';
  let nameTa = '';
  let nameEn = '';
  if ((byte0 & 0x40) !== 0) {
    nameSi = reader.string(maxString);
    nameTa = reader.string(maxString);
    nameEn = reader.string(maxString);
  }
  let idMask: number | null = null;
  if ((byte1 & 0x10) !== 0) {
    const maskAt = reader.pos;
    idMask = reader.u8();
    if ((idMask & 0x80) !== 0) {
      reader.fail('INVALID_ID_MASK', maskAt);
    }
  }
  // bounding box: each corner is range-checked as soon as it is read, before anything of the geometry
  const explicitBox = (byte1 & 0x20) === 0;
  let originalBox: number[] | null = null;
  if (explicitBox) {
    const minX = reader.zigzag() + state.ox;
    checkX(reader, minX);
    const minY = reader.zigzag() + state.oy;
    checkY(reader, minY);
    const maxX = minX + reader.uvarint();
    checkX(reader, maxX);
    const maxY = minY + reader.uvarint();
    checkY(reader, maxY);
    originalBox = [minX, minY, maxX, maxY];
  }
  const typeAt = reader.pos;
  const typeByte = reader.u8();
  if (typeByte > 2) {
    reader.fail('INVALID_GEOMETRY_TYPE', typeAt);
  }
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const geometry = readGeometry(state, typeByte as GeometryType, box);
  if (originalBox !== null && (originalBox[0] > box[0] || originalBox[1] > box[1] || originalBox[2] < box[2] || originalBox[3] < box[3])) {
    reader.fail('BBOX_INCONSISTENT');
  }
  const bbox: BoundingBox = originalBox !== null ? [originalBox[0], originalBox[1], originalBox[2], originalBox[3]] : [box[0], box[1], box[2], box[3]];
  return {
    id: idType + String(idNumber),
    idType,
    idNumber,
    classIndex,
    className: state.context.classes[classIndex],
    sub: state.context.subs[subIndex],
    generic: (byte0 & 0x10) !== 0,
    tea: (byte0 & 0x20) !== 0,
    clipped: (byte1 & 0x01) !== 0,
    weak: (byte1 & 0x02) !== 0,
    idMask,
    name,
    wikidata,
    nameSi,
    nameTa,
    nameEn,
    bbox,
    geometry,
  };
}

/**
 * Decodes one cell. Never throws for malformed DATA (a bad `options.limits` value is a programming error and throws a
 * RangeError). The result is either every record of the cell, or an error with a stable code.
 */
export function decodeCell(bytes: Uint8Array, coord: CellCoord, context: CellDecodeContext, options?: DecodeOptions): DecodeResult<DecodedCell> {
  const limits = withLimits(options === undefined ? undefined : options.limits);
  const expectedCount = options === undefined ? undefined : options.expectedCount;
  let recordIndex: number | null = null;
  try {
    const reader = new ByteReader(bytes);
    if (bytes.length > limits.maxCellBytes) {
      reader.fail('LIMIT_EXCEEDED', 0);
    }
    if (bytes.length < 3) {
      reader.fail('TRUNCATED', 0);
    }
    if (bytes[0] !== 0x4f || bytes[1] !== 0x43) {
      reader.fail('BAD_MAGIC', 0);
    }
    if (bytes[2] !== 2) {
      reader.fail('UNSUPPORTED_VERSION', 2);
    }
    reader.pos = 3;
    const countAt = reader.pos;
    const count = reader.uvarint();
    if (count > limits.maxRecordsPerCell) {
      reader.fail('LIMIT_EXCEEDED', countAt);
    }
    if (count > Math.floor(reader.remaining / MIN_RECORD_BYTES)) {
      reader.fail('TRUNCATED', countAt);
    }
    if (expectedCount !== undefined && count !== expectedCount) {
      reader.fail('COUNT_MISMATCH', countAt);
    }
    const origin = cellOrigin(coord);
    const state: State = { reader, context, limits, ox: origin.x, oy: origin.y };
    const records: FeatureRecord[] = new Array<FeatureRecord>(count);
    for (let i = 0; i < count; i += 1) {
      recordIndex = i;
      records[i] = readRecord(state);
    }
    recordIndex = null;
    if (!reader.atEnd()) {
      reader.fail('TRAILING_BYTES');
    }
    return { ok: true, value: { coord, records } };
  } catch (failure) {
    if (failure instanceof DecodeFailure) {
      const error: LayoutCError = { code: failure.code, offset: failure.offset, recordIndex };
      return { ok: false, error };
    }
    throw failure;
  }
}
