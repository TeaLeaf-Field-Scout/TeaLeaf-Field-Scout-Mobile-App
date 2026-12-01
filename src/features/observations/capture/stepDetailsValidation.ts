import { OTHER_DESCRIPTION_MAX_LENGTH, NOTES_MAX_LENGTH, parseAffectedArea } from './stepDetails';
import type { AreaRejection, DetailsDraft } from './stepDetails';
import { catalogueEntry, getCatalogues, isCatalogueAvailable, requiresDescription } from './stepDetailsCatalogue';
import type { Catalogue, StepDetailsCatalogues } from './stepDetailsCatalogue';

/**
 * The checks of capture Step 4 (Disease & Symptoms): a PURE function of the worker's entries and the catalogues. It is
 * CALCULATED every time it is needed and its result is never stored: the capture session holds only the entries, so there is
 * no second copy that could disagree with them. No React, store, clock or translation lives here: a result names the field and
 * the reason with codes, and the screens decide the words.
 *
 * WHAT IS CHECKED (approved rules):
 * - Required: the suspected issue and the severity. Each needs a code that the catalogue offers (a missing one is `required`, a
 *   code the catalogue no longer has is `notInCatalogue`). Both are BLOCKING.
 * - The OTHER descriptions (of the issue and of the lesion colour) are required ONLY while that field's code is `OTHER`. Text of
 *   spaces only counts as empty. The stored text is never changed or trimmed here. While the field is not `OTHER` its
 *   description is IGNORED: not checked, not reported, not cleared. BLOCKING when required and empty.
 * - The affected leaf area is optional. Empty is fine (and is never 0). Anything else must satisfy the one parser,
 *   `parseAffectedArea` (a whole number from 0 to 100; leading zeros and surrounding spaces accepted). BLOCKING when it does not.
 * - Leaf surface, spread pattern and lesion colour are optional. A stored code the catalogue does not offer is a NOTICE (not
 *   blocking); the stored code is never replaced.
 * - Symptoms are optional and never block. While the catalogue is pending or empty nothing about them is checked or reported;
 *   once it is available a stored code it does not offer is a NOTICE.
 * - Notes are optional; text over the limit (not reachable from the form) is reported as a defensive check.
 *
 * "BLOCKING" means "a problem the worker should fix". It does NOT stop anyone from moving on: Continue is never disabled by
 * these results. Photos, location and duplicates are not checked here.
 */

export type DetailsIssueField =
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

export type DetailsIssueReason =
  /** A required choice has not been made. */
  | 'required'
  /** A stored code the catalogue does not offer (for example after the catalogue was replaced). */
  | 'notInCatalogue'
  /** The description that goes with OTHER is empty (or only spaces). */
  | 'descriptionRequired'
  /** Text longer than the field allows. */
  | 'tooLong'
  | 'areaNotANumber'
  | 'areaDecimal'
  | 'areaNegative'
  | 'areaScientific'
  | 'areaTooLarge';

export type DetailsIssueLevel = 'blocking' | 'notice';

export interface DetailsIssue {
  field: DetailsIssueField;
  reason: DetailsIssueReason;
  level: DetailsIssueLevel;
  /** The stored code or text that caused the issue, when there is one (a code not in the catalogue, the area text as typed). */
  value?: string;
}

export interface DetailsValidation {
  /** Every issue, in form order. */
  issues: readonly DetailsIssue[];
  /** The issues that should be fixed (`level: 'blocking'`). */
  blocking: readonly DetailsIssue[];
  /** The non-blocking notices. */
  notices: readonly DetailsIssue[];
  /** Whether there is at least one blocking issue. Never used to disable Continue. */
  hasBlocking: boolean;
}

const AREA_REASONS: Readonly<Record<AreaRejection, DetailsIssueReason>> = {
  notANumber: 'areaNotANumber',
  decimal: 'areaDecimal',
  negative: 'areaNegative',
  scientific: 'areaScientific',
  tooLarge: 'areaTooLarge',
};

const isBlank = (text: string): boolean => text.trim().length === 0;

export function validateDetails(details: DetailsDraft, catalogues: StepDetailsCatalogues = getCatalogues()): DetailsValidation {
  const issues: DetailsIssue[] = [];

  const required = (field: 'suspectedIssue' | 'severity', catalogue: Catalogue, code: string | null) => {
    if (code === null) {
      issues.push({ field, reason: 'required', level: 'blocking' });
    } else if (catalogueEntry(catalogue, code) === undefined) {
      issues.push({ field, reason: 'notInCatalogue', level: 'blocking', value: code });
    }
  };
  const description = (field: 'suspectedIssueOther' | 'lesionColourOther', catalogue: Catalogue, code: string | null, text: string) => {
    // Only while the field is OTHER (and the catalogue offers it); otherwise the stored text is ignored.
    if (!requiresDescription(catalogue, code)) {
      return;
    }
    if (isBlank(text)) {
      issues.push({ field, reason: 'descriptionRequired', level: 'blocking' });
    } else if (text.length > OTHER_DESCRIPTION_MAX_LENGTH) {
      issues.push({ field, reason: 'tooLong', level: 'blocking' });
    }
  };
  const optionalCode = (field: 'leafSurface' | 'spreadPattern' | 'lesionColour', catalogue: Catalogue, code: string | null) => {
    if (code !== null && catalogueEntry(catalogue, code) === undefined) {
      issues.push({ field, reason: 'notInCatalogue', level: 'notice', value: code });
    }
  };

  required('suspectedIssue', catalogues.suspectedIssue, details.suspectedIssue);
  description('suspectedIssueOther', catalogues.suspectedIssue, details.suspectedIssue, details.suspectedIssueOther);
  required('severity', catalogues.severity, details.severity);

  if (isCatalogueAvailable(catalogues.symptoms)) {
    for (const code of details.symptoms) {
      if (catalogueEntry(catalogues.symptoms, code) === undefined) {
        issues.push({ field: 'symptoms', reason: 'notInCatalogue', level: 'notice', value: code });
      }
    }
  }

  optionalCode('leafSurface', catalogues.leafSurface, details.leafSurface);
  optionalCode('spreadPattern', catalogues.spreadPattern, details.spreadPattern);
  optionalCode('lesionColour', catalogues.lesionColour, details.lesionColour);
  description('lesionColourOther', catalogues.lesionColour, details.lesionColour, details.lesionColourOther);

  const area = parseAffectedArea(details.affectedAreaInput);
  if (area.kind === 'invalid') {
    issues.push({ field: 'affectedAreaInput', reason: AREA_REASONS[area.reason], level: 'blocking', value: details.affectedAreaInput });
  }

  if (details.notes.length > NOTES_MAX_LENGTH) {
    issues.push({ field: 'notes', reason: 'tooLong', level: 'blocking' });
  }

  const blocking = issues.filter(issue => issue.level === 'blocking');
  return {
    issues,
    blocking,
    notices: issues.filter(issue => issue.level === 'notice'),
    hasBlocking: blocking.length > 0,
  };
}
