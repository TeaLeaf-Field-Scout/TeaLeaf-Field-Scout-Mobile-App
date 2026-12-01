import {
  CATALOGUE_VERSION,
  DEFAULT_CATALOGUES,
  LEAF_SURFACE_CATALOGUE,
  LESION_COLOUR_CATALOGUE,
  SEVERITY_CATALOGUE,
  SPREAD_PATTERN_CATALOGUE,
  SUSPECTED_ISSUE_CATALOGUE,
  SYMPTOMS_CATALOGUE,
  catalogueCodes,
  catalogueEntry,
  checkCatalogue,
  getCatalogues,
  isCatalogueAvailable,
  isCodeInCatalogue,
  requiresDescription,
  setCatalogues,
} from '../capture/stepDetailsCatalogue';
import type { Catalogue, CatalogueId } from '../capture/stepDetailsCatalogue';
import { SEVERITY_CODES, SUSPECTED_ISSUE_CODES } from '../capture/stepDetails';
import type { SeverityCode, SuspectedIssueCode } from '../capture/stepDetails';

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const read = (name: string): string => fs.readFileSync(path.join(__dirname, '..', 'capture', name), 'utf8');
const code = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const pairs = (c: Catalogue): [string, string][] => c.entries.map(e => [e.code, e.label]);

const ALL: [CatalogueId, Catalogue][] = [
  ['suspectedIssue', SUSPECTED_ISSUE_CATALOGUE],
  ['severity', SEVERITY_CATALOGUE],
  ['symptoms', SYMPTOMS_CATALOGUE],
  ['leafSurface', LEAF_SURFACE_CATALOGUE],
  ['spreadPattern', SPREAD_PATTERN_CATALOGUE],
  ['lesionColour', LESION_COLOUR_CATALOGUE],
];

afterEach(() => {
  setCatalogues(null);
});

describe('approved values', () => {
  test('suspected issue: the six approved codes and labels, in order', () => {
    expect(pairs(SUSPECTED_ISSUE_CATALOGUE)).toEqual([
      ['BLISTER_BLIGHT', 'Blister Blight'],
      ['GRAY_BLIGHT', 'Gray Blight'],
      ['BLACK_BLIGHT', 'Black Blight'],
      ['ALGAL_LEAF_SPOT', 'Algal Leaf Spot'],
      ['SPIDER_MITE_ATTACK', 'Spider Mite Attack'],
      ['OTHER', 'Other'],
    ]);
  });

  test('severity: LOW, MODERATE, HIGH', () => {
    expect(pairs(SEVERITY_CATALOGUE)).toEqual([
      ['LOW', 'Low'],
      ['MODERATE', 'Moderate'],
      ['HIGH', 'High'],
    ]);
  });

  test('leaf surface', () => {
    expect(pairs(LEAF_SURFACE_CATALOGUE)).toEqual([
      ['UPPER', 'Upper'],
      ['UNDERSIDE', 'Underside'],
      ['MARGIN', 'Margin'],
      ['STEM', 'Stem'],
    ]);
  });

  test('spread pattern', () => {
    expect(pairs(SPREAD_PATTERN_CATALOGUE)).toEqual([
      ['ISOLATED', 'Isolated'],
      ['CLUSTERED', 'Clustered'],
      ['UNIFORM', 'Uniform'],
    ]);
  });

  test('lesion colour', () => {
    expect(pairs(LESION_COLOUR_CATALOGUE)).toEqual([
      ['BROWN_YELLOW_HALO', 'Brown with yellow halo'],
      ['DARK_BROWN', 'Dark brown'],
      ['BROWN', 'Brown'],
      ['YELLOW', 'Yellow'],
      ['BLACK', 'Black'],
      ['REDDISH_BROWN', 'Reddish brown'],
      ['OTHER', 'Other'],
    ]);
  });

  test('issue and severity codes agree with the data model lists', () => {
    expect(catalogueCodes(SUSPECTED_ISSUE_CATALOGUE)).toEqual([...SUSPECTED_ISSUE_CODES]);
    expect(catalogueCodes(SEVERITY_CATALOGUE)).toEqual([...SEVERITY_CODES]);
  });
});

