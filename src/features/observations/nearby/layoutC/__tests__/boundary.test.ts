import { decodeCell } from '../decodeCell';
import type { DecodeOptions } from '../decodeCell';
import { PROVISIONAL_LIMITS } from '../limits';
import { boundaryDoc, cellVectors, decodeContext, parseKey, vectorBytes, vectorById, boundaryBytes } from '../../testing/fixtures';
import { sha256Hex } from '../../testing/nodeBridge';
import { base, encodeCell, SYNTHETIC_KEY, varintBytes } from '../../testing/syntheticEncoder';
import type { SyntheticRecord } from '../../testing/syntheticEncoder';

jest.setTimeout(300000);

declare const process: { memoryUsage(): { heapUsed: number } };

const coord = parseKey(SYNTHETIC_KEY);
const context = decodeContext();
const run = (bytes: Uint8Array, options?: DecodeOptions) => decodeCell(bytes, coord, context, options);
const codeOf = (bytes: Uint8Array, options?: DecodeOptions): string => {
  const result = run(bytes, options);
  return result.ok ? 'OK' : result.error.code;
};

/** Records the length of every Int32Array created while `fn` runs (a test-only probe; the decoder is unaware of it). */
function probeInt32Arrays<T>(fn: () => T): { result: T; maxLength: number; count: number } {
  const holder = globalThis as unknown as { Int32Array: Int32ArrayConstructor };
  const Original = holder.Int32Array;
  let maxLength = 0;
  let count = 0;
  class Probe extends Original {
    constructor(...args: unknown[]) {
      super(...(args as [number]));
      count += 1;
      if (this.length > maxLength) {
        maxLength = this.length;
      }
    }
  }
  holder.Int32Array = Probe as unknown as Int32ArrayConstructor;
  try {
    return { result: fn(), maxLength, count };
  } finally {
    holder.Int32Array = Original;
  }
}

const caseById = (id: string) => boundaryDoc.cases.find(c => c.id === id) as (typeof boundaryDoc.cases)[number];

describe('the approved PROVISIONAL limits', () => {
  test('equal the values recorded in the fixtures, and are labelled provisional there', () => {
    const recorded = boundaryDoc.provisionalLimits;
    expect(recorded.status).toBe('PROVISIONAL');
    expect(PROVISIONAL_LIMITS.maxCellBytes).toBe(recorded.cellBytes);
    expect(PROVISIONAL_LIMITS.maxVerticesPerRing).toBe(recorded.verticesPerRing);
    expect(PROVISIONAL_LIMITS.maxRingsPerPolygon).toBe(recorded.ringsPerPolygon);
    expect(PROVISIONAL_LIMITS.maxCellBytes).toBe(4 * 1024 * 1024);
    expect(PROVISIONAL_LIMITS.maxRecordsPerCell).toBe(100000);
    expect(PROVISIONAL_LIMITS.maxStringBytes).toBe(65535);
  });
});

describe('X03: generated boundary case G01 (one ring of exactly 1,000,000 vertices)', () => {
  test('is generated exactly as specified (length and SHA-256) and decodes at the provisional cap', () => {
    const spec = caseById('G01-ring-at-vertex-cap');
    const bytes = boundaryBytes('G01-ring-at-vertex-cap');
    expect(bytes.length).toBe(spec.byteLength);
    expect(sha256Hex(bytes)).toBe(spec.sha256);

    const probe = probeInt32Arrays(() => run(bytes));
    expect(probe.result.ok).toBe(true);
    if (!probe.result.ok) {
      return;
    }
    const records = probe.result.value.records;
    expect(records).toHaveLength(1);
    const { coords, ringOffsets, type } = records[0].geometry;
    expect(type).toBe(2);
    expect(Array.from(ringOffsets)).toEqual([0, 1000000]);
    expect(coords.length).toBe(spec.expectedDecoded?.coordsLength);
    expect([coords[0], coords[1]]).toEqual([-29000, 20000]);
    expect([coords[coords.length - 2], coords[coords.length - 1]]).toEqual([970999, 20001]);
    expect(records[0].bbox).toEqual([-29000, 20000, 970999, 20001]);
    // one exact allocation for the geometry: nothing larger than 2,000,000 entries, and no growth copies
    expect(probe.maxLength).toBe(2000000);
  });

  test('one vertex more is rejected (with the same bytes the cap would have to allow)', () => {
    const bytes = boundaryBytes('G01-ring-at-vertex-cap');
    expect(codeOf(bytes, { limits: { maxVerticesPerRing: 999999 } })).toBe('LIMIT_EXCEEDED');
    expect(codeOf(bytes, { limits: { maxVerticesPerRing: 1000000 } })).toBe('OK');
  });
});

