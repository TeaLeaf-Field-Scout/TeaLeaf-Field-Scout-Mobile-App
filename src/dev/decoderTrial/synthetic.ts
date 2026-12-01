/**
 * Phase 2E trial harness: SYNTHETIC Layout C v2 cell builders that run ON THE DEVICE.
 *
 * Every value is invented. No OpenStreetMap data is used and no file is read: the cells are built in memory.
 * The approved Jest encoder (`nearby/testing/syntheticEncoder.ts`) cannot be bundled for the device because it imports a
 * Node helper, and it builds JavaScript arrays of arrays, which would distort device memory figures. This module writes
 * bytes straight into one growable `Uint8Array` and streams the vertices. A Jest test (`__tests__/decoderTrial.test.ts`)
 * proves the output is byte-identical (same length and SHA-256) to the approved encoder and to the recorded vectors.
 *
 * Each builder also returns an INDEPENDENT expectation (record count and a digest) computed from the values it writes,
 * never from the decoder, so the decoded output can be checked without trusting the decoder.
 */

import type { DecodedCell } from '../../features/observations/nearby/layoutC';

/** The synthetic cell -3_2: origin (-30000, 20000) in quanta. */
export const ORIGIN_X = -30000;
export const ORIGIN_Y = 20000;

/** The synthetic class and sub-class tables of the decode context (the same lists the approved Jest encoder uses). */
export const CLASSES = ['street', 'street_minor', 'institution', 'amenity_other', 'shop', 'landmark', 'area', 'building', 'place'];
export const SUBS = ['synthetic_road', 'synthetic_hall', 'synthetic_area', 'synthetic_place'];
export const CELL = { ix: -3, iy: 2 } as const;

const CLS = { street: 0, area: 6, place: 8 } as const;
const SUB = { synthetic_road: 0, synthetic_area: 2, synthetic_place: 3 } as const;
const ID_TYPE = { n: 0, w: 1, r: 2 } as const;

export class ByteWriter {
  private buf: Uint8Array;
  private len = 0;

  constructor(capacity: number) {
    this.buf = new Uint8Array(Math.max(16, capacity));
  }

  u8(value: number): void {
    if (this.len === this.buf.length) {
      const bigger = new Uint8Array(this.buf.length * 2);
      bigger.set(this.buf, 0);
      this.buf = bigger;
    }
    this.buf[this.len] = value;
    this.len += 1;
  }

  varint(value: number): void {
    let n = value;
    for (;;) {
      const low = n % 128;
      n = Math.floor(n / 128);
      if (n > 0) {
        this.u8(low + 128);
      } else {
        this.u8(low);
        return;
      }
    }
  }

  zigzag(value: number): void {
    this.varint(value < 0 ? -value * 2 - 1 : value * 2);
  }

  /** Writes a length-prefixed ASCII string (every synthetic name is ASCII). */
  text(value: string): void {
    this.varint(value.length);
    for (let i = 0; i < value.length; i += 1) {
      this.u8(value.charCodeAt(i));
    }
  }

