/**
 * @format
 *
 * Step 4 (Disease & Symptoms), phase 1: the data model, the patch rules and the affected-area parser. All pure: no React, no
 * store, no device. The catalogue values for symptoms, leaf surface, spread pattern and lesion colour are not defined here
 * (a later phase); this phase only requires them to be well-formed codes.
 */
import {
  AFFECTED_AREA_INPUT_MAX_LENGTH,
  DETAILS_FIELDS,
  NOTES_MAX_LENGTH,
  OTHER_CODE,
  OTHER_DESCRIPTION_MAX_LENGTH,
  SEVERITY_CODES,
  SUSPECTED_ISSUE_CODES,
  SYMPTOMS_MAX_COUNT,
  affectedAreaValue,
  applyDetailsPatch,
  emptyDetails,
  isCodeShape,
  isSeverityCode,
  isSuspectedIssueCode,
  parseAffectedArea,
} from '../capture/stepDetails';
import type { AreaParse, DetailsDraft } from '../capture/stepDetails';

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value as object).forEach(deepFreeze);
  }
  return value;
}

// ---- the approved codes ----------------------------------------------------------------------------------------------------
describe('the approved codes', () => {
  test('the suspected issue catalogue is exactly the six approved entries, with stable UPPER_SNAKE_CASE codes, in order', () => {
    expect([...SUSPECTED_ISSUE_CODES]).toEqual(['BLISTER_BLIGHT', 'GRAY_BLIGHT', 'BLACK_BLIGHT', 'ALGAL_LEAF_SPOT', 'SPIDER_MITE_ATTACK', 'OTHER']);
    for (const c of SUSPECTED_ISSUE_CODES) {
      expect(isCodeShape(c)).toBe(true);
    }
    expect(new Set(SUSPECTED_ISSUE_CODES).size).toBe(6);
  });

  test('the severity options are LOW, MODERATE and HIGH', () => {
    expect([...SEVERITY_CODES]).toEqual(['LOW', 'MODERATE', 'HIGH']);
  });

  test('OTHER is the code that asks for a description, and it is one of the issue codes', () => {
    expect(OTHER_CODE).toBe('OTHER');
    expect(isSuspectedIssueCode(OTHER_CODE)).toBe(true);
  });

  test('the guards accept only the approved codes', () => {
    expect(isSuspectedIssueCode('GRAY_BLIGHT')).toBe(true);
    for (const bad of ['Gray Blight', 'gray_blight', 'GREY_BLIGHT', 'PEST_DAMAGE', '', null, undefined, 5]) {
      expect(isSuspectedIssueCode(bad)).toBe(false);
    }
    expect(isSeverityCode('MODERATE')).toBe(true);
    for (const bad of ['Moderate', 'moderate', 'MEDIUM', '', null, 3]) {
      expect(isSeverityCode(bad)).toBe(false);
    }
  });

  test.each([
    ['UPPER', true],
    ['BROWN_YELLOW_HALO', true],
    ['A1', true],
    ['SPIDER_MITE_ATTACK', true],
    ['', false],
    ['lower', false],
    ['Mixed_Case', false],
    ['_LEADING', false],
    ['TRAILING_', false],
    ['DOUBLE__UNDERSCORE', false],
    ['WITH SPACE', false],
    ['HYPHEN-ATED', false],
    ['1STARTS_WITH_DIGIT', false],
    ['A'.repeat(65), false],
    [null, false],
    [7, false],
  ])('isCodeShape(%p) is %p', (value, expected) => {
    expect(isCodeShape(value)).toBe(expected);
  });

  test('the limits are the approved ones: 120 for a custom description, 500 for notes, 0 to 100 for the area', () => {
    expect(OTHER_DESCRIPTION_MAX_LENGTH).toBe(120);
    expect(NOTES_MAX_LENGTH).toBe(500);
  });
});

// ---- the empty draft -------------------------------------------------------------------------------------------------------
describe('the empty draft', () => {
  test('nothing is chosen and there is no text; every field of the model is present', () => {
    const empty = emptyDetails();
    expect(empty).toEqual({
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
    });
    expect(Object.keys(empty).sort()).toEqual([...DETAILS_FIELDS].sort());
  });

  test('each call returns a new draft, so two sessions never share one', () => {
    const a = emptyDetails();
    const b = emptyDetails();
    expect(a).not.toBe(b);
    expect(a.symptoms).not.toBe(b.symptoms);
  });

  test('an empty affected area is empty, not 0', () => {
    expect(emptyDetails().affectedAreaInput).toBe('');
    expect(affectedAreaValue(emptyDetails())).toBeNull();
  });
});

