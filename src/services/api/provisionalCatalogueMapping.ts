/**
 * PROVISIONAL, DEVELOPMENT-ONLY CATALOGUE MAPPING (mobile P0, slice 3). THIS IS NOT A PRODUCTION MAPPING.
 *
 * The Capture API takes catalogue ids (`catalogVersion`, `suspectedDiseaseId`, `symptomIds`, `severity`, `details` values) that no
 * document has approved yet (DTOs draft 6, open item 2: the Cases / catalogue owner). The backend only checks that each is non-empty
 * text, so the harness accepts anything. Until approved ids exist, the values below are used, and ALL of them live in this ONE file.
 *
 * RULES (owner ruling, slice 3)
 * - Where the draft's example gives a form, that form is followed: `severity` and the `details` values are LOWERCASE.
 * - Otherwise the app code is sent verbatim (`suspectedDiseaseId`, `symptomIds`: the draft's `DIS-000004` / `SYM-000011` ids cannot be
 *   made from an app code without guessing).
 * - `catalogVersion` has no app source at all: a clearly fake value is sent.
 * - NOT sent (no DTO key exists): `suspectedIssueOther`, `lesionColourOther`, `affectedAreaInput`.
 *
 * OPEN ITEM: approved catalogue ids are needed (owner: Senuthi / the catalogue owner). Replace this file, and its pinning test, then.
 */
import type { DetailsDraft } from '../../features/observations/capture/stepDetails';

export const PROVISIONAL_CATALOG_VERSION = 'DEV-PROVISIONAL-0';

export interface ProvisionalCatalogueFields {
  catalogVersion: string;
  suspectedDiseaseId: string;
  symptomIds: string[];
  severity: string;
  details?: { leafSurface?: string; spreadPattern?: string; lesionColour?: string };
}

/** Null when the draft lacks the issue or the severity (the backend needs non-empty text for both). */
export function provisionalCatalogueFields(draft: DetailsDraft): ProvisionalCatalogueFields | null {
  if (draft.suspectedIssue === null || draft.severity === null) {
    return null;
  }
  const details: NonNullable<ProvisionalCatalogueFields['details']> = {};
  if (draft.leafSurface !== null) details.leafSurface = draft.leafSurface.toLowerCase();
  if (draft.spreadPattern !== null) details.spreadPattern = draft.spreadPattern.toLowerCase();
  if (draft.lesionColour !== null) details.lesionColour = draft.lesionColour.toLowerCase();
  return {
    catalogVersion: PROVISIONAL_CATALOG_VERSION,
    suspectedDiseaseId: draft.suspectedIssue,
    symptomIds: [...draft.symptoms],
    severity: draft.severity.toLowerCase(),
    ...(Object.keys(details).length > 0 ? { details } : {}),
  };
}
