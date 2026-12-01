import { OBSERVATION_MAX_PHOTOS, OBSERVATION_MIN_PHOTOS, missingPhotos } from '../../../../app/config/photoPolicy';
import type { DetailsIssue, DetailsIssueField, DetailsValidation } from '../../capture/stepDetailsValidation';
import type { CaptureContextSummary, SummaryField, SummaryRow, SummaryValue } from '../../capture/stepDetailsSummary';
import type { DetailsErrorMessages } from './DetailsForm';

/**
 * Turns the Step 4 results (`validateDetails`, `summarizeDetails`, `summarizeCaptureContext`) into the translated words the
 * Validation and Review views show. It holds no state and decides nothing: which issues exist and what the summary says comes
 * from the pure capture files; this file only chooses the words. The words are the `details.*` translations.
 */
export type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The label of each form field (the same words the form shows). */
const FIELD_LABEL_KEYS: Readonly<Record<DetailsIssueField, string>> = {
  suspectedIssue: 'details.fields.suspectedIssue',
  suspectedIssueOther: 'details.fields.suspectedIssueOther',
  severity: 'details.fields.severity',
  symptoms: 'details.fields.symptoms',
  leafSurface: 'details.fields.leafSurface',
  spreadPattern: 'details.fields.spreadPattern',
  lesionColour: 'details.fields.lesionColour',
  lesionColourOther: 'details.fields.lesionColourOther',
  affectedAreaInput: 'details.fields.affectedArea',
  notes: 'details.fields.notes',
};

/** One line of the Validation view. */
export interface IssueItem {
  id: string;
  /** The whole line, already translated. */
  text: string;
}

const issueId = (issue: DetailsIssue, index: number) => `${issue.field}-${issue.reason}-${index}`;

/** The message under a field: the reason only (the field's own label is already on screen). */
export const issueMessage = (t: Translate, issue: DetailsIssue): string => t(`details.errors.${issue.reason}`);

/** The lines for the issues that should be fixed: "Field: what is wrong". */
export function blockingItems(t: Translate, validation: DetailsValidation): IssueItem[] {
  return validation.blocking.map((issue, index) => ({
    id: issueId(issue, index),
    text: `${t(FIELD_LABEL_KEYS[issue.field])}: ${issueMessage(t, issue)}`,
  }));
}

/** The lines for the non-blocking notices. */
export function noticeItems(t: Translate, validation: DetailsValidation): IssueItem[] {
  return validation.notices.map((issue, index) => ({
    id: issueId(issue, index),
    text: t('details.notices.notInCatalogue', { field: t(FIELD_LABEL_KEYS[issue.field]), value: issue.value ?? '' }),
  }));
}

const INLINE_FIELDS = ['suspectedIssue', 'suspectedIssueOther', 'severity', 'lesionColourOther', 'affectedAreaInput'] as const;

/**
 * The messages to show under the Step 4 fields. Only the blocking issues of fields that can show a message, and only for the
 * fields `visible` allows (the screen decides when). Calculated from the current entries, so a message is gone the moment the
 * entry is corrected.
 */
export function inlineErrors(t: Translate, validation: DetailsValidation, visible: (field: DetailsIssueField) => boolean): DetailsErrorMessages {
  const result: DetailsErrorMessages = {};
  for (const issue of validation.blocking) {
    const field = issue.field as (typeof INLINE_FIELDS)[number];
    if ((INLINE_FIELDS as readonly string[]).includes(field) && visible(field) && result[field] === undefined) {
      result[field] = issueMessage(t, issue);
    }
  }
  return result;
}

/** One row of a read-only summary. */
export interface SummaryItem {
  id: string;
  label: string;
  /** The value, already translated. */
  text: string;
  /** True for "Not provided" and "Not available yet", which are shown quieter. */
  muted: boolean;
}

const SUMMARY_LABEL_KEYS: Readonly<Record<SummaryField, string>> = {
  ...FIELD_LABEL_KEYS,
  suspectedIssueOther: 'details.review.issueDescription',
  lesionColourOther: 'details.review.lesionDescription',
};

const choiceText = (t: Translate, choice: { code: string; labelKey: string | null }): string =>
  choice.labelKey === null ? `${choice.code} ${t('details.review.notInList')}` : t(choice.labelKey);

function valueText(t: Translate, value: SummaryValue): { text: string; muted: boolean } {
  switch (value.kind) {
    case 'notProvided':
      return { text: t('details.review.notProvided'), muted: true };
    case 'notAvailable':
      return { text: t('details.review.notAvailable'), muted: true };
    case 'choice':
      return { text: choiceText(t, value.choice), muted: false };
    case 'choices':
      return { text: value.choices.map(choice => choiceText(t, choice)).join(', '), muted: false };
    case 'text':
      return { text: value.text, muted: false };
    case 'area':
      return { text: t('details.review.percent', { value: value.value }), muted: false };
    case 'invalidArea': {
      const reason = `area${value.reason[0].toUpperCase()}${value.reason.slice(1)}`;
      return { text: t('details.review.invalidArea', { raw: value.raw, message: t(`details.errors.${reason}`) }), muted: false };
    }
  }
}

/** The Disease & Symptoms rows, in form order. */
export function summaryItems(t: Translate, rows: readonly SummaryRow[]): SummaryItem[] {
  return rows.map(row => ({ id: row.field, label: t(SUMMARY_LABEL_KEYS[row.field]), ...valueText(t, row.value) }));
}

/** "2 of 5 photos" below the minimum; the count and the maximum once it is met. */
export const photoCounterText = (t: Translate, count: number): string =>
  count < OBSERVATION_MIN_PHOTOS
    ? t('capture.photoCounter', { count, min: OBSERVATION_MIN_PHOTOS })
    : t('capture.photoCounterMet', { count, max: OBSERVATION_MAX_PHOTOS });

/** The Validation line saying how many photos are missing; empty once the minimum is met. */
export function photoItems(t: Translate, count: number): IssueItem[] {
  const missing = missingPhotos(count);
  return missing === 0 ? [] : [{ id: 'photos', text: t('capture.photosMissing', { count: missing, min: OBSERVATION_MIN_PHOTOS }) }];
}

/** Everything the worker still has to fix: the Disease & Symptoms entries, then the photos. */
export function itemsToFix(t: Translate, validation: DetailsValidation, photoCount: number): { items: IssueItem[]; any: boolean } {
  const items = [...blockingItems(t, validation), ...photoItems(t, photoCount)];
  return { items, any: items.length > 0 };
}

/** The photo and location facts: read-only, with no verdict about them. */
export function captureItems(t: Translate, context: CaptureContextSummary): SummaryItem[] {
  const photos =
    context.photoCount === 0
      ? t('camera.photoCount', { count: 0 })
      : `${t('camera.photoCount', { count: context.photoCount })}, ${t('photoQuality.gallery.progress', { reviewed: context.photosReviewed, total: context.photoCount })}`;
  return [
    { id: 'photos', label: t('details.review.photos'), text: photos, muted: context.photoCount === 0 },
    {
      id: 'location',
      label: t('details.review.location'),
      text: t(context.location === 'recorded' ? 'details.review.locationRecorded' : 'details.review.locationNotRecorded'),
      muted: context.location !== 'recorded',
    },
  ];
}
