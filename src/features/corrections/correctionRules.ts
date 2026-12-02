import { photoRequirementFor } from '../../app/config/photoPolicy';
import { DETAILS_FIELDS } from '../observations/capture/stepDetails';
import type { DetailsDraft, DetailsField } from '../observations/capture/stepDetails';
import type { CorrectionRequest } from './types';

/**
 * What a correction request lets the worker change. PURE: no React, no port, no clock. All of it is ASSUMED (contract 8A).
 *
 * - The four items the web offers are matched case-insensitively. An item the app does not know is kept as its raw text and adds
 *   nothing editable (contract 8.15).
 * - Observation notes are always editable (8.10). Division, estate, location and time are never editable (8.14, 8.21).
 * - A request that carries `targetPhotoIds` names its own images (8.16, 8.17): only those are replaced. A request with only the
 *   options falls back to 8.11: photos are added, retaken or removed over the whole set. Both end at the whole-set count check.
 */
export type ItemKind = 'photos' | 'symptoms' | 'division' | 'other' | 'unknown';

const KNOWN: Readonly<Record<string, ItemKind>> = {
  'retake a clearer image': 'photos',
  'confirm symptom details': 'symptoms',
  'correct division': 'division',
  other: 'other',
};

export function itemKind(item: string): ItemKind {
  return KNOWN[item.trim().toLowerCase()] ?? 'unknown';
}

export type PhotoMode = 'none' | 'named' | 'whole';

export interface Editable {
  /** The Disease & Symptoms fields the worker may change. Notes are always in the list. */
  fields: readonly DetailsField[];
  photos: PhotoMode;
  /** "Correct division" was asked: show the read-only explanation (contract 8.13, 8.21). */
  divisionNote: boolean;
  /** Nothing but a division request: there is nothing to resubmit. */
  divisionOnly: boolean;
}

const OTHER_FIELDS: readonly DetailsField[] = [
  'suspectedIssue',
  'suspectedIssueOther',
  'symptoms',
  'severity',
  'lesionColour',
  'lesionColourOther',
];

export function editableFor(request: Pick<CorrectionRequest, 'items' | 'targetPhotoIds'>): Editable {
  const kinds = request.items.map(itemKind);
  const fields = new Set<DetailsField>(['notes']);
  let wantsPhotos = false;
  for (const kind of kinds) {
    if (kind === 'photos' || kind === 'other') wantsPhotos = true;
    if (kind === 'symptoms') fields.add('symptoms');
    if (kind === 'other') OTHER_FIELDS.forEach(field => fields.add(field));
  }
  const named = (request.targetPhotoIds?.length ?? 0) > 0;
  return {
    fields: [...fields],
    photos: wantsPhotos || named ? (named ? 'named' : 'whole') : 'none',
    divisionNote: kinds.includes('division'),
    divisionOnly: kinds.length > 0 && kinds.every(kind => kind === 'division'),
  };
}

/** Whether the held request is still the current one (contract 8.22, 8.23). */
export type Currency = 'current' | 'withdrawn' | 'superseded' | 'closed';

export function currencyOf(held: Pick<CorrectionRequest, 'correctionVersion'>, latest: Pick<CorrectionRequest, 'correctionVersion' | 'status'>): Currency {
  const status = latest.status.trim().toLowerCase();
  if (status === 'withdrawn') return 'withdrawn';
  if (status === 'superseded' || latest.correctionVersion !== held.correctionVersion) return 'superseded';
  return status === 'requested' ? 'current' : 'closed';
}

/** Only a Requested request can be answered (contract 8.31). */
export const isOpen = (request: Pick<CorrectionRequest, 'status'>): boolean => request.status.trim().toLowerCase() === 'requested';

export interface PhotoCheck {
  count: number;
  min: number;
  max: number;
  ok: boolean;
}

/** The count of the WHOLE resulting set against the observation rule (contract 5.13, 8.11). The one rule lives in `photoRequirementFor`. */
export function checkPhotoSet(count: number): PhotoCheck {
  const { min, max } = photoRequirementFor();
  return { count, min, max, ok: count >= min && count <= max };
}

/** The details fields whose value differs between the submitted values and the draft (symptoms compare by their codes, in order). */
export function changedFields(original: DetailsDraft, draft: DetailsDraft): DetailsField[] {
  return DETAILS_FIELDS.filter(field => JSON.stringify(original[field]) !== JSON.stringify(draft[field]));
}
