import { DEFAULT_QUALITY_THRESHOLDS, QUALITY_CRITERIA } from './photoQualityTypes';
import type {
  CriterionResult,
  PhotoQualityResult,
  QualityMeasurements,
  QualityOutcome,
  QualityThresholds,
} from './photoQualityTypes';

/**
 * The photo quality ANALYZER (Camera module, Step 3, Image Quality Check, phase 1). PURE and deterministic: plain numbers
 * and typed arrays in, a plain result out. No React, no native module, no file access, no clock, no randomness, no
 * i18n. It never throws: anything it cannot use becomes an `unableToCheck` criterion, never a pass.
 *
 * The native image library (a later phase) loads a photo, downsizes it and hands the raw pixels to `assessPhotoQuality`
 * together with the file facts the capture pipeline already verified. This file does the arithmetic only.
 *
 * ALGORITHMS (all on a small grayscale copy, so cost is bounded whatever the photo size):
 * - luma: `Y = (77 R + 150 G + 29 B) / 256` per pixel;
 * - downscale: block average by a whole factor so the longest edge is at most `analysisMaxEdge`;
 * - sharpness: variance of the 4-neighbour Laplacian over the interior pixels (a standard focus measure; blur lowers it);
 * - lighting: mean luma plus the fraction of crushed-dark and blown-bright pixels;
 * - resolution: the short edge of the stored photo;
 * - file validity: size, dimensions and JPEG signature as the capture pipeline verified them.
 *
 * LIMITS, stated plainly. The thresholds are provisional (see `photoQualityTypes.ts`). The sharpness measure also reads
 * a plain, textureless subject as soft, and the lighting measure reads a scene that is mostly black or white as badly
 * lit. This is a technical screen, not a judgement of whether the leaf or its symptoms are visible.
 */

export type RawPixelFormat =
  | 'ARGB'
  | 'BGRA'
  | 'ABGR'
  | 'RGBA'
  | 'XRGB'
  | 'BGRX'
  | 'XBGR'
  | 'RGBX'
  | 'RGB'
  | 'BGR'
  | 'unknown';

/** Raw pixels as the image library returns them. `pixelFormat` is the literal byte order in memory. */
export interface RawPixels {
  data: ArrayLike<number>;
  width: number;
  height: number;
  pixelFormat: RawPixelFormat | string;
  /** Bytes per row when rows are padded. Defaults to `width * bytesPerPixel`. */
  rowStride?: number;
  /**
   * The size of the image as it was DECODED from the file, before any downscaling. This is the only genuine evidence of the
   * photo's real resolution: the pixels above are a small copy. When it is absent the capture metadata is used instead.
   */
  sourceWidth?: number;
  sourceHeight?: number;
}

/** One 8-bit grayscale image, row by row. */
export interface LumaImage {
  data: Uint8Array;
  width: number;
  height: number;
}

/** What the capture pipeline already knows about the stored file. Every field may be unknown. */
export interface FileFacts {
  sizeBytes?: number | null;
  widthPx?: number | null;
  heightPx?: number | null;
  /** True when the file starts with the JPEG signature FF D8 FF. */
  hasJpegSignature?: boolean | null;
}

export interface AssessInput {
  file: FileFacts;
  /** The decoded, ideally already downscaled, pixels. `null` when they could not be obtained. */
  pixels: RawPixels | null;
  /** Defaults to `DEFAULT_QUALITY_THRESHOLDS`. */
  thresholds?: QualityThresholds;
}

interface Layout {
  bytes: number;
  r: number;
  g: number;
  b: number;
}

const LAYOUTS: Readonly<Record<string, Layout>> = {
  RGBA: { bytes: 4, r: 0, g: 1, b: 2 },
  RGBX: { bytes: 4, r: 0, g: 1, b: 2 },
  BGRA: { bytes: 4, r: 2, g: 1, b: 0 },
  BGRX: { bytes: 4, r: 2, g: 1, b: 0 },
  ARGB: { bytes: 4, r: 1, g: 2, b: 3 },
  XRGB: { bytes: 4, r: 1, g: 2, b: 3 },
  ABGR: { bytes: 4, r: 3, g: 2, b: 1 },
  XBGR: { bytes: 4, r: 3, g: 2, b: 1 },
  RGB: { bytes: 3, r: 0, g: 1, b: 2 },
  BGR: { bytes: 3, r: 2, g: 1, b: 0 },
};