describe('structure', () => {
  test.each(ALL)('%s: id matches, version is dev-1, and it passes checkCatalogue', (id, c) => {
    expect(c.id).toBe(id);
    expect(c.version).toBe('dev-1');
    expect(CATALOGUE_VERSION).toBe('dev-1');
    expect(checkCatalogue(c, id)).toBeNull();
  });

  test.each(ALL)('%s: codes are unique UPPER_SNAKE_CASE and labelKeys follow details.<id>.<CODE>', (id, c) => {
    const codes = catalogueCodes(c);
    expect(new Set(codes).size).toBe(codes.length);
    for (const e of c.entries) {
      expect(e.code).toMatch(/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/);
      expect(e.labelKey).toBe(`details.${id}.${e.code}`);
      expect(e.label.trim().length).toBeGreaterThan(0);
    }
  });

  test('statuses: initial lists approved-initial, Figma lists development placeholders, symptoms pending', () => {
    expect(SUSPECTED_ISSUE_CATALOGUE.status).toBe('approved-initial');
    expect(SEVERITY_CATALOGUE.status).toBe('approved-initial');
    expect(LEAF_SURFACE_CATALOGUE.status).toBe('development-placeholder');
    expect(SPREAD_PATTERN_CATALOGUE.status).toBe('development-placeholder');
    expect(LESION_COLOUR_CATALOGUE.status).toBe('development-placeholder');
    expect(SYMPTOMS_CATALOGUE.status).toBe('pending');
  });

  test('DEFAULT_CATALOGUES holds exactly the six catalogues', () => {
    expect(Object.keys(DEFAULT_CATALOGUES).sort()).toEqual(ALL.map(([id]) => id).sort());
    for (const [id, c] of ALL) {
      expect(DEFAULT_CATALOGUES[id]).toBe(c);
    }
  });

  test('everything is frozen', () => {
    expect(Object.isFrozen(DEFAULT_CATALOGUES)).toBe(true);
    for (const [, c] of ALL) {
      expect(Object.isFrozen(c)).toBe(true);
      expect(Object.isFrozen(c.entries)).toBe(true);
      for (const e of c.entries) {
        expect(Object.isFrozen(e)).toBe(true);
      }
    }
  });
});

describe('symptoms catalogue is pending', () => {
  test('empty, unavailable, no invented entries', () => {
    expect(SYMPTOMS_CATALOGUE.entries).toHaveLength(0);
    expect(catalogueCodes(SYMPTOMS_CATALOGUE)).toEqual([]);
    expect(isCatalogueAvailable(SYMPTOMS_CATALOGUE)).toBe(false);
    expect(isCodeInCatalogue(SYMPTOMS_CATALOGUE, 'LEAF_SPOT')).toBe(false);
  });

  test('the other catalogues are available', () => {
    for (const [id, c] of ALL) {
      expect(isCatalogueAvailable(c)).toBe(id !== 'symptoms');
    }
  });

  test('an empty non-pending catalogue is not available', () => {
    expect(isCatalogueAvailable({ id: 'leafSurface', version: 'x', status: 'development-placeholder', entries: [] })).toBe(false);
  });
});

describe('helpers', () => {
  test('catalogueEntry and isCodeInCatalogue', () => {
    expect(catalogueEntry(SEVERITY_CATALOGUE, 'HIGH')?.label).toBe('High');
    expect(catalogueEntry(SEVERITY_CATALOGUE, 'high')).toBeUndefined();
    expect(isCodeInCatalogue(SEVERITY_CATALOGUE, 'HIGH')).toBe(true);
    expect(isCodeInCatalogue(SEVERITY_CATALOGUE, 'EXTREME')).toBe(false);
    expect(isCodeInCatalogue(SEVERITY_CATALOGUE, null)).toBe(false);
  });

  test('requiresDescription is true only for OTHER in the issue and lesion colour catalogues', () => {
    expect(requiresDescription(SUSPECTED_ISSUE_CATALOGUE, 'OTHER')).toBe(true);
    expect(requiresDescription(LESION_COLOUR_CATALOGUE, 'OTHER')).toBe(true);
    expect(requiresDescription(SUSPECTED_ISSUE_CATALOGUE, 'BLISTER_BLIGHT')).toBe(false);
    expect(requiresDescription(SUSPECTED_ISSUE_CATALOGUE, 'SPIDER_MITE_ATTACK')).toBe(false);
    expect(requiresDescription(LESION_COLOUR_CATALOGUE, 'BROWN')).toBe(false);
    expect(requiresDescription(SEVERITY_CATALOGUE, 'OTHER')).toBe(false);
    expect(requiresDescription(LEAF_SURFACE_CATALOGUE, 'OTHER')).toBe(false);
    expect(requiresDescription(SUSPECTED_ISSUE_CATALOGUE, null)).toBe(false);
  });
});

