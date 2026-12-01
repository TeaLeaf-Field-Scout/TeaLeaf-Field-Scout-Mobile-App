import {
  LOCATION_ACCURACY_CLASSES,
  PROVISIONAL_ACCURACY_LIMITS_METERS,
  classifyLocationAccuracy,
  type LocationAccuracyClass,
} from '../capture/locationAccuracy';

// Node types are not part of the app's TypeScript setup; declare only what the source scan uses (same as capturePorts.test.ts).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

const SOURCE = path.join(__dirname, '..', 'capture', 'locationAccuracy.ts');

/** Source with comments removed, so header prose cannot trip the scans. */
function code(): string {
  return fs
    .readFileSync(SOURCE, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

describe('classifyLocationAccuracy: required boundary values (raw, unrounded)', () => {
  const table: Array<[number, LocationAccuracyClass]> = [
    [0, 'UNKNOWN'],
    [-0, 'UNKNOWN'],
    [Number.MIN_VALUE, 'EXCELLENT'],
    [0.0001, 'EXCELLENT'],
    [1, 'EXCELLENT'],
    [10, 'EXCELLENT'],
    [10.0001, 'GOOD'],
    [20, 'GOOD'],
    [20.0001, 'FAIR'],
    [50, 'FAIR'],
    [50.0001, 'POOR'],
    [100, 'POOR'],
    [100.0001, 'VERY_POOR'],
    [1e6, 'VERY_POOR'],
    [Number.MAX_VALUE, 'VERY_POOR'],
  ];
  it.each(table)('%p -> %s', (value, expected) => {
    expect(classifyLocationAccuracy(value)).toBe(expected);
  });

  it('every band interior value', () => {
    expect(classifyLocationAccuracy(4.3)).toBe('EXCELLENT');
    expect(classifyLocationAccuracy(15)).toBe('GOOD');
    expect(classifyLocationAccuracy(35)).toBe('FAIR');
    expect(classifyLocationAccuracy(75)).toBe('POOR');
    expect(classifyLocationAccuracy(116.6)).toBe('VERY_POOR');
  });

  it('classifies the raw value, never the displayed (rounded) one', () => {
    // Each of these would display as the boundary value at <= 2 decimals but is above it.
    expect(classifyLocationAccuracy(10.004)).toBe('GOOD');
    expect(classifyLocationAccuracy(20.004)).toBe('FAIR');
    expect(classifyLocationAccuracy(50.001)).toBe('POOR');
    expect(classifyLocationAccuracy(100.004)).toBe('VERY_POOR');
    expect(classifyLocationAccuracy(10.000000000000002)).toBe('GOOD');
    // Just below a boundary stays in the lower band even though it would display as the boundary.
    expect(classifyLocationAccuracy(9.996)).toBe('EXCELLENT');
    expect(classifyLocationAccuracy(19.996)).toBe('GOOD');
    expect(classifyLocationAccuracy(49.996)).toBe('FAIR');
    expect(classifyLocationAccuracy(99.996)).toBe('POOR');
    // A float32-derived value (as the device can report) is compared as given.
    expect(classifyLocationAccuracy(6.599999904632568)).toBe('EXCELLENT');
  });

  it('does not round: the result differs from classifying the rounded value', () => {
    const raw = 10.004;
    // The display value (two decimals) is 10, which would be EXCELLENT; the raw value must win.
    expect(classifyLocationAccuracy(Math.round(raw * 100) / 100)).toBe('EXCELLENT');
    expect(classifyLocationAccuracy(Math.round(raw))).toBe('EXCELLENT');
    expect(classifyLocationAccuracy(raw)).toBe('GOOD');
  });
});

describe('classifyLocationAccuracy: UNKNOWN for unavailable or invalid input', () => {
  const invalid: Array<[string, unknown]> = [
    ['null', null],
    ['undefined', undefined],
    ['zero', 0],
    ['negative zero', -0],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['-1', -1],
    ['-0.0001', -0.0001],
    ['-10', -10],
    ['-Number.MAX_VALUE', -Number.MAX_VALUE],
    ['numeric string', '10'],
    ['empty string', ''],
    ['boolean true', true],
    ['boolean false', false],
    ['object', {}],
    ['Number object', Object(5)],
    ['array', [5]],
    ['function', () => 5],
    ['bigint', BigInt(5)],
    ['symbol', Symbol('x')],
  ];
  it.each(invalid)('%s -> UNKNOWN', (_label, value) => {
    expect(classifyLocationAccuracy(value)).toBe('UNKNOWN');
  });

  it('is never one of the five measured classes for unavailable input', () => {
    for (const [, value] of invalid) {
      expect(['EXCELLENT', 'GOOD', 'FAIR', 'POOR', 'VERY_POOR']).not.toContain(classifyLocationAccuracy(value));
    }
  });

  it('never throws', () => {
    const hostile = {
      valueOf() {
        throw new Error('must not be called');
      },
    };
    expect(() => classifyLocationAccuracy(hostile)).not.toThrow();
    expect(classifyLocationAccuracy(hostile)).toBe('UNKNOWN');
  });
});

describe('classifyLocationAccuracy: contract', () => {
  it('is monotonic: a larger accuracy never gives a better class', () => {
    const rank = (c: LocationAccuracyClass) => LOCATION_ACCURACY_CLASSES.indexOf(c);
    let previous = 0;
    for (let v = 0.25; v <= 300; v += 0.25) {
      const r = rank(classifyLocationAccuracy(v));
      expect(r).toBeGreaterThanOrEqual(previous);
      expect(r).toBeLessThanOrEqual(4);
      previous = r;
    }
  });

  it('is deterministic and does not mutate its limits', () => {
    const before = JSON.stringify(PROVISIONAL_ACCURACY_LIMITS_METERS);
    for (let i = 0; i < 5; i += 1) {
      expect(classifyLocationAccuracy(42)).toBe('FAIR');
    }
    expect(JSON.stringify(PROVISIONAL_ACCURACY_LIMITS_METERS)).toBe(before);
  });

  it('exposes the provisional limits, frozen', () => {
    expect(PROVISIONAL_ACCURACY_LIMITS_METERS).toEqual({ excellent: 10, good: 20, fair: 50, poor: 100 });
    expect(Object.isFrozen(PROVISIONAL_ACCURACY_LIMITS_METERS)).toBe(true);
  });

  it('lists the six classes', () => {
    expect([...LOCATION_ACCURACY_CLASSES]).toEqual(['EXCELLENT', 'GOOD', 'FAIR', 'POOR', 'VERY_POOR', 'UNKNOWN']);
  });
});

describe('locationAccuracy.ts stays pure', () => {
  it('imports nothing', () => {
    expect(code()).not.toMatch(/\bimport\b|\brequire\s*\(/);
  });

  it('uses no platform, clock, random, network or process API', () => {
    expect(code()).not.toMatch(/react-native|Platform|Date\b|Math\.random|process\b|fetch\b|setTimeout|console\./);
  });
});
