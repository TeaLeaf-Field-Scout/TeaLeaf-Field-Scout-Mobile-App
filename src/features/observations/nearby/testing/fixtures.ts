import { cellKeyOf, contextOf, createCellLoader, createMemoryCellSource, decodeCell, parseCellKey, validateManifest } from '../layoutC';
import type { CellCoord, DecodedCell, LayoutCError, LayoutCErrorCode, LayoutCManifest } from '../layoutC';
import { hexToBytes, readBytes } from './nodeBridge';
import {
  appendByte,
  buildBoundaryRingAtCap,
  buildBoundaryRingsAtCap,
  buildLongNamePoints,
  buildSequentialPoints,
  buildStringOverCap,
  encodeCell,
  SYNTHETIC_KEY,
} from './syntheticEncoder';
import type { LongNamePointsRecipe, SequentialPointsRecipe, SyntheticRecord } from './syntheticEncoder';
import { canonicalJson, toReferenceShape } from './referenceShape';
import type { ReferenceRecord } from './referenceShape';

/**
 * TEST-ONLY loaders of the synthetic fixtures (`../fixtures/*.json`) and the harness that runs a fixture through the
 * decoder or the loader. Production code never imports this file.
 */
declare function require(id: string): unknown;

export interface ExpectedResult {
  outcome: string;
  errorCode: string | null;
}

export interface CellVector {
  id: string;
  kind: 'valid' | 'invalid';
  cellKey: string;
  hex?: string | null;
  binFile?: string;
  byteLength?: number;
  sha256?: string;
  fileExists?: boolean;
  expected: ExpectedResult;
  syntheticInput?: SyntheticRecord[];
  expectedDecoded?: ReferenceRecord[];
  expectedDecodedSha256?: string;
  recipe?: SequentialPointsRecipe | LongNamePointsRecipe;
  suppliedManifest?: { v: number; cells: Record<string, number> };
  history: { revision: number | string }[];
}

export interface ManifestCase {
  id: string;
  purpose: string;
  manifest: unknown;
  expected: ExpectedResult;
  category: string;
  cellVector?: string;
  loader?: { cellKey: string; fileMissing: boolean };
}

export interface CellKeyVector {
  id: string;
  axis: 'lon' | 'lat';
  inputDecimal: string;
  inputDouble: number;
  productDouble: number;
  quantizedQuanta: number;
  expectedKey: number;
  exactHalfwayInDouble: boolean;
  floatSensitive: boolean;
  differsUnder: Record<string, number>;
}

export interface BoundaryCase {
  id: string;
  kind: string;
  byteLength?: number;
  sha256?: string;
  expected: ExpectedResult;
  expectedDecoded?: Record<string, number>;
  recipe?: unknown;
}

export const FIXTURE_FILES = ['vectors.json', 'manifest-cases.json', 'cell-key-vectors.json', 'generated-boundary-cases.json', 'synthetic-manifest.json'];

export const cellVectorsDoc = require('../fixtures/vectors.json') as { errorCodes: string[]; provisionalLimits: Record<string, number | string>; vectors: CellVector[] };
export const manifestCasesDoc = require('../fixtures/manifest-cases.json') as { cases: ManifestCase[] };
export const cellKeyDoc = require('../fixtures/cell-key-vectors.json') as { vectors: CellKeyVector[] };
export const boundaryDoc = require('../fixtures/generated-boundary-cases.json') as { cases: BoundaryCase[]; provisionalLimits: Record<string, number | string> };
export const syntheticManifestInput = require('../fixtures/synthetic-manifest.json') as Record<string, unknown>;

export const cellVectors: readonly CellVector[] = cellVectorsDoc.vectors;
export const manifestCases: readonly ManifestCase[] = manifestCasesDoc.cases;

export function vectorById(id: string): CellVector {
  const found = cellVectors.find(v => v.id === id);
  if (found === undefined) {
    throw new Error('unknown vector ' + id);
  }
  return found;
}

/** The validated synthetic manifest (it must be valid; a test asserts this separately). */
export function syntheticManifest(): LayoutCManifest {
  const result = validateManifest(syntheticManifestInput);
  if (!result.ok) {
    throw new Error('the synthetic manifest is not valid: ' + result.code);
  }
  return result.manifest;
}

export const decodeContext = (): ReturnType<typeof contextOf> => contextOf(syntheticManifest());

export function parseKey(key: string): CellCoord {
  const coord = parseCellKey(key);
  if (coord === null) {
    throw new Error('bad cell key ' + key);
  }
  return coord;
}

