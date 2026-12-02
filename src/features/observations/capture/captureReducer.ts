import { CAPTURE_STEPS } from './session';
import type {
  CameraState,
  CaptureSession,
  CaptureSessionId,
  CaptureState,
  CaptureStep,
  EpochMillis,
  LocationAttemptId,
  LocationAttemptState,
  PhotoCheckState,
  PhotoReviewKind,
} from './session';
import { allowedReviewKind } from './photoCheckStatus';
import { applyDetailsPatch, emptyDetails } from './stepDetails';
import type { DetailsPatch } from './stepDetails';
import type { CapturedPhoto, LocationResult } from './ports';
import { createManualLocationEvidence, validateLocationEvidence } from './locationEvidence';
import { classifyLocationAccuracy } from './locationAccuracy';
import { isAutoAcceptedClass } from './locationPolicy';

/**
 * Capture session reducer (F3.1).
 *
 * PURE and DETERMINISTIC: the next state depends only on the current state and
 * the action. It makes no call (no navigation, device, network, storage or
 * permission), reads no clock and generates no id (the caller supplies `now` and
 * the session id), and never changes its inputs: every accepted change returns
 * new objects, and a rejected action returns the SAME state object, untouched.
 * It is plain `(state, action) => state`, so it works with React's `useReducer`
 * without any new dependency, and it is not connected to any global store.
 *
 * SUPPORTED TRANSITIONS
 * - `start`: `idle` or `discarded` -> `active`, at step `start`, with every
 *   capability `notInitialized` and no photos. A session already active is
 *   rejected (it is never silently replaced).
 * - `goToStep`: `active` only, and only to a NEIGHBOURING step (one forward or one
 *   back) in `CAPTURE_STEPS`. The same step is rejected.
 * - `locationAttemptStarted` / `locationAttemptResolved` / `locationCandidateAccepted` /
 *   `manualLocationSelected` (F3.3-A, P2): `active` only. The latest ATTEMPT
 *   (`session.location`) and the last valid EVIDENCE (`session.locationEvidence`)
 *   are separate. Starting an attempt, a refusal, GPS off, no fix, an unavailable
 *   device, a failure and a low-accuracy reading change only the attempt: the
 *   evidence is never cleared by them. Only a VALID device result or a VALID
 *   manual selection replaces the evidence, and photos and checks are never
 *   touched. Each attempt has an id supplied by the caller (F3.3-A1). A device
 *   result is accepted only while an attempt is `requesting` AND carries that
 *   attempt's id: a late result from an earlier attempt (`staleLocationAttempt`),
 *   or one arriving after a manual selection ended the attempt
 *   (`noLocationAttempt`), is ignored and changes nothing. Its
 *   evidence must be valid and device-sourced (otherwise the attempt ends as
 *   `failed` and nothing is stored), and a manual selection with invalid
 *   coordinates is rejected whole.
 *   ACCURACY POLICY (P2, provisional; classes from `locationAccuracy.ts`): a valid device `located` result is accepted
 *   as the evidence when its class is EXCELLENT, GOOD, FAIR or UNKNOWN (the class is derived from the stored accuracy,
 *   see `locationPolicy.ts`, never stored). A POOR or VERY_POOR fix is NOT accepted: it is held as the attempt's
 *   `lowAccuracy` candidate and the existing evidence stays. A `lowAccuracy` result from the port is always held as a
 *   candidate. A candidate becomes the evidence only through the explicit `locationCandidateAccepted` action; a new
 *   attempt or a manual selection drops it. The candidate lives only in `session.location`, so candidate and
 *   evidence can never describe the same reading twice.
 * - `cameraChanged`: `active` only. It replaces only the camera state. Photos and
 *   checks are never touched, so a camera problem can never remove a photo.
 * - `photoAdded`: `active` only; the id must not already exist.
 * - `photoReplaced` (a retake): `active` only; the photo must exist; the new id
 *   must not belong to ANOTHER photo. It keeps the photo's position and drops that
 *   photo's old check (the new picture has not been checked).
 * - `photoRemoved`: `active` only; the photo must exist. It removes only that
 *   photo and its check. Whether the file is deleted is not decided here.
 * - `photoCheckChanged`: `active` only; the photo must exist. It sets that
 *   photo's check state (`running`, or what the port answered) without reading it.
 *   When the action names the photo's `photoUri` (a check always does), it is applied
 *   only if that is still the photo's current reference: the answer for a picture
 *   that a retake has since replaced is rejected (`stalePhoto`), so a result can
 *   never end up attached to a different picture that reuses the same id.
 * - `photoCheckCleared`: `active` only; the photo must exist and have a check state.
 *   It removes only that state (for example a check that was cancelled while running).
 * - `photoReviewed`: `active` only; the photo must exist (and, when the action names its `photoUri`, still be that
 *   picture), it must have a FINISHED check state (not `running`, not absent), and the decision must be the one that
 *   result allows: Passed or Needs Improvement -> `used`, Failed -> `overridden`, anything that did not produce a result
 *   (Unable to Check) -> `acknowledged`. So a failed photo cannot be "used" without the explicit override, and an
 *   unchecked photo cannot be marked reviewed. It never changes the photo list.
 *   A decision belongs to the check result it was made on: any new check state for that photo, a retake or a removal drops
 *   it (so a retaken or re-checked photo must be reviewed again).
 * - `detailsChanged`: `active` only. It changes Step 4's entries (stable codes and raw text) by applying a PATCH, all or
 *   nothing: a patch that names an unknown field, or holds a value the field does not accept (a code that is not
 *   well-formed, text over its limit, a repeated symptom), is rejected (`invalidDetails`) and nothing is applied. A patch
 *   that changes nothing is accepted without touching the state. It never changes photos, checks, reviews, location or the
 *   step.
 * - `discard`: `active` -> `discarded` (keeps only the id and the time).
 * - `reset`: any state -> `idle`.
 *
 * DELIBERATELY UNSUPPORTED (rejected, state unchanged)
 * - skipping steps (for example `start` -> `review`). Whether every kind of
 *   capture has every step is a pending decision, so no skipping rule is invented;
 * - any change while `idle` or `discarded`, other than `start` and `reset`;
 * - no business rule at all: no minimum or maximum photo count, no required
 *   location, no timeout, no validation, no "complete"
 *   state. Nothing here decides whether a session may be submitted.
 *
 * `applyCaptureAction` tells the caller WHY an action was rejected, so a screen
 * can show or log it; `captureReducer` is the same function returning only the
 * state, for `useReducer`.
 */

