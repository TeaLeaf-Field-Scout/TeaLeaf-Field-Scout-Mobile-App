import type { DetailsDraft } from '../observations/capture/stepDetails';

/**
 * Review Requests (correction requests), Batch 8. EVERY SHAPE HERE IS ASSUMED (contract 8A, marked STATED, not accepted): there is no
 * approved endpoint, event schema or fixture (items 8.28, C-27, C-28). The app reads a correction through the `CorrectionsPort` only,
 * so a wrong guess costs a rename, never a migration. Identifiers are opaque strings (contract 10.13).
 */

/** The request states the app knows. Anything else is kept as raw text and treated as "not open" (nothing can be submitted). */
export const CORRECTION_STATUSES = ['Requested', 'Withdrawn', 'Superseded', 'Applied'] as const;

/** One photo of the revision being corrected. The original file is not on this phone (it belongs to the server), so there is no uri. */
export interface SubmittedPhoto {
  id: string;
  /** Display text only ("Photo 3"); absent when the server sends none. */
  label?: string;
}

/** The submitted values of the revision being corrected: the starting point of the editable copy (contract 8.30). */
export interface SubmittedObservation {
  /** Read-only, always (contract 8.21). */
  division: string;
  details: DetailsDraft;
  photos: readonly SubmittedPhoto[];
}

export interface CorrectionRequest {
  /** `COR-NNN`, opaque. */
  id: string;
  observationId: string;
  /** The `correction_version` that optimistic concurrency checks (contract 8.22). */
  correctionVersion: number;
  /** The revision number being corrected (the new one is this + 1). */
  revision: number;
  /** One of `CORRECTION_STATUSES`, or any other raw text. */
  status: string;
  /** The supervisor's full message (contract 8.29). */
  message: string;
  /** The selected items as the server wrote them (for example "Retake a clearer image"). Several can be selected. */
  items: readonly string[];
  /** When the request names its own images (contract 8.16): the ids of the original photos to replace. */
  targetPhotoIds?: readonly string[];
  submitted: SubmittedObservation;
}

export type CorrectionListResult =
  | { kind: 'loaded'; items: readonly CorrectionRequest[] }
  | { kind: 'empty' }
  /** No service is connected (the release default). Not an empty list. */
  | { kind: 'unavailable' }
  | { kind: 'error' };

export type CorrectionGetResult =
  | { kind: 'found'; correction: CorrectionRequest }
  | { kind: 'notFound' }
  | { kind: 'unavailable' }
  | { kind: 'error' };
