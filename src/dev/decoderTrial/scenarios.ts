/**
 * Phase 2E trial harness: the scenario definitions (data only; the runner executes them).
 *
 * Expected outcomes follow the approved specification and the PROVISIONAL limits (4 MiB cell, 100,000 records, 1,000,000
 * vertices per ring, 65,535 rings, 65,535 string bytes). Not every scenario is expected to decode: the over-limit ones are
 * expected to be REJECTED with LIMIT_EXCEEDED. All inputs are synthetic and built on the device.
 */

import { PROVISIONAL_LIMITS } from '../../features/observations/nearby/layoutC';
import {
  buildBigRing,
  buildLines,
  buildManyRings,
  buildSmallValid,
  buildStringOverCap,
  buildV18,
  buildV19,
} from './synthetic';
import type { Expectation } from './synthetic';

export type Expected = { outcome: 'accept'; records: number } | { outcome: 'reject'; code: string };

export interface BuiltInput {
  bytes: Uint8Array;
  /** Present when the generator can state the decoded content independently of the decoder. */
  expectation?: Expectation;
}

export interface TrialCase {
  id: string;
  group: 'A' | 'B' | 'C' | 'D' | 'E';
  title: string;
  /** More than one run: the same input is decoded this many times. */
  repeats?: number;
  /** Built before any timing starts. */
  build: () => BuiltInput;
  expected: (input: BuiltInput) => Expected;
}

const accept = (records: number): (() => Expected) => () => ({ outcome: 'accept', records });
const reject = (code: string): (() => Expected) => () => ({ outcome: 'reject', code });

/** An accept when the cell fits the cell-size cap, otherwise a controlled LIMIT_EXCEEDED (the cap is checked first). */
const bySize = (records: number) => (input: BuiltInput): Expected =>
  input.bytes.length > PROVISIONAL_LIMITS.maxCellBytes ? { outcome: 'reject', code: 'LIMIT_EXCEEDED' } : { outcome: 'accept', records };

function withBytes(make: () => Uint8Array): () => BuiltInput {
  return () => ({ bytes: make() });
}

/** A small valid cell with one change, for the malformed-input cases. */
function altered(change: (bytes: Uint8Array) => Uint8Array): () => BuiltInput {
  return () => ({ bytes: change(buildSmallValid()) });
}

export const CASES: TrialCase[] = [
  { id: 'A-v18', group: 'A', title: 'V18: 100,000 point records (the record-count cap), 1,636,006 bytes', build: buildV18, expected: accept(100000) },

  {
    id: 'D50-v18-repeat',
    group: 'D',
    title: 'V18 decoded 50 times in a row',
    repeats: 50,
    build: buildV18,
    expected: accept(100000),
  },
  {
    id: 'D200-v18-repeat',
    group: 'D',
    title: 'V18 decoded 200 times in a row',
    repeats: 200,
    build: buildV18,
    expected: accept(100000),
  },

  { id: 'E1-truncated-small', group: 'E', title: 'small valid cell, last 3 bytes removed', build: altered(b => b.slice(0, b.length - 3)), expected: reject('TRUNCATED') },
  { id: 'E2-empty', group: 'E', title: 'zero bytes', build: withBytes(() => new Uint8Array(0)), expected: reject('TRUNCATED') },
  {
    id: 'E3-bad-magic',
    group: 'E',
    title: 'first byte changed from 0x4F to 0x00',
    build: altered(b => {
      b[0] = 0x00;
      return b;
    }),
    expected: reject('BAD_MAGIC'),
  },
  {
    id: 'E4-version-flipped',
    group: 'E',
    title: 'version byte 0x02 with one bit flipped (0x03)',
    build: altered(b => {
      b[2] = 0x03;
      return b;
    }),
    expected: reject('UNSUPPORTED_VERSION'),
  },
  {
    id: 'E5-reserved-bit',
    group: 'E',
    title: 'reserved bit 6 set in the first record',
    build: altered(b => {
      b[5] = b[5] + 0x40;
      return b;
    }),
    expected: reject('RESERVED_BITS'),
  },
  {
    id: 'E6-trailing-byte',
    group: 'E',
    title: 'a valid cell followed by one extra byte',
    build: altered(b => {
      const out = new Uint8Array(b.length + 1);
      out.set(b, 0);
      return out;
    }),
    expected: reject('TRAILING_BYTES'),
  },
  {
    id: 'E7-truncated-v18',
    group: 'E',
    title: 'V18 cut in half (a large truncated input)',
    build: () => {
      const full = buildV18().bytes;
      return { bytes: full.slice(0, Math.floor(full.length / 2)) };
    },
    expected: reject('TRUNCATED'),
  },
  { id: 'E8-string-over-cap', group: 'E', title: 'a name of 65,536 bytes (one over the string cap)', build: withBytes(buildStringOverCap), expected: reject('LIMIT_EXCEEDED') },
  { id: 'E9-v19-at-size-cap', group: 'E', title: 'V19: a cell of exactly 4,194,304 bytes (at the size cap)', build: withBytes(() => buildV19(0)), expected: accept(64) },
  { id: 'E10-over-4mib', group: 'E', title: 'V19 plus one byte: 4,194,305 bytes (over the size cap)', build: withBytes(() => buildV19(1)), expected: reject('LIMIT_EXCEEDED') },

  { id: 'C2-g02-rings-at-cap', group: 'C', title: 'G02: one polygon of 65,535 rings (the ring cap)', build: () => buildManyRings(65535), expected: accept(1) },
  { id: 'C2p-g02-rings-over-cap', group: 'C', title: 'one polygon of 65,536 rings (cap plus one)', build: () => buildManyRings(65536), expected: reject('LIMIT_EXCEEDED') },
  { id: 'C1-g01-ring-at-cap', group: 'C', title: 'G01: one ring of 1,000,000 vertices (the vertex cap)', build: () => buildBigRing(1000000), expected: accept(1) },
  { id: 'C1p-g01-ring-over-cap', group: 'C', title: 'one ring of 1,000,001 vertices (cap plus one)', build: () => buildBigRing(1000001), expected: reject('LIMIT_EXCEEDED') },

  {
    id: 'B2-lines-100k-under-cap',
    group: 'B',
    title: '100,000 named line records of 3 vertices (sized to fit the 4 MiB cap)',
    build: () => buildLines(100000, 'Street ', 3),
    expected: bySize(100000),
  },
  {
    id: 'B1-lines-100k-over-cap',
    group: 'B',
    title: '100,000 named line records of 4 vertices (larger than the 4 MiB cap, so rejected by the cap)',
    build: () => buildLines(100000, 'Synthetic Street ', 4),
    expected: bySize(100000),
  },
];

/** The order of "Run all": small and informative first, the heaviest last, so a crash costs the least. */
export const RUN_ORDER: string[] = [
  'A-v18',
  'D50-v18-repeat',
  'D200-v18-repeat',
  'E1-truncated-small',
  'E2-empty',
  'E3-bad-magic',
  'E4-version-flipped',
  'E5-reserved-bit',
  'E6-trailing-byte',
  'E7-truncated-v18',
  'E8-string-over-cap',
  'E9-v19-at-size-cap',
  'E10-over-4mib',
  'C2-g02-rings-at-cap',
  'C2p-g02-rings-over-cap',
  'C1-g01-ring-at-cap',
  'C1p-g01-ring-over-cap',
  'B2-lines-100k-under-cap',
  'B1-lines-100k-over-cap',
];

export function caseById(id: string): TrialCase {
  const found = CASES.find(c => c.id === id);
  if (found === undefined) {
    throw new Error('unknown trial case ' + id);
  }
  return found;
}
