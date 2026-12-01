/**
 * Capture capability ports (F3.1).
 *
 * Three small interfaces through which the future capture screens will reach
 * device capabilities: `LocationPort`, `CameraPort` and `PhotoCheckPort`. They are
 * NOT a backend contract and NOT a data model. Nothing here talks to a device,
 * the network, storage or a permission system: F3.1 only defines the shapes and
 * the safe DEFAULT, which answers "unavailable" to everything, in every build.
 *
 * FIVE DIFFERENT ANSWERS, NEVER MERGED. Every result separates:
 * - `unavailable`: there is no implementation of this capability in this build
 *   (the default). It says nothing about the device or the worker;
 * - `permissionDenied`: the worker (or the system) refused access, and asking again is possible;
 * - `permissionBlocked`: access was refused and the system will not ask again, so it can only be
 *   changed in the phone's settings (only where the platform reports it; iOS reports it as
 *   `permissionDenied`);
 * - `deviceUnavailable`: an implementation exists but the device cannot provide
 *   the capability right now (for example location services are off, or the
 *   camera is in use);
 * - `failed`: the operation was attempted and did not work;
 * - a real answer (`located`, `ready`, `captured`, `completed`).
 * A valid EMPTY state is a different thing again: a photo session with no photos
 * yet is a normal, successful state (see `session.ts`), never `unavailable`.
 *
 * NO FAKE SUCCESS. No default returns a position, a photo or a quality result.
 * No value here is a threshold, timeout, count limit or catalogue: those are
 * pending team decisions.
 *
 * The specialized Tea Leaf Photo Quality Check (`PhotoCheckPort`) is a photo
 * technical check only. It has nothing to do with the removed Task Checklist and
 * must stay separate from it.
 */
import type { PhotoQualityResult } from '../camera/quality/photoQualityTypes';


/** Where a location came from: the device's GPS, or a point the worker placed (shown as "Manual Selection"). */
export type LocationSource = 'device' | 'manual';

/**
 * A VALID location the worker can attach to an observation (F3.3-A). A
 * UI-coordination shape, NOT a wire format, database row or backend DTO. Values are
 * exactly as the source reported them: nothing is estimated, rounded, defaulted or
 * substituted, and a missing optional value stays MISSING (never 0, never a copy
 * of another field).
 *
 * TWO DIFFERENT TIMES, never merged (epoch milliseconds, the project's convention):
 * - `obtainedAt`: when THIS APP obtained or recorded the evidence. Always present.
 * - `deviceFixTime`: when the DEVICE says the GPS fix was acquired. Present only
 *   when the device reported it. A manual selection has none, and a provider may
 *   not supply one. It is never filled in from `obtainedAt`.
 *
 * `accuracyMeters` is the device-reported accuracy, when it reported one. A manual
 * selection has none. It is never judged against a threshold here (none is approved).
 *
 * Use `validateLocationEvidence` (`locationEvidence.ts`): invalid values never
 * become evidence.
 */
export interface LocationEvidence {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  obtainedAt: number;
  deviceFixTime?: number;
  source: LocationSource;
}

/**
 * What one location attempt answered. Every outcome is its own kind and none is
 * merged into a generic failure:
 * - `located`: a usable device fix (carries the evidence);
 * - `lowAccuracy`: the source reports a fix it considers too imprecise. It carries
 *   the reading as a CANDIDATE only: it is never evidence by itself. No numeric
 *   threshold is defined here: the SOURCE says so, until a policy is approved;
 * - `unavailable`: no implementation of this capability in this build (the default);
 * - `permissionDenied`: the worker (or the system) refused access;
 * - `gpsDisabled`: location services are switched off;
 * - `noFix`: services are on but no position could be obtained;
 * - `timeout`: no position arrived within the time allowed (`LOCATION_TIMEOUT_MS`);
 * - `deviceUnavailable`: the device or provider cannot provide it right now;
 * - `failed`: the attempt was made and did not work.
 */
export type LocationResult =
  | { kind: 'located'; evidence: LocationEvidence }
  | { kind: 'lowAccuracy'; evidence: LocationEvidence }
  | { kind: 'unavailable' }
  | { kind: 'permissionDenied' }
  | { kind: 'permissionBlocked' }
  | { kind: 'gpsDisabled' }
  | { kind: 'noFix' }
  | { kind: 'timeout' }
  | { kind: 'deviceUnavailable' }
  | { kind: 'failed' };

/**
 * What a live watch reports (Map tab, foreground only): a position, or a problem that ENDED the watch (permission lost, location
 * services off, no provider). After `onProblem` nothing more is reported and the caller shows the problem with a Retry.
 */
export interface LocationWatchHandlers {
  onPosition(result: Extract<LocationResult, { kind: 'located' | 'lowAccuracy' }>): void;
  onProblem(result: Exclude<LocationResult, { kind: 'located' | 'lowAccuracy' }>): void;
}

