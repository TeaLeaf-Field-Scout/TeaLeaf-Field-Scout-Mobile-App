import { createCellLoader, createMemoryCellSource } from '../cellSource';
import { cellVectors, parseKey, runCellVector, syntheticManifestInput, vectorBytes } from '../../testing/fixtures';
import type { CellVector } from '../../testing/fixtures';
import { canonicalJson, toReferenceShape } from '../../testing/referenceShape';
import { sha256Hex } from '../../testing/nodeBridge';

jest.setTimeout(300000);

describe('the 70 synthetic cell vectors (cell-level conformance)', () => {
  test('the fixture holds 70 vectors: the 66 of rev2.1 first, then I37..I40', () => {
    expect(cellVectors).toHaveLength(70);
    expect(cellVectors.slice(66).map(v => v.id)).toEqual([
      'I37-declared-vertex-cap-without-data',
      'I38-declared-ring-cap-without-data',
      'I39-bbox-corner-range-before-geometry-type',
      'I40-bbox-corner-range-before-geometry-count',
    ]);
    expect(new Set(cellVectors.map(v => v.id)).size).toBe(70);
  });

  test('no vector is pending: every vector is valid or invalid with a defined expected result', () => {
    for (const vector of cellVectors) {
      expect(['valid', 'invalid']).toContain(vector.kind);
      expect(['accept', 'reject', 'no-file']).toContain(vector.expected.outcome);
      expect((vector.expected.outcome === 'reject') === (vector.expected.errorCode !== null)).toBe(true);
    }
  });

  test.each(cellVectors.map(vector => [vector.id, vector] as [string, CellVector]))('%s', async (_id, vector) => {
    const outcome = await runCellVector(vector);
    const expected = vector.expected;

    if (expected.outcome === 'no-file') {
      // an empty cell has no file: the loader reports it as empty, and the decoder is never given bytes
      expect(outcome.kind).toBe('no-file');
      const created = createCellLoader(syntheticManifestInput, createMemoryCellSource({}));
      expect(created.ok).toBe(true);
      if (created.ok) {
        expect(await created.loader.load(parseKey(vector.cellKey))).toEqual({ kind: 'empty' });
      }
      return;
    }

    if (expected.outcome === 'reject') {
      expect(outcome.kind).toBe('error');
      if (outcome.kind === 'error') {
        expect(outcome.code).toBe(expected.errorCode);
        if (outcome.error !== null) {
          const length = vectorBytes(vector).length;
          expect(outcome.error.offset).toBeGreaterThanOrEqual(0);
          expect(outcome.error.offset).toBeLessThanOrEqual(length);
          expect(outcome.error.recordIndex === null || Number.isInteger(outcome.error.recordIndex)).toBe(true);
        }
      }
      return;
    }

    // accept
    expect(outcome.kind).toBe('decoded');
    if (outcome.kind !== 'decoded') {
      return;
    }
    const records = outcome.cell.records;
    if (vector.expectedDecoded !== undefined) {
      expect(records.map(toReferenceShape)).toEqual(vector.expectedDecoded);
    } else {
      expect(vector.expectedDecodedSha256).toBeDefined();
      expect(sha256Hex(canonicalJson(records))).toBe(vector.expectedDecodedSha256);
    }
  });

  test('every decoded accept vector has flat Int32Array geometry with consistent ring offsets', async () => {
    for (const vector of cellVectors) {
      if (vector.expected.outcome !== 'accept' || (vector.byteLength !== undefined && vector.byteLength > 100000)) {
        continue;
      }
      const outcome = await runCellVector(vector);
      if (outcome.kind !== 'decoded') {
        continue;
      }
      for (const record of outcome.cell.records) {
        const { coords, ringOffsets, type } = record.geometry;
        expect(coords).toBeInstanceOf(Int32Array);
        expect(ringOffsets).toBeInstanceOf(Int32Array);
        expect(ringOffsets[0]).toBe(0);
        expect(coords.length).toBe(ringOffsets[ringOffsets.length - 1] * 2);
        expect(type === 0 ? ringOffsets.length === 2 && ringOffsets[1] === 1 : true).toBe(true);
        expect(type === 1 ? ringOffsets.length === 2 && ringOffsets[1] >= 2 : true).toBe(true);
        for (let i = 1; i < ringOffsets.length; i += 1) {
          expect(ringOffsets[i]).toBeGreaterThan(ringOffsets[i - 1]);
        }
      }
    }
  });
});