describe('checkCatalogue rejects unusable catalogues', () => {
  const good = (): Catalogue => ({
    id: 'leafSurface',
    version: 'dev-2',
    status: 'development-placeholder',
    entries: [{ code: 'UPPER', label: 'Upper', labelKey: 'details.leafSurface.UPPER' }],
  });
  const check = (patch: Record<string, unknown>) => checkCatalogue({ ...good(), ...patch }, 'leafSurface');

  test('a good one passes', () => {
    expect(check({})).toBeNull();
  });

  test.each([
    ['not an object', null, 'not an object'],
    ['wrong id', { id: 'severity' }, 'wrong id'],
    ['no version', { version: '' }, 'no version'],
    ['unknown status', { status: 'validated' }, 'unknown status'],
    ['no entries', { entries: 'x' }, 'no entries'],
    ['pending with entries', { status: 'pending' }, 'a pending catalogue must be empty'],
  ])('%s', (_name, patch, expected) => {
    expect(patch === null ? checkCatalogue(null, 'leafSurface') : check(patch as Record<string, unknown>)).toBe(expected);
  });

  test.each(['upper', 'Upper', 'UPPER-CASE', '_UPPER', 'UPPER_', 'UP PER', '', 'A__B'])('bad code %p', badCode => {
    expect(check({ entries: [{ code: badCode, label: 'x', labelKey: 'details.leafSurface.X' }] })).toBe('bad code');
  });

  test('repeated code, empty label, bad label key', () => {
    const e = { code: 'UPPER', label: 'Upper', labelKey: 'details.leafSurface.UPPER' };
    expect(check({ entries: [e, { ...e }] })).toBe('repeated code');
    expect(check({ entries: [{ ...e, label: '   ' }] })).toBe('empty label');
    expect(check({ entries: [{ ...e, labelKey: 'nokey' }] })).toBe('bad label key');
    expect(check({ entries: [{ ...e, labelKey: undefined }] })).toBe('bad label key');
  });
});

