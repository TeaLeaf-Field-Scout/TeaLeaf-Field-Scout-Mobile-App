import type { Submission, UploadStatus } from '../../services/sync/submissionStore';
import type { RevisionPayload } from './submitCorrection';
import type { CorrectionRequest } from './types';

/**
 * Where the worker's answer to a request stands, derived from the local queue and the request itself (contract 8.20):
 *  - `none`: nothing was submitted for this request;
 *  - `submitted`: a revision is queued or sent. It is NOT effective: only the matching `RevisionApplied` makes it so;
 *  - `applied`: the service reported `RevisionApplied` (the fake `applyRevision`).
 * "Verified" is never derived from any of this.
 */
export type RevisionState = { kind: 'none' } | { kind: 'submitted'; version: number; upload: UploadStatus } | { kind: 'applied'; version: number };

export function revisionStateFor(correction: Pick<CorrectionRequest, 'id' | 'observationId' | 'status'>, queue: readonly Submission[]): RevisionState {
  const submission = queue.find(item => item.kind === 'observation' && item.subjectId === correction.observationId);
  const answer = submission?.revisions
    .slice()
    .reverse()
    .find(revision => (revision.payload as Partial<RevisionPayload> | null)?.correctionId === correction.id);
  if (!answer) return { kind: 'none' };
  return correction.status.trim().toLowerCase() === 'applied'
    ? { kind: 'applied', version: answer.version }
    : { kind: 'submitted', version: answer.version, upload: answer.status };
}