// ---- the affected area parser ---------------------------------------------------------------------------------------------
describe('parseAffectedArea', () => {
  const valid = (value: number): AreaParse => ({ kind: 'valid', value });
  const invalid = (reason: string): AreaParse => ({ kind: 'invalid', reason } as AreaParse);

  test.each([
    ['0', 0],
    ['1', 1],
    ['7', 7],
    ['20', 20],
    ['99', 99],
    ['100', 100],
  ])('%p is the whole number %p', (input, value) => {
    expect(parseAffectedArea(input)).toEqual(valid(value));
  });

  test.each([
    ['007', 7],
    ['00', 0],
    ['000', 0],
    ['0100', 100],
    ['0000000000050', 50],
    ['010', 10],
  ])('leading zeros are accepted and normalised: %p becomes %p', (input, value) => {
    expect(parseAffectedArea(input)).toEqual(valid(value));
  });

  test.each([' 42', '42 ', '  42  ', '\t42\n'])('surrounding whitespace is ignored: %p', input => {
    expect(parseAffectedArea(input)).toEqual(valid(42));
  });

  test.each(['', ' ', '   ', '\n', '\t '])('empty or blank text (%p) is EMPTY, never 0', input => {
    expect(parseAffectedArea(input)).toEqual({ kind: 'empty' });
  });

  test.each(['12.5', '0.5', '.5', '5.', '12,5', '99.9', '100.0', '1.', '0.0'])('a fraction (%p) is rejected as a decimal', input => {
    expect(parseAffectedArea(input)).toEqual(invalid('decimal'));
  });

  test.each(['-1', '-0', '-50', '-100', '−5', ' -3', '--5'])('a negative (%p) is rejected', input => {
    expect(parseAffectedArea(input)).toEqual(invalid('negative'));
  });

  test.each(['101', '150', '999', '1000', '000101', '99999999999999999999'])('a number above 100 (%p) is rejected as too large', input => {
    expect(parseAffectedArea(input)).toEqual(invalid('tooLarge'));
  });

  test.each(['1e2', '1E2', '1e+2', '1e-2', '5e0', '1.5e2', '.5e1', '1.e2', '0e0', '100e0'])('scientific notation (%p) is rejected', input => {
    expect(parseAffectedArea(input)).toEqual(invalid('scientific'));
  });

  test.each(['abc', 'ten', '12a', 'a12', '1 2', '1_000', '0x10', '+5', '+', 'e5', '5e', '12%', '%', '1/2', '෧෨', '௧௨', '١٢', 'NaN', 'Infinity', '½'])(
    'anything that is not plain digits (%p) is rejected as not a number',
    input => {
      expect(parseAffectedArea(input)).toEqual(invalid('notANumber'));
    },
  );

  test.each([null, undefined, 5, 12.5, true, {}, []])('a non-string (%p) is not a number', input => {
    expect(parseAffectedArea(input)).toEqual(invalid('notANumber'));
  });

  test('every whole number from 0 to 100 round-trips, with and without leading zeros', () => {
    for (let n = 0; n <= 100; n += 1) {
      expect(parseAffectedArea(String(n))).toEqual(valid(n));
      expect(parseAffectedArea(`00${n}`)).toEqual(valid(n));
    }
  });

  test('every whole number from 101 to 1100 is rejected', () => {
    for (let n = 101; n <= 1100; n += 1) {
      expect(parseAffectedArea(String(n))).toEqual(invalid('tooLarge'));
    }
  });

  test('never throws, whatever it is given', () => {
    const odd: unknown[] = [Symbol('s'), () => 1, new Date(0), Object.create(null), '\u0000', '\ud800', 'x'.repeat(10000)];
    for (const input of odd) {
      expect(() => parseAffectedArea(input)).not.toThrow();
    }
  });

  test('affectedAreaValue gives the number only for a valid value, and null for empty or invalid text', () => {
    const area = (affectedAreaInput: string) => affectedAreaValue({ affectedAreaInput });
    expect(area('007')).toBe(7);
    expect(area('0')).toBe(0);
    expect(area('100')).toBe(100);
    expect(area('')).toBeNull();
    expect(area('  ')).toBeNull();
    expect(area('101')).toBeNull();
    expect(area('1.5')).toBeNull();
    expect(area('abc')).toBeNull();
  });

  test('an empty area is never turned into 0 by any helper', () => {
    expect(parseAffectedArea('')).not.toEqual(valid(0));
    expect(affectedAreaValue({ affectedAreaInput: '' })).not.toBe(0);
  });
});

