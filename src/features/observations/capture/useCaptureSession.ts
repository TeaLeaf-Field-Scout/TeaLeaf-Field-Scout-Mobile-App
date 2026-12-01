import { useSyncExternalStore } from 'react';
import { applyCaptureAction, initialCaptureState } from './captureReducer';
import type { CaptureAction, CaptureTransition } from './captureReducer';
import { canOfferManualPin } from './manualPin';
import { getCapturePorts } from './ports';
import type { LocationResult } from './ports';
import type { CaptureState } from './session';

/**
 * The in-memory home of the ONE capture session (F3.2).
 *
 * The four capture routes are separate screens, so they need somewhere shared to
 * read the session from. Route parameters cannot carry it (their contracts are
 * fixed) and there is no screen above them to hold it, so it lives here: a small
 * module-level holder around the F3.1 reducer, read through React's built-in
 * `useSyncExternalStore`. It is feature-local, adds no library and is not
 * connected to the app's global store.
 *
 * IT IS IN MEMORY ONLY. Nothing is saved: the session is gone when the app
 * closes, and `resetCaptureSession` (used by tests) clears it at any time.
 *
 * Time and identity are supplied HERE, by the caller of the reducer, so the
 * reducer itself stays deterministic. The session id is a plain in-memory
 * counter ("capture-session-1"): it is not an observation id, a server id or an
 * idempotency key, and it is not unique across restarts.
 */

let state: CaptureState = initialCaptureState;
let counter = 0;
let attemptCounter = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach(listener => listener());
}

/** The current in-memory capture state. */
export function getCaptureState(): CaptureState {
  return state;
}

/** Applies one reducer action. Subscribers are told only when the state actually changed. */
export function dispatchCapture(action: CaptureAction): CaptureTransition {
  const result = applyCaptureAction(state, action);
  if (result.state !== state) {
    state = result.state;
    emit();
  }
  return result;
}

/** Starts a new in-memory session now, with the next in-memory id. Rejected (and unchanged) if one is already active. */
export function startCaptureSession(assignmentId?: string): CaptureTransition {
  const result = dispatchCapture({ type: 'start', sessionId: `capture-session-${counter + 1}`, assignmentId, now: Date.now() });
  if (result.accepted) {
    counter += 1;
  }
  return result;
}

/**
 * The worker's explicit choice to use the pending low-accuracy / unknown-accuracy candidate (P2 action
 * `locationCandidateAccepted`). Rejected (state unchanged) when no candidate is waiting.
 */
export function acceptLocationCandidate(): CaptureTransition {
  return dispatchCapture({ type: 'locationCandidateAccepted', now: Date.now() });
}

/**
 * Starts a location attempt with a NEW id ("location-attempt-1", "-2", ...) and returns
 * that id, which the caller must pass back when it dispatches the attempt's result
 * (`resolveLocationAttempt`). Returns `null` when nothing was started (no active
 * session). The counter lives in memory only, is never reset (so an id is never reused
 * in this run of the app) and is not persisted; the reducer itself generates nothing.
 */
export function startLocationAttempt(): string | null {
  const attemptId = `location-attempt-${attemptCounter + 1}`;
  const result = dispatchCapture({ type: 'locationAttemptStarted', attemptId, now: Date.now() });
  if (!result.accepted) {
    return null;
  }
  attemptCounter += 1;
  return attemptId;
}

/** Delivers the result of the attempt `attemptId`. A late result from an earlier attempt is ignored by the reducer. */
export function resolveLocationAttempt(attemptId: string, result: LocationResult): CaptureTransition {
  return dispatchCapture({ type: 'locationAttemptResolved', attemptId, result, now: Date.now() });
}

const RESULT_KINDS: readonly string[] = [
  'located',
  'lowAccuracy',
  'unavailable',
  'permissionDenied',
  'permissionBlocked',
  'gpsDisabled',
  'noFix',
  'timeout',
  'deviceUnavailable',
  'failed',
];

/**
 * One device location attempt through the registered `LocationPort`: the id comes from
 * `startLocationAttempt`, the port is asked once, and the answer is delivered with that id,
 * so a late answer from an earlier attempt is ignored by the reducer. A press while an
 * attempt is already running is a no-op (no second request). A port that throws, or
 * answers with something that is not a known result, ends the attempt as `failed`: the
 * port is never trusted to be well-behaved, and no coordinates are ever invented.
 * It dispatches to the in-memory store only, so it is safe if the screen has unmounted.
 */
export async function requestDeviceLocation(): Promise<void> {
  if (state.kind !== 'active' || state.session.location.kind === 'requesting') {
    return;
  }
  const attemptId = startLocationAttempt();
  if (attemptId === null) {
    return;
  }
  let result: LocationResult;
  try {
    const answer = await getCapturePorts().location.requestLocation();
    result =
      answer !== null && typeof answer === 'object' && RESULT_KINDS.includes((answer as { kind?: string }).kind ?? '')
        ? answer
        : { kind: 'failed' };
  } catch {
    result = { kind: 'failed' };
  }
  resolveLocationAttempt(attemptId, result);
}

/**
 * The worker's pin on the map (contract 5.15): manual provenance and no accuracy. Refused unless the pin is offered for this
 * session right now (`canOfferManualPin`), so it can never replace a GPS reading.
 */
export function selectManualLocation(latitude: number, longitude: number): boolean {
  if (state.kind !== 'active' || !canOfferManualPin(state.session)) {
    return false;
  }
  return dispatchCapture({ type: 'manualLocationSelected', latitude, longitude, now: Date.now() }).accepted;
}

/** Throws the session away. Nothing was saved, so nothing is lost beyond this screen's own state. */
export function discardCaptureSession(): CaptureTransition {
  return dispatchCapture({ type: 'discard', now: Date.now() });
}

/** Back to "no session", without a trace. */
export function resetCaptureSession(): void {
  dispatchCapture({ type: 'reset' });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The current capture state, re-rendering when it changes. */
export function useCaptureState(): CaptureState {
  return useSyncExternalStore(subscribe, getCaptureState, getCaptureState);
}

/**
 * Subscribes a plain function (no React) to EVERY accepted change of the capture state, and returns the function that
 * unsubscribes. The listener is called synchronously right after the change, with no arguments: read the new state with
 * `getCaptureState()`. The camera module uses it to remember a session's photos so it can clean them up when that
 * session is discarded or reset. A listener must not throw: a throwing listener stops the ones after it.
 */
export function subscribeCaptureState(listener: () => void): () => void {
  return subscribe(listener);
}
