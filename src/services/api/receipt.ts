/**
 * The receipt (`PendingSubmissionResponse`, DTOs draft 6; backend `receipt.reader.ts`), as returned by route 1 (201 or 200) and
 * route 5 (`GET /api/v1/pending-submissions/{clientId}`). Only the known fields are copied, and a malformed answer is refused.
 * `expiresAt` may be null (a finalized submission whose pending row is gone). It never holds coordinates, notes or a token.
 */
export const RECEIPT_STATES = ['evidence_pending', 'quarantined', 'expired', 'finalized'] as const;
export type ReceiptState = (typeof RECEIPT_STATES)[number];
export const IMAGE_STATES = ['declared', 'validated', 'rejected', 'deleted'] as const;
export type ImageState = (typeof IMAGE_STATES)[number];

export interface Receipt {
  clientId: string;
  state: ReceiptState;
  generation: number;
  submissionVersion: number;
  manifestVersion: number;
  estateId: string;
  divisionId: string;
  images: Array<{ clientImageId: string; status: ImageState; imageId: string | null }>;
  expiresAt: string | null;
  restartAllowed: boolean;
  observationId: string | null;
  revisionId: string | null;
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNullableStr = (v: unknown): v is string | null => v === null || isStr(v);

export function parseReceipt(value: unknown): Receipt | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  if (!isStr(r.clientId) || !(RECEIPT_STATES as readonly unknown[]).includes(r.state)) return null;
  if (!isInt(r.generation) || !isInt(r.submissionVersion) || !isInt(r.manifestVersion)) return null;
  if (!isStr(r.estateId) || !isStr(r.divisionId) || !Array.isArray(r.images)) return null;
  if (!isNullableStr(r.expiresAt) || typeof r.restartAllowed !== 'boolean') return null;
  if (!isNullableStr(r.observationId) || !isNullableStr(r.revisionId)) return null;
  const images: Receipt['images'] = [];
  for (const item of r.images) {
    const i = (item ?? {}) as Record<string, unknown>;
    if (!isStr(i.clientImageId) || !(IMAGE_STATES as readonly unknown[]).includes(i.status) || !isNullableStr(i.imageId)) return null;
    images.push({ clientImageId: i.clientImageId, status: i.status as ImageState, imageId: i.imageId });
  }
  return {
    clientId: r.clientId,
    state: r.state as ReceiptState,
    generation: r.generation,
    submissionVersion: r.submissionVersion,
    manifestVersion: r.manifestVersion,
    estateId: r.estateId,
    divisionId: r.divisionId,
    images,
    expiresAt: r.expiresAt,
    restartAllowed: r.restartAllowed,
    observationId: r.observationId,
    revisionId: r.revisionId,
  };
}
