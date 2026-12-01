import { classifyLocationAccuracy } from './locationAccuracy';
import type { LocationAccuracyClass } from './locationAccuracy';
import type { LocationEvidence } from './ports';
import type { CaptureSession } from './session';

/**
 * Location acceptance policy (Phase 2C, P2). PROVISIONAL, like the thresholds it builds on.
 *
 * PURE: no clock, device, network, storage or React. It only decides, from the accuracy class of a DEVICE fix,
 * whether the fix may become the accepted location by itself, and exposes the class of what the session holds so a
 * later UI can show a warning. Nothing here stores a class: it is always DERIVED from the stored raw accuracy, so it
 * can never disagree with it.
 *
 * - EXCELLENT, GOOD and FAIR: accepted automatically. FAIR keeps its class (a later UI shows the moderate warning).
 * - UNKNOWN (no usable accuracy, project lead decision): NOT reliable enough to accept by itself. It is held as a
 *   candidate, the previously accepted location is kept, and it is never labelled EXCELLENT or GOOD.
 * - POOR and VERY_POOR: never accepted automatically; held as a candidate until the worker explicitly accepts it.
 *
 * An explicitly accepted candidate keeps its class (an accepted UNKNOWN fix still reads UNKNOWN).
 */

const AUTO_ACCEPTED_CLASSES: readonly LocationAccuracyClass[] = ['EXCELLENT', 'GOOD', 'FAIR'];

/** Whether a device fix of this class may become the accepted location without the worker's explicit choice. */
export function isAutoAcceptedClass(accuracyClass: LocationAccuracyClass): boolean {
  return AUTO_ACCEPTED_CLASSES.includes(accuracyClass);
}

/**
 * The class of a piece of evidence, or `null` for evidence the accuracy policy does not apply to (a manual selection
 * has no accuracy: the policy covers device GPS only).
 */
export function accuracyClassOfEvidence(evidence: LocationEvidence | null): LocationAccuracyClass | null {
  if (evidence === null || evidence.source !== 'device') {
    return null;
  }
  return classifyLocationAccuracy(evidence.accuracyMeters);
}

/** The class of the session's ACCEPTED location (`null` when there is none or it is not a device fix). */
export function acceptedLocationAccuracyClass(session: CaptureSession): LocationAccuracyClass | null {
  return accuracyClassOfEvidence(session.locationEvidence);
}

/** The class of the pending low-accuracy CANDIDATE (`null` when no candidate is waiting). */
export function candidateLocationAccuracyClass(session: CaptureSession): LocationAccuracyClass | null {
  return session.location.kind === 'lowAccuracy' ? accuracyClassOfEvidence(session.location.candidate) : null;
}
