import { OTHER_CODE, SEVERITY_CODES, SUSPECTED_ISSUE_CODES } from './stepDetails';
import type { SeverityCode, SuspectedIssueCode } from './stepDetails';

/**
 * The catalogues of capture Step 4, Disease & Symptoms (phase 2: configuration only). PURE data and small helpers: no React, no
 * store, no device, no clock, no translation call, no validation of a worker's entries. The capture session and its reducer do
 * not import this file.
 *
 * WHAT A CATALOGUE IS HERE. A versioned list of choices. Each entry has a STABLE UPPER_SNAKE_CASE `code` (the only thing that is
 * ever stored), the English reference `label`, and a `labelKey`, the translation key the screens will use (the translations are
 * added in a later phase). A translated label is never stored: a language change must never alter what was recorded.
 *
 * STATUS, STATED PLAINLY. NONE of these catalogues is scientifically validated, and none is a final approved catalogue.
 * - `approved-initial`: the suspected issue and severity lists. The owner approved them as the INITIAL development catalogue
 *   (the issue list covers diseases AND pest attacks, hence the field name "Suspected Issue"); the severity values are
 *   provisional, not a validated scale.
 * - `development-placeholder`: leaf surface, spread pattern and lesion colour. They come from the Figma design and exist only so
 *   the interface can be built and tried. They are not final.
 * - `pending`: symptoms. There is NO approved symptom catalogue, so it is empty and unavailable. No symptom option is invented.
 * Every catalogue is version `dev-1`.
 *
 * REPLACEABLE. The catalogues are read through `getCatalogues()`. A future approved set can be supplied with `setCatalogues`
 * (after `checkCatalogue` accepts it) without changing the data model: the entries are data. The suspected issue and severity
 * codes are fixed by the Step 4 data model (`stepDetails.ts`); a change to those two code lists is a model change, not just data.
 *
 * "OTHER". An entry whose code is `OTHER` asks the worker for a custom description (in the issue and in the lesion colour); the
 * helpers below say which entries do. (The 120 character limit and the requirement itself belong to the data model and the
 * validation, not to the catalogue.)
 */

export const CATALOGUE_VERSION = 'dev-1';

export type CatalogueStatus = 'approved-initial' | 'development-placeholder' | 'pending';

export type CatalogueId = 'suspectedIssue' | 'severity' | 'symptoms' | 'leafSurface' | 'spreadPattern' | 'lesionColour';

export interface CatalogueEntry<Code extends string = string> {
  /** Stable UPPER_SNAKE_CASE code. This is what is stored. */
  readonly code: Code;
  /** The English reference label. Never stored; the screens show the translation of `labelKey`. */
  readonly label: string;
  /** The translation key of this entry's display text. */
  readonly labelKey: string;
}

export interface Catalogue<Code extends string = string> {
  readonly id: CatalogueId;
  readonly version: string;
  readonly status: CatalogueStatus;
  readonly entries: readonly CatalogueEntry<Code>[];
}

export type StepDetailsCatalogues = {
  readonly suspectedIssue: Catalogue<SuspectedIssueCode>;
  readonly severity: Catalogue<SeverityCode>;
  readonly symptoms: Catalogue;
  readonly leafSurface: Catalogue;
  readonly spreadPattern: Catalogue;
  readonly lesionColour: Catalogue;
};

export type LeafSurfaceCode = 'UPPER' | 'UNDERSIDE' | 'MARGIN' | 'STEM';
export type SpreadPatternCode = 'ISOLATED' | 'CLUSTERED' | 'UNIFORM';
export type LesionColourCode = 'BROWN_YELLOW_HALO' | 'DARK_BROWN' | 'BROWN' | 'YELLOW' | 'BLACK' | 'REDDISH_BROWN' | 'OTHER';

const entry = <Code extends string>(id: CatalogueId, code: Code, label: string): CatalogueEntry<Code> =>
  Object.freeze({ code, label, labelKey: `details.${id}.${code}` });

const freezeCatalogue = <Code extends string>(
  id: CatalogueId,
  status: CatalogueStatus,
  entries: readonly CatalogueEntry<Code>[],
): Catalogue<Code> => Object.freeze({ id, version: CATALOGUE_VERSION, status, entries: Object.freeze([...entries]) });

const ISSUE_LABELS: Readonly<Record<SuspectedIssueCode, string>> = {
  BLISTER_BLIGHT: 'Blister Blight',
  GRAY_BLIGHT: 'Gray Blight',
  BLACK_BLIGHT: 'Black Blight',
  ALGAL_LEAF_SPOT: 'Algal Leaf Spot',
  SPIDER_MITE_ATTACK: 'Spider Mite Attack',
  OTHER: 'Other',
};

const SEVERITY_LABELS: Readonly<Record<SeverityCode, string>> = {
  LOW: 'Low',
  MODERATE: 'Moderate',
  HIGH: 'High',
};

