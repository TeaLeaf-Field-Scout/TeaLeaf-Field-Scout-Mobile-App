import { contextOf, expectedCellCount, isCellListed, validateManifest } from '../manifest';
import type { LayoutCManifest } from '../manifest';
import { syntheticManifestInput } from '../../testing/fixtures';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const base = (): Record<string, unknown> => clone(syntheticManifestInput);
const valid = (input: unknown): LayoutCManifest => {
  const result = validateManifest(input);
  if (!result.ok) {
    throw new Error('expected a valid manifest, got ' + result.code);
  }
  return result.manifest;
};
const code = (input: unknown): string => {
  const result = validateManifest(input);
  return result.ok ? 'OK' : result.code;
};
const withField = (field: string, value: unknown): Record<string, unknown> => ({ ...base(), [field]: value });
const without = (field: string): Record<string, unknown> => {
  const copy = base();
  delete copy[field];
  return copy;
};

describe('validateManifest: order of the checks', () => {
  test('1. a non-object is INVALID_MANIFEST', () => {
    for (const input of [null, undefined, [], 'text', 7, true]) {
      expect(code(input)).toBe('INVALID_MANIFEST');
    }
  });

  test('2. a missing or non-integer version is INVALID_MANIFEST', () => {
    expect(code(without('v'))).toBe('INVALID_MANIFEST');
    for (const v of ['2', 2.5, null, true, NaN, undefined]) {
      expect(code(withField('v', v))).toBe('INVALID_MANIFEST');
    }
  });

  test('3. an integer version other than 2 is UNSUPPORTED_VERSION, before any other field is looked at', () => {
    for (const v of [0, 1, 3, -2, 100]) {
      expect(code(withField('v', v))).toBe('UNSUPPORTED_VERSION');
    }
    const malformedToo = { v: 1 };
    expect(code(malformedToo)).toBe('UNSUPPORTED_VERSION');
    const alsoUnknown = { ...without('cells'), v: 3, surprise: true };
    expect(code(alsoUnknown)).toBe('UNSUPPORTED_VERSION');
  });

  test('4. the rest follows the schema', () => {
    expect(code(base())).toBe('OK');
    expect(code(without('cells'))).toBe('INVALID_MANIFEST');
  });
});

