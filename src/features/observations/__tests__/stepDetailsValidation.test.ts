import { emptyDetails } from '../capture/stepDetails';
import type { DetailsDraft } from '../capture/stepDetails';
import { DEFAULT_CATALOGUES, setCatalogues } from '../capture/stepDetailsCatalogue';
import type { Catalogue } from '../capture/stepDetailsCatalogue';
import { validateDetails } from '../capture/stepDetailsValidation';

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const read = (name: string): string => fs.readFileSync(path.join(__dirname, '..', 'capture', name), 'utf8');
const code = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

afterEach(() => {
  setCatalogues(null);
});

const draft = (over: Partial<DetailsDraft> = {}): DetailsDraft => ({
  ...emptyDetails(),
  suspectedIssue: 'BLISTER_BLIGHT',
  severity: 'LOW',
  ...over,
});
const issues = (over: Partial<DetailsDraft>) => validateDetails(draft(over)).issues.map(i => `${i.field}:${i.reason}:${i.level}`);

describe('required fields', () => {
  test('a complete required set has no issues; everything else may be empty', () => {
    const result = validateDetails(draft());
    expect(result.issues).toEqual([]);
    expect(result.hasBlocking).toBe(false);
  });

  test('an empty form reports the issue and the severity, in form order, both blocking', () => {
    const result = validateDetails(emptyDetails());
    expect(result.issues.map(i => [i.field, i.reason, i.level])).toEqual([
      ['suspectedIssue', 'required', 'blocking'],
      ['severity', 'required', 'blocking'],
    ]);
    expect(result.hasBlocking).toBe(true);
    expect(result.blocking).toHaveLength(2);
    expect(result.notices).toHaveLength(0);
  });

  test.each(['BLISTER_BLIGHT', 'GRAY_BLIGHT', 'BLACK_BLIGHT', 'ALGAL_LEAF_SPOT', 'SPIDER_MITE_ATTACK'] as const)('issue %s is accepted without a description', c => {
    expect(issues({ suspectedIssue: c })).toEqual([]);
  });

  test.each(['LOW', 'MODERATE', 'HIGH'] as const)('severity %s is accepted', c => {
    expect(issues({ severity: c })).toEqual([]);
  });

  test('a stored code the catalogue does not offer is a BLOCKING notInCatalogue (never replaced)', () => {
    const d = draft({ suspectedIssue: 'LEAF_RUST' as never, severity: 'EXTREME' as never });
    const result = validateDetails(d);
    expect(result.issues).toEqual([
      { field: 'suspectedIssue', reason: 'notInCatalogue', level: 'blocking', value: 'LEAF_RUST' },
      { field: 'severity', reason: 'notInCatalogue', level: 'blocking', value: 'EXTREME' },
    ]);
    expect(d.suspectedIssue).toBe('LEAF_RUST');
  });

  test('a code is checked against the ACTIVE catalogue (a replaced list is honoured)', () => {
    const issue: Catalogue = {
      id: 'suspectedIssue',
      version: 'x',
      status: 'approved-initial',
      entries: [{ code: 'OTHER', label: 'Other', labelKey: 'details.suspectedIssue.OTHER' }],
    };
    expect(setCatalogues({ suspectedIssue: issue as never })).toBeNull();
    expect(validateDetails(draft({ suspectedIssue: 'GRAY_BLIGHT' })).issues[0]).toMatchObject({ field: 'suspectedIssue', reason: 'notInCatalogue' });
    expect(validateDetails(draft({ suspectedIssue: 'OTHER', suspectedIssueOther: 'x' })).issues).toEqual([]);
  });
});

