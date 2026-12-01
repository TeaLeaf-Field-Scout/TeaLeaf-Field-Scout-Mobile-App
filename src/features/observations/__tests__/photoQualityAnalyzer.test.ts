/**
 * @format
 *
 * Photo quality ANALYZER (Step 3, Image Quality Check, phase 1). Everything runs on synthetic images built here: no
 * file, no native module, no photograph. The thresholds under test are PROVISIONAL (not calibrated on tea leaves), so
 * these tests check the arithmetic and the decision rules, never that a threshold is "right".
 */
import {
  assessPhotoQuality,
  downscaleLuma,
  laplacianVariance,
  lightingStats,
  overallOutcome,
  toLuma,
} from '../camera/quality/photoQualityAnalyzer';
import type { FileFacts, RawPixels } from '../camera/quality/photoQualityAnalyzer';
import { DEFAULT_QUALITY_THRESHOLDS, QUALITY_CRITERIA, QUALITY_OUTCOMES } from '../camera/quality/photoQualityTypes';
import type { CriterionResult, QualityCriterion, QualityOutcome, QualityThresholds } from '../camera/quality/photoQualityTypes';

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

// ---- synthetic images ------------------------------------------------------------------------------------------------
/** RGBA pixels where `shade(x, y)` is the gray level (0 to 255) of the pixel. */
function gray(width: number, height: number, shade: (x: number, y: number) => number, format = 'RGBA'): RawPixels {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const v = Math.max(0, Math.min(255, Math.round(shade(x, y))));
      const i = (y * width + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { data, width, height, pixelFormat: format };
}
const flat = (level: number, width = 64, height = 48) => gray(width, height, () => level);
/** A fine checkerboard between two levels: lots of edges, so high Laplacian variance. */
const checker = (low: number, high: number, cell = 2, width = 64, height = 48) =>
  gray(width, height, (x, y) => ((Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0 ? low : high));
/** A smooth horizontal ramp: no edges at all, so a Laplacian variance of about 0 (what a defocused image looks like). */
const ramp = (from: number, to: number, width = 64, height = 48) => gray(width, height, x => from + ((to - from) * x) / (width - 1));

const GOOD_FILE: FileFacts = { sizeBytes: 400000, widthPx: 1440, heightPx: 1920, hasJpegSignature: true };
/** Thresholds that make sharpness and resolution always pass, so a test can look at lighting alone. */
const LENIENT: QualityThresholds = { ...DEFAULT_QUALITY_THRESHOLDS, sharpness: { passMin: 0, needsMin: 0 } };

const find = (criteria: readonly CriterionResult[], criterion: QualityCriterion) => {
  const found = criteria.find(c => c.criterion === criterion);
  if (!found) throw new Error(`no ${criterion}`);
  return found;
};
const assess = (pixels: RawPixels | null, file: FileFacts = GOOD_FILE, thresholds?: QualityThresholds) =>
  assessPhotoQuality({ pixels, file, thresholds });
const lumaOf = (raw: RawPixels) => {
  const luma = toLuma(raw);
  if (!luma) throw new Error('unusable fixture');
  return luma;
};

// ---- vocabulary ------------------------------------------------------------------------------------------------------
describe('the vocabulary', () => {
  test('the four outcomes and the four approved criteria, and nothing else', () => {
    expect([...QUALITY_OUTCOMES]).toEqual(['passed', 'needsImprovement', 'failed', 'unableToCheck']);
    expect([...QUALITY_CRITERIA]).toEqual(['sharpness', 'lighting', 'resolution', 'fileValidity']);
    expect(QUALITY_CRITERIA).not.toContain('leafCoverage');
    expect(QUALITY_CRITERIA).not.toContain('diseaseVisibility');
  });

  test('the default thresholds are named provisional', () => {
    expect(DEFAULT_QUALITY_THRESHOLDS.version).toBe('provisional-1');
  });
});

// ---- pixels to grayscale ---------------------------------------------------------------------------------------------
describe('toLuma', () => {
  const RED = [255, 0, 0];
  const expected = Math.floor((77 * 255) / 256);
  const pixel = (format: string, bytes: number[]): RawPixels => ({ data: new Uint8Array(bytes), width: 1, height: 1, pixelFormat: format });

  test.each([
    ['RGBA', [255, 0, 0, 255]],
    ['BGRA', [0, 0, 255, 255]],
    ['ARGB', [255, 255, 0, 0]],
    ['ABGR', [255, 0, 0, 255]],
    ['RGBX', [255, 0, 0, 0]],
    ['BGRX', [0, 0, 255, 0]],
    ['XRGB', [0, 255, 0, 0]],
    ['XBGR', [0, 0, 0, 255]],
    ['RGB', [255, 0, 0]],
    ['BGR', [0, 0, 255]],
  ])('%s: red reads as the same luma whatever the byte order', (format, bytes) => {
    expect(RED).toEqual([255, 0, 0]);
    expect(toLuma(pixel(format, bytes))?.data[0]).toBe(expected);
  });

  test('white is 255 and black is 0', () => {
    expect(toLuma(pixel('RGBA', [255, 255, 255, 255]))?.data[0]).toBe(255);
    expect(toLuma(pixel('RGBA', [0, 0, 0, 255]))?.data[0]).toBe(0);
  });

  test('a padded row stride is honoured', () => {
    // 2 x 2 RGBA with 4 padding bytes per row: stride 12.
    const data = new Uint8Array([10, 10, 10, 255, 20, 20, 20, 255, 9, 9, 9, 9, 30, 30, 30, 255, 40, 40, 40, 255, 9, 9, 9, 9]);
    const luma = toLuma({ data, width: 2, height: 2, pixelFormat: 'RGBA', rowStride: 12 });
    expect(Array.from(luma?.data ?? [])).toEqual([10, 20, 30, 40]);
  });

  test.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'pixels' as never],
    ['zero width', { data: new Uint8Array(4), width: 0, height: 1, pixelFormat: 'RGBA' }],
    ['a fractional height', { data: new Uint8Array(40), width: 1, height: 1.5, pixelFormat: 'RGBA' }],
    ['a negative width', { data: new Uint8Array(40), width: -2, height: 1, pixelFormat: 'RGBA' }],
    ['NaN dimensions', { data: new Uint8Array(40), width: Number.NaN, height: 1, pixelFormat: 'RGBA' }],
    ['an unknown format', { data: new Uint8Array(4), width: 1, height: 1, pixelFormat: 'unknown' }],
    ['a made-up format', { data: new Uint8Array(4), width: 1, height: 1, pixelFormat: 'CMYK' }],
    ['a buffer that is too short', { data: new Uint8Array(15), width: 2, height: 2, pixelFormat: 'RGBA' }],
    ['a stride narrower than a row', { data: new Uint8Array(64), width: 2, height: 2, pixelFormat: 'RGBA', rowStride: 4 }],
    ['an absurd size', { data: new Uint8Array(4), width: 20000, height: 20000, pixelFormat: 'RGBA' }],
    ['no data', { data: undefined as never, width: 1, height: 1, pixelFormat: 'RGBA' }],
  ])('%s is not usable', (_name, raw) => {
    expect(toLuma(raw as RawPixels | null | undefined)).toBeNull();
  });
});