  /** `count` copies of the byte `value` (used for long names). */
  repeat(value: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      this.u8(value);
    }
  }

  finish(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

/** A cheap order-sensitive digest (FNV-1a over 32-bit integers), computed on both sides of the decoder. */
/* eslint-disable no-bitwise -- the digest is a 32-bit FNV-1a hash */
export class Digest {
  private h = 0x811c9dc5;

  add(value: number): void {
    this.h = Math.imul(this.h ^ (value | 0), 0x01000193) >>> 0;
  }

  /** An id up to 2^53 - 1 is added as two 32-bit halves. */
  addId(value: number): void {
    this.add(value % 4294967296);
    this.add(Math.floor(value / 4294967296));
  }

  hex(): string {
    return this.h.toString(16).padStart(8, '0');
  }
}

/* eslint-enable no-bitwise */

export interface Expectation {
  records: number;
  digest: string;
}

export interface Built {
  bytes: Uint8Array;
  expectation: Expectation;
}

function header(w: ByteWriter, count: number): void {
  w.u8(0x4f);
  w.u8(0x43);
  w.u8(0x02);
  w.varint(count);
}

/** byte0, byte1 (bbox omitted), id, sub, name: the part every synthetic record shares. */
function recordStart(w: ByteWriter, cls: keyof typeof CLS, sub: keyof typeof SUB, idType: 'n' | 'w' | 'r', idNumber: number, name: string): void {
  w.u8(CLS[cls]);
  w.u8(ID_TYPE[idType] * 4 + 32);
  w.varint(idNumber);
  w.varint(SUB[sub]);
  w.text(name);
}

/** V18: exactly 100,000 point records (the PROVISIONAL record-count cap), 1,636,006 bytes. */
export function buildV18(): Built {
  const count = 100000;
  const w = new ByteWriter(1636006);
  const digest = new Digest();
  header(w, count);
  for (let i = 0; i < count; i += 1) {
    const id = 9000001000000 + i;
    const x = -29500 + (i % 1000);
    const y = 20000 + Math.floor(i / 1000);
    recordStart(w, 'place', 'synthetic_place', 'n', id, 'P');
    w.u8(0);
    w.zigzag(x - ORIGIN_X);
    w.zigzag(y - ORIGIN_Y);
    digest.addId(id);
    digest.add(1);
    digest.add(1);
    digest.add(1);
    digest.add(x);
    digest.add(y);
  }
  return { bytes: w.finish(), expectation: { records: count, digest: digest.hex() } };
}

/**
 * B1 and B2: 100,000 LINE records with names, a heavier 100,000-record workload than V18.
 * `nameStem` decides the size: 'Synthetic Street ' makes the cell larger than the 4 MiB cap (B1), 'Street ' fits (B2).
 */
export function buildLines(count: number, nameStem: string, vertices: number): Built {
  const w = new ByteWriter(count * (nameStem.length + 40));
  const digest = new Digest();
  header(w, count);
  for (let i = 0; i < count; i += 1) {
    const id = 9000004000000 + i;
    const name = nameStem + String(i).padStart(6, '0');
    const x0 = -29500 + (i % 1000);
    const y0 = 20000 + Math.floor(i / 1000);
    recordStart(w, 'street', 'synthetic_road', 'w', id, name);
    w.u8(1);
    w.varint(vertices);
    w.zigzag(x0 - ORIGIN_X);
    w.zigzag(y0 - ORIGIN_Y);
    digest.addId(id);
    digest.add(name.length);
    digest.add(1);
    digest.add(vertices);
    digest.add(x0);
    digest.add(y0);
    for (let v = 1; v < vertices; v += 1) {
      // a small zig-zag of +2 / +/-1 per vertex
      const dx = 2;
      const dy = v % 2 === 1 ? 1 : -1;
      w.zigzag(dx);
      w.zigzag(dy);
      digest.add(x0 + 2 * v);
      digest.add(y0 + (v % 2 === 1 ? 1 : 0));
    }
  }
  return { bytes: w.finish(), expectation: { records: count, digest: digest.hex() } };
}

/** G01 and its cap-plus-one: one polygon, one ring of `vertices` vertices (x = -29000 + i, y = 20000 + i mod 2). */
export function buildBigRing(vertices: number): Built {
  const w = new ByteWriter(vertices * 2 + 64);
  const digest = new Digest();
  header(w, 1);
  const id = 9000003000001;
  const name = 'Test Big Ring';
  recordStart(w, 'area', 'synthetic_area', 'w', id, name);
  w.u8(2);
  w.varint(1);
  w.varint(vertices);
  digest.addId(id);
  digest.add(name.length);
  digest.add(1);
  digest.add(vertices);
  let px = -29000;
  let py = 20000;
  w.zigzag(px - ORIGIN_X);
  w.zigzag(py - ORIGIN_Y);
  digest.add(px);
  digest.add(py);
  for (let i = 1; i < vertices; i += 1) {
    const x = -29000 + i;
    const y = 20000 + (i % 2);
    w.zigzag(x - px);
    w.zigzag(y - py);
    digest.add(x);
    digest.add(y);
    px = x;
    py = y;
  }
  return { bytes: w.finish(), expectation: { records: 1, digest: digest.hex() } };
}

/** G02 and its cap-plus-one: one polygon of `rings` triangular rings. */
export function buildManyRings(rings: number): Built {
  const w = new ByteWriter(rings * 9 + 64);
  const digest = new Digest();
  header(w, 1);
  const id = 9000003000002;
  const name = 'Test Many Rings';
  recordStart(w, 'area', 'synthetic_area', 'w', id, name);
  w.u8(2);
  w.varint(rings);
  digest.addId(id);
  digest.add(name.length);
  digest.add(rings);
  for (let r = 0; r < rings; r += 1) {
    const x0 = -29000 + (r % 256) * 8;
    const y0 = 20000 + Math.floor(r / 256) * 8;
    w.varint(3);
    w.zigzag(x0 - ORIGIN_X);
    w.zigzag(y0 - ORIGIN_Y);
    w.zigzag(4);
    w.zigzag(0);
    w.zigzag(-4);
    w.zigzag(4);
    digest.add(3);
    digest.add(x0);
    digest.add(y0);
    digest.add(x0 + 4);
    digest.add(y0);
    digest.add(x0);
    digest.add(y0 + 4);
  }
  return { bytes: w.finish(), expectation: { records: 1, digest: digest.hex() } };
}

/** V19 and its cap-plus-one: 64 point records with long ASCII names; the exact cell is 4,194,304 bytes (4 MiB). */
export function buildV19(extraTrailingBytes: number): Uint8Array {
  const lengths: number[] = [];
  for (let i = 0; i < 63; i += 1) {
    lengths.push(65535);
  }
  lengths.push(64443);
  const w = new ByteWriter(4194304 + extraTrailingBytes + 16);
  header(w, lengths.length);
  for (let i = 0; i < lengths.length; i += 1) {
    w.u8(CLS.place);
    w.u8(ID_TYPE.n * 4 + 32);
    w.varint(9000002000000 + i);
    w.varint(SUB.synthetic_place);
    w.varint(lengths[i]);
    w.repeat(0x41, lengths[i]);
    w.u8(0);
    w.zigzag(-29000 + i - ORIGIN_X);
    w.zigzag(20100 - ORIGIN_Y);
  }
  for (let i = 0; i < extraTrailingBytes; i += 1) {
    w.u8(0);
  }
  return w.finish();
}

/** I26: one record whose name is 65,536 bytes (one above the string cap), then a valid point. */
export function buildStringOverCap(): Uint8Array {
  const w = new ByteWriter(65600);
  w.u8(0x4f);
  w.u8(0x43);
  w.u8(0x02);
  w.u8(1);
  w.u8(0);
  w.u8(0x24);
  w.varint(9000000000126);
  w.varint(0);
  w.varint(65536);
  w.repeat(0x41, 65536);
  w.u8(0);
  w.zigzag(-29900 - ORIGIN_X);
  w.zigzag(20100 - ORIGIN_Y);
  return w.finish();
}

/** A small valid cell of three point records, the base for the truncated / flipped / trailing-byte inputs. */
export function buildSmallValid(): Uint8Array {
  const w = new ByteWriter(128);
  header(w, 3);
  for (let i = 0; i < 3; i += 1) {
    recordStart(w, 'street', 'synthetic_road', 'w', 9000000000001 + i, 'Test Road ' + i);
    w.u8(0);
    w.zigzag(-29900 + i - ORIGIN_X);
    w.zigzag(20100 - ORIGIN_Y);
  }
  return w.finish();
}

/** Checks a decoded cell against the independent expectation (record count and digest). Returns null when it matches. */
export function verifyDecoded(cell: DecodedCell, expectation: Expectation): string | null {
  if (cell.records.length !== expectation.records) {
    return 'record count ' + cell.records.length + ' != ' + expectation.records;
  }
  const digest = new Digest();
  for (let r = 0; r < cell.records.length; r += 1) {
    const record = cell.records[r];
    digest.addId(record.idNumber);
    digest.add(record.name.length);
    const offsets = record.geometry.ringOffsets;
    const coords = record.geometry.coords;
    digest.add(offsets.length - 1);
    for (let ring = 0; ring + 1 < offsets.length; ring += 1) {
      digest.add(offsets[ring + 1] - offsets[ring]);
      for (let v = offsets[ring] * 2; v < offsets[ring + 1] * 2; v += 1) {
        digest.add(coords[v]);
      }
    }
  }
  const actual = digest.hex();
  return actual === expectation.digest ? null : 'digest ' + actual + ' != ' + expectation.digest;
}
