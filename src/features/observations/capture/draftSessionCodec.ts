import { isWorkspaceFolderId } from '../../../services/camera/photoFolder';
import { isSafePhotoFileName, isSafePhotoId, isValidCapturedAt } from '../../../services/camera/photoNames';
import { DRAFT_SESSION_VERSION } from '../../../services/drafts/draftTypes';
import type { PersistedDraft, PersistedPhoto } from '../../../services/drafts/draftTypes';
import { PHOTO_MIME_TYPE } from '../../../services/camera/photoMetadata';
import type { PhotoOrientation, StagedPhotoMetadata } from '../../../services/camera/photoMetadata';
import { FLASH_MODES } from '../camera/cameraSettings';
import type { FlashMode } from '../camera/cameraSettings';
import { validateLocationEvidence } from './locationEvidence';
import { allowedReviewKind } from './photoCheckStatus';
import type { LocationEvidence } from './ports';
import { CAPTURE_STEPS } from './session';
import type { CaptureSession, LocationAttemptState, PhotoCheckState, PhotoReview } from './session';
import { applyDetailsPatch, DETAILS_FIELDS, emptyDetails } from './stepDetails';

/**
 * Converts a capture session to the rows of a saved draft and back (DB-2).
 *
 * WHAT IS SAVED. `session_json` (version `DRAFT_SESSION_VERSION`) holds the step, the times, the assignment id, the location
 * evidence and the last FINISHED location outcome, the Step 4 details and the ordered photo ids. Each photo is a row: its file
 * NAME, its facts, its finished check result and the worker's review. Nothing here is a path, a key, a worker or a company.
 *
 * WHAT IS NOT SAVED. Transient states: a running location attempt (it comes back as "not attempted"), the camera state (back to
 * "not initialized") and a running photo check (dropped, and its review with it).
 *
 * RESTORE IS STRICT. Everything is validated with the same validators the reducer uses; anything that does not fit makes the
 * draft "unreadable" (it is kept and listed, never repaired or deleted). The saved JSON is data from storage, not trusted.
 */
const ORIENTATIONS: readonly PhotoOrientation[] = ['up', 'right', 'down', 'left'];
const OUTCOMES = ['passed', 'needsImprovement', 'failed', 'unableToCheck'];
const LOCATION_OUTCOMES = ['notInitialized', 'located', 'lowAccuracy', 'unavailable', 'permissionDenied', 'permissionBlocked', 'gpsDisabled', 'noFix', 'timeout', 'deviceUnavailable', 'failed'];
const REVIEW_KINDS = ['used', 'overridden', 'acknowledged'];
const MAX_TEXT = 100_000;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** The file name of a staged photo given its uri, or null when the uri is not a photo file in the legacy staging folder or a workspace photo folder (`photos/<32 hex>`). */
export function stagedFileNameOf(uri: string): string | null {
  if (typeof uri !== 'string') {
    return null;
  }
  // The name must come DIRECTLY after the photo folder: "staging/../x.jpg" is not a staged photo. The folder is the legacy one or a
  // workspace folder (an id that passes WORKSPACE_ID_PATTERN); the name goes through the one shared name check.
  const match = /\/photos\/([^/]+)\/([^/]+)$/.exec(uri);
  if (match === null || (match[1] !== 'staging' && !isWorkspaceFolderId(match[1]))) {
    return null;
  }
  return isSafePhotoFileName(match[2]) ? match[2] : null;
}

export interface BuildDeps {
  metadataOf(photoId: string): Readonly<StagedPhotoMetadata> | undefined;
  /** Photos known to be missing from the file system (a restored draft keeps that state across saves). */
  isMissing?(photoId: string): boolean;
}

/** The location outcome that is saved: only a FINISHED one (a running attempt is saved as "not attempted"). */
function savedOutcome(location: LocationAttemptState): { kind: string; candidate?: LocationEvidence } {
  if (location.kind === 'requesting') return { kind: 'notInitialized' };
  if (location.kind === 'lowAccuracy') return { kind: 'lowAccuracy', candidate: location.candidate };
  return { kind: location.kind };
}