describe('downscaleLuma', () => {
  test('an image that already fits is returned as it is', () => {
    const image = lumaOf(flat(128, 100, 40));
    expect(downscaleLuma(image, 320)).toBe(image);
  });

  test('a larger image is block-averaged so its longest edge fits', () => {
    const out = downscaleLuma(lumaOf(flat(100, 640, 480)), 320);
    expect([out.width, out.height]).toEqual([320, 240]);
    expect(out.data.every(v => v === 100)).toBe(true);
  });

  test('blocks are averaged', () => {
    const image = lumaOf(gray(4, 2, x => (x < 2 ? 0 : 200)));
    const out = downscaleLuma(image, 2);
    expect([out.width, out.height]).toEqual([2, 1]);
    expect(Array.from(out.data)).toEqual([0, 200]);
    const mixed = downscaleLuma(lumaOf(gray(2, 2, (x, y) => (x === 0 && y === 0 ? 100 : 0))), 1);
    expect(Array.from(mixed.data)).toEqual([25]);
  });

  test('a very thin image keeps at least one row', () => {
    const out = downscaleLuma(lumaOf(flat(50, 1000, 10)), 100);
    expect([out.width, out.height]).toEqual([100, 1]);
  });

  test('a bad limit leaves the image alone', () => {
    const image = lumaOf(flat(128, 40, 40));
    expect(downscaleLuma(image, Number.NaN)).toBe(image);
    expect(downscaleLuma(image, 0)).toBe(image);
  });
});

