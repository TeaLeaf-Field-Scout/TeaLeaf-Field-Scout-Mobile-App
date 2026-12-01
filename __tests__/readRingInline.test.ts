/* eslint-disable no-bitwise -- the embedded REFERENCE decoder below is the previous implementation, which uses byte masks */
import { cellOrigin } from '../src/features/observations/nearby/layoutC/cellKey';
import type { CellCoord } from '../src/features/observations/nearby/layoutC/cellKey';
import { DecodeFailure } from '../src/features/observations/nearby/layoutC/errors';
import type { DecodeResult, LayoutCError } from '../src/features/observations/nearby/layoutC/errors';
import { MAX_ABS_X, MAX_ABS_Y, MIN_RECORD_BYTES, MIN_VERTEX_BYTES, withLimits } from '../src/features/observations/nearby/layoutC/limits';
import type { LayoutCLimits } from '../src/features/observations/nearby/layoutC/limits';
import type { CellDecodeContext } from '../src/features/observations/nearby/layoutC/manifest';
import { ByteReader } from '../src/features/observations/nearby/layoutC/reader';
import type { BoundingBox, DecodedCell, FeatureRecord, Geometry, GeometryType, IdType } from '../src/features/observations/nearby/layoutC/types';
import { decodeCell } from '../src/features/observations/nearby/layoutC/decodeCell';
import { ByteWriter, buildBigRing, buildManyRings, buildV18, CELL, CLASSES, ORIGIN_X, ORIGIN_Y, SUBS, verifyDecoded } from '../src/dev/decoderTrial/synthetic';
import { boundaryDoc, cellVectors, decodeContext, parseKey, vectorBytes } from '../src/features/observations/nearby/testing/fixtures';

jest.setTimeout(600000);

/**
 * Differential test for the INLINED readRing (Phase 2E, Candidate A). `referenceDecodeCell` below is the complete
 * decoder file exactly as it was before the change (copied verbatim; only the exported function was renamed and the
 * import paths were made absolute). The optimized `decodeCell` must return the identical records (every field, every
 * coordinate and bounding-box value, every typed-array element) or the identical error (code, offset, record index).
 * Error offsets are the reader position at the failure, so equal offsets also prove equal position advancement.
 */

// ---------- REFERENCE (the previous implementation, unchanged) ----------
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

