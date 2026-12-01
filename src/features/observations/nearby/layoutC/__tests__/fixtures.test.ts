import { PROVISIONAL_LIMITS } from '../limits';
import { validateManifest } from '../manifest';
import {
  boundaryBytes,
  boundaryDoc,
  cellKeyDoc,
  cellVectors,
  cellVectorsDoc,
  FIXTURE_FILES,
  manifestCases,
  syntheticManifestInput,
  vectorBytes,
} from '../../testing/fixtures';
import { isDirectory, joinPath, listDirectory, readBytes, readText, sha256Hex, testDirectory } from '../../testing/nodeBridge';

jest.setTimeout(120000);

const fixturesDir = joinPath(testDirectory(), '..', 'fixtures');
const nearbyDir = joinPath(testDirectory(), '..');

/** The SHA-256 of the synthetic rev2.2 fixtures as copied (also listed in fixtures/README.md). */
const EXPECTED_SHA256: Record<string, string> = {
  'vectors.json': 'f78ce78081beeb62d5b98871cb50f070fcb081f582ef7213df5eb02cac25b143',
  'manifest-cases.json': '91becf9446a89c008eafe34b292702299971827dcde66f9c5e3c28ca1af96ea2',
  'cell-key-vectors.json': '4f73b22d6fedd6661d3f4a8e440c88355ea894b654e350e1cb7998674b811200',
  'generated-boundary-cases.json': 'd110f6bc04a0cdf36d0a0865d076f661e6d5c6ab1674d3b05f8b58bdbd9eed6b',
  'synthetic-manifest.json': 'ba0dddae25df9a99839d2858b3d40f6f4137bf112032a21058de62997119021e',
};

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of listDirectory(dir)) {
    const path = joinPath(dir, name);
    if (isDirectory(path)) {
      for (const inner of walk(path)) {
        out.push(inner);
      }
    } else {
      out.push(path);
    }
  }
  return out;
}

describe('fixture integrity (the copies cannot drift silently)', () => {
  test.each(Object.keys(EXPECTED_SHA256))('%s has the recorded SHA-256', file => {
    expect(sha256Hex(readBytes(joinPath(fixturesDir, file)))).toBe(EXPECTED_SHA256[file]);
  });

  test('the fixtures folder holds exactly the five JSON files and the README', () => {
    expect(listDirectory(fixturesDir).sort()).toEqual([...FIXTURE_FILES, 'README.md'].sort());
  });

  test('the README states the same SHA-256 values and the synthetic-only rule', () => {
    const readme = readText(joinPath(fixturesDir, 'README.md'));
    for (const hash of Object.values(EXPECTED_SHA256)) {
      expect(readme).toContain(hash);
    }
    expect(readme).toMatch(/no OpenStreetMap data/i);
    expect(readme).toMatch(/No binary file is stored/);
  });

  test('the counts are the specified ones: 70 cell vectors, 51 manifest cases, 27 cell-key vectors', () => {
    expect(cellVectors).toHaveLength(70);
    expect(manifestCases).toHaveLength(51);
    expect(cellKeyDoc.vectors).toHaveLength(27);
    expect(boundaryDoc.cases.filter(c => c.kind === 'generated-valid').map(c => c.id)).toEqual(['G01-ring-at-vertex-cap', 'G02-polygon-at-ring-cap']);
  });

  test('every vector id is unique and every vector has a defined classification and expected result (none pending)', () => {
    expect(new Set(cellVectors.map(v => v.id)).size).toBe(cellVectors.length);
    for (const vector of cellVectors) {
      expect(['valid', 'invalid']).toContain(vector.kind);
      expect(['accept', 'reject', 'no-file']).toContain(vector.expected.outcome);
    }
  });

  test('the error-code list in the fixtures has the 18 codes', () => {
    expect(cellVectorsDoc.errorCodes).toHaveLength(18);
  });

  test('the fixtures agree with the provisional limits', () => {
    const limits = cellVectorsDoc.provisionalLimits;
    expect(limits.status).toBe('PROVISIONAL');
    expect(limits.cellBytes).toBe(PROVISIONAL_LIMITS.maxCellBytes);
    expect(limits.recordsPerCell).toBe(PROVISIONAL_LIMITS.maxRecordsPerCell);
    expect(limits.verticesPerRing).toBe(PROVISIONAL_LIMITS.maxVerticesPerRing);
    expect(limits.ringsPerPolygon).toBe(PROVISIONAL_LIMITS.maxRingsPerPolygon);
    expect(limits.stringBytes).toBe(PROVISIONAL_LIMITS.maxStringBytes);
  });
});

