import type {
  CameraAvailability,
  CapturedPhoto,
  LocationEvidence,
  PhotoCheckResult,
} from './ports';
import type { DetailsDraft } from './stepDetails';

/**
 * In-memory capture session model (F3.1).
 *
 * A UI/session COORDINATION model, not an observation. It is NOT a backend DTO,
 * a database schema, an API contract or the final observation data model, and it
 * defines no observation field, status vocabulary, catalogue, validation rule,
 * threshold, timeout or photo count limit. Those are pending team decisions (and
 * the comparison with the approved requirements v1.8 is deliberately postponed
 * to the field-level UI stages).
 *
 * IT LIVES IN MEMORY ONLY. It is never saved: nothing here survives the screen
 * being left, the app being closed or the device restarting. Do not present it
 * to the worker as saved, as a draft, or as offline capability.
 *
 * - The session id is an IN-MEMORY identity for the session object only. It is
 *   not an observation id, a server id or an idempotency key, and it is supplied
 *   by the caller (the reducer never generates one, so it stays deterministic).
 * - Times are epoch milliseconds supplied by the caller for the same reason.
 */

/** In-memory identity of one session. Opaque. Not an observation id or an idempotency key. */
export type CaptureSessionId = string;

/** Epoch milliseconds, always supplied by the caller. */
export type EpochMillis = number;

/**
 * Where the session is in the capture journey: the six logical steps of the
 * approved wizard (requirements v1.8 section 9.1 and the Figma stepper): Start,
 * Location, Photos, Disease & Symptoms (`details`), Validation and Review &
 * Submit (`review`). Validation and Review are two separate steps even though
 * the UI shows them as two views of the same route.
 *
 * The names are used for UI coordination only: they are not route names, and the
 * order is not a business rule. Only neighbouring steps may be moved between (see
 * `captureReducer.ts`); whether every kind of capture has every step is a
 * pending decision, so no skipping is supported.
 */
export const CAPTURE_STEPS = ['start', 'location', 'photos', 'details', 'validation', 'review'] as const;
export type CaptureStep = (typeof CAPTURE_STEPS)[number];

/**
 * Identity of one location attempt (F3.3-A1). Opaque and supplied by the caller
 * (the reducer never generates one, so it stays deterministic). Only the result
 * carrying the id of the CURRENT `requesting` attempt can resolve it: a late
 * answer from an earlier attempt is ignored. In-memory only: not persisted, not
 * an observation id and not an idempotency key.
 */
export type LocationAttemptId = string;

/**
 * The OUTCOME OF THE LATEST location attempt (to obtain a GPS fix or to select a
 * point), as the session knows it. It is deliberately SEPARATE from the evidence
 * (`CaptureSession.locationEvidence`): a failed attempt changes this and never
 * the evidence.
 * - `notInitialized`: nothing attempted yet;
 * - `requesting`: an attempt is running; `attemptId` says which one;
 * - `located`: the latest attempt produced valid evidence (the evidence itself
 *   lives in `locationEvidence`, not here);
 * - `lowAccuracy`: an imprecise fix (reported by the source, or POOR / VERY_POOR by
 *   the provisional policy in `locationPolicy.ts`). `candidate` is that reading,
 *   NOT evidence: only the explicit `locationCandidateAccepted` action makes it
 *   the evidence;
 * - every other kind is exactly what the port answered.
 */
export type LocationAttemptState =
  | { kind: 'notInitialized' }
  | { kind: 'requesting'; attemptId: LocationAttemptId }
  | { kind: 'located' }
  | { kind: 'lowAccuracy'; candidate: LocationEvidence }
  | { kind: 'unavailable' }
  | { kind: 'permissionDenied' }
  | { kind: 'permissionBlocked' }
  | { kind: 'gpsDisabled' }
  | { kind: 'noFix' }
  | { kind: 'timeout' }
  | { kind: 'deviceUnavailable' }
  | { kind: 'failed' };

/**
 * The camera capability, as the session knows it (separate from the photos
 * themselves, which are never lost when this changes).
 */
export type CameraState =
  | { kind: 'notInitialized' }
  | { kind: 'checking' }
  | CameraAvailability;

/**
 * The photos of one session. `items` empty is a VALID, successful state ("no
 * photos yet"), not an unavailable one. Photos are never removed by a change in
 * the camera or location state.
 */
export interface PhotoSession {
  camera: CameraState;
  items: readonly CapturedPhoto[];
}

/**
 * The state of one photo's technical check. `running` is a session state; the
 * other kinds are what the port answered, and the report text is never
 * interpreted. A photo with no entry has not been checked.
 */
export type PhotoCheckState = { kind: 'running' } | PhotoCheckResult;

/**
 * How the worker settled one photo's quality review (Step 3). It is the worker's explicit decision about the check result
 * the photo has NOW:
 * - `used`: the result was Passed or Needs Improvement and the worker chose to use the photo;
 * - `overridden`: the result was Failed and the worker explicitly confirmed keeping the photo;
 * - `acknowledged`: the check did not run (Unable to Check) and the worker explicitly chose to continue without it.
 * It never deletes or edits a photo. See `captureReducer.ts` for when it is created and dropped.
 */
export type PhotoReviewKind = 'used' | 'overridden' | 'acknowledged';

export interface PhotoReview {
  kind: PhotoReviewKind;
}

export interface CaptureSession {
  id: CaptureSessionId;
  /** The Inspection assignment this observation is for (contract 5.17). Absent for an independent observation. */
  assignmentId?: string;
  step: CaptureStep;
  createdAt: EpochMillis;
  /** Changes only when a change is accepted (a rejected action leaves it as it was). */
  updatedAt: EpochMillis;
  /** The latest location attempt. Independent of `locationEvidence`. */
  location: LocationAttemptState;
  /**
   * The last VALID location (device GPS or manual selection), or `null` when none
   * was ever captured. Only a valid result or an explicit selection changes it: a
   * new attempt, a refusal, a failure or a low-accuracy reading never clears it.
   */
  locationEvidence: LocationEvidence | null;
  photos: PhotoSession;
  /** Check state by photo id. An entry exists only while that photo exists. */
  checks: Readonly<Record<string, PhotoCheckState>>;
  /**
   * The worker's review decision by photo id. An entry exists only while that photo exists AND its current check state is
   * the one the decision was made on: a new check state, a retake or a removal drops it.
   */
  reviews: Readonly<Record<string, PhotoReview>>;
  /**
   * What the worker entered on Step 4 (Disease & Symptoms): stable codes and raw text only, never a translated label. It lives
   * with the session, so it survives Back and Next between steps, and it is gone when the session is discarded or the app
   * closes. Photos, location and their checks never change it. See `stepDetails.ts`.
   */
  details: DetailsDraft;
}

/**
 * The lifecycle of the in-memory session.
 * - `idle`: no session has been started (the initial state).
 * - `active`: a session is in progress.
 * - `discarded`: the last session was thrown away. It carries only the id and the
 *   time, so a screen can tell "discarded" from "never started". Nothing of the
 *   session is kept.
 */
export type CaptureState =
  | { kind: 'idle' }
  | { kind: 'active'; session: CaptureSession }
  | { kind: 'discarded'; sessionId: CaptureSessionId; discardedAt: EpochMillis };
