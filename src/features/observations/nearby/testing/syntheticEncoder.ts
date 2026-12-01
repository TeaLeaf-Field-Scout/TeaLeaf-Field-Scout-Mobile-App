import { utf8Encode } from './nodeBridge';

/**
 * TEST-ONLY encoder of SYNTHETIC Layout C v2 cells, written from the specification (a TypeScript port of the
 * specification's reference encoder). It rebuilds the vectors that are not stored in the repository (V17, V18, V19,
 * I26, I32) and the test-time boundary cases G01 and G02, so a test can check their recorded length and SHA-256.
 * It is NOT a decoder and NOT part of the application. Every value is invented; no OpenStreetMap data is used.
 */

export const CLASSES = ['street', 'street_minor', 'institution', 'amenity_other', 'shop', 'landmark', 'area', 'building', 'place'];
export const SUBS = ['synthetic_road', 'synthetic_hall', 'synthetic_area', 'synthetic_place'];
const ID_TYPE: Record<string, number> = { n: 0, w: 1, r: 2 };
const GT: Record<string, number> = { point: 0, line: 1, polygon: 2 };
export const SYNTHETIC_KEY = '-3_2';

export interface SyntheticRecord {
  cls: string;
  sub: string;
  generic: boolean;
  tea: boolean;
  clipped: boolean;
  weak: boolean;
  idmask: number | null;
  idType: 'n' | 'w' | 'r';
  idNumber: number;
  name: string;
  wd: string;
  si: string;
  ta: string;
  en: string;
  geometry: 'point' | 'line' | 'polygon';
  rings: number[][][];
  originalBbox?: number[] | null;
  forceExplicitBbox?: boolean;
}

export function base(over: Partial<SyntheticRecord>): SyntheticRecord {
  return {
    cls: 'street',
    sub: 'synthetic_road',
    generic: false,
    tea: false,
    clipped: false,
    weak: false,
    idmask: null,
    idType: 'w',
    idNumber: 9000000000001,
    name: 'Test Road Alpha',
    wd: '',
    si: '',
    ta: '',
    en: '',
    geometry: 'point',
    rings: [[[-29900, 20100]]],
    ...over,
  };
}

export function varintBytes(value: number): number[] {
  const out: number[] = [];
  let n = value;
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

export function zigzagBytes(value: number): number[] {
  return varintBytes(value < 0 ? -value * 2 - 1 : value * 2);
}

export function stringBytes(text: string): number[] {
  const raw = utf8Encode(text);
  const out = varintBytes(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out.push(raw[i]);
  }
  return out;
}

const origin = (key: string): number[] => key.split('_').map(part => Number(part) * 10000);

export function ownBbox(record: SyntheticRecord): number[] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const ring of record.rings) {
    for (const p of ring) {
      if (p[0] < x0) {
        x0 = p[0];
      }
      if (p[1] < y0) {
        y0 = p[1];
      }
      if (p[0] > x1) {
        x1 = p[0];
      }
      if (p[1] > y1) {
        y1 = p[1];
      }
    }
  }
  return [x0, y0, x1, y1];
}

function pushAll(target: number[], values: number[]): void {
  for (let i = 0; i < values.length; i += 1) {
    target.push(values[i]);
  }
}

function geometryBytes(record: SyntheticRecord, ox: number, oy: number): number[] {
  const out: number[] = [GT[record.geometry]];
  if (record.geometry === 'point') {
    const p = record.rings[0][0];
    pushAll(out, zigzagBytes(p[0] - ox));
    pushAll(out, zigzagBytes(p[1] - oy));
    return out;
  }
  if (record.geometry === 'polygon') {
    pushAll(out, varintBytes(record.rings.length));
  }
  for (const ring of record.rings) {
    pushAll(out, varintBytes(ring.length));
    let px = ring[0][0];
    let py = ring[0][1];
    pushAll(out, zigzagBytes(px - ox));
    pushAll(out, zigzagBytes(py - oy));
    for (let i = 1; i < ring.length; i += 1) {
      pushAll(out, zigzagBytes(ring[i][0] - px));
      pushAll(out, zigzagBytes(ring[i][1] - py));
      px = ring[i][0];
      py = ring[i][1];
    }
  }
  return out;
}

/* eslint-disable no-bitwise -- composing single bytes */
export function recordBytes(record: SyntheticRecord, key: string): number[] {
  const [ox, oy] = origin(key);
  const hasNames = record.si !== '' || record.ta !== '' || record.en !== '';
  const hasWd = record.wd !== '';
  const hasMask = record.idmask !== null && record.idmask !== undefined;
  const own = ownBbox(record);
  const orig = record.originalBbox ? record.originalBbox : own;
  const omit = record.forceExplicitBbox !== true && orig.every((v, i) => v === own[i]);
  const b0 = CLASSES.indexOf(record.cls) | (record.generic ? 16 : 0) | (record.tea ? 32 : 0) | (hasNames ? 64 : 0) | (hasWd ? 128 : 0);
  const b1 = (record.clipped ? 1 : 0) | (record.weak ? 2 : 0) | (ID_TYPE[record.idType] << 2) | (hasMask ? 16 : 0) | (omit ? 32 : 0);
  const out: number[] = [b0, b1];
  pushAll(out, varintBytes(record.idNumber));
  pushAll(out, varintBytes(SUBS.indexOf(record.sub)));
  pushAll(out, stringBytes(record.name));
  if (hasWd) {
    pushAll(out, stringBytes(record.wd));
  }
  if (hasNames) {
    pushAll(out, stringBytes(record.si));
    pushAll(out, stringBytes(record.ta));
    pushAll(out, stringBytes(record.en));
  }
  if (hasMask) {
    out.push(record.idmask as number);
  }
  if (!omit) {
    pushAll(out, zigzagBytes(orig[0] - ox));
    pushAll(out, zigzagBytes(orig[1] - oy));
    pushAll(out, varintBytes(orig[2] - orig[0]));
    pushAll(out, varintBytes(orig[3] - orig[1]));
  }
  pushAll(out, geometryBytes(record, ox, oy));
  return out;
}
/* eslint-enable no-bitwise */

