import { parseAffectedArea } from './stepDetails';
import type { AreaRejection, DetailsDraft } from './stepDetails';
import { reviewItems, summarizeReview } from './photoReviewModel';
import type { CaptureSession } from './session';
import { catalogueEntry, getCatalogues, isCatalogueAvailable, requiresDescription } from './stepDetailsCatalogue';
import type { Catalogue, StepDetailsCatalogues } from './stepDetailsCatalogue';

/**
 * The read-only summary of capture Step 4 (for the Validation and Review views): PURE rows built from the worker's entries and
 * the catalogues, with no React, store, clock or translation. A row names the field and describes its value with codes and
 * facts (a stable code with its catalogue `labelKey`, a number, text); the screens turn that into words. Nothing here is stored
 * or changes the entries.
 *
 * - A field without an entry is `notProvided`.
 * - The OTHER description rows exist ONLY while that field's code is `OTHER`: a description left over from an earlier choice is
 *   not shown (it stays in the session untouched). Text is shown trimmed; the stored text is never changed.
 * - Symptoms are `notAvailable` while there is no approved catalogue. They are not "missing".
 * - A stored code the catalogue does not offer is shown as the code itself (`labelKey: null`), never replaced or hidden.
 * - The affected area is the normalised whole number when the one parser accepts it; otherwise the raw text and the reason.
 */

export type SummaryField =
  | 'suspectedIssue'
  | 'suspectedIssueOther'
  | 'severity'
  | 'symptoms'
  | 'leafSurface'
  | 'spreadPattern'
  | 'lesionColour'
  | 'lesionColourOther'
  | 'affectedAreaInput'
  | 'notes';

/** One chosen code. `labelKey` and `label` are `null` when the catalogue no longer offers the code. */
export interface SummaryChoice {
  code: string;
  labelKey: string | null;
  label: string | null;
}

export type SummaryValue =
  | { kind: 'notProvided' }
  | { kind: 'notAvailable' }
  | { kind: 'choice'; choice: SummaryChoice }
  | { kind: 'choices'; choices: readonly SummaryChoice[] }
  | { kind: 'text'; text: string }
  | { kind: 'area'; value: number }
  | { kind: 'invalidArea'; raw: string; reason: AreaRejection };

export interface SummaryRow {
  field: SummaryField;
  value: SummaryValue;
}

const choiceOf = (catalogue: Catalogue, code: string): SummaryChoice => {
  const found = catalogueEntry(catalogue, code);
  return found ? { code, labelKey: found.labelKey, label: found.label } : { code, labelKey: null, label: null };
};

const single = (catalogue: Catalogue, code: string | null): SummaryValue =>
  code === null ? { kind: 'notProvided' } : { kind: 'choice', choice: choiceOf(catalogue, code) };

const textOf = (text: string): SummaryValue => (text.trim().length === 0 ? { kind: 'notProvided' } : { kind: 'text', text: text.trim() });

export function summarizeDetails(details: DetailsDraft, catalogues: StepDetailsCatalogues = getCatalogues()): SummaryRow[] {
  const rows: SummaryRow[] = [];
  rows.push({ field: 'suspectedIssue', value: single(catalogues.suspectedIssue, details.suspectedIssue) });
  if (requiresDescription(catalogues.suspectedIssue, details.suspectedIssue)) {
    rows.push({ field: 'suspectedIssueOther', value: textOf(details.suspectedIssueOther) });
  }
  rows.push({ field: 'severity', value: single(catalogues.severity, details.severity) });

  let symptoms: SummaryValue;
  if (!isCatalogueAvailable(catalogues.symptoms)) {
    symptoms = { kind: 'notAvailable' };
  } else if (details.symptoms.length === 0) {
    symptoms = { kind: 'notProvided' };
  } else {
    symptoms = { kind: 'choices', choices: details.symptoms.map(code => choiceOf(catalogues.symptoms, code)) };
  }
  rows.push({ field: 'symptoms', value: symptoms });

  rows.push({ field: 'leafSurface', value: single(catalogues.leafSurface, details.leafSurface) });
  rows.push({ field: 'spreadPattern', value: single(catalogues.spreadPattern, details.spreadPattern) });
  rows.push({ field: 'lesionColour', value: single(catalogues.lesionColour, details.lesionColour) });
  if (requiresDescription(catalogues.lesionColour, details.lesionColour)) {
    rows.push({ field: 'lesionColourOther', value: textOf(details.lesionColourOther) });
  }

  const area = parseAffectedArea(details.affectedAreaInput);
  rows.push({
    field: 'affectedAreaInput',
    value:
      area.kind === 'empty'
        ? { kind: 'notProvided' }
        : area.kind === 'valid'
          ? { kind: 'area', value: area.value }
          : { kind: 'invalidArea', raw: details.affectedAreaInput, reason: area.reason },
  });
  rows.push({ field: 'notes', value: textOf(details.notes) });
  return rows;
}

/**
 * Read-only facts about the rest of the capture, for the review view. They are facts, never a verdict: nothing here says that
 * photos or the location are valid, complete or incomplete.
 */
export interface CaptureContextSummary {
  photoCount: number;
  /** How many of the photos have a quality review decision (the Step 3 review), out of `photoCount`. */
  photosReviewed: number;
  /** Whether the session holds location evidence. */
  location: 'recorded' | 'notRecorded';
}

export function summarizeCaptureContext(session: Pick<CaptureSession, 'photos' | 'checks' | 'reviews' | 'locationEvidence'>): CaptureContextSummary {
  const review = summarizeReview(reviewItems(session));
  return {
    photoCount: session.photos.items.length,
    photosReviewed: review.reviewed,
    location: session.locationEvidence === null ? 'notRecorded' : 'recorded',
  };
}