/** Bytes per pixel of a raw pixel format, or `null` when the format is unknown. */
export function bytesPerPixel(pixelFormat: string): number | null {
  const layout = LAYOUTS[pixelFormat];
  return layout ? layout.bytes : null;
}

/** A guard against an absurd allocation from bad input: far above any real analysed or stored photo. */
const MAX_PIXELS = 64_000_000;

const OUTCOME_RANK: Readonly<Record<QualityOutcome, number>> = {
  passed: 0,
  unableToCheck: 1,
  needsImprovement: 2,
  failed: 3,
};

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/**
 * Converts raw pixels to grayscale. Returns `null` for anything unusable: a missing or unknown format, non-positive or
 * fractional dimensions, a buffer too short for them, or an absurd size.
 */
export function toLuma(raw: RawPixels | null | undefined): LumaImage | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const layout = typeof raw.pixelFormat === 'string' ? LAYOUTS[raw.pixelFormat] : undefined;
  const { width, height, data } = raw;
  if (!layout || !isPositiveInt(width) || !isPositiveInt(height) || !data || typeof data.length !== 'number') {
    return null;
  }
  if (width * height > MAX_PIXELS) {
    return null;
  }
  const stride = raw.rowStride === undefined ? width * layout.bytes : raw.rowStride;
  if (!isPositiveInt(stride) || stride < width * layout.bytes) {
    return null;
  }
  if (data.length < stride * (height - 1) + width * layout.bytes) {
    return null;
  }
  const out = new Uint8Array(width * height);
  let o = 0;
  for (let y = 0; y < height; y += 1) {
    let i = y * stride;
    for (let x = 0; x < width; x += 1) {
      out[o] = Math.floor((77 * data[i + layout.r] + 150 * data[i + layout.g] + 29 * data[i + layout.b]) / 256);
      o += 1;
      i += layout.bytes;
    }
  }
  return { data: out, width, height };
}

/** Box-averages the image by a whole factor so its longest edge is at most `maxEdge`. Returns the input when it already fits. */
export function downscaleLuma(image: LumaImage, maxEdge: number): LumaImage {
  const longest = Math.max(image.width, image.height);
  if (!Number.isFinite(maxEdge) || maxEdge < 1 || longest <= maxEdge) {
    return image;
  }
  const factor = Math.ceil(longest / maxEdge);
  const width = Math.max(1, Math.floor(image.width / factor));
  const height = Math.max(1, Math.floor(image.height / factor));
  const out = new Uint8Array(width * height);
  const area = factor * factor;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let dy = 0; dy < factor; dy += 1) {
        const row = (y * factor + dy) * image.width + x * factor;
        for (let dx = 0; dx < factor; dx += 1) {
          sum += image.data[row + dx];
        }
      }
      out[y * width + x] = Math.round(sum / area);
    }
  }
  return { data: out, width, height };
}

/** Variance of the 4-neighbour Laplacian over the interior pixels. `null` when the image is smaller than 3 x 3. */
export function laplacianVariance(image: LumaImage): number | null {
  const { data, width, height } = image;
  if (width < 3 || height < 3) {
    return null;
  }
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const laplacian = 4 * data[i] - data[i - 1] - data[i + 1] - data[i - width] - data[i + width];
      sum += laplacian;
      sumSquares += laplacian * laplacian;
      count += 1;
    }
  }
  const mean = sum / count;
  return Math.max(0, sumSquares / count - mean * mean);
}

export interface LightingStats {
  meanLuma: number;
  darkFraction: number;
  brightFraction: number;
}

/** Mean luma and the fractions of pixels below `darkLevel` and above `brightLevel`. */
export function lightingStats(image: LumaImage, darkLevel: number, brightLevel: number): LightingStats {
  const { data } = image;
  let sum = 0;
  let dark = 0;
  let bright = 0;
  for (let i = 0; i < data.length; i += 1) {
    const value = data[i];
    sum += value;
    if (value < darkLevel) {
      dark += 1;
    } else if (value > brightLevel) {
      bright += 1;
    }
  }
  return { meanLuma: sum / data.length, darkFraction: dark / data.length, brightFraction: bright / data.length };
}