// ---- applying a patch -----------------------------------------------------------------------------------------------------
describe('applyDetailsPatch', () => {
  const apply = (patch: unknown, from: DetailsDraft = emptyDetails()) => applyDetailsPatch(from, patch);

  test('sets any subset of the fields and leaves the others as they were', () => {
    const next = apply({ suspectedIssue: 'GRAY_BLIGHT', severity: 'HIGH' }, { ...emptyDetails(), notes: 'kept' });
    expect(next).toEqual({ ...emptyDetails(), suspectedIssue: 'GRAY_BLIGHT', severity: 'HIGH', notes: 'kept' });
  });

  test('accepts every approved issue and severity code', () => {
    for (const c of SUSPECTED_ISSUE_CODES) expect(apply({ suspectedIssue: c })?.suspectedIssue).toBe(c);
    for (const c of SEVERITY_CODES) expect(apply({ severity: c })?.severity).toBe(c);
  });

  test('a choice can be cleared back to null', () => {
    const chosen = apply({ suspectedIssue: 'BLACK_BLIGHT', severity: 'LOW', leafSurface: 'UPPER', spreadPattern: 'ISOLATED', lesionColour: 'BROWN' }) as DetailsDraft;
    const cleared = apply({ suspectedIssue: null, severity: null, leafSurface: null, spreadPattern: null, lesionColour: null }, chosen);
    expect(cleared).toEqual(emptyDetails());
  });

  test('stores well-formed codes for leaf surface, spread pattern and lesion colour (their catalogues come later)', () => {
    const next = apply({ leafSurface: 'UNDERSIDE', spreadPattern: 'CLUSTERED', lesionColour: 'BROWN_YELLOW_HALO' });
    expect(next).toMatchObject({ leafSurface: 'UNDERSIDE', spreadPattern: 'CLUSTERED', lesionColour: 'BROWN_YELLOW_HALO' });
  });

  test('does NOT store a translated label or any text that is not a code', () => {
    for (const bad of [{ suspectedIssue: 'Gray Blight' }, { severity: 'Moderate' }, { leafSurface: 'Upper' }, { spreadPattern: 'clustered' }, { lesionColour: 'Dark brown' }, { symptoms: ['Yellowing'] }]) {
      expect(apply(bad)).toBeNull();
    }
  });

  test('rejects an issue or severity that is not one of the approved codes', () => {
    expect(apply({ suspectedIssue: 'PEST_DAMAGE' })).toBeNull();
    expect(apply({ suspectedIssue: 'UNKNOWN' })).toBeNull();
    expect(apply({ severity: 'CRITICAL' })).toBeNull();
    expect(apply({ severity: 2 })).toBeNull();
  });

  test('symptoms: several codes, in the order chosen, with no repeats, and an empty list clears them', () => {
    const next = apply({ symptoms: ['YELLOWING', 'WILTING', 'SPOTS'] }) as DetailsDraft;
    expect(next.symptoms).toEqual(['YELLOWING', 'WILTING', 'SPOTS']);
    expect(apply({ symptoms: [] }, next)?.symptoms).toEqual([]);
    expect(apply({ symptoms: ['A', 'A'] })).toBeNull();
    expect(apply({ symptoms: ['OK', 'not a code'] })).toBeNull();
    expect(apply({ symptoms: 'YELLOWING' })).toBeNull();
    expect(apply({ symptoms: [1] })).toBeNull();
    expect(apply({ symptoms: Array.from({ length: SYMPTOMS_MAX_COUNT + 1 }, (_, i) => `S${i}`) })).toBeNull();
    expect(apply({ symptoms: Array.from({ length: SYMPTOMS_MAX_COUNT }, (_, i) => `S${i}`) })?.symptoms).toHaveLength(SYMPTOMS_MAX_COUNT);
  });

  test('the stored symptoms are a copy: changing the patch afterwards never changes the draft', () => {
    const list = ['A', 'B'];
    const next = apply({ symptoms: list }) as DetailsDraft;
    list.push('C');
    expect(next.symptoms).toEqual(['A', 'B']);
  });

  test('custom descriptions: at most 120 characters', () => {
    const max = 'x'.repeat(OTHER_DESCRIPTION_MAX_LENGTH);
    expect(apply({ suspectedIssueOther: max })?.suspectedIssueOther).toBe(max);
    expect(apply({ lesionColourOther: max })?.lesionColourOther).toBe(max);
    expect(apply({ suspectedIssueOther: `${max}x` })).toBeNull();
    expect(apply({ lesionColourOther: `${max}x` })).toBeNull();
  });

  test('notes: at most 500 characters, multiline text is kept exactly', () => {
    const max = 'n'.repeat(NOTES_MAX_LENGTH);
    expect(apply({ notes: max })?.notes).toBe(max);
    expect(apply({ notes: `${max}n` })).toBeNull();
    expect(apply({ notes: 'line one\nline two\n\nline four' })?.notes).toBe('line one\nline two\n\nline four');
  });

  test('text is stored exactly as typed: it is not trimmed, and non-Latin text is kept', () => {
    const next = apply({ notes: '  spaces  ', suspectedIssueOther: 'ශ්‍රී ලංකා  ', lesionColourOther: 'செம்பழுப்பு ' });
    expect(next).toMatchObject({ notes: '  spaces  ', suspectedIssueOther: 'ශ්‍රී ලංකා  ', lesionColourOther: 'செம்பழுப்பு ' });
  });

  test('the affected area text is stored as typed (even when it is not valid yet), up to its length limit', () => {
    for (const typed of ['', '0', '007', '12.5', '-1', 'abc', '1e2', '101', ' 5 ']) {
      expect(apply({ affectedAreaInput: typed })?.affectedAreaInput).toBe(typed);
    }
    expect(apply({ affectedAreaInput: '0'.repeat(AFFECTED_AREA_INPUT_MAX_LENGTH) })).not.toBeNull();
    expect(apply({ affectedAreaInput: '0'.repeat(AFFECTED_AREA_INPUT_MAX_LENGTH + 1) })).toBeNull();
    expect(apply({ affectedAreaInput: 7 })).toBeNull();
  });

  test('a custom description is kept even while another issue or colour is chosen (hiding a field never erases it)', () => {
    const withOther = apply({ suspectedIssue: 'OTHER', suspectedIssueOther: 'unknown blotch' }) as DetailsDraft;
    const switched = apply({ suspectedIssue: 'BLACK_BLIGHT' }, withOther) as DetailsDraft;
    expect(switched.suspectedIssueOther).toBe('unknown blotch');
  });

  test('is ALL OR NOTHING: one bad value rejects the whole patch', () => {
    expect(apply({ suspectedIssue: 'GRAY_BLIGHT', severity: 'CRITICAL' })).toBeNull();
    expect(apply({ notes: 'fine', suspectedIssueOther: 'x'.repeat(121) })).toBeNull();
  });

  test('rejects fields that do not exist (no extra data can be smuggled in) and non-object patches', () => {
    expect(apply({ suspectedIssue: 'GRAY_BLIGHT', extra: 1 })).toBeNull();
    expect(apply({ treatment: 'spray' })).toBeNull();
    expect(apply({ __proto__: { suspectedIssue: 'GRAY_BLIGHT' }, bogus: true })).toBeNull();
    for (const bad of [null, undefined, 5, 'notes', true, [], [{ notes: 'x' }]]) {
      expect(apply(bad)).toBeNull();
    }
  });

  test('an empty patch, or one that changes nothing, returns the SAME draft object', () => {
    const current = apply({ suspectedIssue: 'GRAY_BLIGHT', symptoms: ['A', 'B'], notes: 'n' }) as DetailsDraft;
    expect(apply({}, current)).toBe(current);
    expect(apply({ suspectedIssue: 'GRAY_BLIGHT' }, current)).toBe(current);
    expect(apply({ symptoms: ['A', 'B'] }, current)).toBe(current);
    expect(apply({ notes: 'n', severity: null }, current)).toBe(current);
  });

  test('a change returns a NEW draft and never modifies the old one (works on frozen input)', () => {
    const current = deepFreeze(emptyDetails());
    const next = apply({ severity: 'LOW', symptoms: ['A'] }, current) as DetailsDraft;
    expect(next).not.toBe(current);
    expect(current).toEqual(emptyDetails());
    expect(next.severity).toBe('LOW');
  });

  test('never throws on hostile input', () => {
    const hostile: unknown[] = [Object.create(null), { toString: () => 'x' }, new Proxy({}, { ownKeys: () => ['notes'], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }), get: () => 'x' }), Symbol('s')];
    for (const patch of hostile) {
      expect(() => apply(patch)).not.toThrow();
    }
  });
});