describe('X03: generated boundary case G02 (exactly 65,535 rings)', () => {
  test('is generated exactly as specified and decodes at the provisional ring cap', () => {
    const spec = caseById('G02-polygon-at-ring-cap');
    const bytes = boundaryBytes('G02-polygon-at-ring-cap');
    expect(bytes.length).toBe(spec.byteLength);
    expect(sha256Hex(bytes)).toBe(spec.sha256);

    const probe = probeInt32Arrays(() => run(bytes));
    expect(probe.result.ok).toBe(true);
    if (!probe.result.ok) {
      return;
    }
    const geometry = probe.result.value.records[0].geometry;
    expect(geometry.ringOffsets.length).toBe(spec.expectedDecoded?.ringOffsetsLength);
    expect(geometry.coords.length).toBe(spec.expectedDecoded?.coordsLength);
    expect(geometry.ringOffsets[65535]).toBe(spec.expectedDecoded?.totalVertices);
    // every ring has 3 vertices, and the first and the last ring are what the recipe says
    for (let ring = 0; ring < 65535; ring += 1) {
      if (geometry.ringOffsets[ring + 1] - geometry.ringOffsets[ring] !== 3) {
        throw new Error('ring ' + ring + ' has the wrong size');
      }
    }
    expect(Array.from(geometry.coords.subarray(0, 6))).toEqual([-29000, 20000, -28996, 20000, -29000, 20004]);
    const last = 65534;
    const x0 = -29000 + (last % 256) * 8;
    const y0 = 20000 + Math.floor(last / 256) * 8;
    expect(Array.from(geometry.coords.subarray(geometry.coords.length - 6))).toEqual([x0, y0, x0 + 4, y0, x0, y0 + 4]);
    // bounded growth: no allocation is larger than twice the final geometry (doubling), and the result is trimmed to the exact size
    expect(probe.maxLength).toBeLessThanOrEqual(geometry.coords.length * 2);
  });

  test('one ring fewer allowed than present is LIMIT_EXCEEDED', () => {
    const bytes = boundaryBytes('G02-polygon-at-ring-cap');
    expect(codeOf(bytes, { limits: { maxRingsPerPolygon: 65534 } })).toBe('LIMIT_EXCEEDED');
    expect(codeOf(bytes, { limits: { maxRingsPerPolygon: 65535 } })).toBe('OK');
  });
});

describe('X03: allocation safety of rejected inputs (probe on every Int32Array created)', () => {
  test.each(['I28-vertex-count-over-cap', 'I29-ring-count-over-cap', 'I37-declared-vertex-cap-without-data', 'I38-declared-ring-cap-without-data', 'I27-vertex-count-exceeds-remaining', 'I30-record-count-2-pow-40', 'I31-record-count-over-cap'])(
    '%s allocates no geometry memory',
    id => {
      const vector = vectorById(id);
      const probe = probeInt32Arrays(() => run(vectorBytes(vector)));
      expect(probe.result.ok).toBe(false);
      if (!probe.result.ok) {
        expect(probe.result.error.code).toBe(vector.expected.errorCode);
      }
      expect(probe.maxLength).toBeLessThanOrEqual(1024);
    },
  );

  test('the cap + 1 and declared-at-cap codes are the ones the fixtures record', () => {
    expect(caseById('I28-vertex-count-over-cap').expected.errorCode).toBe('LIMIT_EXCEEDED');
    expect(caseById('I29-ring-count-over-cap').expected.errorCode).toBe('LIMIT_EXCEEDED');
    expect(caseById('I37-declared-vertex-cap-without-data').expected.errorCode).toBe('TRUNCATED');
    expect(caseById('I38-declared-ring-cap-without-data').expected.errorCode).toBe('TRUNCATED');
  });

  test('a declared count just below the cap with too little data is a structural TRUNCATED, not an allocation', () => {
    const geometry = [2, 1, ...varintBytes(999999), 2, 2, 2, 2]; // ring count 1, a ring of 999,999 vertices, data for two
    const record = [0, 0x24, 1, 0, 0, ...geometry];
    const probe = probeInt32Arrays(() => run(Uint8Array.from([0x4f, 0x43, 0x02, 1, ...record])));
    expect(probe.result.ok).toBe(false);
    if (!probe.result.ok) {
      expect(probe.result.error.code).toBe('TRUNCATED');
    }
    expect(probe.maxLength).toBeLessThanOrEqual(1024);
  });
});