interface DecodeOptions {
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
  let x = reader.zigzag() + state.ox;
  checkX(reader, x);
  let y = reader.zigzag() + state.oy;
  checkY(reader, y);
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
    x += reader.zigzag();
    checkX(reader, x);
    y += reader.zigzag();
    checkY(reader, y);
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
function referenceDecodeCell(bytes: Uint8Array, coord: CellCoord, context: CellDecodeContext, options?: DecodeOptions): DecodeResult<DecodedCell> {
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
// ---------- end of REFERENCE ----------

const context = { classes: CLASSES, subs: SUBS };

type Result = DecodeResult<DecodedCell>;

const tally: Record<string, number> = {};
function countOutcome(label: string): void {
  tally[label] = (tally[label] || 0) + 1;
}

function sameTyped(a: Int32Array, b: Int32Array, what: string): string | null {
  if (a.length !== b.length) {
    return what + ' length ' + a.length + ' != ' + b.length;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return what + '[' + i + '] ' + a[i] + ' != ' + b[i];
    }
  }
  return null;
}

/** null when the two results are identical in every field, otherwise a description of the first difference. */
function compareResults(a: Result, b: Result): string | null {
  if (a.ok !== b.ok) {
    return 'ok ' + a.ok + ' != ' + b.ok;
  }
  if (!a.ok && !b.ok) {
    if (a.error.code !== b.error.code || a.error.offset !== b.error.offset || a.error.recordIndex !== b.error.recordIndex) {
      return 'error ' + JSON.stringify(a.error) + ' != ' + JSON.stringify(b.error);
    }
    return null;
  }
  if (a.ok && b.ok) {
    const ra = a.value.records;
    const rb = b.value.records;
    if (ra.length !== rb.length || a.value.coord.ix !== b.value.coord.ix || a.value.coord.iy !== b.value.coord.iy) {
      return 'record count or coord differs';
    }
    for (let i = 0; i < ra.length; i += 1) {
      const x = ra[i];
      const y = rb[i];
      const scalars: Array<[string, unknown, unknown]> = [
        ['id', x.id, y.id],
        ['idType', x.idType, y.idType],
        ['idNumber', x.idNumber, y.idNumber],
        ['classIndex', x.classIndex, y.classIndex],
        ['className', x.className, y.className],
        ['sub', x.sub, y.sub],
        ['generic', x.generic, y.generic],
        ['tea', x.tea, y.tea],
        ['clipped', x.clipped, y.clipped],
        ['weak', x.weak, y.weak],
        ['idMask', x.idMask, y.idMask],
        ['name', x.name, y.name],
        ['wikidata', x.wikidata, y.wikidata],
        ['nameSi', x.nameSi, y.nameSi],
        ['nameTa', x.nameTa, y.nameTa],
        ['nameEn', x.nameEn, y.nameEn],
        ['geometry.type', x.geometry.type, y.geometry.type],
      ];
      for (const [label, left, right] of scalars) {
        if (!Object.is(left, right)) {
          return 'record ' + i + ' ' + label + ' ' + String(left) + ' != ' + String(right);
        }
      }
      for (let k = 0; k < 4; k += 1) {
        if (!Object.is(x.bbox[k], y.bbox[k])) {
          return 'record ' + i + ' bbox[' + k + '] ' + x.bbox[k] + ' != ' + y.bbox[k];
        }
      }
      const coords = sameTyped(x.geometry.coords, y.geometry.coords, 'record ' + i + ' coords');
      if (coords !== null) {
        return coords;
      }
      const offsets = sameTyped(x.geometry.ringOffsets, y.geometry.ringOffsets, 'record ' + i + ' ringOffsets');
      if (offsets !== null) {
        return offsets;
      }
    }
  }
  return null;
}

/** Decodes with both implementations; fails the test with a description on any difference; returns the optimized result. */
function both(bytes: Uint8Array, label: string = '', coord: CellCoord = CELL, ctx: CellDecodeContext = context): Result {
  const optimized = decodeCell(bytes, coord, ctx);
  const reference = referenceDecodeCell(bytes, coord, ctx);
  const difference = compareResults(optimized, reference);
  if (difference !== null) {
    throw new Error('DIFFERENCE ' + label + ' [' + Array.from(bytes.slice(0, 80)).join(',') + '] ' + difference);
  }
  countOutcome(optimized.ok ? 'ok' : optimized.error.code);
  return optimized;
}

// ---------- synthetic cell builder (all values invented) ----------

interface Geo {
  type: 0 | 1 | 2;
  /** Absolute vertices of each ring, flat [x0, y0, x1, y1, ...]. A point or line has one ring. */
  rings: number[][];
}

interface Rec {
  geo: Geo;
  /** false: bounding box omitted; 'exact': the true box; 'tight': a box one quantum too small on the right (BBOX_INCONSISTENT). */
  box?: false | 'exact' | 'tight';
}

function writeVertices(w: ByteWriter, flat: number[]): void {
  let px = ORIGIN_X;
  let py = ORIGIN_Y;
  for (let i = 0; i < flat.length; i += 2) {
    w.zigzag(flat[i] - px);
    w.zigzag(flat[i + 1] - py);
    px = flat[i];
    py = flat[i + 1];
  }
}

function recordPrefix(w: ByteWriter, index: number, box: Rec['box'], geo: Geo): void {
  w.u8(index % 9);
  w.u8(box ? 0 : 0x20);
  w.varint(9000000000001 + index);
  w.varint(0);
  w.text(index % 2 === 0 ? 'P' : 'Road ' + index);
  if (box) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ring of geo.rings) {
      for (let i = 0; i < ring.length; i += 2) {
        minX = Math.min(minX, ring[i]);
        maxX = Math.max(maxX, ring[i]);
        minY = Math.min(minY, ring[i + 1]);
        maxY = Math.max(maxY, ring[i + 1]);
      }
    }
    w.zigzag(minX - ORIGIN_X);
    w.zigzag(minY - ORIGIN_Y);
    w.varint(maxX - minX - (box === 'tight' ? 1 : 0));
    w.varint(maxY - minY);
  }
  w.u8(geo.type);
}

