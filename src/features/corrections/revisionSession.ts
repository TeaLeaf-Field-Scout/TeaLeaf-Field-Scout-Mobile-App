import { discardRevisionPhotos, releaseRevisionPhotos, startRevisionPhotos } from '../observations/camera/revisionPhotos';
import { clearReviseDraft, getReviseDraft, startReviseDraft } from './reviseDraft';
import type { CorrectionRequest } from './types';

/**
 * The life of one revision in progress: the draft (`reviseDraft.ts`) and its new photo files (`revisionPhotos.ts`) start, end and
 * go together. `revisionPhotos.ts` reads the draft for its cap and its associations, and the draft never imports the photos; this
 * file is the only place that starts and ends both.
 */

/** Opens the revision for a request. Opening the SAME request again keeps the draft and the photos (Back and return lose nothing); a different request starts clean. */
export function beginRevision(correction: CorrectionRequest): void {
  const current = getReviseDraft();
  if (current?.correctionId === correction.id) return;
  if (current !== null) discardRevision();
  startRevisionPhotos();
  startReviseDraft(correction);
}

/** Throws the revision away: the draft and the new photo files (sign-out, or the worker's own choice). */
export function discardRevision(): void {
  clearReviseDraft();
  discardRevisionPhotos();
}

/** The revision was queued: the draft goes, the files STAY (the queued revision refers to them). */
export function releaseRevision(): void {
  clearReviseDraft();
  releaseRevisionPhotos();
}