describe('replaceable set', () => {
  test('the built-in set is active by default', () => {
    expect(getCatalogues()).toBe(DEFAULT_CATALOGUES);
  });

  test('a valid replacement is applied without changing the defaults, and null restores', () => {
    const next: Catalogue = {
      id: 'leafSurface',
      version: 'approved-1',
      status: 'approved-initial',
      entries: [{ code: 'TOP', label: 'Top', labelKey: 'details.leafSurface.TOP' }],
    };
    expect(setCatalogues({ leafSurface: next })).toBeNull();
    expect(getCatalogues().leafSurface).toEqual(next);
    expect(getCatalogues().leafSurface).not.toBe(next);
    expect(getCatalogues().severity).toBe(SEVERITY_CATALOGUE);
    expect(LEAF_SURFACE_CATALOGUE.version).toBe('dev-1');
    expect(catalogueCodes(LEAF_SURFACE_CATALOGUE)).toEqual(['UPPER', 'UNDERSIDE', 'MARGIN', 'STEM']);
    expect(setCatalogues(null)).toBeNull();
    expect(getCatalogues()).toBe(DEFAULT_CATALOGUES);
  });

  test('a symptoms catalogue can be supplied later without a model change', () => {
    const symptoms: Catalogue = {
      id: 'symptoms',
      version: 'future',
      status: 'approved-initial',
      entries: [{ code: 'EXAMPLE_ONLY', label: 'Example only', labelKey: 'details.symptoms.EXAMPLE_ONLY' }],
    };
    expect(setCatalogues({ symptoms })).toBeNull();
    expect(isCatalogueAvailable(getCatalogues().symptoms)).toBe(true);
    setCatalogues(null);
    expect(isCatalogueAvailable(getCatalogues().symptoms)).toBe(false);
  });

  test('an unusable replacement changes nothing and names the catalogue', () => {
    const bad: Catalogue = { id: 'leafSurface', version: 'x', status: 'development-placeholder', entries: [{ code: 'bad', label: 'x', labelKey: 'details.leafSurface.x' }] };
    expect(setCatalogues({ leafSurface: bad })).toBe('leafSurface: bad code');
    expect(getCatalogues()).toBe(DEFAULT_CATALOGUES);
  });

  test('issue and severity must keep to the data-model codes', () => {
    const issue: Catalogue<never> = {
      id: 'suspectedIssue',
      version: 'x',
      status: 'approved-initial',
      entries: [{ code: 'LEAF_RUST' as never, label: 'Leaf rust', labelKey: 'details.suspectedIssue.LEAF_RUST' }],
    };
    expect(setCatalogues({ suspectedIssue: issue })).toBe('suspectedIssue: a code outside the data model');
    const severity: Catalogue<never> = {
      id: 'severity',
      version: 'x',
      status: 'approved-initial',
      entries: [{ code: 'EXTREME' as never, label: 'Extreme', labelKey: 'details.severity.EXTREME' }],
    };
    expect(setCatalogues({ severity })).toBe('severity: a code outside the data model');
    expect(getCatalogues()).toBe(DEFAULT_CATALOGUES);
  });

  test('a subset of the data-model codes is accepted', () => {
    const issue: Catalogue = {
      id: 'suspectedIssue',
      version: 'x',
      status: 'approved-initial',
      entries: [{ code: 'OTHER', label: 'Other', labelKey: 'details.suspectedIssue.OTHER' }],
    };
    expect(setCatalogues({ suspectedIssue: issue as never })).toBeNull();
  });
});