/** The rows for one session, or null when a photo's uri is not a staged photo (nothing is built from an unknown file). */
export function buildPersistedDraft(session: CaptureSession, deps: BuildDeps): PersistedDraft | null {
  const photos: PersistedPhoto[] = [];
  for (let index = 0; index < session.photos.items.length; index++) {
    const item = session.photos.items[index];
    const fileName = stagedFileNameOf(item.uri);
    if (fileName === null) {
      return null;
    }
    const meta = deps.metadataOf(item.id);
    const check = session.checks[item.id];
    const review = session.reviews[item.id];
    const captured = meta ? Date.parse(meta.capturedAt) : NaN;
    photos.push({
      id: item.id,
      position: index + 1,
      fileName,
      sizeBytes: meta?.sizeBytes ?? 0,
      width: meta?.width ?? 0,
      height: meta?.height ?? 0,
      mime: meta?.mimeType ?? PHOTO_MIME_TYPE,
      capturedAt: Number.isFinite(captured) ? captured : session.updatedAt,
      orientation: meta?.orientation ? ORIENTATIONS.indexOf(meta.orientation) : null,
      qualityJson: JSON.stringify({ v: 1, check: check && check.kind !== 'running' ? check : null, mirrored: meta?.isMirrored ?? null, flash: meta?.flash ?? null }),
      manualCheckJson: review && check && check.kind !== 'running' ? JSON.stringify({ v: 1, review }) : null,
      fileState: deps.isMissing?.(item.id) ? 'missing' : 'present',
      sha256: null,
      thumbName: null,
    });
  }
  const sessionJson = JSON.stringify({
    v: DRAFT_SESSION_VERSION,
    step: session.step,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    ...(session.assignmentId !== undefined ? { assignmentId: session.assignmentId } : null),
    locationEvidence: session.locationEvidence,
    locationOutcome: savedOutcome(session.location),
    details: session.details,
    photoIds: photos.map(p => p.id),
  });
  return {
    id: session.id,
    step: session.step,
    captureMode: 'specialized',
    assignmentId: session.assignmentId ?? null,
    sessionJson,
    sessionVersion: DRAFT_SESSION_VERSION,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    photos,
  };
}

/** A key that changes exactly when what would be saved changes (used to skip a save that would change nothing). */
export function snapshotKey(draft: PersistedDraft): string {
  return `${draft.step}|${draft.updatedAt}|${draft.sessionJson}|${draft.photos.map(p => `${p.id}:${p.fileName}:${p.fileState}:${p.qualityJson}:${p.manualCheckJson}`).join(',')}`;
}

/** Whether a session holds nothing yet worth saving (a freshly started, untouched one). */
export function isBlankSession(session: CaptureSession): boolean {
  const { details } = session;
  const untouchedDetails = JSON.stringify(details) === JSON.stringify(emptyDetails());
  return session.step === 'start' && session.photos.items.length === 0 && session.locationEvidence === null && untouchedDetails;
}

export type RestoreResult =
  | { ok: true; session: CaptureSession; metadata: StagedPhotoMetadata[] }
  | { ok: false; reason: 'DAMAGED' | 'NEWER_VERSION' };

function parseCheck(value: unknown): PhotoCheckState | null | 'invalid' {
  if (value === null) return null;
  if (!isObject(value)) return 'invalid';
  if (value.kind === 'completed') {
    return isObject(value.report) && typeof value.report.outcome === 'string' && OUTCOMES.includes(value.report.outcome)
      ? (value as unknown as PhotoCheckState)
      : 'invalid';
  }
  return value.kind === 'unavailable' || value.kind === 'deviceUnavailable' || value.kind === 'failed' ? ({ kind: value.kind } as PhotoCheckState) : 'invalid';
}

/**
 * Validates a loaded draft and builds the session that `restore` hands to the reducer, plus the photo metadata to put back in
 * the metadata store. `uriFor` turns a file name into the uri the session holds (it needs the file system root).
 */
export function restoreDraft(draft: PersistedDraft, uriFor: (fileName: string) => string): RestoreResult {
  // Data from storage is never trusted: whatever a damaged or hostile row does, the answer is "damaged" (the draft is kept and
  // reported as unreadable), never an exception.
  try {
    return restoreChecked(draft, uriFor);
  } catch {
    return { ok: false, reason: 'DAMAGED' };
  }
}