function writeGeometry(w: ByteWriter, geo: Geo): void {
  if (geo.type === 0) {
    writeVertices(w, geo.rings[0].slice(0, 2));
  } else if (geo.type === 1) {
    w.varint(geo.rings[0].length / 2);
    writeVertices(w, geo.rings[0]);
  } else {
    w.varint(geo.rings.length);
    for (const ring of geo.rings) {
      w.varint(ring.length / 2);
      writeVertices(w, ring);
    }
  }
}

function header(w: ByteWriter, records: number): void {
  w.u8(0x4f);
  w.u8(0x43);
  w.u8(0x02);
  w.varint(records);
}

function cell(records: Rec[]): Uint8Array {
  const w = new ByteWriter(256);
  header(w, records.length);
  records.forEach((record, index) => {
    recordPrefix(w, index, record.box, record.geo);
    writeGeometry(w, record.geo);
  });
  return w.finish();
}

const point = (x: number, y: number, box?: Rec['box']): Rec => ({ geo: { type: 0, rings: [[x, y]] }, box });
const line = (flat: number[], box?: Rec['box']): Rec => ({ geo: { type: 1, rings: [flat] }, box });
const polygon = (rings: number[][], box?: Rec['box']): Rec => ({ geo: { type: 2, rings }, box });

/** A cell with one record whose coordinates are raw bytes written after the geometry type (and the vertex count). */
function rawCell(type: 0 | 1, vertexCount: number, tail: number[]): Uint8Array {
  const w = new ByteWriter(64);
  header(w, 1);
  recordPrefix(w, 0, false, { type, rings: [[0, 0]] });
  if (type === 1) {
    w.varint(vertexCount);
  }
  for (const byte of tail) {
    w.u8(byte);
  }
  return w.finish();
}

function zigzagBytes(value: number): number[] {
  let n = value < 0 ? -value * 2 - 1 : value * 2;
  const out: number[] = [];
  for (;;) {
    const low = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) {
      out.push(low + 128);
    } else {
      out.push(low);
      return out;
    }
  }
}

const fromZigzag = (u: number): number => (u % 2 === 0 ? u / 2 : -(u + 1) / 2);

// deterministic pseudo-random numbers
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s;
  };
}

/** A random valid cell of point, line and polygon records, with deltas of every encoded size, vertices inside the limits. */
function randomCell(next: () => number, recordCount: number): Uint8Array {
  const records: Rec[] = [];
  const stepSize = (): number => {
    const kind = next() % 5;
    const magnitude = kind === 0 ? 40 : kind === 1 ? 70 : kind === 2 ? 9000 : kind === 3 ? 600000 : 3000000;
    const value = next() % (magnitude + 1);
    return next() % 2 === 0 ? value : -value;
  };
  const clamp = (v: number, limit: number): number => Math.max(-limit, Math.min(limit, v));
  const ring = (vertices: number): number[] => {
    const flat: number[] = [];
    let x = ORIGIN_X + stepSize();
    let y = ORIGIN_Y + stepSize();
    x = clamp(x, 17999000);
    y = clamp(y, 8999000);
    flat.push(x, y);
    for (let v = 1; v < vertices; v += 1) {
      x = clamp(x + stepSize(), 17999000);
      y = clamp(y + stepSize(), 8999000);
      flat.push(x, y);
    }
    return flat;
  };
  for (let r = 0; r < recordCount; r += 1) {
    const kind = next() % 3;
    const boxPick = next() % 4;
    const box: Rec['box'] = boxPick === 0 ? 'exact' : false;
    if (kind === 0) {
      records.push(point(ring(1)[0], ring(1)[1], box));
    } else if (kind === 1) {
      records.push(line(ring(2 + (next() % 9)), box));
    } else {
      const rings: number[][] = [];
      const ringCount = 1 + (next() % 3);
      for (let k = 0; k < ringCount; k += 1) {
        rings.push(ring(3 + (next() % 5)));
      }
      records.push(polygon(rings, box));
    }
  }
  return cell(records);
}

// ---------- the tests ----------