/** Future source of observation location evidence. */
export interface LocationPort {
  /** One attempt to obtain a location. Retrying is the caller's choice; nothing here retries by itself. */
  requestLocation(): Promise<LocationResult>;
  /**
   * OPTIONAL live updates for the Map tab ("Follow my location"). Returns a function that stops the watch (safe to call twice).
   * Throttled; positions are passed on in memory only, never stored, logged or sent. A port without this method cannot follow.
   */
  watchLocation?(handlers: LocationWatchHandlers): () => void;
}

/** Whether the camera can be used right now. `ready` carries nothing: it is not a photo. */
export type CameraAvailability =
  | { kind: 'ready' }
  | { kind: 'unavailable' }
  | { kind: 'permissionDenied' }
  | { kind: 'deviceUnavailable' }
  | { kind: 'failed' };

/**
 * One captured photo as the session holds it. `uri` is an opaque reference (the
 * UI never parses it). No size, dimensions, order, time or integrity data is
 * defined here: those are pending the requirements reconciliation.
 */
export interface CapturedPhoto {
  /** Opaque identifier, unique within one session. */
  id: string;
  uri: string;
}

export type CapturePhotoResult =
  | { kind: 'captured'; photo: CapturedPhoto }
  | { kind: 'unavailable' }
  | { kind: 'permissionDenied' }
  | { kind: 'deviceUnavailable' }
  | { kind: 'failed' };

/** Future source of camera availability and photo capture. Removing or retaking a photo is a session change, not a port call. */
export interface CameraPort {
  checkAvailability(): Promise<CameraAvailability>;
  capturePhoto(): Promise<CapturePhotoResult>;
}

/**
 * What a completed photo check reports: the STRUCTURED technical result (Step 3, Image Quality Check). It carries the
 * overall outcome, one result per criterion (outcome, reason code and measured value), the raw measurements and the
 * version of the thresholds that produced it. Outcomes and reasons are fixed vocabularies (see the quality model), never
 * display text: the screens translate them. A report is a technical photo check only and never identifies anything.
 */
export type PhotoCheckReport = PhotoQualityResult;

/**
 * The answer of one photo check. `completed` carries the report, whose outcome may itself be `unableToCheck` (for
 * example when the pixels could not be read). The other kinds mean the check could not be carried out at all; every one
 * of them is "unable to check" to the worker and none of them is ever a pass.
 */
export type PhotoCheckResult =
  | { kind: 'completed'; report: PhotoCheckReport }
  | { kind: 'unavailable' }
  | { kind: 'deviceUnavailable' }
  | { kind: 'failed' };

/**
 * Lets the caller tell an in-flight check that nobody wants its answer any more. A check cannot be aborted natively,
 * so the adapter only stops starting further steps, and the caller drops a late answer.
 */
export interface PhotoCheckSignal {
  readonly cancelled: boolean;
}

/** On-device technical check of one photo. It never identifies or diagnoses a disease. */
export interface PhotoCheckPort {
  /** Checks one photo, by the session's opaque id and the photo's opaque reference. Never rejects. */
  checkPhoto(photoId: string, photoUri: string, signal?: PhotoCheckSignal): Promise<PhotoCheckResult>;
}

/** The three ports together, so a caller registers or reads them as one set. */
export interface CapturePorts {
  location: LocationPort;
  camera: CameraPort;
  photoCheck: PhotoCheckPort;
}

/**
 * The DEFAULT ports. Every answer is "unavailable", in every build. They contain
 * no data, never answer success, never claim a permission was denied or a device
 * failed (they do not know), and never fall back to a fake.
 */
export const unavailableCapturePorts: CapturePorts = {
  location: {
    requestLocation: async () => ({ kind: 'unavailable' }),
  },
  camera: {
    checkAvailability: async () => ({ kind: 'unavailable' }),
    capturePhoto: async () => ({ kind: 'unavailable' }),
  },
  photoCheck: {
    checkPhoto: async () => ({ kind: 'unavailable' }),
  },
};

let active: CapturePorts | null = null;

/**
 * The active ports: whatever was registered with `setCapturePorts`, otherwise the
 * `unavailable` defaults. Nothing in this folder imports a fake or a real
 * implementation, so without an explicit registration nothing can supply data.
 */
export function getCapturePorts(): CapturePorts {
  return active ?? unavailableCapturePorts;
}

/**
 * Registers ports, or restores the `unavailable` defaults when given `null`. A
 * partial set replaces only the ports it names. Only an approved adapter or a
 * test calls this; no development fake exists in production code in F3.1.
 */
export function setCapturePorts(next: Partial<CapturePorts> | null): void {
  active = next === null ? null : { ...getCapturePorts(), ...next };
}