describe('OTHER descriptions', () => {
  test.each([
    ['suspectedIssue', 'suspectedIssueOther'],
    ['lesionColour', 'lesionColourOther'],
  ] as const)('%s = OTHER requires %s', (field, other) => {
    expect(issues({ [field]: 'OTHER', [other]: '' })).toEqual([`${other}:descriptionRequired:blocking`]);
    expect(issues({ [field]: 'OTHER', [other]: '   \t\n ' })).toEqual([`${other}:descriptionRequired:blocking`]);
    expect(issues({ [field]: 'OTHER', [other]: 'x' })).toEqual([]);
    expect(issues({ [field]: 'OTHER', [other]: '  x  ' })).toEqual([]);
  });

  test.each([
    ['suspectedIssue', 'suspectedIssueOther', 'GRAY_BLIGHT'],
    ['lesionColour', 'lesionColourOther', 'BROWN'],
  ] as const)('a hidden description is ignored while %s is not OTHER (even a bad one), and is left in place', (field, other, notOther) => {
    for (const hidden of ['', '   ', 'left over', 'y'.repeat(500)]) {
      const d = draft({ [field]: notOther, [other]: hidden });
      expect(validateDetails(d).issues).toEqual([]);
      expect(d[other]).toBe(hidden);
    }
  });

  test('no lesion colour at all asks for no description', () => {
    expect(issues({ lesionColour: null, lesionColourOther: '' })).toEqual([]);
  });

  test('the description limit is 120 (a defensive check): 120 is fine, 121 is tooLong', () => {
    expect(issues({ suspectedIssue: 'OTHER', suspectedIssueOther: 'x'.repeat(120) })).toEqual([]);
    expect(issues({ suspectedIssue: 'OTHER', suspectedIssueOther: 'x'.repeat(121) })).toEqual(['suspectedIssueOther:tooLong:blocking']);
    expect(issues({ lesionColour: 'OTHER', lesionColourOther: 'x'.repeat(121) })).toEqual(['lesionColourOther:tooLong:blocking']);
  });

  test('both descriptions can be missing at once, in form order', () => {
    expect(issues({ suspectedIssue: 'OTHER', lesionColour: 'OTHER' })).toEqual([
      'suspectedIssueOther:descriptionRequired:blocking',
      'lesionColourOther:descriptionRequired:blocking',
    ]);
  });

  test('an issue that is not in the catalogue asks for no description', () => {
    expect(issues({ suspectedIssue: 'NOT_LISTED' as never, suspectedIssueOther: '' })).toEqual(['suspectedIssue:notInCatalogue:blocking']);
  });
});

describe('affected leaf area (the one parser)', () => {
  test.each(['', ' ', '0', '00', '7', '007', '42', '99', '100', '0100', ' 5 ', '\t12\n', '000100'])('%p is accepted', input => {
    expect(issues({ affectedAreaInput: input })).toEqual([]);
  });

  test.each([
    ['abc', 'areaNotANumber'],
    ['+5', 'areaNotANumber'],
    ['5%', 'areaNotANumber'],
    ['1 2', 'areaNotANumber'],
    ['٣', 'areaNotANumber'],
    ['١٢', 'areaNotANumber'],
    ['12.5', 'areaDecimal'],
    ['.5', 'areaDecimal'],
    ['5.', 'areaDecimal'],
    ['12,5', 'areaDecimal'],
    ['-1', 'areaNegative'],
    ['-0', 'areaNegative'],
    ['1e2', 'areaScientific'],
    ['1E3', 'areaScientific'],
    ['101', 'areaTooLarge'],
    ['1000', 'areaTooLarge'],
    ['0101', 'areaTooLarge'],
  ])('%p is rejected as %s (blocking, with the text as typed)', (input, reason) => {
    const result = validateDetails(draft({ affectedAreaInput: input }));
    expect(result.issues).toEqual([{ field: 'affectedAreaInput', reason, level: 'blocking', value: input }]);
  });

  test('an empty area is never reported and never treated as 0', () => {
    expect(validateDetails(draft({ affectedAreaInput: '' })).issues).toEqual([]);
  });
});

describe('optional fields', () => {
  test.each(['leafSurface', 'spreadPattern', 'lesionColour'] as const)('%s: empty is fine, a known code is fine, an unknown code is a NOTICE', field => {
    expect(issues({ [field]: null })).toEqual([]);
    const known = DEFAULT_CATALOGUES[field].entries[0].code;
    expect(issues({ [field]: known })).toEqual([]);
    const result = validateDetails(draft({ [field]: 'NOT_LISTED' }));
    expect(result.issues).toEqual([{ field, reason: 'notInCatalogue', level: 'notice', value: 'NOT_LISTED' }]);
    expect(result.hasBlocking).toBe(false);
    expect(result.notices).toHaveLength(1);
  });

  test('notes are optional, whitespace-only is fine, and only text over 500 is reported', () => {
    expect(issues({ notes: '' })).toEqual([]);
    expect(issues({ notes: '   \n  ' })).toEqual([]);
    expect(issues({ notes: 'n'.repeat(500) })).toEqual([]);
    expect(issues({ notes: 'n'.repeat(501) })).toEqual(['notes:tooLong:blocking']);
  });
});

