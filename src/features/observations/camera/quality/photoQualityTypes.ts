/**
 * Photo quality check: the result model and the PROVISIONAL thresholds (Camera module, Step 3, Image Quality Check,
 * phase 1). PURE: no React, no native import, no session, no clock, no i18n.
 *
 * WHAT THE CHECK IS. A technical check of one photo file and its pixels: is the file valid, is the resolution
 * adequate, is the image sharp, is it lit well. It is NOT a diagnosis: it never identifies a disease, and it does not
 * judge whether symptoms or the leaf are visible (those are not computable here and are deliberately not criteria).
 *
 * APPROVED CRITERIA (owner decision): Sharpness & Focus (Focus and Blur Detection combined), Lighting & Exposure,
 * Image Resolution, File Validity. Leaf Coverage and Disease Visibility are NOT criteria.
 *
 * THE FOUR OUTCOMES are the ones the Figma and the requirements use. `unableToCheck` means the check did not run for
 * that criterion: it is never a pass and never shown as one.
 *
 * THRESHOLDS ARE PROVISIONAL. They are configurable, versioned, and have NOT been validated or calibrated with real
 * tea-leaf photographs. Nothing may describe them as validated, tuned or production-ready until they have been tested
 * on real leaf images on real devices.
 */

export const QUALITY_OUTCOMES = ['passed', 'needsImprovement', 'failed', 'unableToCheck'] as const;
export type QualityOutcome = (typeof QUALITY_OUTCOMES)[number];

export const QUALITY_CRITERIA = ['sharpness', 'lighting', 'resolution', 'fileValidity'] as const;
export type QualityCriterion = (typeof QUALITY_CRITERIA)[number];

/**
 * Why a criterion has its outcome. A stable code (never display text): the screens map it to a translated sentence.
 * - `ok`: the criterion passed.
 * - sharpness: `soft` (needs improvement), `blurry` (failed).
 * - lighting: `dim` and `bright` (needs improvement), `dark` and `overexposed` (failed).
 * - resolution: `small` (needs improvement), `tooSmall` (failed).
 * - fileValidity: `invalidFile` (failed).
 * - `unreadable`: the pixels could not be read or were not usable, so the check did not run.
 * - `missing`: a fact the criterion needs was not supplied, so the check did not run.
 */
export type QualityReason =
  | 'ok'
  | 'soft'
  | 'blurry'
  | 'dim'
  | 'dark'
  | 'bright'
  | 'overexposed'
  | 'small'
  | 'tooSmall'
  | 'invalidFile'
  | 'unreadable'
  | 'missing';

export interface CriterionResult {
  criterion: QualityCriterion;
  outcome: QualityOutcome;
  reason: QualityReason;
  /**
   * The number that decided the outcome, for diagnosis and later calibration: the Laplacian variance (sharpness), the
   * mean luma 0 to 255 (lighting), the short edge in pixels (resolution). `null` when nothing was measured
   * (file validity, or a check that did not run).
   */
  value: number | null;
}

/** Raw numbers measured on the downscaled image, kept so thresholds can be calibrated later. `null` = not measured. */
export interface QualityMeasurements {
  /** The width and height that were analysed, after downscaling. */
  analysedWidth: number | null;
  analysedHeight: number | null;
  laplacianVariance: number | null;
  meanLuma: number | null;
  darkFraction: number | null;
  brightFraction: number | null;
  shortEdge: number | null;
}

export interface PhotoQualityResult {
  /** The worst criterion outcome, ranked failed, needsImprovement, unableToCheck, passed (see `overallOutcome`). */
  outcome: QualityOutcome;
  /** Always one entry per criterion, in `QUALITY_CRITERIA` order. */
  criteria: readonly CriterionResult[];
  measurements: QualityMeasurements;
  /** Which threshold set produced this result. */
  thresholdsVersion: string;
}

export interface QualityThresholds {
  /** Names the set; stored in every result so a result can always be traced to its thresholds. */
  version: string;
  /** The longest edge, in pixels, the analysis works on. A larger image is box-averaged down to it first. */
  analysisMaxEdge: number;
  /** Variance of the Laplacian of the grayscale image: higher is sharper. */
  sharpness: {
    /** At or above: passed. */
    passMin: number;
    /** At or above (and below `passMin`): needs improvement. Below: failed. */
    needsMin: number;
  };
  lighting: {
    /** Mean luma (0 to 255) inside this range: passed (when the clipped fractions are also small). */
    meanPassMin: number;
    meanPassMax: number;
    /** Mean luma inside this wider range: needs improvement. Outside: failed. */
    meanNeedsMin: number;
    meanNeedsMax: number;
    /** A pixel with luma below this counts as dark (crushed shadow). */
    darkLevel: number;
    /** A pixel with luma above this counts as bright (blown highlight). */
    brightLevel: number;
    /** Dark or bright fraction at or below: passed. */
    clipPassMax: number;
    /** Dark or bright fraction at or below (and above `clipPassMax`): needs improvement. Above: failed. */
    clipNeedsMax: number;
  };
  resolution: {
    /** Short edge in pixels at or above: passed. */
    passMinShortEdge: number;
    /** At or above (and below `passMinShortEdge`): needs improvement. Below: failed. */
    needsMinShortEdge: number;
  };
}

/**
 * PROVISIONAL defaults. Chosen to be plausible for a 4:3 or 16:9 phone photograph, NOT measured on tea leaves. Change
 * them only by passing another set to the analyzer, and give any new set a new `version`.
 */
export const DEFAULT_QUALITY_THRESHOLDS: QualityThresholds = {
  version: 'provisional-1',
  analysisMaxEdge: 320,
  sharpness: { passMin: 60, needsMin: 20 },
  lighting: {
    meanPassMin: 60,
    meanPassMax: 200,
    meanNeedsMin: 35,
    meanNeedsMax: 225,
    darkLevel: 16,
    brightLevel: 240,
    clipPassMax: 0.1,
    clipNeedsMax: 0.35,
  },
  resolution: { passMinShortEdge: 960, needsMinShortEdge: 480 },
};
