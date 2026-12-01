import { emptyDetails } from '../capture/stepDetails';
import type { DetailsDraft } from '../capture/stepDetails';
import { setCatalogues } from '../capture/stepDetailsCatalogue';
import type { Catalogue } from '../capture/stepDetailsCatalogue';
import { summarizeCaptureContext, summarizeDetails } from '../capture/stepDetailsSummary';
import type { SummaryRow, SummaryValue } from '../capture/stepDetailsSummary';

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

const rows = (over: Partial<DetailsDraft> = {}): SummaryRow[] => summarizeDetails({ ...emptyDetails(), ...over });
const value = (list: SummaryRow[], field: string): SummaryValue | undefined => list.find(r => r.field === field)?.value;
const fields = (list: SummaryRow[]) => list.map(r => r.field);

describe('rows and order', () => {
  test('an empty form: every row that always exists is "not provided" (symptoms: not available yet)', () => {
    const list = rows();
    expect(fields(list)).toEqual(['suspectedIssue', 'severity', 'symptoms', 'leafSurface', 'spreadPattern', 'lesionColour', 'affectedAreaInput', 'notes']);
    for (const r of list) {
      expect(r.value).toEqual(r.field === 'symptoms' ? { kind: 'notAvailable' } : { kind: 'notProvided' });
    }
  });

  test('a chosen code carries its catalogue key and English label; only codes are used', () => {
    const list = rows({ suspectedIssue: 'GRAY_BLIGHT', severity: 'HIGH', leafSurface: 'UNDERSIDE', spreadPattern: 'CLUSTERED', lesionColour: 'BROWN_YELLOW_HALO' });
    expect(value(list, 'suspectedIssue')).toEqual({ kind: 'choice', choice: { code: 'GRAY_BLIGHT', labelKey: 'details.suspectedIssue.GRAY_BLIGHT', label: 'Gray Blight' } });
    expect(value(list, 'severity')).toEqual({ kind: 'choice', choice: { code: 'HIGH', labelKey: 'details.severity.HIGH', label: 'High' } });
    expect(value(list, 'leafSurface')).toMatchObject({ kind: 'choice', choice: { code: 'UNDERSIDE' } });
    expect(value(list, 'spreadPattern')).toMatchObject({ kind: 'choice', choice: { code: 'CLUSTERED' } });
    expect(value(list, 'lesionColour')).toMatchObject({ kind: 'choice', choice: { code: 'BROWN_YELLOW_HALO', label: 'Brown with yellow halo' } });
  });

  test('a code the catalogue does not offer is shown as the code, not hidden or replaced', () => {
    const list = rows({ suspectedIssue: 'GONE' as never, leafSurface: 'ALSO_GONE' });
    expect(value(list, 'suspectedIssue')).toEqual({ kind: 'choice', choice: { code: 'GONE', labelKey: null, label: null } });
    expect(value(list, 'leafSurface')).toEqual({ kind: 'choice', choice: { code: 'ALSO_GONE', labelKey: null, label: null } });
  });
});

describe('OTHER descriptions', () => {
  test.each([
    ['suspectedIssue', 'suspectedIssueOther'],
    ['lesionColour', 'lesionColourOther'],
  ] as const)('%s = OTHER adds a description row (trimmed); empty or spaces is "not provided"', (field, other) => {
    expect(value(rows({ [field]: 'OTHER', [other]: '  odd spots ' }), other)).toEqual({ kind: 'text', text: 'odd spots' });
    expect(value(rows({ [field]: 'OTHER', [other]: '' }), other)).toEqual({ kind: 'notProvided' });
    expect(value(rows({ [field]: 'OTHER', [other]: '   ' }), other)).toEqual({ kind: 'notProvided' });
  });

  test.each([
    ['suspectedIssue', 'suspectedIssueOther', 'BLISTER_BLIGHT'],
    ['lesionColour', 'lesionColourOther', 'DARK_BROWN'],
  ] as const)('a hidden description never appears while %s is not OTHER, and the entries are left untouched', (field, other, notOther) => {
    const d: DetailsDraft = { ...emptyDetails(), [field]: notOther, [other]: 'left over' };
    const before = JSON.stringify(d);
    const list = summarizeDetails(d);
    expect(fields(list)).not.toContain(other);
    expect(JSON.stringify(list)).not.toContain('left over');
    expect(JSON.stringify(d)).toBe(before);
  });

  test('with no choice made no description row exists', () => {
    expect(fields(rows({ suspectedIssueOther: 'x', lesionColourOther: 'y' }))).not.toEqual(expect.arrayContaining(['suspectedIssueOther']));
  });

  test('the description row follows its field', () => {
    expect(fields(rows({ suspectedIssue: 'OTHER', lesionColour: 'OTHER' }))).toEqual([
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
    ]);
  });
});