export type CaptureAction =
  | { type: 'start'; sessionId: CaptureSessionId; assignmentId?: string; now: EpochMillis }
  | { type: 'goToStep'; step: CaptureStep; now: EpochMillis }
  | { type: 'locationAttemptStarted'; attemptId: LocationAttemptId; now: EpochMillis }
  | { type: 'locationAttemptResolved'; attemptId: LocationAttemptId; result: LocationResult; now: EpochMillis }
  | { type: 'locationCandidateAccepted'; now: EpochMillis }
  | { type: 'manualLocationSelected'; latitude: number; longitude: number; now: EpochMillis }
  | { type: 'cameraChanged'; camera: CameraState; now: EpochMillis }
  | { type: 'photoAdded'; photo: CapturedPhoto; now: EpochMillis }
  | { type: 'photoReplaced'; photoId: string; photo: CapturedPhoto; now: EpochMillis }
  | { type: 'photoRemoved'; photoId: string; now: EpochMillis }
  | { type: 'photoCheckChanged'; photoId: string; check: PhotoCheckState; photoUri?: string; now: EpochMillis }
  | { type: 'photoCheckCleared'; photoId: string; now: EpochMillis }
  | { type: 'photoReviewed'; photoId: string; kind: PhotoReviewKind; photoUri?: string; now: EpochMillis }
  | { type: 'detailsChanged'; patch: DetailsPatch; now: EpochMillis }
  | { type: 'discard'; now: EpochMillis }
  /** Brings a saved draft back as the active session (DB-2). The session was validated by the caller; transient states are already reset. */
  | { type: 'restore'; session: CaptureSession }
  | { type: 'reset' };

