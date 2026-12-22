/**
 * The create request of the Capture API, route 1 (mobile P0, slice 3): `PUT /api/v1/pending-submissions/{clientId}`.
 * PURE: no network, no file system, no clock of its own (the caller passes `now`).
 *
 * WIRE FORMAT (backend `pending-submission.request.ts`, B2.5)
 * - `clientId` is in the PATH ONLY. It must NOT be in the body (an unknown body key is 400 `request_malformed`).
 * - An initial create has neither `generation` nor `expectedSubmissionVersion`.
 * - `estateId` / `divisionId` come ONLY from the signed-in session, never from UI text.
 * - `clientId` and `clientImageId` are lowercase UUID v4 (`randomUuid()`); the app's photo ids (`ph_...`) are NOT UUIDs and are not used.
 * - Exactly ONE image in P0 (the backend answers 422 `photo_count_out_of_range` otherwise).
 * - `location.source` must be `device` and `accuracyMeters` is required: a manual point or a fix with no accuracy is refused here.
 * - `capturedAt` is the SUBMIT-TIME instant with the SUBMIT-TIME device offset (PROVISIONAL: it is not the capture-time offset, and
 *   the session holds no capture time yet).
 * - The catalogue fields come from `provisionalCatalogueMapping.ts` (PROVISIONAL, dev only).
 */
import type { CaptureSession } from '../../features/observations/capture/session';
import { provisionalCatalogueFields } from './provisionalCatalogueMapping';

export const PHOTO_CONTENT_TYPE = 'image/jpeg' as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA256 = /^[0-9a-f]{64}$/;

export interface CreateRequestBody {
  estateId: string;
  divisionId: string;
  capturedAt: string;
  location: { lat: number; lng: number; accuracyMeters: number; source: 'device' };
  catalogVersion: string;
  suspectedDiseaseId: string;
  symptomIds: string[];
  severity: string;
  details?: { leafSurface?: string; spreadPattern?: string; lesionColour?: string };
  notes?: string;
  images: Array<{ clientImageId: string; contentType: typeof PHOTO_CONTENT_TYPE; sizeBytes: number; sha256: string }>;
}

/** Why a body could not be built. Fixed values only: never a coordinate, a path or a message. */
export type BuildFailure =
  | 'noScope'
  | 'noLocation'
  | 'locationNotDeviceFix'
  | 'photoCount'
  | 'incomplete'
  | 'badPhotoFacts';

export interface PhotoFacts {
  clientImageId: string;
  sizeBytes: number;
  sha256: string;
}

/** ISO 8601 with the device offset at `now` (for example `+05:30`; `Z` for UTC). It is the offset of NOW, not of any capture time. */
export function formatCapturedAt(now: Date): string {
  const offsetMinutes = -now.getTimezoneOffset() || 0; // `|| 0` turns -0 into 0
  const local = new Date(now.getTime() + offsetMinutes * 60_000);
  const two = (n: number) => String(n).padStart(2, '0');
  const stamp =
    `${String(local.getUTCFullYear()).padStart(4, '0')}-${two(local.getUTCMonth() + 1)}-${two(local.getUTCDate())}` +
    `T${two(local.getUTCHours())}:${two(local.getUTCMinutes())}:${two(local.getUTCSeconds())}`;
  if (offsetMinutes === 0) {
    return `${stamp}Z`;
  }
  const abs = Math.abs(offsetMinutes);
  return `${stamp}${offsetMinutes < 0 ? '-' : '+'}${two(Math.floor(abs / 60))}:${two(abs % 60)}`;
}

export type BuildResult = { ok: true; body: CreateRequestBody } | { ok: false; reason: BuildFailure };

export function buildCreateBody(input: {
  session: Pick<CaptureSession, 'locationEvidence' | 'photos' | 'details'>;
  scope: { estateId: string; divisionId: string } | null;
  photo: PhotoFacts;
  now: Date;
}): BuildResult {
  const { session, scope, photo, now } = input;
  if (!scope || !UUID.test(scope.estateId) || !UUID.test(scope.divisionId)) {
    return { ok: false, reason: 'noScope' };
  }
  const evidence = session.locationEvidence;
  if (evidence === null) {
    return { ok: false, reason: 'noLocation' };
  }
  if (evidence.source !== 'device' || typeof evidence.accuracyMeters !== 'number' || !(evidence.accuracyMeters >= 0)) {
    return { ok: false, reason: 'locationNotDeviceFix' };
  }
  if (session.photos.items.length !== 1) {
    return { ok: false, reason: 'photoCount' };
  }
  if (!UUID.test(photo.clientImageId) || !SHA256.test(photo.sha256) || !Number.isSafeInteger(photo.sizeBytes) || photo.sizeBytes < 1) {
    return { ok: false, reason: 'badPhotoFacts' };
  }
  const catalogue = provisionalCatalogueFields(session.details);
  if (catalogue === null) {
    return { ok: false, reason: 'incomplete' };
  }
  const notes = session.details.notes;
  return {
    ok: true,
    body: {
      estateId: scope.estateId,
      divisionId: scope.divisionId,
      capturedAt: formatCapturedAt(now),
      location: { lat: evidence.latitude, lng: evidence.longitude, accuracyMeters: evidence.accuracyMeters, source: 'device' },
      catalogVersion: catalogue.catalogVersion,
      suspectedDiseaseId: catalogue.suspectedDiseaseId,
      symptomIds: catalogue.symptomIds,
      severity: catalogue.severity,
      ...(catalogue.details ? { details: catalogue.details } : {}),
      ...(notes.length > 0 ? { notes } : {}),
      images: [{ clientImageId: photo.clientImageId, contentType: PHOTO_CONTENT_TYPE, sizeBytes: photo.sizeBytes, sha256: photo.sha256 }],
    },
  };
}