describe('validateManifest: required fields and types', () => {
  const required = ['format', 'q', 'cell', 'marginM', 'simplifyToleranceM', 'clipped', 'source', 'roles', 'classes', 'subs', 'bboxOrder', 'bboxUnit', 'idTypes', 'idMaskBits', 'emptyCells', 'provenance', 'licence', 'cells'];

  test.each(required)('a missing %s is INVALID_MANIFEST', field => {
    expect(code(without(field))).toBe('INVALID_MANIFEST');
  });

  test.each([
    ['format', 'other-format'],
    ['q', 1000],
    ['q', '100000'],
    ['cell', 0.2],
    ['cell', '0.1'],
    ['marginM', 500],
    ['marginM', '250'],
    ['simplifyToleranceM', 5],
    ['clipped', false],
    ['clipped', 'true'],
    ['source', 7],
    ['bboxOrder', ['maxLon', 'maxLat', 'minLon', 'minLat']],
    ['bboxUnit', 7],
    ['idTypes', ['w', 'n', 'r']],
    ['emptyCells', 7],
    ['licence', 7],
    ['provenance', 'text'],
    ['provenance', []],
    ['cells', []],
    ['cells', null],
  ])('%s = %p is INVALID_MANIFEST', (field, value) => {
    expect(code(withField(field as string, value))).toBe('INVALID_MANIFEST');
  });

  test('classes and subs must be arrays of strings; classes has 9 to 16 entries', () => {
    const classes = base().classes as string[];
    expect(code(withField('classes', {}))).toBe('INVALID_MANIFEST');
    expect(code(withField('classes', [...classes.slice(0, 8), 7]))).toBe('INVALID_MANIFEST');
    expect(code(withField('classes', classes.slice(0, 8)))).toBe('INVALID_MANIFEST');
    expect(code(withField('classes', [...classes, 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']))).toBe('INVALID_MANIFEST');
    expect(code(withField('classes', [...classes, 'extra']))).toBe('OK');
    expect(code(withField('subs', 'synthetic_road'))).toBe('INVALID_MANIFEST');
    expect(code(withField('subs', ['synthetic_road', 5]))).toBe('INVALID_MANIFEST');
    expect(code(withField('subs', []))).toBe('OK');
  });
});

describe('validateManifest: unknown fields (X07)', () => {
  test('an unknown top-level field is rejected, whatever its value', () => {
    for (const value of [1, 'x', null, {}, { nested: { a: 1 } }]) {
      expect(code(withField('extra', value))).toBe('INVALID_MANIFEST');
    }
    expect(code(withField('cellsV3', { '-3_2': { records: 1 } }))).toBe('INVALID_MANIFEST');
  });

  test('roles is exactly {place: "locality-hint"}', () => {
    expect(code(withField('roles', { place: 'locality-hint' }))).toBe('OK');
    expect(code(withField('roles', { place: 'locality-hint', extra: 'x' }))).toBe('INVALID_MANIFEST');
    expect(code(withField('roles', { place: 'other' }))).toBe('INVALID_MANIFEST');
    expect(code(withField('roles', {}))).toBe('INVALID_MANIFEST');
  });

  test('idMaskBits has exactly the seven names and values', () => {
    const bits = base().idMaskBits as Record<string, number>;
    expect(code(withField('idMaskBits', { ...bits, extra: 128 }))).toBe('INVALID_MANIFEST');
    expect(code(withField('idMaskBits', { ...bits, wikidata: 2 }))).toBe('INVALID_MANIFEST');
    expect(code(withField('idMaskBits', { ...bits, extra: 256 }))).toBe('INVALID_MANIFEST');
    const missing = { ...bits };
    delete missing.ref;
    expect(code(withField('idMaskBits', missing))).toBe('INVALID_MANIFEST');
  });

  test('provenance is free-form: unknown fields inside it are accepted, and null is allowed', () => {
    expect(code(withField('provenance', { unknownField: 1, nested: { anything: true } }))).toBe('OK');
    expect(code(withField('provenance', null))).toBe('OK');
  });

  test('a __proto__ or constructor key is an unknown field, not a way around the check', () => {
    expect(code(JSON.parse('{"__proto__": {"v": 2}}'))).toBe('INVALID_MANIFEST');
    const input = JSON.parse(JSON.stringify(base()).replace(/^\{/, '{"__proto__":{},'));
    expect(code(input)).toBe('INVALID_MANIFEST');
    expect(code(withField('constructor', 1))).toBe('INVALID_MANIFEST');
  });
});

describe('validateManifest: cells', () => {
  test('keys must be <ix>_<iy> and counts integers of at least 1', () => {
    expect(code(withField('cells', { '-3_2': 1, '0_0': 5, '799_69': 100 }))).toBe('OK');
    for (const cells of [{ abc: 1 }, { '1_': 1 }, { '_1': 1 }, { '1_2_3': 1 }, { '-3_2': 0 }, { '-3_2': -1 }, { '-3_2': 1.5 }, { '-3_2': '1' }, { '-3_2': null }]) {
      expect(code(withField('cells', cells))).toBe('INVALID_MANIFEST');
    }
  });

  test('the validated manifest holds a COPY: later changes to the input do not affect it', () => {
    const input = base() as { cells: Record<string, number>; classes: string[] };
    input.cells = { '-3_2': 2 };
    const manifest = valid(input);
    input.cells['-3_2'] = 99;
    input.classes.push('later');
    expect(expectedCellCount(manifest, '-3_2')).toBe(2);
    expect(manifest.classes).toHaveLength(9);
  });
});

describe('expected counts and the decode context', () => {
  const manifest = valid({ ...base(), cells: { '-3_2': 3, '0_0': 1 } });

  test('a listed key has its listed count; an unlisted key expects 0 (X06)', () => {
    expect(expectedCellCount(manifest, '-3_2')).toBe(3);
    expect(expectedCellCount(manifest, '0_0')).toBe(1);
    expect(expectedCellCount(manifest, '5_5')).toBe(0);
    expect(isCellListed(manifest, '-3_2')).toBe(true);
    expect(isCellListed(manifest, '5_5')).toBe(false);
  });

  test('inherited property names are never mistaken for listed cells', () => {
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      expect(isCellListed(manifest, key)).toBe(false);
      expect(expectedCellCount(manifest, key)).toBe(0);
    }
  });

  test('the decoder context is only {classes, subs}', () => {
    const context = contextOf(manifest);
    expect(Object.keys(context).sort()).toEqual(['classes', 'subs']);
    expect(context.classes).toBe(manifest.classes);
    expect(context.subs).toBe(manifest.subs);
  });
});
