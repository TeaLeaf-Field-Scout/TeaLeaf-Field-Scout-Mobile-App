import { QUALITY_OUTCOMES } from '../camera/quality/photoQualityTypes';
import { getCapturePorts } from './ports';
import type { PhotoCheckPort, PhotoCheckResult, PhotoCheckSignal } from './ports';
import { dispatchCapture, getCaptureState } from './useCaptureSession';

/**
 * The photo check RUNNER (Step 3, Image Quality Check, phase 2): runs the technical check over the photos of the CURRENT
 * observation and records each answer in the session, against the right photo.
 *
 * It is a plain module, not a hook and not a screen: no React, no navigation, no timer. The Photo check screen (a later
 * phase) starts a run, shows the session's check states, and cancels the run when it goes away.
 *
 * WHAT IT GUARANTEES
 * - ONE PHOTO AT A TIME, in the session's order, so the phone is never decoding several photos at once. A photo that is
 *   already `running` (another run has it) is skipped, so one photo is never checked twice at once.
 * - RESULT ASSOCIATION. An answer is applied only if, when it arrives, the SAME session is still active and the photo
 *   still exists with the SAME reference (`uri`) it was started with. The reducer enforces the reference again
 *   (`stalePhoto`), so an answer for a picture that a retake replaced is dropped even if the retake reused the photo id.
 * - STALE-SESSION SAFETY. A session that was discarded or replaced while a check was running never receives its answer.
 * - REMOVAL AND REPLACEMENT DURING A CHECK. The reducer already drops a photo's check state when the photo is removed or
 *   replaced; the late answer then finds nothing to attach to and is dropped.
 * - CANCELLATION. `cancel()` stops the run from starting more photos, tells the adapter to stop (`signal`), removes the
 *   `running` state of the photo that was in flight (so nothing is left "checking" forever) and drops that photo's late
 *   answer. A cancelled photo is simply "not checked"; nothing is claimed about it.
 * - FAILURE IS NEVER A PASS. A port that rejects, answers something unexpected, or returns a report that is not a valid
 *   structured result is recorded as `failed`, which the UI treats as "Unable to Check". `outcomeOfCheck` maps every
 *   non-`completed` answer to `unableToCheck`.
 * - It never throws and its promise never rejects.
 * - It never deletes, edits or moves a photo, and it never changes the photo list.
 */

export { outcomeOfCheck } from './photoCheckStatus';
export type { PhotoCheckStatus } from './photoCheckStatus';

/** A report is usable only if it is a complete structured result. Anything else is treated as a failed check. */
function isValidReport(report: unknown): boolean {
  if (report === null || typeof report !== 'object') {
    return false;
  }
  const candidate = report as { outcome?: unknown; criteria?: unknown; measurements?: unknown; thresholdsVersion?: unknown };
  return (
    typeof candidate.outcome === 'string' &&
    (QUALITY_OUTCOMES as readonly string[]).includes(candidate.outcome) &&
    Array.isArray(candidate.criteria) &&
    candidate.criteria.length > 0 &&
    candidate.measurements !== null &&
    typeof candidate.measurements === 'object' &&
    typeof candidate.thresholdsVersion === 'string'
  );
}

function normalise(result: unknown): PhotoCheckResult {
  if (result !== null && typeof result === 'object') {
    const kind = (result as { kind?: unknown }).kind;
    if (kind === 'completed') {
      return isValidReport((result as { report?: unknown }).report) ? (result as PhotoCheckResult) : { kind: 'failed' };
    }
    if (kind === 'unavailable' || kind === 'deviceUnavailable' || kind === 'failed') {
      return { kind };
    }
  }
  return { kind: 'failed' };
}

export interface PhotoCheckRunOptions {
  /** Check only these photos, in this order. Default: every photo of the session that has no check state yet. */
  photoIds?: readonly string[];
  /** The port to use. Default: the registered photo-check port. */
  port?: PhotoCheckPort;
  /** The clock for the reducer's `updatedAt`. Default: `Date.now`. */
  now?: () => number;
}

export interface PhotoCheckRunSummary {
  /** How many photos got an answer recorded (any kind). */
  recorded: number;
  /** How many were skipped because they changed, vanished or were already being checked. */
  skipped: number;
  cancelled: boolean;
}

