/**
 * The finalize answer (`FinalizeResponse`, DTOs draft 6; backend `finalize.service.ts`): 201 on the first success, 200 on every replay,
 * `{ observationId, revisionId, revisionNumber, state: 'finalized', submittedAt, images: [{ clientImageId, imageId }] }`.
 * `observationId` is the business id (`OBS-...`), `revisionId` is `OBSR-...-1`, `imageId` is `IMG-...`. The DTOs call them OPAQUE: they are
 * compared exactly and never parsed. Only the known fields are copied; a malformed answer is refused. No coordinates, notes or tokens.
 */
export interface FinalizeAnswer {
  observationId: string;
  revisionId: string;
  revisionNumber: number;
  state: 'finalized';
  submittedAt: string;
  images: Array<{ clientImageId: string; imageId: string }>;
}

/** What the app keeps in memory about a finalized submission. */
export interface FinalizedState {
  clientId: string;
  state: 'finalized';
  observationId: string;
  revisionId: string;
  /** Null when it was recovered from the receipt (the receipt has no revision number, and ids are never parsed). */
  revisionNumber: number | null;
  /** Null when it was recovered from the receipt. */
  submittedAt: string | null;
  images: Array<{ clientImageId: string; imageId: string }>;
  /** `created`: the first finalize (201). `replay`: a replay (200). `receipt`: found finalized by reading the receipt. */
  source: 'created' | 'replay' | 'receipt';
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

export function parseFinalizeAnswer(value: unknown): FinalizeAnswer | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  if (!isStr(r.observationId) || !isStr(r.revisionId) || !isStr(r.submittedAt) || r.state !== 'finalized') return null;
  if (typeof r.revisionNumber !== 'number' || !Number.isSafeInteger(r.revisionNumber) || r.revisionNumber < 1) return null;
  if (!Array.isArray(r.images) || r.images.length === 0) return null;
  const images: FinalizeAnswer['images'] = [];
  for (const item of r.images) {
    const i = (item ?? {}) as Record<string, unknown>;
    if (!isStr(i.clientImageId) || !isStr(i.imageId)) return null;
    images.push({ clientImageId: i.clientImageId, imageId: i.imageId });
  }
  return { observationId: r.observationId, revisionId: r.revisionId, revisionNumber: r.revisionNumber, state: 'finalized', submittedAt: r.submittedAt, images };
}