describe('affected area', () => {
  test.each([
    ['', { kind: 'notProvided' }],
    ['   ', { kind: 'notProvided' }],
    ['0', { kind: 'area', value: 0 }],
    ['007', { kind: 'area', value: 7 }],
    [' 42 ', { kind: 'area', value: 42 }],
    ['100', { kind: 'area', value: 100 }],
    ['0100', { kind: 'area', value: 100 }],
  ])('%p -> %j', (input, expected) => {
    expect(value(rows({ affectedAreaInput: input }), 'affectedAreaInput')).toEqual(expected);
  });

  test.each([
    ['abc', 'notANumber'],
    ['+5', 'notANumber'],
    ['12.5', 'decimal'],
    ['-3', 'negative'],
    ['1e2', 'scientific'],
    ['101', 'tooLarge'],
  ])('%p is shown as the raw text with the reason %s', (input, reason) => {
    expect(value(rows({ affectedAreaInput: input }), 'affectedAreaInput')).toEqual({ kind: 'invalidArea', raw: input, reason });
  });
});

describe('symptoms and notes', () => {
  test('unavailable symptoms are "not available yet", whatever was stored', () => {
    expect(value(rows({ symptoms: ['X_Y'] }), 'symptoms')).toEqual({ kind: 'notAvailable' });
  });

  test('with an available catalogue: none is "not provided", chosen ones carry their labels, unknown ones keep their code', () => {
    const symptoms: Catalogue = {
      id: 'symptoms',
      version: 'test',
      status: 'approved-initial',
      entries: [{ code: 'KNOWN_ONE', label: 'Known one', labelKey: 'details.symptoms.KNOWN_ONE' }],
    };
    expect(setCatalogues({ symptoms })).toBeNull();
    expect(value(rows(), 'symptoms')).toEqual({ kind: 'notProvided' });
    expect(value(rows({ symptoms: ['KNOWN_ONE', 'GONE'] }), 'symptoms')).toEqual({
      kind: 'choices',
      choices: [
        { code: 'KNOWN_ONE', labelKey: 'details.symptoms.KNOWN_ONE', label: 'Known one' },
        { code: 'GONE', labelKey: null, label: null },
      ],
    });
  });

  test('notes are shown trimmed (multi-line kept); empty or spaces is "not provided"', () => {
    expect(value(rows({ notes: '  one\ntwo  ' }), 'notes')).toEqual({ kind: 'text', text: 'one\ntwo' });
    expect(value(rows({ notes: '  \n ' }), 'notes')).toEqual({ kind: 'notProvided' });
  });
});

describe('photos and location (facts only)', () => {
  const session = (over: object = {}) => ({
    photos: { camera: { kind: 'ready' as const }, items: [] as { id: string; uri: string }[] },
    checks: {},
    reviews: {},
    locationEvidence: null,
    ...over,
  });

  test('no photos and no location', () => {
    expect(summarizeCaptureContext(session() as never)).toEqual({ photoCount: 0, photosReviewed: 0, location: 'notRecorded' });
  });

  test('the photo count and the location evidence, with no verdict', () => {
    const s = session({
      photos: { camera: { kind: 'ready' }, items: [{ id: 'a', uri: 'file:///a.jpg' }, { id: 'b', uri: 'file:///b.jpg' }] },
      locationEvidence: { kind: 'gps' },
    });
    const result = summarizeCaptureContext(s as never);
    expect(result.photoCount).toBe(2);
    expect(result.photosReviewed).toBe(0);
    expect(result.location).toBe('recorded');
    expect(Object.keys(result).sort()).toEqual(['location', 'photoCount', 'photosReviewed']);
  });
});

describe('separation', () => {
  const source = code(read('stepDetailsSummary.ts'));

  test('it is pure: no React, store, translation, clock or async, and the reducer and session know nothing about it', () => {
    expect(source).not.toMatch(/\breact\b|useCapture|dispatchCapture|useTranslation|i18n|Date\.now|new Date|Math\.random|\basync\b|\bawait\b|Promise/);
    for (const name of ['captureReducer.ts', 'session.ts', 'ports.ts', 'stepDetails.ts', 'stepDetailsCatalogue.ts']) {
      expect(code(read(name))).not.toMatch(/stepDetailsSummary|summarizeDetails|summarizeCaptureContext/);
    }
  });

  test('it uses the one area parser and no wording of its own', () => {
    expect(source).toMatch(/parseAffectedArea\(/);
    expect(source).not.toMatch(/Not provided|Not available|is valid|complete/i);
  });
});
