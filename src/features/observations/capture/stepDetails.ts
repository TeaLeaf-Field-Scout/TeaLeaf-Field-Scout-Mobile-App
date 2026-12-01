/**
 * The data of capture Step 4, Disease & Symptoms (phase 1: data model, patch rules and the area parser). PURE: no React, no
 * store, no device, no clock, no navigation. The session keeps one `DetailsDraft`; the reducer changes it only through
 * `applyDetailsPatch`.
 *
 * WHAT IS STORED. Stable UPPER_SNAKE_CASE CODES and the worker's raw text, never a translated label: a language change must
 * never alter what was recorded. The display labels live in the translations (and, in a later phase, in the catalogue
 * configuration, which maps a code to a translation key).
 *
 * APPROVED CODES (owner decisions). The suspected issue is one of six codes (the catalogue holds both diseases and pest
 * attacks, so the field is "Suspected Issue"); severity is LOW, MODERATE or HIGH (provisional development values, not a
 * validated scale). The values for symptoms, leaf surface, spread pattern and lesion colour are catalogue entries that a
 * later phase supplies; here they are only required to be well-formed codes, and nothing in this file lists them.
 *
 * AFFECTED AREA. The worker's typed text is stored as typed (`affectedAreaInput`), so text that is not yet valid survives
 * Back and Next and can be shown with its error. `parseAffectedArea` turns it into a whole number from 0 to 100, or says
 * why it cannot. Empty text is "not provided": it is never converted to 0.
 *
 * LIMITS (owner decisions). A custom description (the "Other" text of the issue or of the lesion colour) holds at most 120
 * characters, and the additional notes at most 500.
 *
 * THIS FILE DOES NOT DECIDE WHAT IS REQUIRED. Required-ness and field errors belong to the validation module (a later phase).
 */

/** The suspected issue catalogue's codes. Stable: they are what is stored. */
export const SUSPECTED_ISSUE_CODES = [
  'BLISTER_BLIGHT',
  'GRAY_BLIGHT',
  'BLACK_BLIGHT',
  'ALGAL_LEAF_SPOT',
  'SPIDER_MITE_ATTACK',
  'OTHER',
] as const;
export type SuspectedIssueCode = (typeof SUSPECTED_ISSUE_CODES)[number];

export const SEVERITY_CODES = ['LOW', 'MODERATE', 'HIGH'] as const;
export type SeverityCode = (typeof SEVERITY_CODES)[number];

/** The code that asks for a custom description, in the issue and in the lesion colour. */
export const OTHER_CODE = 'OTHER' as const;

export const OTHER_DESCRIPTION_MAX_LENGTH = 120;
export const NOTES_MAX_LENGTH = 500;
export const AFFECTED_AREA_MIN = 0;
export const AFFECTED_AREA_MAX = 100;
/** The longest text the area field keeps (room for leading zeros such as "0000007"). */
export const AFFECTED_AREA_INPUT_MAX_LENGTH = 12;
/** A bound on the number of symptom codes one observation can hold. */
export const SYMPTOMS_MAX_COUNT = 50;

/** A code is UPPER_SNAKE_CASE: letters and digits in words joined by single underscores. */
const CODE_SHAPE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
const CODE_MAX_LENGTH = 64;

export function isCodeShape(value: unknown): value is string {
  return typeof value === 'string' && value.length <= CODE_MAX_LENGTH && CODE_SHAPE.test(value);
}

export function isSuspectedIssueCode(value: unknown): value is SuspectedIssueCode {
  return typeof value === 'string' && (SUSPECTED_ISSUE_CODES as readonly string[]).includes(value);
}

export function isSeverityCode(value: unknown): value is SeverityCode {
  return typeof value === 'string' && (SEVERITY_CODES as readonly string[]).includes(value);
}

/** What the worker has entered on Step 4. Codes and raw text only. */
export interface DetailsDraft {
  /** One of `SUSPECTED_ISSUE_CODES`, or `null` when nothing is chosen. */
  readonly suspectedIssue: SuspectedIssueCode | null;
  /** The custom description when the issue is OTHER (kept even while another issue is chosen). At most 120 characters. */
  readonly suspectedIssueOther: string;
  readonly severity: SeverityCode | null;
  /** Symptom codes, in the order chosen, without repeats. Several may be chosen. */
  readonly symptoms: readonly string[];
  readonly leafSurface: string | null;
  readonly spreadPattern: string | null;
  readonly lesionColour: string | null;
  /** The custom description when the lesion colour is OTHER. At most 120 characters. */
  readonly lesionColourOther: string;
  /** Exactly what the worker typed in the affected leaf area field. See `parseAffectedArea`. */
  readonly affectedAreaInput: string;
  /** Optional additional notes. At most 500 characters. */
  readonly notes: string;
}

/** A change to the draft: any subset of its fields. */
export type DetailsPatch = Partial<DetailsDraft>;

export const DETAILS_FIELDS = [
  'suspectedIssue',
  'suspectedIssueOther',
  'severity',
  'symptoms',
  'leafSurface',
  'spreadPattern',
  'lesionColour',
  'lesionColourOther',
  'affectedAreaInput',
  'notes',
] as const satisfies readonly (keyof DetailsDraft)[];
export type DetailsField = (typeof DETAILS_FIELDS)[number];