describe('replacement hardening', () => {
  const leaf = (): Catalogue => ({
    id: 'leafSurface',
    version: 'approved-1',
    status: 'approved-initial',
    entries: [{ code: 'TOP', label: 'Top', labelKey: 'details.leafSurface.TOP' }],
  });
  const issueWith = (status: Catalogue['status'], entries: Catalogue['entries']): Catalogue<SuspectedIssueCode> => ({
    id: 'suspectedIssue',
    version: 'x',
    status,
    entries: entries as never,
  });
  const severityWith = (status: Catalogue['status'], entries: Catalogue['entries']): Catalogue<SeverityCode> => ({
    id: 'severity',
    version: 'x',
    status,
    entries: entries as never,
  });
  const unchanged = () => expect(getCatalogues()).toBe(DEFAULT_CATALOGUES);

  test('1. unknown catalogue keys are rejected, even alongside a valid catalogue', () => {
    expect(setCatalogues({ foo: leaf() } as never)).toBe('unknown catalogue: foo');
    expect(setCatalogues({ leafSurface: leaf(), foo: leaf() } as never)).toBe('unknown catalogue: foo');
    expect(setCatalogues({ constructor: leaf() } as never)).toBe('unknown catalogue: constructor');
    unchanged();
  });

  test('2. unknown keys do not leak into the active object, and it keeps exactly the six ids', () => {
    setCatalogues({ foo: leaf() } as never);
    expect('foo' in getCatalogues()).toBe(false);
    expect(setCatalogues({ leafSurface: leaf() })).toBeNull();
    expect(Object.keys(getCatalogues()).sort()).toEqual(ALL.map(([id]) => id).sort());
  });

  test('3. caller mutation after replacement cannot modify the active catalogue', () => {
    const supplied = leaf();
    expect(setCatalogues({ leafSurface: supplied })).toBeNull();
    const entries = supplied.entries as { code: string; label: string; labelKey: string }[];
    entries[0].code = 'bad code';
    entries.push({ code: 'TOP', label: 'Again', labelKey: 'details.leafSurface.TOP' });
    (supplied as { status: string }).status = 'pending';
    (supplied as { version: string }).version = '';
    expect(getCatalogues().leafSurface).toEqual(leaf());
    expect(checkCatalogue(getCatalogues().leafSurface, 'leafSurface')).toBeNull();
  });

  test('3b. the caller replacing the whole entries array afterwards has no effect either', () => {
    const supplied = leaf() as { entries: unknown };
    setCatalogues({ leafSurface: supplied as Catalogue });
    supplied.entries = [];
    expect(catalogueCodes(getCatalogues().leafSurface)).toEqual(['TOP']);
  });

  test('3c. extra properties on the supplied catalogue or entries are not retained', () => {
    const supplied = { ...leaf(), extra: 1, entries: [{ code: 'TOP', label: 'Top', labelKey: 'details.leafSurface.TOP', extra: 2 }] };
    setCatalogues({ leafSurface: supplied as never });
    expect(getCatalogues().leafSurface).toEqual(leaf());
    expect('extra' in getCatalogues().leafSurface).toBe(false);
  });

  test('4. accepted replacements are frozen, at every level', () => {
    expect(setCatalogues({ leafSurface: leaf() })).toBeNull();
    const c = getCatalogues().leafSurface;
    expect(Object.isFrozen(getCatalogues())).toBe(true);
    expect(Object.isFrozen(c)).toBe(true);
    expect(Object.isFrozen(c.entries)).toBe(true);
    expect(Object.isFrozen(c.entries[0])).toBe(true);
  });

  test('4b. a replacement that keeps the other catalogues leaves them as the same frozen objects', () => {
    setCatalogues({ leafSurface: leaf() });
    expect(getCatalogues().severity).toBe(SEVERITY_CATALOGUE);
    expect(getCatalogues().symptoms).toBe(SYMPTOMS_CATALOGUE);
  });

  test('5. invalid replacements leave the active catalogue unchanged, including a good one accepted earlier', () => {
    unchanged();
    expect(setCatalogues({ leafSurface: { ...leaf(), version: '' } })).toBe('leafSurface: no version');
    unchanged();
    expect(setCatalogues(undefined as never)).toBe('not an object');
    setCatalogues({ leafSurface: leaf() });
    const before = getCatalogues();
    expect(setCatalogues({ spreadPattern: { ...leaf(), id: 'spreadPattern', entries: [{ code: 'x', label: 'x', labelKey: 'a.b' }] } as Catalogue })).toBe('spreadPattern: bad code');
    expect(setCatalogues({ severity: undefined } as never)).toBe('severity: not an object');
    expect(setCatalogues({ leafSurface: leaf(), spreadPattern: null } as never)).toBe('spreadPattern: not an object');
    expect(getCatalogues()).toBe(before);
  });

  test('6. suspected issue cannot be made unavailable', () => {
    expect(setCatalogues({ suspectedIssue: issueWith('pending', []) })).toBe('suspectedIssue: a required catalogue must be available');
    expect(setCatalogues({ suspectedIssue: issueWith('approved-initial', []) })).toBe('suspectedIssue: a required catalogue must be available');
    expect(setCatalogues({ suspectedIssue: issueWith('development-placeholder', []) })).toBe('suspectedIssue: a required catalogue must be available');
    expect(setCatalogues({ suspectedIssue: issueWith('pending', SUSPECTED_ISSUE_CATALOGUE.entries) })).toBe('suspectedIssue: a pending catalogue must be empty');
    unchanged();
  });

  test('7. severity cannot be made unavailable', () => {
    expect(setCatalogues({ severity: severityWith('pending', []) })).toBe('severity: a required catalogue must be available');
    expect(setCatalogues({ severity: severityWith('approved-initial', []) })).toBe('severity: a required catalogue must be available');
    expect(setCatalogues({ severity: severityWith('pending', SEVERITY_CATALOGUE.entries) })).toBe('severity: a pending catalogue must be empty');
    unchanged();
  });

  test('8. partial replacement still works, for a single catalogue and for several at once', () => {
    const issue = issueWith('approved-initial', [SUSPECTED_ISSUE_CATALOGUE.entries[0], SUSPECTED_ISSUE_CATALOGUE.entries[5]]);
    expect(setCatalogues({ suspectedIssue: issue })).toBeNull();
    expect(catalogueCodes(getCatalogues().suspectedIssue)).toEqual(['BLISTER_BLIGHT', 'OTHER']);
    expect(getCatalogues().symptoms.status).toBe('pending');
    expect(getCatalogues().symptoms.entries).toHaveLength(0);
    expect(setCatalogues({ leafSurface: leaf(), severity: severityWith('approved-initial', [SEVERITY_CATALOGUE.entries[2]]) })).toBeNull();
    expect(catalogueCodes(getCatalogues().leafSurface)).toEqual(['TOP']);
    expect(catalogueCodes(getCatalogues().severity)).toEqual(['HIGH']);
    expect(catalogueCodes(getCatalogues().suspectedIssue)).toEqual(['BLISTER_BLIGHT', 'OTHER']);
  });

  test('9. setCatalogues(null) restores the defaults after accepted replacements', () => {
    setCatalogues({ leafSurface: leaf(), suspectedIssue: issueWith('approved-initial', [SUSPECTED_ISSUE_CATALOGUE.entries[0]]) });
    expect(setCatalogues(null)).toBeNull();
    unchanged();
    expect(getCatalogues().suspectedIssue).toBe(SUSPECTED_ISSUE_CATALOGUE);
    expect(catalogueCodes(getCatalogues().suspectedIssue)).toEqual([...SUSPECTED_ISSUE_CODES]);
  });

  test('10. symptoms are pending and empty by default, and after unrelated replacements', () => {
    expect(getCatalogues().symptoms.status).toBe('pending');
    expect(getCatalogues().symptoms.entries).toHaveLength(0);
    expect(isCatalogueAvailable(getCatalogues().symptoms)).toBe(false);
    setCatalogues({ leafSurface: leaf() });
    expect(getCatalogues().symptoms.status).toBe('pending');
    expect(getCatalogues().symptoms.entries).toHaveLength(0);
  });
});