/** The worst outcome, ranked failed, needsImprovement, unableToCheck, passed. No criteria at all is `unableToCheck`. */
export function overallOutcome(criteria: readonly CriterionResult[]): QualityOutcome {
  if (criteria.length === 0) {
    return 'unableToCheck';
  }
  let worst: QualityOutcome = 'passed';
  for (const criterion of criteria) {
    if (OUTCOME_RANK[criterion.outcome] > OUTCOME_RANK[worst]) {
      worst = criterion.outcome;
    }
  }
  return worst;
}

function unable(criterion: CriterionResult['criterion'], reason: 'unreadable' | 'missing'): CriterionResult {
  return { criterion, outcome: 'unableToCheck', reason, value: null };
}

function assessSharpness(variance: number | null, thresholds: QualityThresholds): CriterionResult {
  if (variance === null || !Number.isFinite(variance)) {
    return unable('sharpness', 'unreadable');
  }
  const { passMin, needsMin } = thresholds.sharpness;
  if (variance >= passMin) {
    return { criterion: 'sharpness', outcome: 'passed', reason: 'ok', value: variance };
  }
  if (variance >= needsMin) {
    return { criterion: 'sharpness', outcome: 'needsImprovement', reason: 'soft', value: variance };
  }
  return { criterion: 'sharpness', outcome: 'failed', reason: 'blurry', value: variance };
}

function assessLighting(stats: LightingStats | null, thresholds: QualityThresholds): CriterionResult {
  if (stats === null) {
    return unable('lighting', 'unreadable');
  }
  const t = thresholds.lighting;
  const { meanLuma, darkFraction, brightFraction } = stats;
  const make = (outcome: QualityOutcome, reason: CriterionResult['reason']): CriterionResult => ({
    criterion: 'lighting',
    outcome,
    reason,
    value: meanLuma,
  });
  if (meanLuma < t.meanNeedsMin || darkFraction > t.clipNeedsMax) {
    // Crushed shadows decide it when the clipped share is the cause, otherwise the overall brightness does.
    return make('failed', 'dark');
  }
  if (meanLuma > t.meanNeedsMax || brightFraction > t.clipNeedsMax) {
    return make('failed', 'overexposed');
  }
  const darkSide = meanLuma < t.meanPassMin || darkFraction > t.clipPassMax;
  const brightSide = meanLuma > t.meanPassMax || brightFraction > t.clipPassMax;
  if (!darkSide && !brightSide) {
    return make('passed', 'ok');
  }
  if (darkSide && brightSide) {
    return make('needsImprovement', darkFraction >= brightFraction ? 'dim' : 'bright');
  }
  return make('needsImprovement', darkSide ? 'dim' : 'bright');
}

/**
 * The photo's real dimensions, or `null` when nothing genuinely establishes them. They count ONLY when the image itself could
 * be read: the size the decoder reported for the file (`sourceWidth` x `sourceHeight`) when the pixels carry it, otherwise the
 * size recorded at capture. If the pixels could not be read, the capture metadata is a claim about a file nobody could open,
 * so it is not evidence and `null` is returned (a damaged or truncated photo can never look like it passed the resolution check).
 */
function verifiedDimensions(pixels: RawPixels | null | undefined, readable: boolean, file: FileFacts): { width: number; height: number } | null {
  if (!readable) {
    return null;
  }
  if (isPositiveInt(pixels?.sourceWidth) && isPositiveInt(pixels?.sourceHeight)) {
    return { width: pixels.sourceWidth, height: pixels.sourceHeight };
  }
  if (isPositiveInt(file.widthPx) && isPositiveInt(file.heightPx)) {
    return { width: file.widthPx, height: file.heightPx };
  }
  return null;
}

function assessResolution(dimensions: { width: number; height: number } | null, readable: boolean, thresholds: QualityThresholds): CriterionResult {
  if (dimensions === null) {
    return unable('resolution', readable ? 'missing' : 'unreadable');
  }
  const shortEdge = Math.min(dimensions.width, dimensions.height);
  const { passMinShortEdge, needsMinShortEdge } = thresholds.resolution;
  if (shortEdge >= passMinShortEdge) {
    return { criterion: 'resolution', outcome: 'passed', reason: 'ok', value: shortEdge };
  }
  if (shortEdge >= needsMinShortEdge) {
    return { criterion: 'resolution', outcome: 'needsImprovement', reason: 'small', value: shortEdge };
  }
  return { criterion: 'resolution', outcome: 'failed', reason: 'tooSmall', value: shortEdge };
}

