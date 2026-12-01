/**
 * Manifest validation for Layout C v2 (specification 1.3, `manifestValidation` and `manifest.jsonSchema`).
 *
 * Order (exact):
 *   1. the manifest is a JSON object, otherwise INVALID_MANIFEST
 *   2. "v" is present and an integer, otherwise INVALID_MANIFEST
 *   3. "v" is not 2 -> UNSUPPORTED_VERSION (before any other field, because another version may have another structure)
 *   4. the rest is validated against the schema -> INVALID_MANIFEST
 *
 * UNKNOWN FIELDS are rejected (INVALID_MANIFEST) at the top level and inside the fixed-structure objects "roles" and
 * "idMaskBits". "provenance" is a free-form informational object and is NOT validated beyond being an object or null.
 * A new manifest field needs a deliberate version decision (a new "v"); it is never tolerated silently.
 *
 * COUNT_MISMATCH is not decided here: the loader derives the expected count of a cell from the validated manifest
 * (`expectedCellCount`) and hands the decoder a plain number.
 *
 * The validator mirrors manifest.jsonSchema by hand (the application has no JSON-schema dependency).
 */

export type ManifestFailureCode = 'INVALID_MANIFEST' | 'UNSUPPORTED_VERSION';

export interface LayoutCManifest {
  readonly v: 2;
  readonly format: string;
  readonly q: number;
  readonly cell: number;
  readonly marginM: number;
  readonly simplifyToleranceM: number;
  readonly clipped: boolean;
  readonly source: string;
  readonly classes: readonly string[];
  readonly subs: readonly string[];
  readonly licence: string;
  /** Free-form informational object, or null. */
  readonly provenance: object | null;
  /** "<ix>_<iy>" -> record count (at least 1) for every non-empty cell. */
  readonly cells: Readonly<Record<string, number>>;
}

export type ManifestResult =
  | { readonly ok: true; readonly manifest: LayoutCManifest }
  | { readonly ok: false; readonly code: ManifestFailureCode };

/** The only part of a manifest the cell decoder needs: the class and sub-class names. Never the cells map. */
export interface CellDecodeContext {
  readonly classes: readonly string[];
  readonly subs: readonly string[];
}

const REQUIRED_FIELDS = [
  'v',
  'format',
  'q',
  'cell',
  'marginM',
  'simplifyToleranceM',
  'clipped',
  'source',
  'roles',
  'classes',
  'subs',
  'bboxOrder',
  'bboxUnit',
  'idTypes',
  'idMaskBits',
  'emptyCells',
  'provenance',
  'licence',
  'cells',
];

const ID_MASK_BITS: Readonly<Record<string, number>> = {
  wikidata: 1,
  wikipedia: 2,
  operator: 4,
  website: 8,
  heritage: 16,
  ref: 32,
  translation: 64,
};

const CELL_KEY_PATTERN = /^-?[0-9]+_-?[0-9]+$/;
const hasOwn = (target: object, key: string): boolean => Object.prototype.hasOwnProperty.call(target, key);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');

function sameStrings(value: unknown, expected: readonly string[]): boolean {
  return Array.isArray(value) && value.length === expected.length && expected.every((item, index) => value[index] === item);
}

/** True when `value` has exactly the given keys with exactly the given values. */
function exactObject(value: unknown, expected: Readonly<Record<string, string | number>>): boolean {
  if (!isRecord(value)) {
    return false;
  }
  const keys = Object.keys(value);
  const names = Object.keys(expected);
  if (keys.length !== names.length) {
    return false;
  }
  return names.every(name => hasOwn(value, name) && value[name] === expected[name]);
}

/** Validates a manifest of unknown shape and returns a validated COPY (the input is not retained). */
export function validateManifest(input: unknown): ManifestResult {
  if (!isRecord(input)) {
    return { ok: false, code: 'INVALID_MANIFEST' };
  }
  if (!hasOwn(input, 'v') || !Number.isInteger(input.v)) {
    return { ok: false, code: 'INVALID_MANIFEST' };
  }
  if (input.v !== 2) {
    return { ok: false, code: 'UNSUPPORTED_VERSION' };
  }
  const keys = Object.keys(input);
  if (keys.length !== REQUIRED_FIELDS.length || !REQUIRED_FIELDS.every(field => hasOwn(input, field))) {
    // a missing required field, or an unknown one (the number of keys matches only when both lists are the same set)
    return { ok: false, code: 'INVALID_MANIFEST' };
  }
  const classes = input.classes;
  const subs = input.subs;
  const cells = input.cells;
  const provenance = input.provenance;
  if (
    input.format !== 'tealeaf-osm-layout-c' ||
    input.q !== 100000 ||
    input.cell !== 0.1 ||
    input.marginM !== 250 ||
    input.simplifyToleranceM !== 2 ||
    input.clipped !== true ||
    typeof input.source !== 'string' ||
    !exactObject(input.roles, { place: 'locality-hint' }) ||
    !isStringArray(classes) ||
    classes.length < 9 ||
    classes.length > 16 ||
    !isStringArray(subs) ||
    !sameStrings(input.bboxOrder, ['minLon', 'minLat', 'maxLon', 'maxLat']) ||
    typeof input.bboxUnit !== 'string' ||
    !sameStrings(input.idTypes, ['n', 'w', 'r']) ||
    !exactObject(input.idMaskBits, ID_MASK_BITS) ||
    typeof input.emptyCells !== 'string' ||
    !(provenance === null || isRecord(provenance)) ||
    typeof input.licence !== 'string' ||
    !isRecord(cells)
  ) {
    return { ok: false, code: 'INVALID_MANIFEST' };
  }
  const copiedCells: Record<string, number> = Object.create(null);
  for (const key of Object.keys(cells)) {
    const count = cells[key];
    if (!CELL_KEY_PATTERN.test(key) || typeof count !== 'number' || !Number.isInteger(count) || count < 1) {
      return { ok: false, code: 'INVALID_MANIFEST' };
    }
    copiedCells[key] = count;
  }
  const manifest: LayoutCManifest = {
    v: 2,
    format: input.format,
    q: input.q,
    cell: input.cell,
    marginM: input.marginM,
    simplifyToleranceM: input.simplifyToleranceM,
    clipped: true,
    source: input.source,
    classes: classes.slice(),
    subs: subs.slice(),
    licence: input.licence,
    provenance: provenance,
    cells: copiedCells,
  };
  return { ok: true, manifest };
}

/** The class and sub-class names for the cell decoder. */
export function contextOf(manifest: LayoutCManifest): CellDecodeContext {
  return { classes: manifest.classes, subs: manifest.subs };
}

/** Whether the manifest lists the cell (a listed cell has at least one record). */
export function isCellListed(manifest: LayoutCManifest, key: string): boolean {
  return hasOwn(manifest.cells, key);
}

/** The expected record count of a cell: the listed count, or 0 for a key the manifest does not list. */
export function expectedCellCount(manifest: LayoutCManifest, key: string): number {
  return hasOwn(manifest.cells, key) ? manifest.cells[key] : 0;
}
