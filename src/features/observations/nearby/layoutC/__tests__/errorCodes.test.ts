import { LAYOUT_C_ERROR_CODES } from '../errors';
import { cellVectors, cellVectorsDoc, manifestCases, runCellVector, runManifestCase } from '../../testing/fixtures';

jest.setTimeout(120000);

const APPROVED = [
  'BAD_MAGIC',
  'UNSUPPORTED_VERSION',
  'TRUNCATED',
  'TRAILING_BYTES',
  'RESERVED_BITS',
  'INVALID_CLASS',
  'INVALID_SUB',
  'INVALID_ID_TYPE',
  'INVALID_GEOMETRY_TYPE',
  'INVALID_GEOMETRY',
  'INVALID_UTF8',
  'BAD_VARINT',
  'COORD_RANGE',
  'BBOX_INCONSISTENT',
  'INVALID_ID_MASK',
  'COUNT_MISMATCH',
  'LIMIT_EXCEEDED',
  'INVALID_MANIFEST',
];

describe('the error-code vocabulary', () => {
  test('LAYOUT_C_ERROR_CODES is exactly the 18 approved codes, in order', () => {
    expect([...LAYOUT_C_ERROR_CODES]).toEqual(APPROVED);
    expect(new Set(LAYOUT_C_ERROR_CODES).size).toBe(18);
  });

  test('it matches the code list recorded in vectors.json', () => {
    expect([...LAYOUT_C_ERROR_CODES].sort()).toEqual([...(cellVectorsDoc.errorCodes as string[])].sort());
  });
});

describe('every code is produced by the synthetic fixtures, and no other code ever is', () => {
  test('the 70 cell vectors and 51 manifest cases reach all 18 codes and nothing outside them', async () => {
    const reached = new Set<string>();
    for (const vector of cellVectors) {
      const outcome = await runCellVector(vector);
      if (outcome.kind === 'error') {
        reached.add(outcome.code);
      }
    }
    for (const item of manifestCases) {
      const outcome = await runManifestCase(item);
      if (outcome.kind === 'reject') {
        reached.add(outcome.code);
      }
    }
    const vocabulary: readonly string[] = LAYOUT_C_ERROR_CODES;
    for (const code of reached) {
      expect(vocabulary).toContain(code);
    }
    expect(vocabulary.filter(code => !reached.has(code))).toEqual([]);
    expect(reached.size).toBe(18);
  });
});
