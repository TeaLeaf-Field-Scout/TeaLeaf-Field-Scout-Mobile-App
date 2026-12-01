/**
 * Test-local builders for structured photo check reports (Step 3, Image Quality Check). Nothing in production code
 * imports this file.
 */
import { DEFAULT_QUALITY_THRESHOLDS, QUALITY_CRITERIA } from '../src/features/observations/camera/quality/photoQualityTypes';
import type { CriterionResult, PhotoQualityResult, QualityOutcome, QualityReason } from '../src/features/observations/camera/quality/photoQualityTypes';

const REASON_OF: Record<QualityOutcome, QualityReason> = {
  passed: 'ok',
  needsImprovement: 'soft',
  failed: 'blurry',
  unableToCheck: 'unreadable',
};

/** A complete report whose four criteria all have `outcome` (so the overall outcome is `outcome`). */
export function reportOf(outcome: QualityOutcome): PhotoQualityResult {
  const criteria: CriterionResult[] = QUALITY_CRITERIA.map(criterion => ({
    criterion,
    outcome,
    reason: REASON_OF[outcome],
    value: outcome === 'unableToCheck' ? null : 100,
  }));
  return {
    outcome,
    criteria,
    measurements: {
      analysedWidth: 240,
      analysedHeight: 320,
      laplacianVariance: 100,
      meanLuma: 128,
      darkFraction: 0,
      brightFraction: 0,
      shortEdge: 1440,
    },
    thresholdsVersion: DEFAULT_QUALITY_THRESHOLDS.version,
  };
}

export const passedReport = (): PhotoQualityResult => reportOf('passed');

const RANK: Record<QualityOutcome, number> = { passed: 0, unableToCheck: 1, needsImprovement: 2, failed: 3 };
type Spec = Partial<Record<(typeof QUALITY_CRITERIA)[number], [QualityOutcome, QualityReason, number | null]>>;

/** A report built from per-criterion specs (the rest default to passed). The overall outcome is the worst criterion. */
export function reportFrom(spec: Spec): PhotoQualityResult {
  const defaults: Required<Spec> = {
    sharpness: ['passed', 'ok', 120],
    lighting: ['passed', 'ok', 128],
    resolution: ['passed', 'ok', 1440],
    fileValidity: ['passed', 'ok', null],
  };
  const criteria: CriterionResult[] = QUALITY_CRITERIA.map(criterion => {
    const [outcome, reason, value] = spec[criterion] ?? defaults[criterion];
    return { criterion, outcome, reason, value };
  });
  const outcome = criteria.reduce<QualityOutcome>((worst, c) => (RANK[c.outcome] > RANK[worst] ? c.outcome : worst), 'passed');
  return { ...reportOf(outcome), outcome, criteria };
}

/** A realistic report for an overall outcome: the criteria that explain it carry real reason codes and values. */
export function realisticReport(outcome: QualityOutcome): PhotoQualityResult {
  switch (outcome) {
    case 'passed':
      return reportFrom({});
    case 'needsImprovement':
      return reportFrom({ lighting: ['needsImprovement', 'dim', 51] });
    case 'failed':
      return reportFrom({ sharpness: ['failed', 'blurry', 4.2] });
    default:
      return reportFrom({ sharpness: ['unableToCheck', 'unreadable', null], lighting: ['unableToCheck', 'unreadable', null] });
  }
}