describe('symptoms', () => {
  test('with the pending catalogue nothing about symptoms is ever reported', () => {
    expect(issues({ symptoms: [] })).toEqual([]);
    expect(issues({ symptoms: ['ANYTHING', 'AT_ALL'] })).toEqual([]);
  });

  test('once a catalogue is available, a stored code it does not offer is a NOTICE', () => {
    const symptoms: Catalogue = {
      id: 'symptoms',
      version: 'test',
      status: 'approved-initial',
      entries: [{ code: 'KNOWN_ONE', label: 'Known one', labelKey: 'details.symptoms.KNOWN_ONE' }],
    };
    expect(setCatalogues({ symptoms })).toBeNull();
    expect(issues({ symptoms: ['KNOWN_ONE'] })).toEqual([]);
    expect(validateDetails(draft({ symptoms: ['KNOWN_ONE', 'GONE'] })).issues).toEqual([
      { field: 'symptoms', reason: 'notInCatalogue', level: 'notice', value: 'GONE' },
    ]);
    expect(validateDetails(draft({ symptoms: ['GONE'] })).hasBlocking).toBe(false);
  });

  test('symptoms are never required, even when the catalogue is available', () => {
    setCatalogues({
      symptoms: { id: 'symptoms', version: 't', status: 'approved-initial', entries: [{ code: 'A_B', label: 'A b', labelKey: 'details.symptoms.A_B' }] },
    });
    expect(issues({ symptoms: [] })).toEqual([]);
  });
});

describe('the function itself', () => {
  test('it does not change its input, and the same input gives equal results', () => {
    const d = draft({ suspectedIssue: 'OTHER', suspectedIssueOther: '  ', affectedAreaInput: ' 007 ', symptoms: ['X_Y'] });
    const before = JSON.stringify(d);
    const first = validateDetails(d);
    const second = validateDetails(d);
    expect(JSON.stringify(d)).toBe(before);
    expect(first).toEqual(second);
  });

  test('a result separates blocking issues from notices and covers every issue exactly once', () => {
    const result = validateDetails(draft({ suspectedIssue: null, leafSurface: 'GONE', affectedAreaInput: 'x' }));
    expect(result.issues.length).toBe(result.blocking.length + result.notices.length);
    expect(result.blocking.every(i => i.level === 'blocking')).toBe(true);
    expect(result.notices.every(i => i.level === 'notice')).toBe(true);
  });

  test('an explicit catalogue set can be passed in', () => {
    const none = { ...DEFAULT_CATALOGUES, severity: { ...DEFAULT_CATALOGUES.severity, entries: [] } };
    expect(validateDetails(draft(), none as never).issues[0]).toMatchObject({ field: 'severity', reason: 'notInCatalogue' });
  });
});

describe('separation', () => {
  const source = code(read('stepDetailsValidation.ts'));

  test('it imports only the data model and the catalogue, and nothing from the reducer or session', () => {
    const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map(m => m[1]);
    expect(imports.sort()).toEqual(['./stepDetails', './stepDetails', './stepDetailsCatalogue', './stepDetailsCatalogue']);
  });

  test('it is pure: no React, store, translation, clock, randomness or async', () => {
    expect(source).not.toMatch(/\breact\b|useCapture|dispatchCapture|useTranslation|i18n|Date\.now|new Date|Math\.random|\basync\b|\bawait\b|Promise/);
  });

  test('the reducer, session and ports know nothing about it, and the session has no field for results', () => {
    for (const name of ['captureReducer.ts', 'session.ts', 'ports.ts', 'stepDetails.ts', 'stepDetailsCatalogue.ts']) {
      expect(code(read(name))).not.toMatch(/stepDetailsValidation|validateDetails|DetailsIssue|DetailsValidation/);
    }
  });

  test('it has no second parser: the area rules come from parseAffectedArea', () => {
    expect(source).toMatch(/parseAffectedArea\(/);
    expect(source).not.toMatch(/parseInt|parseFloat|Number\(/);
  });
});
