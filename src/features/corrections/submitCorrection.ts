import { getSubmissionStore } from '../../services/sync/submissionStore';
import type { SubmissionPhoto } from '../../services/sync/submissionStore';
import { revisionPhotoItems } from '../observations/camera/revisionPhotos';
import type { DetailsDraft } from '../observations/capture/stepDetails';
import { checkPhotoSet, currencyOf } from './correctionRules';
import type { Currency } from './correctionRules';
import { getCorrectionsPort } from './correctionsPort';
import { getReviseDraft, keptOriginals } from './reviseDraft';
import { releaseRevision } from './revisionSession';
import type { CorrectionRequest } from './types';

/**
 * What a queued revision holds (ASSUMED shape, contract 8.19 and 8.31). It carries the FULL observation values, the id of the
 * correction it answers and the `correction_version` it answered. `photos` lists only the NEW files (the queue and the sign-out
 * cleanup read that name); the originals that stay are listed by id.
 */
export interface RevisionPayload {
  correctionId: string;
  correctionVersion: number;
  observationId: string;
  basedOnRevision: number;
  division: string;
  details: DetailsDraft;
  keptPhotoIds: string[];
  removedPhotoIds: string[];
  /** The new photos, with the original each one replaces (null for an addition). */
  photos: (SubmissionPhoto & { replaces: string | null })[];
}

export type SubmitResult =
  | { kind: 'queued'; version: number }
  /** The request is no longer the one the worker answered. Nothing was queued and nothing was thrown away. */
  | { kind: 'stale'; currency: Exclude<Currency, 'current'>; latest: CorrectionRequest | null }
  | { kind: 'invalid'; reason: 'noDraft' | 'divisionOnly' | 'photoCount' }
  | { kind: 'unavailable' | 'error' | 'refused' };

let submitting = false;

/**
 * Submit Corrected Observation. In this order:
 *  1. re-fetch the request; a withdrawn, superseded or closed one blocks the submission and KEEPS the draft and the photos;
 *  2. a division-only request has nothing to resubmit (ruling 2);
 *  3. the WHOLE resulting photo set must meet the photo rule (`photoRequirementFor`), whichever image rule applied;
 *  4. queue revision `basedOnRevision + 1` of the same observation, linked to the correction.
 * There is no `await` between the checks of 2 and 3 and the queueing. Nothing is sent: there is no transport (contract 8.28).
 */
export async function submitCorrection(): Promise<SubmitResult> {
  const draft = getReviseDraft();
  if (draft === null || submitting) return { kind: 'invalid', reason: 'noDraft' };
  submitting = true;
  try {
    const fetched = await getCorrectionsPort().get(draft.correctionId);
    if (fetched.kind === 'unavailable' || fetched.kind === 'error') return { kind: fetched.kind };
    if (fetched.kind === 'notFound') return { kind: 'stale', currency: 'closed', latest: null };
    const currency = currencyOf({ correctionVersion: draft.heldVersion }, fetched.correction);
    if (currency !== 'current') return { kind: 'stale', currency, latest: fetched.correction };
    // The worker kept editing while the request was fetched: use what is there now, not the copy taken before the wait.
    const now = getReviseDraft();
    if (now === null || now.correctionId !== draft.correctionId) return { kind: 'invalid', reason: 'noDraft' };

    if (now.editable.divisionOnly) return { kind: 'invalid', reason: 'divisionOnly' };
    const kept = keptOriginals(now);
    const added = revisionPhotoItems();
    if (!checkPhotoSet(kept.length + added.length).ok) return { kind: 'invalid', reason: 'photoCount' };

    const replaces = (photoId: string) => Object.entries(now.replacedBy).find(([, value]) => value === photoId)?.[0] ?? null;
    const payload: RevisionPayload = {
      correctionId: now.correctionId,
      correctionVersion: now.heldVersion,
      observationId: now.observationId,
      basedOnRevision: now.basedOnRevision,
      division: now.original.division,
      details: now.details,
      keptPhotoIds: kept,
      removedPhotoIds: [...now.removed],
      photos: added.map(photo => ({ ...photo, replaces: replaces(photo.id) })),
    };
    const result = getSubmissionStore().enqueue<unknown>({
      kind: 'observation',
      subjectId: now.observationId,
      title: now.observationId,
      payload,
      previous: { version: now.basedOnRevision, payload: now.original },
    });
    if (result.kind === 'unavailable') return { kind: 'unavailable' };
    if (result.kind === 'conflict') return { kind: 'refused' };
    releaseRevision();
    return { kind: 'queued', version: result.revision.version };
  } finally {
    submitting = false;
  }
}