/** The initial suspected issue catalogue (diseases and pest attacks), in the approved order. */
export const SUSPECTED_ISSUE_CATALOGUE: Catalogue<SuspectedIssueCode> = freezeCatalogue(
  'suspectedIssue',
  'approved-initial',
  SUSPECTED_ISSUE_CODES.map(code => entry('suspectedIssue', code, ISSUE_LABELS[code])),
);

/** The provisional severity options, in the approved order. Not a validated scale. */
export const SEVERITY_CATALOGUE: Catalogue<SeverityCode> = freezeCatalogue(
  'severity',
  'approved-initial',
  SEVERITY_CODES.map(code => entry('severity', code, SEVERITY_LABELS[code])),
);

/** Symptoms: NO approved catalogue exists, so it is pending and EMPTY. No symptom option is invented. */
export const SYMPTOMS_CATALOGUE: Catalogue = freezeCatalogue('symptoms', 'pending', []);

/** Development placeholder (from the Figma design). Not final. */
export const LEAF_SURFACE_CATALOGUE: Catalogue<LeafSurfaceCode> = freezeCatalogue('leafSurface', 'development-placeholder', [
  entry('leafSurface', 'UPPER', 'Upper'),
  entry('leafSurface', 'UNDERSIDE', 'Underside'),
  entry('leafSurface', 'MARGIN', 'Margin'),
  entry('leafSurface', 'STEM', 'Stem'),
]);

/** Development placeholder (from the Figma design). Not final. */
export const SPREAD_PATTERN_CATALOGUE: Catalogue<SpreadPatternCode> = freezeCatalogue('spreadPattern', 'development-placeholder', [
  entry('spreadPattern', 'ISOLATED', 'Isolated'),
  entry('spreadPattern', 'CLUSTERED', 'Clustered'),
  entry('spreadPattern', 'UNIFORM', 'Uniform'),
]);

/** Development placeholder (from the Figma design). Not final. Includes the OTHER entry that asks for a description. */
export const LESION_COLOUR_CATALOGUE: Catalogue<LesionColourCode> = freezeCatalogue('lesionColour', 'development-placeholder', [
  entry('lesionColour', 'BROWN_YELLOW_HALO', 'Brown with yellow halo'),
  entry('lesionColour', 'DARK_BROWN', 'Dark brown'),
  entry('lesionColour', 'BROWN', 'Brown'),
  entry('lesionColour', 'YELLOW', 'Yellow'),
  entry('lesionColour', 'BLACK', 'Black'),
  entry('lesionColour', 'REDDISH_BROWN', 'Reddish brown'),
  entry('lesionColour', 'OTHER', 'Other'),
]);

/** The built-in development set, version `dev-1`. */
export const DEFAULT_CATALOGUES: StepDetailsCatalogues = Object.freeze({
  suspectedIssue: SUSPECTED_ISSUE_CATALOGUE,
  severity: SEVERITY_CATALOGUE,
  symptoms: SYMPTOMS_CATALOGUE,
  leafSurface: LEAF_SURFACE_CATALOGUE,
  spreadPattern: SPREAD_PATTERN_CATALOGUE,
  lesionColour: LESION_COLOUR_CATALOGUE,
});

// ---- helpers ---------------------------------------------------------------------------------------------------------------
/** The codes of a catalogue, in order. */
export const catalogueCodes = (catalogue: Catalogue): readonly string[] => catalogue.entries.map(item => item.code);

/** The entry for `code`, or `undefined` when the catalogue has none. */
export const catalogueEntry = <Code extends string>(catalogue: Catalogue<Code>, code: unknown): CatalogueEntry<Code> | undefined =>
  catalogue.entries.find(item => item.code === code);

export const isCodeInCatalogue = (catalogue: Catalogue, code: unknown): boolean => catalogueEntry(catalogue, code) !== undefined;

/** Whether the catalogue can be offered to a worker: it has entries and is not pending. A pending or empty one is "not available yet". */
export const isCatalogueAvailable = (catalogue: Catalogue): boolean => catalogue.status !== 'pending' && catalogue.entries.length > 0;

/** Whether choosing `code` in this catalogue asks for a custom description (the entry `OTHER`). */
export const requiresDescription = (catalogue: Catalogue, code: unknown): boolean => code === OTHER_CODE && isCodeInCatalogue(catalogue, OTHER_CODE);

// ---- checking and replacing the set --------------------------------------------------------------------------------------------
const CODE_SHAPE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
const LABEL_KEY_SHAPE = /^[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_]+)+$/;

/**
 * Why a catalogue cannot be used, or `null` when it can: an unknown id, no version, an unknown status, an entry with a code that
 * is not UPPER_SNAKE_CASE, a repeated code, an empty label or a missing translation key. A pending catalogue must be empty (it
 * has no options to offer).
 */