/** A new, empty draft: nothing chosen, no text. */
export function emptyDetails(): DetailsDraft {
  return {
    suspectedIssue: null,
    suspectedIssueOther: '',
    severity: null,
    symptoms: [],
    leafSurface: null,
    spreadPattern: null,
    lesionColour: null,
    lesionColourOther: '',
    affectedAreaInput: '',
    notes: '',
  };
}

// ---- the affected area -----------------------------------------------------------------------------------------------------
export type AreaRejection =
  /** Letters, symbols, spaces inside the number, signs other than a minus, or digits of another script. */
  | 'notANumber'
  /** A fraction: "12.5", ".5", "5.", "12,5". */
  | 'decimal'
  /** A minus sign: "-1", "-0". */
  | 'negative'
  /** Scientific notation: "1e2", "1E3", "1.5e2". */
  | 'scientific'
  /** A whole number above 100. */
  | 'tooLarge';

export type AreaParse = { kind: 'empty' } | { kind: 'valid'; value: number } | { kind: 'invalid'; reason: AreaRejection };

/**
 * Reads the affected leaf area text. Surrounding spaces are ignored. Empty text is `empty` (never 0). A valid value is a whole
 * number from 0 to 100; leading zeros are accepted and normalised ("007" is 7). A fraction, a negative, scientific notation,
 * a number above 100 and anything that is not plain ASCII digits are rejected, with the reason.
 */
export function parseAffectedArea(input: unknown): AreaParse {
  if (typeof input !== 'string') {
    return { kind: 'invalid', reason: 'notANumber' };
  }
  const text = input.trim();
  if (text === '') {
    return { kind: 'empty' };
  }
  if (/^[-\u2212]/.test(text)) {
    return { kind: 'invalid', reason: 'negative' };
  }
  if (/^\d*[.,]?\d+[eE][-+]?\d+$/.test(text) || /^\d+[.,]?[eE][-+]?\d+$/.test(text)) {
    return { kind: 'invalid', reason: 'scientific' };
  }
  if (/^\d*[.,]\d*$/.test(text) && /\d/.test(text)) {
    return { kind: 'invalid', reason: 'decimal' };
  }
  if (!/^\d+$/.test(text)) {
    return { kind: 'invalid', reason: 'notANumber' };
  }
  const digits = text.replace(/^0+(?=\d)/, '');
  if (digits.length > String(AFFECTED_AREA_MAX).length || Number(digits) > AFFECTED_AREA_MAX) {
    return { kind: 'invalid', reason: 'tooLarge' };
  }
  return { kind: 'valid', value: Number(digits) };
}

/** The affected area as a number, or `null` when it is empty or not valid. Never 0 for empty text. */
export function affectedAreaValue(details: Pick<DetailsDraft, 'affectedAreaInput'>): number | null {
  const parsed = parseAffectedArea(details.affectedAreaInput);
  return parsed.kind === 'valid' ? parsed.value : null;
}

// ---- changing the draft ----------------------------------------------------------------------------------------------------
const isNullableCode = (value: unknown): boolean => value === null || isCodeShape(value);

/** Whether `value` is an acceptable new value for `field`. */
function fieldAccepts(field: DetailsField, value: unknown): boolean {
  switch (field) {
    case 'suspectedIssue':
      return value === null || isSuspectedIssueCode(value);
    case 'severity':
      return value === null || isSeverityCode(value);
    case 'leafSurface':
    case 'spreadPattern':
    case 'lesionColour':
      return isNullableCode(value);
    case 'suspectedIssueOther':
    case 'lesionColourOther':
      return typeof value === 'string' && value.length <= OTHER_DESCRIPTION_MAX_LENGTH;
    case 'notes':
      return typeof value === 'string' && value.length <= NOTES_MAX_LENGTH;
    case 'affectedAreaInput':
      return typeof value === 'string' && value.length <= AFFECTED_AREA_INPUT_MAX_LENGTH;
    case 'symptoms':
      return (
        Array.isArray(value) &&
        value.length <= SYMPTOMS_MAX_COUNT &&
        value.every(code => isCodeShape(code)) &&
        new Set(value).size === value.length
      );
    default:
      return false;
  }
}

const sameValue = (field: DetailsField, a: unknown, b: unknown): boolean => {
  if (field === 'symptoms') {
    const left = a as readonly string[];
    const right = b as readonly string[];
    return left.length === right.length && left.every((code, i) => code === right[i]);
  }
  return a === b;
};

/**
 * Applies a patch to a draft. ALL-OR-NOTHING: if the patch is not an object, names a field that does not exist, or holds any
 * value the field does not accept, the result is `null` and nothing is applied. When every given value equals the current one
 * the SAME draft object is returned (so a caller can see that nothing changed). Otherwise a new draft is returned; the input
 * is never modified. Text is stored as given (it is not trimmed), so what the worker typed is what comes back.
 */
export function applyDetailsPatch(current: DetailsDraft, patch: unknown): DetailsDraft | null {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    return null;
  }
  const entries = Object.entries(patch as Record<string, unknown>);
  for (const [field, value] of entries) {
    if (!(DETAILS_FIELDS as readonly string[]).includes(field) || !fieldAccepts(field as DetailsField, value)) {
      return null;
    }
  }
  const changed = entries.filter(([field, value]) => !sameValue(field as DetailsField, current[field as DetailsField], value));
  if (changed.length === 0) {
    return current;
  }
  const next: Record<string, unknown> = { ...current };
  for (const [field, value] of changed) {
    next[field] = field === 'symptoms' ? [...(value as readonly string[])] : value;
  }
  return next as unknown as DetailsDraft;
}