/** Why an action was not applied. */
export type CaptureRejection =
  | 'sessionAlreadyActive'
  | 'noActiveSession'
  | 'unknownStep'
  | 'sameStep'
  | 'stepNotAdjacent'
  | 'unknownPhoto'
  | 'duplicatePhotoId'
  /** A photo check answer for a picture that is no longer the photo's current one (replaced by a retake). */
  | 'stalePhoto'
  /** A request to clear a photo check state that does not exist, or to review a photo whose check has not finished. */
  | 'noPhotoCheck'
  /** A review decision that the photo's check result does not allow (for example `used` for a Failed photo). */
  | 'invalidReview'
  /** A Step 4 change that is not an object of known fields with acceptable values (nothing of it is applied). */
  | 'invalidDetails'
  /** A manual selection whose coordinates are not valid. */
  | 'invalidLocation'
  /** A manual selection for an observation that no Inspection started (contract 5.15, 5.16). */
  | 'manualNotAllowed'
  /** A device result with no attempt waiting for it (never requested, already answered, or replaced by a manual selection). */
  | 'noLocationAttempt'
  /** A device result whose attempt id is not the current attempt's (a late answer from an earlier attempt). */
  | 'staleLocationAttempt'
  /** The worker accepted a low-accuracy candidate, but none is waiting (never held, replaced, dropped or already accepted). */
  | 'noLocationCandidate'
  /** An attempt id that is empty, or the same as the attempt already running. */
  | 'invalidAttemptId'
  /** A restored session that is not a plausible session (the caller validates first; this is the reducer's own last check). */
  | 'invalidRestore';

export type CaptureTransition =
  | { accepted: true; state: CaptureState }
  | { accepted: false; reason: CaptureRejection; state: CaptureState };

/** The initial state: no session. */
export const initialCaptureState: CaptureState = { kind: 'idle' };

function accept(state: CaptureState): CaptureTransition {
  return { accepted: true, state };
}

function reject(state: CaptureState, reason: CaptureRejection): CaptureTransition {
  // The SAME object: a rejected action changes nothing, not even `updatedAt`.
  return { accepted: false, reason, state };
}

function updated(session: CaptureSession, now: EpochMillis, changes: Partial<CaptureSession>): CaptureTransition {
  return accept({ kind: 'active', session: { ...session, ...changes, updatedAt: now } });
}

function withoutReview(reviews: CaptureSession['reviews'], photoId: string): CaptureSession['reviews'] {
  if (!Object.prototype.hasOwnProperty.call(reviews, photoId)) {
    return reviews;
  }
  const next: Record<string, CaptureSession['reviews'][string]> = {};
  for (const id of Object.keys(reviews)) {
    if (id !== photoId) {
      next[id] = reviews[id];
    }
  }
  return next;
}

function withoutCheck(checks: CaptureSession['checks'], photoId: string): CaptureSession['checks'] {
  const next: Record<string, PhotoCheckState> = {};
  for (const id of Object.keys(checks)) {
    if (id !== photoId) {
      next[id] = checks[id];
    }
  }
  return next;
}