export function checkCatalogue(candidate: unknown, expectedId: CatalogueId): string | null {
  if (candidate === null || typeof candidate !== 'object') {
    return 'not an object';
  }
  const c = candidate as Partial<Catalogue>;
  if (c.id !== expectedId) {
    return 'wrong id';
  }
  if (typeof c.version !== 'string' || c.version.length === 0) {
    return 'no version';
  }
  if (c.status !== 'approved-initial' && c.status !== 'development-placeholder' && c.status !== 'pending') {
    return 'unknown status';
  }
  if (!Array.isArray(c.entries)) {
    return 'no entries';
  }
  if (c.status === 'pending' && c.entries.length > 0) {
    return 'a pending catalogue must be empty';
  }
  const seen = new Set<string>();
  for (const item of c.entries as readonly Partial<CatalogueEntry>[]) {
    if (!item || typeof item.code !== 'string' || !CODE_SHAPE.test(item.code) || item.code.length > 64) {
      return 'bad code';
    }
    if (seen.has(item.code)) {
      return 'repeated code';
    }
    seen.add(item.code);
    if (typeof item.label !== 'string' || item.label.trim().length === 0) {
      return 'empty label';
    }
    if (typeof item.labelKey !== 'string' || !LABEL_KEY_SHAPE.test(item.labelKey)) {
      return 'bad label key';
    }
  }
  return null;
}

let active: StepDetailsCatalogues = DEFAULT_CATALOGUES;

/** The catalogues in use: the built-in `dev-1` set unless another set was supplied with `setCatalogues`. */
export function getCatalogues(): StepDetailsCatalogues {
  return active;
}

const CATALOGUE_IDS = Object.keys(DEFAULT_CATALOGUES) as readonly CatalogueId[];

/**
 * A private copy of whatever was supplied, taken BEFORE it is checked, so that exactly what was checked is what is kept and a
 * later change to the caller's object cannot reach the active set. Anything that is not an object is passed on unchanged for
 * `checkCatalogue` to reject.
 */
function snapshotCatalogue(candidate: unknown): unknown {
  if (candidate === null || typeof candidate !== 'object') {
    return candidate;
  }
  const c = candidate as Partial<Catalogue>;
  return {
    id: c.id,
    version: c.version,
    status: c.status,
    entries: Array.isArray(c.entries)
      ? (c.entries as readonly unknown[]).map(item =>
          item !== null && typeof item === 'object'
            ? { code: (item as CatalogueEntry).code, label: (item as CatalogueEntry).label, labelKey: (item as CatalogueEntry).labelKey }
            : item,
        )
      : c.entries,
  };
}

/** Freezes a catalogue that `checkCatalogue` already accepted (the catalogue, its entries array and every entry). */
const freezeChecked = (c: Catalogue): Catalogue =>
  Object.freeze({ id: c.id, version: c.version, status: c.status, entries: Object.freeze(c.entries.map(item => Object.freeze({ ...item }))) });

/**
 * Replaces some or all catalogues (a future approved set), or restores the built-in set when given `null`. All or nothing:
 * - only the six catalogue ids are accepted; any other key is rejected;
 * - every supplied catalogue is copied, then checked (`checkCatalogue`); the copy is what is kept, frozen, so the caller's
 *   object is never retained;
 * - the suspected issue and severity lists must keep to the codes of the data model, and must stay AVAILABLE (not pending, not
 *   empty), because the worker has to be able to complete those required fields.
 * If anything is unusable nothing changes and the reason is returned. Returns `null` on success.
 */
export function setCatalogues(next: Partial<StepDetailsCatalogues> | null): string | null {
  if (next === null) {
    active = DEFAULT_CATALOGUES;
    return null;
  }
  if (typeof next !== 'object') {
    return 'not an object';
  }
  const supplied = next as Record<string, unknown>;
  for (const key of Object.keys(supplied)) {
    if (!(CATALOGUE_IDS as readonly string[]).includes(key)) {
      return `unknown catalogue: ${key}`;
    }
  }
  const merged: Record<string, unknown> = {};
  for (const id of CATALOGUE_IDS) {
    merged[id] = Object.prototype.hasOwnProperty.call(supplied, id) ? snapshotCatalogue(supplied[id]) : active[id];
    const problem = checkCatalogue(merged[id], id);
    if (problem !== null) {
      return `${id}: ${problem}`;
    }
  }
  const set = merged as unknown as StepDetailsCatalogues;
  const modelCodes: [CatalogueId, readonly string[]][] = [
    ['suspectedIssue', SUSPECTED_ISSUE_CODES],
    ['severity', SEVERITY_CODES],
  ];
  for (const [id, allowed] of modelCodes) {
    if (!catalogueCodes(set[id]).every(code => allowed.includes(code))) {
      return `${id}: a code outside the data model`;
    }
    if (!isCatalogueAvailable(set[id])) {
      return `${id}: a required catalogue must be available`;
    }
  }
  const accepted: Record<string, Catalogue> = {};
  for (const id of CATALOGUE_IDS) {
    accepted[id] = Object.prototype.hasOwnProperty.call(supplied, id) ? freezeChecked(set[id]) : (active[id] as Catalogue);
  }
  active = Object.freeze(accepted) as unknown as StepDetailsCatalogues;
  return null;
}