// ---- purity -----------------------------------------------------------------------------------------------------------------
describe('purity of the model', () => {
  const text = code(fs.readFileSync(path.join(__dirname, '..', 'capture', 'stepDetails.ts'), 'utf8'));

  test('imports nothing: no React, native module, store, navigation, port or service', () => {
    expect(text).not.toMatch(/^import\s/m);
    expect(text).not.toMatch(/\brequire\(|from\s+'/);
  });

  test('reads no clock and no randomness, makes no call out, and is not asynchronous', () => {
    expect(text).not.toMatch(/Date\.now|new Date|Math\.random|crypto|setTimeout|setInterval|fetch\(|Promise|async|await/);
  });

  test('defines no catalogue values for symptoms, leaf surface, spread pattern or lesion colour (they come with the catalogue, later)', () => {
    for (const value of ['UPPER', 'UNDERSIDE', 'MARGIN', 'STEM', 'ISOLATED', 'CLUSTERED', 'UNIFORM', 'BROWN_YELLOW_HALO', 'DARK_BROWN', 'REDDISH_BROWN', 'YELLOW']) {
      expect(text).not.toMatch(new RegExp(`'${value}'`));
    }
  });

  test('does not decide what is required: no validation, required-ness or error text lives here', () => {
    expect(text).not.toMatch(/required|isRequired|errorMessage|validateDetails/i);
  });
});