describe('X03: the stored boundary vectors at their cap', () => {
  test('V17: a string of exactly 65,535 bytes is accepted; I26: 65,536 is LIMIT_EXCEEDED', () => {
    expect(codeOf(vectorBytes(vectorById('V17-name-at-string-cap')))).toBe('OK');
    expect(codeOf(vectorBytes(vectorById('I26-string-over-cap')))).toBe('LIMIT_EXCEEDED');
  });

  test('V18: exactly 100,000 records are accepted', () => {
    const bytes = vectorBytes(vectorById('V18-records-at-count-cap'));
    const result = run(bytes);
    expect(result.ok && result.value.records.length).toBe(100000);
  });

  test('V19: a cell of exactly 4 MiB is accepted; I32: one byte more is LIMIT_EXCEEDED before anything else', () => {
    const exact = vectorBytes(vectorById('V19-cell-at-size-cap'));
    expect(exact.length).toBe(4194304);
    expect(codeOf(exact)).toBe('OK');
    const over = vectorBytes(vectorById('I32-cell-over-size-cap'));
    expect(over.length).toBe(4194305);
    expect(codeOf(over)).toBe('LIMIT_EXCEEDED');
    expect(codeOf(over, { limits: { maxCellBytes: 4194305 } })).toBe('TRAILING_BYTES');
  });

  test('the five regenerated vectors are exactly the recorded bytes (length and SHA-256)', () => {
    const regenerated = cellVectors.filter(v => v.hex === null || v.hex === undefined).filter(v => v.binFile !== undefined);
    expect(regenerated.map(v => v.id).sort()).toEqual(['I26-string-over-cap', 'I32-cell-over-size-cap', 'V17-name-at-string-cap', 'V18-records-at-count-cap', 'V19-cell-at-size-cap']);
    for (const vector of regenerated) {
      const bytes = vectorBytes(vector);
      expect(bytes.length).toBe(vector.byteLength);
      expect(sha256Hex(bytes)).toBe(vector.sha256);
    }
  });
});

describe('injected limits, cap and cap + 1 for each limit', () => {
  const line = (n: number): SyntheticRecord => base({ geometry: 'line', rings: [Array.from({ length: n }, (_, i) => [-29900 + i, 20100 + (i % 2)])] });
  const polygon = (rings: number): SyntheticRecord =>
    base({
      geometry: 'polygon',
      rings: Array.from({ length: rings }, (_, r) => [
        [-29900 + r * 10, 20100],
        [-29895 + r * 10, 20100],
        [-29900 + r * 10, 20105],
      ]),
    });

  test('vertices per ring', () => {
    for (const cap of [2, 3, 10, 100]) {
      expect(codeOf(encodeCell(SYNTHETIC_KEY, [line(cap)]), { limits: { maxVerticesPerRing: cap } })).toBe('OK');
      expect(codeOf(encodeCell(SYNTHETIC_KEY, [line(cap + 1)]), { limits: { maxVerticesPerRing: cap } })).toBe('LIMIT_EXCEEDED');
    }
  });

  test('rings per polygon', () => {
    for (const cap of [1, 2, 10, 50]) {
      expect(codeOf(encodeCell(SYNTHETIC_KEY, [polygon(cap)]), { limits: { maxRingsPerPolygon: cap } })).toBe('OK');
      expect(codeOf(encodeCell(SYNTHETIC_KEY, [polygon(cap + 1)]), { limits: { maxRingsPerPolygon: cap } })).toBe('LIMIT_EXCEEDED');
    }
  });

  test('records per cell', () => {
    const records = (n: number): SyntheticRecord[] => Array.from({ length: n }, (_, i) => base({ idNumber: i + 1, name: 'x' }));
    for (const cap of [1, 5, 20]) {
      expect(codeOf(encodeCell(SYNTHETIC_KEY, records(cap)), { limits: { maxRecordsPerCell: cap } })).toBe('OK');
      expect(codeOf(encodeCell(SYNTHETIC_KEY, records(cap + 1)), { limits: { maxRecordsPerCell: cap } })).toBe('LIMIT_EXCEEDED');
    }
  });

  test('cell bytes', () => {
    const bytes = encodeCell(SYNTHETIC_KEY, [base({ name: 'Tv' })]);
    expect(codeOf(bytes, { limits: { maxCellBytes: bytes.length } })).toBe('OK');
    expect(codeOf(bytes, { limits: { maxCellBytes: bytes.length - 1 } })).toBe('LIMIT_EXCEEDED');
  });
});

describe('memory sanity for the V18-shaped cell (a V8 heap figure, NOT a Hermes or Redmi 13C measurement)', () => {
  test('decoding 100,000 records stays far below a generous heap bound and the figure is logged', () => {
    const bytes = vectorBytes(vectorById('V18-records-at-count-cap'));
    const before = process.memoryUsage().heapUsed;
    const result = run(bytes);
    const after = process.memoryUsage().heapUsed;
    expect(result.ok).toBe(true);
    const mib = (after - before) / 1048576;
    console.log('V18 heap change (V8, uncollected garbage included): ' + mib.toFixed(1) + ' MiB for ' + bytes.length + ' input bytes');
    expect(mib).toBeLessThan(600);
  });
});