export function encodeCell(key: string, records: SyntheticRecord[]): Uint8Array {
  const out: number[] = [0x4f, 0x43, 0x02];
  pushAll(out, varintBytes(records.length));
  for (const record of records) {
    pushAll(out, recordBytes(record, key));
  }
  return Uint8Array.from(out);
}

// ---------- the vectors and boundary cases that are generated at test time ----------

export interface SequentialPointsRecipe {
  kind: 'sequential-points';
  count: number;
  idType: 'n' | 'w' | 'r';
  idStart: number;
  name: string;
  x0: number;
  y0: number;
  perRow: number;
  cls: string;
  sub: string;
}

export interface LongNamePointsRecipe {
  kind: 'long-name-points';
  idType: 'n' | 'w' | 'r';
  idStart: number;
  y: number;
  x0: number;
  cls: string;
  sub: string;
  nameLengths: number[];
}

export function buildSequentialPoints(recipe: SequentialPointsRecipe): Uint8Array {
  const records: SyntheticRecord[] = [];
  for (let i = 0; i < recipe.count; i += 1) {
    records.push(
      base({
        cls: recipe.cls,
        sub: recipe.sub,
        idType: recipe.idType,
        idNumber: recipe.idStart + i,
        name: recipe.name,
        rings: [[[recipe.x0 + (i % recipe.perRow), recipe.y0 + Math.floor(i / recipe.perRow)]]],
      }),
    );
  }
  return encodeCell(SYNTHETIC_KEY, records);
}

export function buildLongNamePoints(recipe: LongNamePointsRecipe): Uint8Array {
  const records = recipe.nameLengths.map((length, i) =>
    base({ cls: recipe.cls, sub: recipe.sub, idType: recipe.idType, idNumber: recipe.idStart + i, name: 'A'.repeat(length), rings: [[[recipe.x0 + i, recipe.y]]] }),
  );
  return encodeCell(SYNTHETIC_KEY, records);
}

/** The V19 bytes plus one byte: over the PROVISIONAL cell-size cap. */
export function appendByte(bytes: Uint8Array, value: number): Uint8Array {
  const out = new Uint8Array(bytes.length + 1);
  out.set(bytes, 0);
  out[bytes.length] = value;
  return out;
}

/** I26: one record whose name is 65,536 bytes (all present), followed by a valid point. */
export function buildStringOverCap(): Uint8Array {
  const out: number[] = [0x4f, 0x43, 0x02, 1, 0, 0x24];
  pushAll(out, varintBytes(9000000000126));
  pushAll(out, varintBytes(0));
  pushAll(out, varintBytes(65536));
  for (let i = 0; i < 65536; i += 1) {
    out.push(0x41);
  }
  out.push(0);
  pushAll(out, zigzagBytes(-29900 - -30000));
  pushAll(out, zigzagBytes(20100 - 20000));
  return Uint8Array.from(out);
}

/** G01: one polygon ring of exactly 1,000,000 vertices (the PROVISIONAL vertex cap). */
export function buildBoundaryRingAtCap(): Uint8Array {
  const n = 1000000;
  const ring: number[][] = new Array<number[]>(n);
  for (let i = 0; i < n; i += 1) {
    ring[i] = [-29000 + i, 20000 + (i % 2)];
  }
  return encodeCell(SYNTHETIC_KEY, [base({ cls: 'area', sub: 'synthetic_area', idNumber: 9000003000001, name: 'Test Big Ring', geometry: 'polygon', rings: [ring] })]);
}

/** G02: one polygon of exactly 65,535 rings of 3 vertices (the PROVISIONAL ring cap). */
export function buildBoundaryRingsAtCap(): Uint8Array {
  const n = 65535;
  const rings: number[][][] = new Array<number[][]>(n);
  for (let r = 0; r < n; r += 1) {
    const x0 = -29000 + (r % 256) * 8;
    const y0 = 20000 + Math.floor(r / 256) * 8;
    rings[r] = [
      [x0, y0],
      [x0 + 4, y0],
      [x0, y0 + 4],
    ];
  }
  return encodeCell(SYNTHETIC_KEY, [base({ cls: 'area', sub: 'synthetic_area', idNumber: 9000003000002, name: 'Test Many Rings', geometry: 'polygon', rings })]);
}