export function applyCaptureAction(state: CaptureState, action: CaptureAction): CaptureTransition {
  switch (action.type) {
    case 'reset':
      return accept(initialCaptureState);

    case 'restore': {
      if (state.kind === 'active') {
        return reject(state, 'sessionAlreadyActive');
      }
      const restored = action.session;
      const ids = restored?.photos?.items?.map(photo => photo.id) ?? [];
      if (
        typeof restored?.id !== 'string' ||
        restored.id === '' ||
        !(CAPTURE_STEPS as readonly string[]).includes(restored.step) ||
        new Set(ids).size !== ids.length ||
        restored.location?.kind === 'requesting' ||
        (restored.photos.camera.kind !== 'notInitialized')
      ) {
        return reject(state, 'invalidRestore');
      }
      return accept({ kind: 'active', session: restored });
    }

    case 'start': {
      if (state.kind === 'active') {
        return reject(state, 'sessionAlreadyActive');
      }
      return accept({
        kind: 'active',
        session: {
          id: action.sessionId,
          ...(action.assignmentId !== undefined ? { assignmentId: action.assignmentId } : null),
          step: 'start',
          createdAt: action.now,
          updatedAt: action.now,
          location: { kind: 'notInitialized' },
          locationEvidence: null,
          photos: { camera: { kind: 'notInitialized' }, items: [] },
          checks: {},
          reviews: {},
          details: emptyDetails(),
        },
      });
    }

    default:
      break;
  }

  // Every remaining action needs a session in progress.
  if (state.kind !== 'active') {
    return reject(state, 'noActiveSession');
  }
  const session = state.session;

  switch (action.type) {
    case 'goToStep': {
      const target = CAPTURE_STEPS.indexOf(action.step);
      if (target === -1) {
        return reject(state, 'unknownStep');
      }
      const distance = target - CAPTURE_STEPS.indexOf(session.step);
      if (distance === 0) {
        return reject(state, 'sameStep');
      }
      if (Math.abs(distance) !== 1) {
        return reject(state, 'stepNotAdjacent');
      }
      return updated(session, action.now, { step: action.step });
    }

    case 'locationAttemptStarted': {
      if (typeof action.attemptId !== 'string' || action.attemptId === '') {
        return reject(state, 'invalidAttemptId');
      }
      if (session.location.kind === 'requesting' && session.location.attemptId === action.attemptId) {
        // Starting again with the id already running would let one answer resolve "two" attempts.
        return reject(state, 'invalidAttemptId');
      }
      // Only the attempt changes. The evidence (and everything else) stays. A newer
      // attempt replaces a running one: the earlier id can no longer resolve anything.
      return updated(session, action.now, { location: { kind: 'requesting', attemptId: action.attemptId } });
    }

    case 'locationAttemptResolved': {
      if (session.location.kind !== 'requesting') {
        return reject(state, 'noLocationAttempt');
      }
      if (session.location.attemptId !== action.attemptId) {
        return reject(state, 'staleLocationAttempt');
      }
      const result = action.result;
      if (result.kind === 'located') {
        const problem = validateLocationEvidence(result.evidence);
        if (problem !== null || result.evidence.source !== 'device') {
          // A device port may only answer with valid DEVICE evidence. Anything else
          // ends the attempt as a failure and is never stored.
          return updated(session, action.now, { location: { kind: 'failed' } });
        }
        if (!isAutoAcceptedClass(classifyLocationAccuracy(result.evidence.accuracyMeters))) {
          // POOR / VERY_POOR: never replaces the accepted location by itself; the worker must accept it.
          return updated(session, action.now, { location: { kind: 'lowAccuracy', candidate: result.evidence } });
        }
        return updated(session, action.now, {
          location: { kind: 'located' },
          locationEvidence: result.evidence,
        });
      }
      if (result.kind === 'lowAccuracy') {
        if (validateLocationEvidence(result.evidence) !== null || result.evidence.source !== 'device') {
          return updated(session, action.now, { location: { kind: 'failed' } });
        }
        // A candidate only: the existing evidence stays and the reading is not accepted.
        return updated(session, action.now, { location: { kind: 'lowAccuracy', candidate: result.evidence } });
      }
      // Every other answer is exactly its own attempt state; the evidence is untouched.
      const attempt: LocationAttemptState = { kind: result.kind };
      return updated(session, action.now, { location: attempt });
    }

    case 'locationCandidateAccepted': {
      if (session.location.kind !== 'lowAccuracy') {
        return reject(state, 'noLocationCandidate');
      }
      // The explicit choice: the candidate (validated when it was held) becomes the accepted location with its REAL
      // accuracy, and the candidate is consumed so it cannot be accepted twice or linger beside the evidence.
      return updated(session, action.now, {
        location: { kind: 'located' },
        locationEvidence: session.location.candidate,
      });
    }

    case 'manualLocationSelected': {
      // Inspections only (contract 5.15, 5.16): a session carries an assignment ID only when an Inspection started it.
      if (session.assignmentId === undefined) {
        return reject(state, 'manualNotAllowed');
      }
      const evidence = createManualLocationEvidence(action.latitude, action.longitude, action.now);
      if (evidence === null) {
        return reject(state, 'invalidLocation');
      }
      // The worker's explicit choice replaces the evidence and ends any attempt
      // still waiting (its late answer is then ignored, never applied over the pin).
      return updated(session, action.now, { location: { kind: 'located' }, locationEvidence: evidence });
    }

    case 'cameraChanged':
      return updated(session, action.now, { photos: { ...session.photos, camera: action.camera } });

    case 'photoAdded': {
      if (session.photos.items.some(photo => photo.id === action.photo.id)) {
        return reject(state, 'duplicatePhotoId');
      }
      return updated(session, action.now, {
        photos: { ...session.photos, items: [...session.photos.items, action.photo] },
      });
    }

    case 'photoReplaced': {
      const index = session.photos.items.findIndex(photo => photo.id === action.photoId);
      if (index === -1) {
        return reject(state, 'unknownPhoto');
      }
      if (action.photo.id !== action.photoId && session.photos.items.some(photo => photo.id === action.photo.id)) {
        return reject(state, 'duplicatePhotoId');
      }
      const items = session.photos.items.map((photo, position) => (position === index ? action.photo : photo));
      return updated(session, action.now, {
        photos: { ...session.photos, items },
        // The new picture has not been checked: the old photo's check and review no longer apply.
        checks: withoutCheck(session.checks, action.photoId),
        reviews: withoutReview(session.reviews, action.photoId),
      });
    }

    case 'photoRemoved': {
      if (!session.photos.items.some(photo => photo.id === action.photoId)) {
        return reject(state, 'unknownPhoto');
      }
      return updated(session, action.now, {
        photos: { ...session.photos, items: session.photos.items.filter(photo => photo.id !== action.photoId) },
        checks: withoutCheck(session.checks, action.photoId),
        reviews: withoutReview(session.reviews, action.photoId),
      });
    }

    case 'photoCheckChanged': {
      const photo = session.photos.items.find(item => item.id === action.photoId);
      if (!photo) {
        return reject(state, 'unknownPhoto');
      }
      if (action.photoUri !== undefined && photo.uri !== action.photoUri) {
        return reject(state, 'stalePhoto');
      }
      return updated(session, action.now, {
        checks: { ...session.checks, [action.photoId]: action.check },
        // A decision was made on the previous check state: it does not carry over to a new one.
        reviews: withoutReview(session.reviews, action.photoId),
      });
    }

    case 'photoCheckCleared': {
      if (!session.photos.items.some(photo => photo.id === action.photoId)) {
        return reject(state, 'unknownPhoto');
      }
      if (!Object.prototype.hasOwnProperty.call(session.checks, action.photoId)) {
        return reject(state, 'noPhotoCheck');
      }
      return updated(session, action.now, {
        checks: withoutCheck(session.checks, action.photoId),
        reviews: withoutReview(session.reviews, action.photoId),
      });
    }

    case 'detailsChanged': {
      const next = applyDetailsPatch(session.details, action.patch);
      if (next === null) {
        return reject(state, 'invalidDetails');
      }
      if (next === session.details) {
        return accept(state);
      }
      return updated(session, action.now, { details: next });
    }

    case 'photoReviewed': {
      const photo = session.photos.items.find(item => item.id === action.photoId);
      if (!photo) {
        return reject(state, 'unknownPhoto');
      }
      if (action.photoUri !== undefined && photo.uri !== action.photoUri) {
        return reject(state, 'stalePhoto');
      }
      const check = session.checks[action.photoId];
      const allowed = allowedReviewKind(check);
      if (allowed === null) {
        return reject(state, 'noPhotoCheck');
      }
      if (action.kind !== allowed) {
        return reject(state, 'invalidReview');
      }
      return updated(session, action.now, { reviews: { ...session.reviews, [action.photoId]: { kind: action.kind } } });
    }

    case 'discard':
      return accept({ kind: 'discarded', sessionId: session.id, discardedAt: action.now });

    default:
      return reject(state, 'noActiveSession');
  }
}

/** `applyCaptureAction` returning only the state: the shape React's `useReducer` expects. */
export function captureReducer(state: CaptureState, action: CaptureAction): CaptureState {
  return applyCaptureAction(state, action).state;
}
