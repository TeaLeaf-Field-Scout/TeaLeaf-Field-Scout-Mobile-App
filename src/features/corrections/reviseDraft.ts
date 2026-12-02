import { useSyncExternalStore } from 'react';
import { photoRequirementFor } from '../../app/config/photoPolicy';
import { applyDetailsPatch } from '../observations/capture/stepDetails';
import type { DetailsDraft, DetailsPatch } from '../observations/capture/stepDetails';
import { editableFor } from './correctionRules';
import type { Editable } from './correctionRules';
import type { CorrectionRequest, SubmittedObservation } from './types';

/**
 * The revision being prepared for one correction request. IN MEMORY ONLY (owner ruling 6, Batch 8): it is lost when the app closes,
 * and the screen says so. It is a copy: the submitted values (`original`) are frozen and never edited, and the worker changes only
 * `details` and the photo set. Nothing here touches the capture session or the Task entries.
 *
 * PHOTOS. The original photos are server evidence with no file on this phone, so they are listed by id only. The worker may
 * REPLACE an original (a new photo with a new id is taken; the original is kept in the history, contract 8.18) or, in the whole-set
 * mode, REMOVE it from the new revision. New photos are files held by `revisionPhotos.ts`. The resulting set is
 * `originals not removed and not replaced` + `all new photos`, and it is checked as a whole against `photoRequirementFor()`.
 *
 * A request that changes while the worker is editing keeps its draft: `refreshHeld` only moves the held version forward, after the
 * worker has been told (contract 8.23).
 */
export interface ReviseDraft {
  correctionId: string;
  observationId: string;
  /** The `correction_version` this draft answers. */
  heldVersion: number;
  /** The revision being corrected. */
  basedOnRevision: number;
  editable: Editable;
  original: SubmittedObservation;
  details: DetailsDraft;
  /** Original photo ids the worker removed from the new revision (whole-set mode only). */
  removed: readonly string[];
  /** Original photo id -> id of the new photo that replaces it. */
  replacedBy: Readonly<Record<string, string>>;
  /** The original the next delivered photo replaces, or null (then a delivered photo is an addition). */
  pendingReplace: string | null;
}

let draft: ReviseDraft | null = null;
const listeners = new Set<() => void>();
const commit = (next: ReviseDraft | null) => {
  draft = next;
  listeners.forEach(listener => listener());
};

export const getReviseDraft = (): ReviseDraft | null => draft;
export const subscribeReviseDraft = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const useReviseDraft = (): ReviseDraft | null => useSyncExternalStore(subscribeReviseDraft, getReviseDraft, getReviseDraft);

/** True when there is anything of the worker's in the revision that a sign-out or a discard would lose. */
export const hasReviseDraft = (): boolean => draft !== null;

/** Starts the draft for a request, unless one for the SAME request is already running (it is kept: Back and return lose nothing). */
export function startReviseDraft(correction: CorrectionRequest): ReviseDraft {
  if (draft?.correctionId === correction.id) return draft;
  const next: ReviseDraft = {
    correctionId: correction.id,
    observationId: correction.observationId,
    heldVersion: correction.correctionVersion,
    basedOnRevision: correction.revision,
    editable: editableFor(correction),
    original: correction.submitted,
    details: correction.submitted.details,
    removed: [],
    replacedBy: {},
    pendingReplace: null,
  };
  commit(next);
  return next;
}

/** The request changed; the draft stays and now answers the new version. Items and the message come from the refreshed request. */
export function refreshHeld(correction: CorrectionRequest): void {
  if (draft === null || draft.correctionId !== correction.id) return;
  commit({ ...draft, heldVersion: correction.correctionVersion, editable: editableFor(correction) });
}

/** Applies a patch of editable fields. A field the request does not open, or a value the details model rejects, changes nothing. */
export function changeDetails(patch: DetailsPatch): boolean {
  if (draft === null) return false;
  const allowed = new Set<string>(draft.editable.fields);
  if (!Object.keys(patch).every(field => allowed.has(field))) return false;
  const next = applyDetailsPatch(draft.details, patch);
  if (next === null) return false;
  if (next !== draft.details) commit({ ...draft, details: next });
  return true;
}

/** Which originals the worker may replace: the named ones, or any in the whole-set mode. */
export function canReplace(current: ReviseDraft, originalId: string, targetPhotoIds: readonly string[] | undefined): boolean {
  if (!current.original.photos.some(photo => photo.id === originalId)) return false;
  if (current.editable.photos === 'whole') return true;
  return current.editable.photos === 'named' && (targetPhotoIds ?? []).includes(originalId);
}

export function setPendingReplace(originalId: string | null): void {
  if (draft !== null && draft.pendingReplace !== originalId) commit({ ...draft, pendingReplace: originalId });
}

/** A photo was delivered: it replaces the pending original, if there is one. */
export function photoDelivered(photoId: string): void {
  if (draft === null || draft.pendingReplace === null) return;
  const { pendingReplace } = draft;
  commit({ ...draft, pendingReplace: null, replacedBy: { ...draft.replacedBy, [pendingReplace]: photoId } });
}

/** A new photo was retaken: whatever it replaced now points at the retake. */
export function photoRetaken(oldId: string, newId: string): void {
  if (draft === null) return;
  const entry = Object.entries(draft.replacedBy).find(([, value]) => value === oldId);
  if (entry) commit({ ...draft, replacedBy: { ...draft.replacedBy, [entry[0]]: newId } });
}

/** A new photo was removed: the original it replaced is kept again. */
export function newPhotoRemoved(photoId: string): void {
  if (draft === null) return;
  const replacedBy = Object.fromEntries(Object.entries(draft.replacedBy).filter(([, value]) => value !== photoId));
  if (Object.keys(replacedBy).length !== Object.keys(draft.replacedBy).length) commit({ ...draft, replacedBy });
}

export function removeOriginal(originalId: string): boolean {
  if (draft === null || draft.editable.photos !== 'whole') return false;
  if (!draft.original.photos.some(photo => photo.id === originalId) || draft.removed.includes(originalId) || originalId in draft.replacedBy) return false;
  commit({ ...draft, removed: [...draft.removed, originalId] });
  return true;
}

export function keepOriginal(originalId: string): void {
  if (draft !== null && draft.removed.includes(originalId)) commit({ ...draft, removed: draft.removed.filter(id => id !== originalId) });
}

/** The originals that stay in the new revision unchanged. */
export const keptOriginals = (current: ReviseDraft): string[] =>
  current.original.photos.map(photo => photo.id).filter(id => !current.removed.includes(id) && !(id in current.replacedBy));

/** How many new photos can still be added without passing the maximum. */
export const newPhotoRoom = (current: ReviseDraft): number => Math.max(0, photoRequirementFor().max - keptOriginals(current).length);

/** Forgets the draft. The caller deals with the new photo files. */
export function clearReviseDraft(): void {
  if (draft !== null) commit(null);
}