/**
 * Passed only when every fact is known and good AND the image could actually be opened (`readable`). Any known violation
 * fails it. A file whose facts look fine but whose pixels could not be read (a truncated or damaged JPEG that still starts
 * with the right signature) is NOT called valid: it is `unableToCheck` with the reason `unreadable`, so it is never shown
 * beside a green badge. Facts that are simply unknown make the check `unableToCheck` too: a file is never called valid on
 * missing evidence.
 */
function assessFileValidity(file: FileFacts, readable: boolean): CriterionResult {
  const { sizeBytes, widthPx, heightPx, hasJpegSignature } = file;
  const violated =
    (typeof sizeBytes === 'number' && !(sizeBytes > 0)) ||
    (typeof widthPx === 'number' && !isPositiveInt(widthPx)) ||
    (typeof heightPx === 'number' && !isPositiveInt(heightPx)) ||
    hasJpegSignature === false;
  if (violated) {
    return { criterion: 'fileValidity', outcome: 'failed', reason: 'invalidFile', value: null };
  }
  const known =
    typeof sizeBytes === 'number' && isPositiveInt(widthPx) && isPositiveInt(heightPx) && hasJpegSignature === true;
  if (!known) {
    return unable('fileValidity', 'missing');
  }
  return readable ? { criterion: 'fileValidity', outcome: 'passed', reason: 'ok', value: null } : unable('fileValidity', 'unreadable');
}

function emptyMeasurements(): QualityMeasurements {
  return {
    analysedWidth: null,
    analysedHeight: null,
    laplacianVariance: null,
    meanLuma: null,
    darkFraction: null,
    brightFraction: null,
    shortEdge: null,
  };
}

function usableThresholds(candidate: QualityThresholds | undefined): QualityThresholds {
  const t = candidate ?? DEFAULT_QUALITY_THRESHOLDS;
  const edge = Number.isFinite(t.analysisMaxEdge) && t.analysisMaxEdge >= 8 ? Math.floor(t.analysisMaxEdge) : 320;
  return edge === t.analysisMaxEdge ? t : { ...t, analysisMaxEdge: edge };
}

function allUnable(thresholds: QualityThresholds): PhotoQualityResult {
  const criteria = QUALITY_CRITERIA.map(criterion => unable(criterion, 'unreadable'));
  return { outcome: 'unableToCheck', criteria, measurements: emptyMeasurements(), thresholdsVersion: thresholds.version };
}

/**
 * Assesses one photo. Always returns one result per criterion, in `QUALITY_CRITERIA` order, and never throws: if
 * anything unexpected happens every criterion is `unableToCheck`.
 */
export function assessPhotoQuality(input: AssessInput): PhotoQualityResult {
  const thresholds = usableThresholds(input?.thresholds);
  try {
    const file: FileFacts = input?.file ?? {};
    const measurements = emptyMeasurements();

    const luma = toLuma(input?.pixels);
    let variance: number | null = null;
    let lighting: LightingStats | null = null;
    if (luma) {
      const small = downscaleLuma(luma, thresholds.analysisMaxEdge);
      variance = laplacianVariance(small);
      lighting = lightingStats(small, thresholds.lighting.darkLevel, thresholds.lighting.brightLevel);
      measurements.analysedWidth = small.width;
      measurements.analysedHeight = small.height;
      measurements.laplacianVariance = variance;
      measurements.meanLuma = lighting.meanLuma;
      measurements.darkFraction = lighting.darkFraction;
      measurements.brightFraction = lighting.brightFraction;
    }
    const dimensions = verifiedDimensions(input?.pixels, luma !== null, file);
    if (dimensions) {
      measurements.shortEdge = Math.min(dimensions.width, dimensions.height);
    }

    const criteria: CriterionResult[] = [
      assessSharpness(variance, thresholds),
      assessLighting(lighting, thresholds),
      assessResolution(dimensions, luma !== null, thresholds),
      assessFileValidity(file, luma !== null),
    ];
    return { outcome: overallOutcome(criteria), criteria, measurements, thresholdsVersion: thresholds.version };
  } catch {
    return allUnable(thresholds);
  }
}