describe('separation from the reducer and session', () => {
  const catalogueSource = code(read('stepDetailsCatalogue.ts'));

  test('the reducer, session, ports and data model do not import or mention the catalogue', () => {
    for (const name of ['captureReducer.ts', 'session.ts', 'ports.ts', 'stepDetails.ts']) {
      const source = code(read(name));
      expect(source).not.toMatch(/stepDetailsCatalogue/);
      expect(source).not.toMatch(/getCatalogues|setCatalogues|SUSPECTED_ISSUE_CATALOGUE|DEFAULT_CATALOGUES/);
    }
  });

  test('no catalogue label or lesion/leaf value is present in reducer or session code', () => {
    const labels = ['Blister Blight', 'Gray Blight', 'Black Blight', 'Algal Leaf Spot', 'Spider Mite', 'Brown with yellow halo', 'Reddish brown', 'Underside', 'Clustered'];
    for (const name of ['captureReducer.ts', 'session.ts']) {
      const source = code(read(name));
      for (const label of labels) {
        expect(source).not.toContain(label);
      }
    }
  });

  test('the catalogue file imports only the data model, with relative paths', () => {
    const imports = [...catalogueSource.matchAll(/from\s+'([^']+)'/g)].map(m => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const spec of imports) {
      expect(spec).toBe('./stepDetails');
    }
  });

  test('the catalogue file is pure: no React, store, storage, navigation, clock, randomness or async', () => {
    expect(catalogueSource).not.toMatch(/\breact\b|useCapture|dispatchCapture|AsyncStorage|navigation|Date\.now|new Date|Math\.random|\basync\b|\bawait\b|Promise/);
  });

  test('the catalogue file contains no sample/fake/mock/preview/__DEV__ vocabulary', () => {
    expect(catalogueSource).not.toMatch(/sample|fake|mock|preview|installSample|__DEV__/i);
  });

  test('no UI, validation or translation code lives in the catalogue file', () => {
    expect(catalogueSource).not.toMatch(/useTranslation|i18n|\bt\(/);
    expect(catalogueSource).not.toMatch(/validate\w*\(|isValid/);
  });
});