function restoreChecked(draft: PersistedDraft, uriFor: (fileName: string) => string): RestoreResult {
  if (draft.sessionVersion > DRAFT_SESSION_VERSION) {
    return { ok: false, reason: 'NEWER_VERSION' };
  }
  const damaged: RestoreResult = { ok: false, reason: 'DAMAGED' };
  if (draft.sessionJson.length > MAX_TEXT) return damaged;
  let saved: unknown;
  try {
    saved = JSON.parse(draft.sessionJson);
  } catch {
    return damaged;
  }
  if (!isObject(saved) || saved.v !== DRAFT_SESSION_VERSION) return damaged;
  const { step, createdAt, updatedAt, assignmentId, locationEvidence, locationOutcome, details, photoIds } = saved;
  if (typeof step !== 'string' || !(CAPTURE_STEPS as readonly string[]).includes(step) || step !== draft.step) return damaged;
  if (!isTime(createdAt) || !isTime(updatedAt) || updatedAt < createdAt) return damaged;
  if (assignmentId !== undefined && (typeof assignmentId !== 'string' || assignmentId === '' || assignmentId !== (draft.assignmentId ?? undefined))) return damaged;
  if (assignmentId === undefined && draft.assignmentId !== null) return damaged;
  if (locationEvidence !== null && validateLocationEvidence(locationEvidence) !== null) return damaged;

  let location: LocationAttemptState = { kind: 'notInitialized' };
  if (!isObject(locationOutcome) || typeof locationOutcome.kind !== 'string' || !LOCATION_OUTCOMES.includes(locationOutcome.kind)) return damaged;
  if (locationOutcome.kind === 'lowAccuracy') {
    if (validateLocationEvidence(locationOutcome.candidate) !== null) return damaged;
    location = { kind: 'lowAccuracy', candidate: locationOutcome.candidate as LocationEvidence };
  } else {
    location = { kind: locationOutcome.kind } as LocationAttemptState;
  }
  if (location.kind === 'located' && locationEvidence === null) return damaged;

  // Details: every field must be present and valid (the same all-or-nothing patch the screens use).
  if (!isObject(details) || !DETAILS_FIELDS.every(field => field in details)) return damaged;
  const restoredDetails = applyDetailsPatch(emptyDetails(), details);
  if (restoredDetails === null) return damaged;

  // Photos: the saved order must be the row order, and every row must be well formed.
  const rows = [...draft.photos].sort((a, b) => a.position - b.position);
  if (!Array.isArray(photoIds) || photoIds.length !== rows.length || rows.some((row, i) => row.id !== photoIds[i] || row.position !== i + 1)) return damaged;
  const checks: Record<string, PhotoCheckState> = {};
  const reviews: Record<string, PhotoReview> = {};
  const metadata: StagedPhotoMetadata[] = [];
  const items = [];
  for (const row of rows) {
    // The stored name and time are re-validated HERE, before anything is built from them (no path, no throwing Date).
    if (!isSafePhotoId(row.id) || !isSafePhotoFileName(row.fileName) || !isValidCapturedAt(row.capturedAt)) return damaged;
    if (!Number.isInteger(row.sizeBytes) || row.sizeBytes < 0 || !Number.isInteger(row.width) || row.width < 0 || !Number.isInteger(row.height) || row.height < 0) return damaged;
    if (row.qualityJson === null || (row.qualityJson ?? '').length > MAX_TEXT) return damaged;
    let quality: unknown;
    try {
      quality = JSON.parse(row.qualityJson);
    } catch {
      return damaged;
    }
    if (!isObject(quality) || quality.v !== 1) return damaged;
    const check = parseCheck(quality.check);
    if (check === 'invalid') return damaged;
    if (check !== null) checks[row.id] = check;
    if (row.manualCheckJson !== null) {
      let manual: unknown;
      try {
        manual = JSON.parse(row.manualCheckJson);
      } catch {
        return damaged;
      }
      if (!isObject(manual) || manual.v !== 1 || !isObject(manual.review) || typeof manual.review.kind !== 'string' || !REVIEW_KINDS.includes(manual.review.kind)) return damaged;
      // The reducer's own rule: a review exists only for the decision the CURRENT finished result allows.
      if (check === null || allowedReviewKind(check) !== manual.review.kind) return damaged;
      reviews[row.id] = { kind: manual.review.kind } as PhotoReview;
    }
    const uri = uriFor(row.fileName);
    items.push({ id: row.id, uri });
    const orientation = row.orientation === null ? null : ORIENTATIONS[row.orientation] ?? undefined;
    if (orientation === undefined) return damaged;
    const flash = FLASH_MODES.includes(quality.flash as FlashMode) ? (quality.flash as FlashMode) : 'off';
    metadata.push({
      id: row.id,
      uri,
      width: row.width,
      height: row.height,
      sizeBytes: row.sizeBytes,
      mimeType: PHOTO_MIME_TYPE,
      capturedAt: new Date(row.capturedAt).toISOString(),
      orientation,
      isMirrored: typeof quality.mirrored === 'boolean' ? quality.mirrored : null,
      flash,
    });
  }

  const session: CaptureSession = {
    id: draft.id,
    ...(typeof assignmentId === 'string' ? { assignmentId } : null),
    step: step as CaptureSession['step'],
    createdAt,
    updatedAt,
    location,
    locationEvidence: locationEvidence as LocationEvidence | null,
    photos: { camera: { kind: 'notInitialized' }, items },
    checks,
    reviews,
    details: restoredDetails,
  };
  return { ok: true, session, metadata };
}