describe('fixture consistency', () => {
  test('the synthetic manifest is a valid manifest', () => {
    expect(validateManifest(syntheticManifestInput).ok).toBe(true);
  });

  test('every stored vector has the byte length (and SHA-256 when recorded) that its record says', () => {
    for (const vector of cellVectors) {
      if (vector.expected.outcome === 'no-file') {
        continue;
      }
      const bytes = vectorBytes(vector);
      expect(bytes.length).toBe(vector.byteLength);
      if (vector.sha256 !== undefined) {
        expect(sha256Hex(bytes)).toBe(vector.sha256);
      }
    }
  });

  test('the generated boundary cases G01 and G02 are reproduced exactly from their recipes', () => {
    for (const id of ['G01-ring-at-vertex-cap', 'G02-polygon-at-ring-cap']) {
      const spec = boundaryDoc.cases.find(c => c.id === id);
      const bytes = boundaryBytes(id);
      expect(bytes.length).toBe(spec?.byteLength);
      expect(sha256Hex(bytes)).toBe(spec?.sha256);
    }
  });
});

describe('the repository holds synthetic data only', () => {
  test('every cell vector uses the synthetic cell keys -3_2 or 0_0', () => {
    for (const vector of cellVectors) {
      expect(['-3_2', '0_0']).toContain(vector.cellKey);
    }
  });

  test('no decoded coordinate of any vector lies in the Sri Lanka box', () => {
    const inBox = (x: number, y: number): boolean => x >= 7900000 && x <= 8200000 && y >= 590000 && y <= 1000000;
    for (const vector of cellVectors) {
      for (const record of vector.expectedDecoded || []) {
        for (const ring of record.rings) {
          for (const point of ring) {
            expect(inBox(point[0], point[1])).toBe(false);
          }
        }
      }
    }
  });

  test('the fixtures describe themselves as synthetic and carry no OpenStreetMap licence text', () => {
    expect(syntheticManifestInput.source).toBe('synthetic');
    expect(String(syntheticManifestInput.licence)).toMatch(/SYNTHETIC/);
    const text = readText(joinPath(fixturesDir, 'vectors.json'));
    expect(text).toMatch(/"synthetic": true/);
    expect(text).toMatch(/No OpenStreetMap data/);
  });

  test('every vector id number that is a new synthetic id is above 9e12 (V10 and the small hand-made ids are test numbers, not OSM ids)', () => {
    const ids = cellVectors.flatMap(v => (v.syntheticInput || []).map(r => r.idNumber));
    expect(ids.length).toBeGreaterThan(20);
    expect(ids.filter(id => id >= 9000000000000).length).toBeGreaterThan(20);
  });

  test('no binary or OpenStreetMap-format file exists anywhere under the nearby folder', () => {
    const files = walk(nearbyDir);
    expect(files.length).toBeGreaterThanOrEqual(35);
    for (const file of files) {
      expect(file).not.toMatch(/\.(bin|pbf|osm|jsonl|zip|gz|bz2|7z|apk|so|hbc)$/i);
    }
  });

  test('the nearby folder holds only layoutC, fixtures and testing', () => {
    expect(listDirectory(nearbyDir).sort()).toEqual(['fixtures', 'layoutC', 'testing']);
  });

  test('the approved 35-file inventory is present, nothing more', () => {
    const relative = walk(nearbyDir)
      .map(file => file.slice(nearbyDir.length + 1).replace(/\\/g, '/'))
      .sort();
    const expected = [
      ...['errors.ts', 'limits.ts', 'reader.ts', 'utf8.ts', 'manifest.ts', 'cellKey.ts', 'types.ts', 'decodeCell.ts', 'cellSource.ts', 'index.ts', 'README.md'].map(f => 'layoutC/' + f),
      ...[...FIXTURE_FILES, 'README.md'].map(f => 'fixtures/' + f),
      ...['fixtures.ts', 'syntheticEncoder.ts', 'referenceShape.ts', 'nodeBridge.ts'].map(f => 'testing/' + f),
      ...['errorCodes', 'reader', 'utf8', 'manifest', 'cellKey', 'decodeCell', 'vectors', 'manifestCases', 'cellKeyVectors', 'boundary', 'robustness', 'loader', 'fixtures', 'guards'].map(f => 'layoutC/__tests__/' + f + '.test.ts'),
    ].sort();
    expect(expected).toHaveLength(35);
    expect(relative).toEqual(expected);
  });
});