// ---- sharpness -------------------------------------------------------------------------------------------------------
describe('sharpness (Focus and Blur Detection combined)', () => {
  test('a flat image has no Laplacian variance, a ramp has none either, and an image smaller than 3 x 3 has no value', () => {
    expect(laplacianVariance(lumaOf(flat(120, 10, 10)))).toBe(0);
    expect(laplacianVariance(lumaOf(ramp(60, 180, 32, 32)))).toBeLessThan(1); // integer rounding only
    expect(laplacianVariance(lumaOf(flat(128, 2, 10)))).toBeNull();
    expect(laplacianVariance(lumaOf(flat(128, 10, 2)))).toBeNull();
  });

  test('a detailed image measures higher than a blurred one, and the measure ignores overall brightness', () => {
    const sharp = laplacianVariance(lumaOf(checker(80, 170)));
    const soft = laplacianVariance(lumaOf(checker(120, 130)));
    const brighter = laplacianVariance(lumaOf(checker(100, 190)));
    expect(sharp).not.toBeNull();
    expect(soft).not.toBeNull();
    expect(sharp as number).toBeGreaterThan(soft as number);
    expect(brighter).toBeCloseTo(sharp as number, 6);
  });

  test('a sharp image passes, a smooth one fails as blurry', () => {
    const sharp = find(assess(checker(80, 170)).criteria, 'sharpness');
    expect(sharp).toMatchObject({ outcome: 'passed', reason: 'ok' });
    const blurry = find(assess(ramp(60, 180)).criteria, 'sharpness');
    expect(blurry).toMatchObject({ outcome: 'failed', reason: 'blurry' });
    expect(blurry.value as number).toBeLessThan(1);
  });

  test('the boundaries: at passMin it passes, between the two it needs improvement, below needsMin it fails', () => {
    const fixture = checker(100, 140, 2);
    const v = laplacianVariance(lumaOf(fixture)) as number;
    const at = (passMin: number, needsMin: number) =>
      find(assess(fixture, GOOD_FILE, { ...DEFAULT_QUALITY_THRESHOLDS, sharpness: { passMin, needsMin } }).criteria, 'sharpness');
    expect(at(v, v - 1).outcome).toBe('passed');
    expect(at(v + 1, v).outcome).toBe('needsImprovement');
    expect(at(v + 1, v).reason).toBe('soft');
    expect(at(v + 2, v + 1).outcome).toBe('failed');
  });

  test('a large photo is analysed on a downscaled copy and the sizes are recorded', () => {
    const result = assess(checker(80, 170, 8, 640, 480));
    expect(result.measurements.analysedWidth).toBe(320);
    expect(result.measurements.analysedHeight).toBe(240);
    expect(result.measurements.laplacianVariance).not.toBeNull();
  });

  test('unreadable pixels mean the check did not run, never a pass', () => {
    const result = assess(null);
    expect(find(result.criteria, 'sharpness')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable', value: null });
  });
});

// ---- lighting --------------------------------------------------------------------------------------------------------
describe('lighting and exposure', () => {
  const lighting = (raw: RawPixels) => find(assess(raw, GOOD_FILE, LENIENT).criteria, 'lighting');

  test('a well lit image passes', () => {
    expect(lighting(flat(128))).toMatchObject({ outcome: 'passed', reason: 'ok', value: 128 });
  });

  test.each([
    [45, 'needsImprovement', 'dim'],
    [10, 'failed', 'dark'],
    [210, 'needsImprovement', 'bright'],
    [240, 'failed', 'overexposed'],
  ] as const)('a flat image at level %i is %s (%s)', (level, outcome, reason) => {
    expect(lighting(flat(level))).toMatchObject({ outcome, reason });
  });

  test('the brightness boundaries', () => {
    const t = DEFAULT_QUALITY_THRESHOLDS.lighting;
    expect(lighting(flat(t.meanPassMin)).outcome).toBe('passed');
    expect(lighting(flat(t.meanPassMin - 1)).outcome).toBe('needsImprovement');
    expect(lighting(flat(t.meanNeedsMin)).outcome).toBe('needsImprovement');
    expect(lighting(flat(t.meanNeedsMin - 1)).outcome).toBe('failed');
    expect(lighting(flat(t.meanPassMax)).outcome).toBe('passed');
    expect(lighting(flat(t.meanPassMax + 1)).outcome).toBe('needsImprovement');
    expect(lighting(flat(t.meanNeedsMax)).outcome).toBe('needsImprovement');
    expect(lighting(flat(t.meanNeedsMax + 1)).outcome).toBe('failed');
  });

  test('crushed shadows alone lower the result even when the average is fine', () => {
    // 15% of the columns are black, the rest mid gray: mean about 109, dark fraction 0.15.
    const some = gray(100, 10, x => (x < 15 ? 0 : 128));
    expect(lighting(some)).toMatchObject({ outcome: 'needsImprovement', reason: 'dim' });
    // 40% black.
    const many = gray(100, 10, x => (x < 40 ? 0 : 160));
    expect(lighting(many)).toMatchObject({ outcome: 'failed', reason: 'dark' });
  });

  test('blown highlights alone lower the result even when the average is fine', () => {
    const some = gray(100, 10, x => (x < 15 ? 255 : 100));
    expect(lighting(some)).toMatchObject({ outcome: 'needsImprovement', reason: 'bright' });
    const many = gray(100, 10, x => (x < 40 ? 255 : 100));
    expect(lighting(many)).toMatchObject({ outcome: 'failed', reason: 'overexposed' });
  });

  test('lightingStats counts the tails', () => {
    const stats = lightingStats(lumaOf(gray(4, 1, x => [0, 100, 200, 255][x])), 16, 240);
    expect(stats.meanLuma).toBeCloseTo(138.75, 5);
    expect(stats.darkFraction).toBe(0.25);
    expect(stats.brightFraction).toBe(0.25);
  });

  test('unreadable pixels mean the check did not run', () => {
    expect(find(assess(null).criteria, 'lighting')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable' });
  });
});

// ---- resolution ------------------------------------------------------------------------------------------------------
describe('image resolution', () => {
  const resolution = (widthPx: number | null | undefined, heightPx: number | null | undefined) =>
    find(assess(flat(64), { ...GOOD_FILE, widthPx, heightPx }).criteria, 'resolution');

  test('the short edge decides, whatever the orientation', () => {
    expect(resolution(1440, 1920)).toMatchObject({ outcome: 'passed', reason: 'ok', value: 1440 });
    expect(resolution(1920, 1440)).toMatchObject({ outcome: 'passed', value: 1440 });
    expect(resolution(1088, 1920)).toMatchObject({ outcome: 'passed', value: 1088 });
  });

  test('the boundaries', () => {
    const t = DEFAULT_QUALITY_THRESHOLDS.resolution;
    expect(resolution(t.passMinShortEdge, 4000).outcome).toBe('passed');
    expect(resolution(t.passMinShortEdge - 1, 4000)).toMatchObject({ outcome: 'needsImprovement', reason: 'small' });
    expect(resolution(t.needsMinShortEdge, 4000).outcome).toBe('needsImprovement');
    expect(resolution(t.needsMinShortEdge - 1, 4000)).toMatchObject({ outcome: 'failed', reason: 'tooSmall' });
  });

  test.each([
    [undefined, 1920],
    [1440, null],
    [0, 1920],
    [-5, 1920],
    [1440.5, 1920],
    [Number.NaN, 1920],
  ])('unusable dimensions (%s, %s) mean the check did not run', (w, h) => {
    expect(resolution(w as number, h as number)).toMatchObject({ outcome: 'unableToCheck', reason: 'missing', value: null });
  });
});

// ---- file validity ---------------------------------------------------------------------------------------------------
describe('file validity', () => {
  const validity = (file: FileFacts) => find(assess(flat(64), file).criteria, 'fileValidity');

  test('a file whose size, dimensions and signature are all known and good passes', () => {
    expect(validity(GOOD_FILE)).toMatchObject({ outcome: 'passed', reason: 'ok', value: null });
  });

  test.each([
    ['an empty file', { ...GOOD_FILE, sizeBytes: 0 }],
    ['a negative size', { ...GOOD_FILE, sizeBytes: -1 }],
    ['no JPEG signature', { ...GOOD_FILE, hasJpegSignature: false }],
    ['a zero width', { ...GOOD_FILE, widthPx: 0 }],
    ['a fractional height', { ...GOOD_FILE, heightPx: 10.5 }],
  ])('%s fails', (_name, file) => {
    expect(validity(file)).toMatchObject({ outcome: 'failed', reason: 'invalidFile' });
  });

  test.each([
    ['nothing known', {}],
    ['size unknown', { ...GOOD_FILE, sizeBytes: null }],
    ['signature unknown', { ...GOOD_FILE, hasJpegSignature: null }],
    ['dimensions unknown', { ...GOOD_FILE, widthPx: undefined, heightPx: undefined }],
  ])('%s: the check did not run, and the file is never called valid on missing evidence', (_name, file) => {
    expect(validity(file as FileFacts)).toMatchObject({ outcome: 'unableToCheck', reason: 'missing' });
  });

  test('an invalid file still gets its pixels assessed (the criteria are independent)', () => {
    const result = assess(checker(80, 170), { ...GOOD_FILE, hasJpegSignature: false });
    expect(find(result.criteria, 'fileValidity').outcome).toBe('failed');
    expect(find(result.criteria, 'sharpness').outcome).toBe('passed');
    expect(result.outcome).toBe('failed');
  });
});

// ---- the overall outcome ---------------------------------------------------------------------------------------------
describe('the overall outcome', () => {
  const of = (...outcomes: QualityOutcome[]) =>
    overallOutcome(outcomes.map((outcome, i) => ({ criterion: QUALITY_CRITERIA[i % 4], outcome, reason: 'ok', value: null })));

  test('is the worst criterion: failed, then needsImprovement, then unableToCheck, then passed', () => {
    expect(of('passed', 'passed', 'passed', 'passed')).toBe('passed');
    expect(of('passed', 'needsImprovement', 'passed', 'passed')).toBe('needsImprovement');
    expect(of('needsImprovement', 'failed', 'passed', 'passed')).toBe('failed');
    expect(of('passed', 'unableToCheck', 'passed', 'passed')).toBe('unableToCheck');
    expect(of('unableToCheck', 'needsImprovement', 'passed', 'passed')).toBe('needsImprovement');
    expect(of('unableToCheck', 'failed', 'passed', 'passed')).toBe('failed');
  });

  test('no criteria at all is unableToCheck, never passed', () => {
    expect(overallOutcome([])).toBe('unableToCheck');
  });

  test('a photo that is good in every respect passes', () => {
    const result = assess(checker(80, 170));
    expect(result.outcome).toBe('passed');
    expect(result.criteria.every(c => c.outcome === 'passed')).toBe(true);
  });

  test('each of the four outcomes is reachable end to end', () => {
    expect(assess(checker(80, 170)).outcome).toBe('passed');
    expect(assess(checker(80, 170), { ...GOOD_FILE, widthPx: 600, heightPx: 800 }).outcome).toBe('needsImprovement');
    expect(assess(ramp(60, 180)).outcome).toBe('failed');
    expect(assess(null).outcome).toBe('unableToCheck');
  });

  test('missing pixels with a perfectly good file are not a pass, and NO criterion is shown as passed (the file could not be opened)', () => {
    const result = assess(null, GOOD_FILE);
    expect(result.outcome).toBe('unableToCheck');
    expect(find(result.criteria, 'fileValidity')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable' });
    expect(find(result.criteria, 'resolution')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable', value: null });
    expect(result.criteria.map(c => c.outcome)).toEqual(['unableToCheck', 'unableToCheck', 'unableToCheck', 'unableToCheck']);
  });
});

// ---- result shape, determinism and robustness --------------------------------------------------------------------------
describe('the result', () => {
  test('has one entry per approved criterion, in order, and names its thresholds', () => {
    const result = assess(checker(80, 170));
    expect(result.criteria.map(c => c.criterion)).toEqual([...QUALITY_CRITERIA]);
    expect(result.thresholdsVersion).toBe(DEFAULT_QUALITY_THRESHOLDS.version);
    expect(result.measurements.shortEdge).toBe(1440);
    expect(result.measurements.meanLuma).toBeCloseTo(125, 0);
  });

  test('is deterministic and does not modify its input', () => {
    const pixels = checker(80, 170);
    const before = Array.from(pixels.data as Uint8Array);
    const first = assess(pixels);
    const second = assess(pixels);
    expect(second).toEqual(first);
    expect(Array.from(pixels.data as Uint8Array)).toEqual(before);
  });

  test('custom thresholds are used and their version is recorded', () => {
    const custom: QualityThresholds = { ...DEFAULT_QUALITY_THRESHOLDS, version: 'test-set', sharpness: { passMin: 1e9, needsMin: 1e8 } };
    const result = assess(checker(80, 170), GOOD_FILE, custom);
    expect(result.thresholdsVersion).toBe('test-set');
    expect(find(result.criteria, 'sharpness').outcome).toBe('failed');
  });

  test('a bad analysis size falls back to a safe one', () => {
    const result = assess(checker(80, 170, 8, 640, 480), GOOD_FILE, { ...DEFAULT_QUALITY_THRESHOLDS, analysisMaxEdge: Number.NaN });
    expect(result.measurements.analysedWidth).toBe(320);
  });

  test('never throws on garbage and then reports that nothing could be checked', () => {
    const throwing = {
      get width(): number {
        throw new Error('boom');
      },
      height: 1,
      data: new Uint8Array(4),
      pixelFormat: 'RGBA',
    } as unknown as RawPixels;
    const garbage: unknown[] = [
      {},
      { file: null, pixels: 'x' },
      { file: 5, pixels: 5 },
      { file: GOOD_FILE, pixels: throwing },
      { file: GOOD_FILE, pixels: { data: [Number.NaN, Number.NaN, Number.NaN, 1], width: 1, height: 1, pixelFormat: 'RGBA' } },
      undefined,
      null,
    ];
    for (const input of garbage) {
      let result: ReturnType<typeof assessPhotoQuality> | undefined;
      expect(() => {
        result = assessPhotoQuality(input as never);
      }).not.toThrow();
      expect(result?.criteria).toHaveLength(4);
      expect(QUALITY_OUTCOMES).toContain(result?.outcome);
    }
    expect(assessPhotoQuality({ file: GOOD_FILE, pixels: throwing }).outcome).toBe('unableToCheck');
    expect(assessPhotoQuality(undefined as never).outcome).toBe('unableToCheck');
  });
});

// ---- purity ----------------------------------------------------------------------------------------------------------
describe('purity', () => {
  const dir = path.join(__dirname, '..', 'camera', 'quality');
  const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  test.each(['photoQualityAnalyzer.ts', 'photoQualityTypes.ts'])('%s imports no React, native module, port, session or clock', file => {
    const text = code(fs.readFileSync(path.join(dir, file), 'utf8'));
    expect(text).not.toMatch(/from\s+'(react|react-native|react-native-[^']*|react-i18next|i18next)'/);
    expect(text).not.toMatch(/from\s+'[^']*(capture\/|ports|session|services\/)[^']*'/);
    expect(text).not.toMatch(/\b(Date\.now|new Date|Math\.random|setTimeout|fetch)\b/);
  });

  test('the criteria list contains no Leaf Coverage or Disease Visibility anywhere in the model', () => {
    const text = fs.readFileSync(path.join(dir, 'photoQualityTypes.ts'), 'utf8');
    expect(code(text)).not.toMatch(/leafCoverage|diseaseVisibility/i);
  });
});

// ---- corrupted, truncated and unreadable images (the resolution and file-validity rules) --------------------------------------
describe('an image that cannot be opened never looks as if it passed', () => {
  /** What each kind of damaged photo looks like to the analyzer: the capture facts are fine, the pixels are unusable. */
  const UNREADABLE: [string, RawPixels | null][] = [
    ['no pixels at all (the decoder failed)', null],
    ['a truncated buffer', { ...flat(128), data: new Uint8Array(10) }],
    ['an unknown pixel format', { ...flat(128), pixelFormat: 'unknown' }],
    ['zero dimensions', { ...flat(128), width: 0 }],
    ['non-numeric dimensions', { ...flat(128), width: Number.NaN }],
  ];

  test.each(UNREADABLE)('%s: resolution is NOT passed even though the capture metadata says 1440 x 1920', (_name, pixels) => {
    const result = assess(pixels, GOOD_FILE);
    expect(find(result.criteria, 'resolution')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable', value: null });
    expect(result.measurements.shortEdge).toBeNull();
  });

  test.each(UNREADABLE)('%s: sharpness, lighting, resolution and file validity are all unable to check, and the overall result is not a pass', (_name, pixels) => {
    const result = assess(pixels, GOOD_FILE);
    expect(result.criteria.map(c => c.outcome)).toEqual(['unableToCheck', 'unableToCheck', 'unableToCheck', 'unableToCheck']);
    expect(result.outcome).toBe('unableToCheck');
    expect(find(result.criteria, 'fileValidity')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable' });
  });

  test('a TRUNCATED JPEG (a valid signature and a size, but it cannot be decoded) is not called valid and shows no green badge anywhere', () => {
    const truncated: FileFacts = { sizeBytes: 100, widthPx: 1440, heightPx: 1920, hasJpegSignature: true };
    const result = assess(null, truncated);
    expect(find(result.criteria, 'fileValidity')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable' });
    expect(result.criteria.some(c => c.outcome === 'passed')).toBe(false);
    expect(result.outcome).toBe('unableToCheck');
  });

  test('a file that is not a JPEG fails the file validity (the rule is not weakened) and its other criteria are unable to check', () => {
    const garbage: FileFacts = { sizeBytes: 13, widthPx: 1440, heightPx: 1920, hasJpegSignature: false };
    const result = assess(null, garbage);
    expect(find(result.criteria, 'fileValidity')).toMatchObject({ outcome: 'failed', reason: 'invalidFile' });
    expect(find(result.criteria, 'resolution').outcome).toBe('unableToCheck');
    expect(find(result.criteria, 'sharpness').outcome).toBe('unableToCheck');
    expect(find(result.criteria, 'lighting').outcome).toBe('unableToCheck');
    expect(result.outcome).toBe('failed');
    expect(result.criteria.some(c => c.outcome === 'passed')).toBe(false);
  });

  test('an empty file fails too, whatever the pixels say', () => {
    expect(find(assess(null, { ...GOOD_FILE, sizeBytes: 0 }).criteria, 'fileValidity').outcome).toBe('failed');
    expect(find(assess(checker(80, 170), { ...GOOD_FILE, sizeBytes: 0 }).criteria, 'fileValidity').outcome).toBe('failed');
  });

  test('over every combination of file facts, an unreadable image has NO passed criterion', () => {
    const sizes = [undefined, null, 0, 100, 400000];
    const dims = [undefined, null, 0, 1440, 1920];
    const signatures = [undefined, null, false, true];
    for (const sizeBytes of sizes) {
      for (const widthPx of dims) {
        for (const hasJpegSignature of signatures) {
          const result = assess(null, { sizeBytes, widthPx, heightPx: 1920, hasJpegSignature });
          expect([JSON.stringify({ sizeBytes, widthPx, hasJpegSignature }), result.criteria.some(c => c.outcome === 'passed')]).toEqual([
            JSON.stringify({ sizeBytes, widthPx, hasJpegSignature }),
            false,
          ]);
          expect(result.outcome === 'failed' || result.outcome === 'unableToCheck').toBe(true);
        }
      }
    }
  });

  test('when the image CAN be read, the resolution comes from the decoded size of the file, not from the capture metadata', () => {
    const decoded800x600: RawPixels = { ...checker(80, 170), sourceWidth: 800, sourceHeight: 600 };
    const result = assess(decoded800x600, GOOD_FILE); // the metadata claims 1440 x 1920
    expect(find(result.criteria, 'resolution')).toMatchObject({ outcome: 'needsImprovement', reason: 'small', value: 600 });
    expect(result.measurements.shortEdge).toBe(600);
  });

  test('a decoded size that is large enough passes the resolution even if the metadata disagrees', () => {
    const decoded: RawPixels = { ...checker(80, 170), sourceWidth: 1920, sourceHeight: 1440 };
    expect(find(assess(decoded, { ...GOOD_FILE, widthPx: 100, heightPx: 100 }).criteria, 'resolution')).toMatchObject({ outcome: 'passed', value: 1440 });
  });

  test('an invalid decoded size falls back to the capture metadata, but only for an image that could be read', () => {
    const readable: RawPixels = { ...checker(80, 170), sourceWidth: 0, sourceHeight: 0 };
    expect(find(assess(readable, GOOD_FILE).criteria, 'resolution')).toMatchObject({ outcome: 'passed', value: 1440 });
  });

  test('a readable image with no size anywhere is unable to check the resolution (missing, not unreadable)', () => {
    expect(find(assess(checker(80, 170), {}).criteria, 'resolution')).toMatchObject({ outcome: 'unableToCheck', reason: 'missing' });
  });

  test('a good, readable photo still passes all four criteria (the stricter rules do not break the normal case)', () => {
    const result = assess({ ...checker(80, 170), sourceWidth: 1440, sourceHeight: 1920 }, GOOD_FILE);
    expect(result.outcome).toBe('passed');
    expect(result.criteria.map(c => c.outcome)).toEqual(['passed', 'passed', 'passed', 'passed']);
  });
});