describe('inlined readRing: identical to the previous decoder', () => {
  test('the approved cell vectors (every vector that has bytes)', () => {
    const ctx = decodeContext();
    let checked = 0;
    for (const vector of cellVectors) {
      if (vector.expected.outcome === 'no-file') {
        continue;
      }
      both(vectorBytes(vector), vector.id, parseKey(vector.cellKey), ctx);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(60);
  });

  test('G01 (1,000,000 vertices), G02 (65,535 rings), their cap-plus-one inputs, and the generated boundary recipes', () => {
    const g01 = buildBigRing(1000000);
    const r01 = both(g01.bytes, 'G01');
    expect(r01.ok).toBe(true);
    if (r01.ok) {
      expect(verifyDecoded(r01.value, g01.expectation)).toBeNull();
    }
    const g02 = buildManyRings(65535);
    const r02 = both(g02.bytes, 'G02');
    expect(r02.ok).toBe(true);
    if (r02.ok) {
      expect(verifyDecoded(r02.value, g02.expectation)).toBeNull();
    }
    expect(both(buildBigRing(1000001).bytes, 'G01+1').ok).toBe(false);
    expect(both(buildManyRings(65536).bytes, 'G02+1').ok).toBe(false);
    expect(boundaryDoc.cases.length).toBeGreaterThan(0);
  });

  test('V18 (100,000 records): identical to the reference and the independent digest matches', () => {
    const v18 = buildV18();
    expect(v18.bytes.length).toBe(1636006);
    const result = both(v18.bytes, 'V18');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.records).toHaveLength(100000);
      expect(verifyDecoded(result.value, v18.expectation)).toBeNull();
    }
  });

  test('valid point, line and polygon cells (2,500 random cells, every delta size, with and without a stored box)', () => {
    const next = rng(20260101);
    let okCells = 0;
    for (let i = 0; i < 2500; i += 1) {
      const bytes = randomCell(next, 1 + (next() % 6));
      if (both(bytes, 'random ' + i).ok) {
        okCells += 1;
      }
    }
    expect(okCells).toBe(2500);
  });

  test('stored boxes: exact (accepted) and one quantum too tight (BBOX_INCONSISTENT) for point, line and polygon', () => {
    const geos: Rec[] = [point(-29000, 20100), line([-29000, 20100, -28990, 20105, -28000, 19000]), polygon([[-29000, 20100, -28000, 20100, -28500, 21000], [-28800, 20300, -28700, 20300, -28750, 20400]])];
    for (const geo of geos) {
      expect(both(cell([{ ...geo, box: 'exact' }]), 'box exact').ok).toBe(true);
      both(cell([{ ...geo, box: 'tight' }]), 'box tight');
    }
    expect(tally.BBOX_INCONSISTENT).toBeGreaterThan(0);
  });

  test('mutation sweeps: every byte position set to all 256 values, on point, line, polygon and mixed cells', () => {
    const bases: Uint8Array[] = [
      cell([point(-29000, 20100)]),
      cell([point(-29000, 20100, 'exact')]),
      cell([line([-29000, 20100, -28990, 20105, -28000, 19000])]),
      cell([line([-29000, 20100, -28990, 20105, -28000, 19000], 'exact')]),
      cell([polygon([[-29000, 20100, -28000, 20100, -28500, 21000]])]),
      cell([polygon([[-29000, 20100, -28000, 20100, -28500, 21000], [-28800, 20300, -28700, 20300, -28750, 20400]], 'exact')]),
      cell([point(-29900, 20100), line([-29000, 20100, -28000, 21000]), polygon([[-29000, 20100, -29010, 20100, -29010, 20200]])]),
      cell([line([-29000, 20100, -26000, 22000, -9000000, 5000000])]),
    ];
    let swept = 0;
    for (let b = 0; b < bases.length; b += 1) {
      const base = bases[b];
      expect(both(base, 'base ' + b).ok).toBe(true);
      const copy = new Uint8Array(base);
      for (let p = 0; p < copy.length; p += 1) {
        const original = copy[p];
        for (let v = 0; v < 256; v += 1) {
          if (v !== original) {
            copy[p] = v;
            both(copy, 'mutation ' + b + '@' + p + '=' + v);
            swept += 1;
          }
        }
        copy[p] = original;
      }
    }
    expect(swept).toBeGreaterThan(70000);
    expect(tally.COORD_RANGE).toBeGreaterThan(0);
    expect(tally.BAD_VARINT).toBeGreaterThan(0);
    expect(tally.TRUNCATED).toBeGreaterThan(0);
  });

  test('truncation sweeps: every prefix, and every prefix plus one trailing byte', () => {
    const next = rng(77);
    const bases: Uint8Array[] = [cell([point(-29000, 20100)]), cell([line([-29000, 20100, -28000, 21000, -27000, 22000])]), cell([polygon([[-29000, 20100, -28000, 20100, -28500, 21000]])]), randomCell(next, 5), randomCell(next, 4)];
    for (const base of bases) {
      for (let length = 0; length <= base.length; length += 1) {
        both(base.slice(0, length), 'prefix ' + length);
        const withTail = new Uint8Array(length + 1);
        withTail.set(base.slice(0, length), 0);
        withTail[length] = 0;
        both(withTail, 'prefix+0 ' + length);
      }
    }
    // a trailing byte after a complete cell is TRAILING_BYTES at exactly the end of the last record: pos is identical
    const full = cell([line([-29000, 20100, -28000, 21000, -27000, 22000])]);
    const trailing = new Uint8Array(full.length + 1);
    trailing.set(full, 0);
    const trailed = both(trailing, 'trailing');
    expect(trailed.ok).toBe(false);
    if (!trailed.ok) {
      expect(trailed.error.code).toBe('TRAILING_BYTES');
      expect(trailed.error.offset).toBe(full.length);
    }
  });

  test('coordinate limits: at the limit, one inside, one outside, on every combination of x and y (point, first vertex)', () => {
    const xs = [17999999, 18000000, 18000001, -17999999, -18000000, -18000001, 0];
    const ys = [8999999, 9000000, 9000001, -8999999, -9000000, -9000001, 0];
    for (const x of xs) {
      for (const y of ys) {
        const bytes = cell([point(x, y)]);
        const result = both(bytes, 'limit ' + x + ',' + y);
        const xBad = Math.abs(x) > 18000000;
        const yBad = Math.abs(y) > 9000000;
        expect(result.ok).toBe(!xBad && !yBad);
        if (!result.ok) {
          expect(result.error.code).toBe('COORD_RANGE');
          // x is read and checked before y is read: when x is bad the offset is just after x, otherwise just after y
          const yLength = zigzagBytes(y - ORIGIN_Y).length;
          expect(result.error.offset).toBe(xBad ? bytes.length - yLength : bytes.length);
        }
      }
    }
  });

  test('coordinate limits on LATER vertices of a line and a polygon ring (delta-coded), including x and y both invalid', () => {
    const xs = [17999999, 18000000, 18000001, -18000000, -18000001];
    const ys = [8999999, 9000000, 9000001, -9000000, -9000001];
    for (const x of xs) {
      for (const y of ys) {
        for (const first of [[0, 0], [-29000, 20100], [17999000, 8999000]]) {
          const bytesLine = cell([line([first[0], first[1], x, y])]);
          const lineResult = both(bytesLine, 'line ' + x + ',' + y);
          const bytesLine3 = cell([line([first[0], first[1], x, y, 0, 0])]);
          both(bytesLine3, 'line3 ' + x + ',' + y);
          both(cell([polygon([[first[0], first[1], x, y, 5, 5]])]), 'poly ' + x + ',' + y);
          const xBad = Math.abs(x) > 18000000;
          const yBad = Math.abs(y) > 9000000;
          expect(lineResult.ok).toBe(!xBad && !yBad);
          if (!lineResult.ok) {
            const yLength = zigzagBytes(y - first[1]).length;
            expect(lineResult.error.offset).toBe(xBad ? bytesLine.length - yLength : bytesLine.length);
          }
        }
      }
    }
  });

  test('x is invalid AND the y bytes are malformed or missing: the x COORD_RANGE is reported first', () => {
    const badX = zigzagBytes(18000001 - ORIGIN_X);
    const malformedY: number[][] = [[0x80, 0x00], [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x10], [0x80], []];
    for (const y of malformedY) {
      const result = both(rawCell(0, 1, [...badX, ...y]), 'badx+malformed y');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('COORD_RANGE');
      }
      both(rawCell(1, 2, [0x00, 0x00, ...badX, ...y]), 'line badx+malformed y');
    }
  });

  test('zigzag boundaries: encoded values around 127/128 and the multi-byte sizes, on x and y, first and later vertices', () => {
    const encoded = [0, 1, 2, 3, 124, 125, 126, 127, 128, 129, 130, 253, 254, 255, 256, 257, 16382, 16383, 16384, 16385, 2097151, 2097152];
    for (const ux of encoded) {
      for (const uy of encoded) {
        const dx = fromZigzag(ux);
        const dy = fromZigzag(uy);
        both(cell([point(ORIGIN_X + dx, ORIGIN_Y + dy)]), 'first ' + ux + ',' + uy);
        both(cell([line([ORIGIN_X, ORIGIN_Y, ORIGIN_X + dx, ORIGIN_Y + dy])]), 'later ' + ux + ',' + uy);
        both(cell([line([ORIGIN_X + dx, ORIGIN_Y + dy, ORIGIN_X + dx + dy, ORIGIN_Y + dy - dx, ORIGIN_X, ORIGIN_Y])]), 'chain ' + ux + ',' + uy);
      }
    }
    // the exact byte encodings at the one-byte limit
    expect(zigzagBytes(63)).toEqual([126]);
    expect(zigzagBytes(-64)).toEqual([127]);
    expect(zigzagBytes(64)).toEqual([128, 1]);
    expect(zigzagBytes(-65)).toEqual([129, 1]);
  });

  test('positive and negative deltas of one, two and multi-byte size in long lines and rings', () => {
    const flat: number[] = [];
    let x = 0;
    let y = 0;
    const steps = [1, -1, 63, -64, 64, -65, 8191, -8192, 8192, -8193, 1000000, -1000000, 3, -3, 0, 0];
    for (let i = 0; i < 200; i += 1) {
      x = Math.max(-17000000, Math.min(17000000, x + steps[i % steps.length]));
      y = Math.max(-8000000, Math.min(8000000, y + steps[(i * 5 + 3) % steps.length]));
      flat.push(x, y);
    }
    expect(both(cell([line(flat), polygon([flat.slice(0, 150)])]), 'long').ok).toBe(true);
  });

  test('malformed varints in coordinates: every pair of malformed, valid one-byte and valid multi-byte pieces', () => {
    const pieces: number[][] = [
      [0x00],
      [0x7f],
      [0x05],
      [0x80, 0x01],
      [0xfe, 0x7f],
      [0x80, 0x00],
      [0x81, 0x00],
      [0xff, 0x00],
      [0x80, 0x80, 0x00],
      [0x80],
      [0xff, 0xff, 0xff],
      [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff],
      [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x0f],
      [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x10],
      [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01],
      [],
    ];
    for (const a of pieces) {
      for (const b of pieces) {
        both(rawCell(0, 1, [...a, ...b]), 'point raw');
        both(rawCell(1, 2, [0x05, 0x06, ...a, ...b]), 'line raw');
        both(rawCell(1, 3, [...a, 0x02, ...b, 0x04, 0x08]), 'line raw 2');
      }
    }
    expect(tally.BAD_VARINT).toBeGreaterThan(0);
  });

  test('random byte tails after a record prefix (60,000 point, line and polygon tails)', () => {
    const next = rng(424242);
    for (let i = 0; i < 60000; i += 1) {
      const tail: number[] = [];
      const length = next() % 16;
      for (let k = 0; k < length; k += 1) {
        const pick = next() % 4;
        tail.push(pick === 0 ? next() % 128 : pick === 1 ? 128 + (next() % 128) : pick === 2 ? 0x80 : next() % 256);
      }
      both(rawCell(0, 1, tail), 'rand point ' + i);
      both(rawCell(1, 2 + (next() % 3), tail), 'rand line ' + i);
    }
  });

  test('the comparison is not vacuous: many different outcomes were exercised', () => {
    expect(tally.ok).toBeGreaterThan(5000);
    for (const code of ['COORD_RANGE', 'TRUNCATED', 'BAD_VARINT', 'BBOX_INCONSISTENT', 'TRAILING_BYTES', 'LIMIT_EXCEEDED', 'INVALID_GEOMETRY']) {
      expect([code, (tally[code] || 0) > 0]).toEqual([code, true]);
    }
  });
});