/** The bytes of a vector. The five vectors that are not stored (over 4 KiB) are rebuilt from their recipes; their length and SHA-256 are checked by a test. */
export function vectorBytes(vector: CellVector): Uint8Array {
  if (typeof vector.hex === 'string') {
    return hexToBytes(vector.hex);
  }
  switch (vector.id) {
    case 'V17-name-at-string-cap':
      return encodeCell(vector.cellKey, vector.syntheticInput as SyntheticRecord[]);
    case 'V18-records-at-count-cap':
      return buildSequentialPoints(vector.recipe as SequentialPointsRecipe);
    case 'V19-cell-at-size-cap':
      return buildLongNamePoints(vector.recipe as LongNamePointsRecipe);
    case 'I26-string-over-cap':
      return buildStringOverCap();
    case 'I32-cell-over-size-cap':
      return appendByte(buildLongNamePoints(vectorById('V19-cell-at-size-cap').recipe as LongNamePointsRecipe), 0);
    default:
      throw new Error('no bytes for vector ' + vector.id);
  }
}

export function boundaryBytes(id: string): Uint8Array {
  if (id === 'G01-ring-at-vertex-cap') {
    return buildBoundaryRingAtCap();
  }
  if (id === 'G02-polygon-at-ring-cap') {
    return buildBoundaryRingsAtCap();
  }
  throw new Error('unknown boundary case ' + id);
}

export type VectorOutcome =
  | { kind: 'decoded'; cell: DecodedCell }
  | { kind: 'error'; code: LayoutCErrorCode; error: LayoutCError | null }
  | { kind: 'empty' }
  | { kind: 'no-file' };

/**
 * Runs a cell vector. Most vectors are decoded WITHOUT an expected count (cell-level conformance). Those that carry a
 * `suppliedManifest` (I33, I34) go through the manifest validation and the loader, with the manifest listed in the vector.
 */
export async function runCellVector(vector: CellVector): Promise<VectorOutcome> {
  if (vector.expected.outcome === 'no-file') {
    return { kind: 'no-file' };
  }
  const bytes = vectorBytes(vector);
  const coord = parseKey(vector.cellKey);
  if (vector.suppliedManifest !== undefined) {
    const manifestInput = { ...syntheticManifestInput, ...vector.suppliedManifest };
    const created = createCellLoader(manifestInput, createMemoryCellSource({ [cellKeyOf(coord)]: bytes }));
    if (!created.ok) {
      return { kind: 'error', code: created.code, error: null };
    }
    const loaded = await created.loader.load(coord);
    if (loaded.kind === 'error') {
      return { kind: 'error', code: loaded.error.code, error: loaded.error };
    }
    if (loaded.kind === 'records') {
      return { kind: 'decoded', cell: loaded.cell };
    }
    return { kind: 'empty' };
  }
  const decoded = decodeCell(bytes, coord, decodeContext());
  if (!decoded.ok) {
    return { kind: 'error', code: decoded.error.code, error: decoded.error };
  }
  return { kind: 'decoded', cell: decoded.value };
}

export type ManifestCaseOutcome = { kind: 'accept' } | { kind: 'reject'; code: string } | { kind: 'unavailable' } | { kind: 'empty' } | { kind: 'records' };

/** Runs a manifest case: plain manifest cases through validateManifest, cases with a cell or a loader through createCellLoader. */
export async function runManifestCase(item: ManifestCase): Promise<ManifestCaseOutcome> {
  if (item.cellVector === undefined && item.loader === undefined) {
    const result = validateManifest(item.manifest);
    return result.ok ? { kind: 'accept' } : { kind: 'reject', code: result.code };
  }
  const key = item.loader !== undefined ? item.loader.cellKey : vectorById(item.cellVector as string).cellKey;
  const missing = item.loader !== undefined && item.loader.fileMissing;
  const cells = missing ? {} : { [key]: vectorBytes(vectorById(item.cellVector as string)) };
  const created = createCellLoader(item.manifest, createMemoryCellSource(cells));
  if (!created.ok) {
    return { kind: 'reject', code: created.code };
  }
  const loaded = await created.loader.load(parseKey(key));
  if (loaded.kind === 'error') {
    return { kind: 'reject', code: loaded.error.code };
  }
  return { kind: loaded.kind };
}

/** Rebuilds the synthetic cell and reads fixtures files; re-exports the helpers the tests share. */
export { canonicalJson, readBytes, SYNTHETIC_KEY, toReferenceShape };