export interface PhotoCheckRun {
  /** Stops the run (see the guarantees above). Safe to call more than once and after the run has finished. */
  cancel(): void;
  /** Resolves when the run has finished or was cancelled. Never rejects. */
  done: Promise<PhotoCheckRunSummary>;
}

interface Target {
  id: string;
  uri: string;
}

/** Starts a run over the photos of the current observation. With no active session it finishes at once. */
export function startPhotoChecks(options: PhotoCheckRunOptions = {}): PhotoCheckRun {
  const now = options.now ?? Date.now;
  const signal = { cancelled: false };
  const summary: PhotoCheckRunSummary = { recorded: 0, skipped: 0, cancelled: false };
  let inFlight: { sessionId: string; photo: Target } | null = null;

  const start = getCaptureState();
  const sessionId = start.kind === 'active' ? start.session.id : null;

  /** The photo as the session holds it now, if it is the same session and the same picture. */
  const current = (photo: Target) => {
    const state = getCaptureState();
    if (state.kind !== 'active' || state.session.id !== sessionId) {
      return null;
    }
    const found = state.session.photos.items.find(item => item.id === photo.id);
    return found && found.uri === photo.uri ? state.session : null;
  };

  const clearRunning = (photo: Target) => {
    const session = current(photo);
    if (session && session.checks[photo.id]?.kind === 'running') {
      dispatchCapture({ type: 'photoCheckCleared', photoId: photo.id, now: now() });
    }
  };

  const run = async (): Promise<PhotoCheckRunSummary> => {
    if (start.kind !== 'active') {
      return summary;
    }
    // Yield once so a `cancel()` called right after `startPhotoChecks` returns takes effect before any photo is started.
    await Promise.resolve();
    const wanted = options.photoIds;
    const targets: Target[] = [];
    if (wanted) {
      for (const id of wanted) {
        const photo = start.session.photos.items.find(item => item.id === id);
        if (photo && !targets.some(target => target.id === id)) {
          targets.push({ id: photo.id, uri: photo.uri });
        }
      }
    } else {
      for (const photo of start.session.photos.items) {
        if (start.session.checks[photo.id] === undefined) {
          targets.push({ id: photo.id, uri: photo.uri });
        }
      }
    }

    for (const photo of targets) {
      if (signal.cancelled) {
        break;
      }
      const session = current(photo);
      if (!session || session.checks[photo.id]?.kind === 'running') {
        summary.skipped += 1;
        continue;
      }
      const marked = dispatchCapture({ type: 'photoCheckChanged', photoId: photo.id, photoUri: photo.uri, check: { kind: 'running' }, now: now() });
      if (!marked.accepted) {
        summary.skipped += 1;
        continue;
      }
      inFlight = { sessionId: start.session.id, photo };

      let answer: PhotoCheckResult;
      try {
        const port = options.port ?? getCapturePorts().photoCheck;
        answer = normalise(await port.checkPhoto(photo.id, photo.uri, signal as PhotoCheckSignal));
      } catch {
        answer = { kind: 'failed' };
      }
      inFlight = null;

      if (signal.cancelled) {
        // The caller no longer wants it. The in-flight state was already cleared by `cancel()`.
        break;
      }
      if (!current(photo)) {
        // Removed, replaced or in another session by now: there is nothing correct to attach the answer to.
        summary.skipped += 1;
        continue;
      }
      const applied = dispatchCapture({ type: 'photoCheckChanged', photoId: photo.id, photoUri: photo.uri, check: answer, now: now() });
      if (applied.accepted) {
        summary.recorded += 1;
      } else {
        summary.skipped += 1;
      }
    }
    summary.cancelled = signal.cancelled;
    return summary;
  };

  const done = run().catch(() => {
    summary.cancelled = signal.cancelled;
    return summary;
  });

  return {
    cancel() {
      if (signal.cancelled) {
        return;
      }
      signal.cancelled = true;
      summary.cancelled = true;
      if (inFlight) {
        const flying = inFlight;
        inFlight = null;
        if (current(flying.photo)) {
          clearRunning(flying.photo);
        }
      }
    },
    done,
  };
}
