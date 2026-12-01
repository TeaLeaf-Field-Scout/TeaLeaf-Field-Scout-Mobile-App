import type { CriterionResult, QualityCriterion, QualityOutcome, QualityReason } from './photoQualityTypes';

/**
 * The presentation RULES of the photo quality review (Step 3, Image Quality Check, phase 3). PURE: no React, no i18n call,
 * no session. It turns the analyzer's stable codes into translation KEYS, tones, icons and the list of actions an outcome
 * allows. The screens translate the keys; an internal reason code is never shown as text.
 *
 * APPROVED CRITERIA only: Sharpness & Focus, Lighting & Exposure, Resolution, File Validity. There is no Leaf Coverage and
 * no Disease Visibility, and no text here says or implies that disease or symptoms are assessed.
 */

export type StatusTone = 'success' | 'warning' | 'error' | 'neutral' | 'info';
export type StatusIconName = 'check-circle' | 'alert-triangle' | 'alert-circle' | 'help-circle' | 'loader';

/** What a photo row shows: a finished outcome, `running`, or `waiting` (checked later in the same run). */
export type DisplayStatus = QualityOutcome | 'running' | 'waiting';

export const STATUS_TONE: Readonly<Record<DisplayStatus, StatusTone>> = {
  passed: 'success',
  needsImprovement: 'warning',
  failed: 'error',
  unableToCheck: 'neutral',
  running: 'info',
  waiting: 'neutral',
};

/** Every status has an icon, so a status is never told by colour alone. */
export const STATUS_ICON: Readonly<Record<DisplayStatus, StatusIconName>> = {
  passed: 'check-circle',
  needsImprovement: 'alert-triangle',
  failed: 'alert-circle',
  unableToCheck: 'help-circle',
  running: 'loader',
  waiting: 'help-circle',
};

export const statusLabelKey = (status: DisplayStatus): string => `photoQuality.status.${status}`;
export const statusSpokenKey = (status: DisplayStatus): string => `photoQuality.statusSpoken.${status}`;

/** The heading and the explanation for an overall outcome. */
export const outcomeHeadingKey = (outcome: QualityOutcome): string => `photoQuality.review.${outcome}.heading`;
export const outcomeBodyKey = (outcome: QualityOutcome): string => `photoQuality.review.${outcome}.body`;

export const CRITERIA_ORDER: readonly QualityCriterion[] = ['sharpness', 'lighting', 'resolution', 'fileValidity'];
export const criterionLabelKey = (criterion: QualityCriterion): string => `photoQuality.criteria.${criterion}`;

/** The reasons each criterion can really report (the analyzer's), each with its own sentence. */
export const KNOWN_REASONS: Readonly<Record<QualityCriterion, readonly QualityReason[]>> = {
  sharpness: ['ok', 'soft', 'blurry'],
  lighting: ['ok', 'dim', 'dark', 'bright', 'overexposed'],
  resolution: ['ok', 'small', 'tooSmall', 'unreadable'],
  fileValidity: ['ok', 'invalidFile', 'unreadable'],
};

/** The user-facing sentence for one criterion's reason. A reason a criterion cannot have falls back to "could not be measured". */
export function reasonKey(criterion: QualityCriterion, reason: QualityReason): string {
  return KNOWN_REASONS[criterion].includes(reason) ? `photoQuality.reasons.${criterion}.${reason}` : 'photoQuality.reasons.unmeasured';
}

export interface ValueText {
  key: string;
  params: Record<string, number>;
}

/**
 * A measured value the worker can understand, or `null`. Only the two that mean something to a person are shown: the
 * smaller side of the photo in pixels, and the average brightness as a percentage. The sharpness score is a technical
 * number with no everyday meaning, so it stays in the result for diagnosis but is not shown.
 */
export function valueText(result: CriterionResult): ValueText | null {
  if (result.value === null || !Number.isFinite(result.value)) {
    return null;
  }
  if (result.criterion === 'resolution') {
    return { key: 'photoQuality.values.resolution', params: { pixels: Math.round(result.value) } };
  }
  if (result.criterion === 'lighting') {
    return { key: 'photoQuality.values.lighting', params: { percent: Math.round((result.value / 255) * 100) } };
  }
  return null;
}

export type ReviewAction = 'usePhoto' | 'usePhotoAnyway' | 'keepAnyway' | 'retake' | 'retry' | 'continueWithout';

export interface OutcomeActions {
  /** The recommended action, drawn as the primary button. */
  primary: ReviewAction;
  /** Other allowed actions, in the order they are shown. */
  others: readonly ReviewAction[];
  /** The explicit confirmation the "keep" action needs before it is applied, or `null`. */
  confirmation: 'override' | 'acknowledge' | null;
}

/**
 * The actions each outcome allows (owner decision):
 * - Passed: Use photo, or Retake.
 * - Needs Improvement: Retake is recommended; the photo may still be used once the warning has been seen.
 * - Failed: Retake is recommended; keeping the photo needs an explicit override confirmation.
 * - Unable to Check: Retry the check; or continue only after an explicit acknowledgement. Retake is also offered.
 * A photo is never deleted or replaced by any action except Retake, which the worker starts and completes.
 */
export const OUTCOME_ACTIONS: Readonly<Record<QualityOutcome, OutcomeActions>> = {
  passed: { primary: 'usePhoto', others: ['retake'], confirmation: null },
  needsImprovement: { primary: 'retake', others: ['usePhotoAnyway'], confirmation: null },
  failed: { primary: 'retake', others: ['keepAnyway'], confirmation: 'override' },
  unableToCheck: { primary: 'retry', others: ['retake', 'continueWithout'], confirmation: 'acknowledge' },
};

/** Which review decision an action records (see `PhotoReviewKind`), or `null` for actions that do not record one. */
export function reviewKindOf(action: ReviewAction): 'used' | 'overridden' | 'acknowledged' | null {
  switch (action) {
    case 'usePhoto':
    case 'usePhotoAnyway':
      return 'used';
    case 'keepAnyway':
      return 'overridden';
    case 'continueWithout':
      return 'acknowledged';
    default:
      return null;
  }
}

export const actionLabelKey = (action: ReviewAction): string => `photoQuality.actions.${action}`;
export const actionHintKey = (action: ReviewAction): string => `photoQuality.actionHints.${action}`;
