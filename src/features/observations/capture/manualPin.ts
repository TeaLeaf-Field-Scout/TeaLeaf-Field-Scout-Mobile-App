import type { CaptureSession, LocationAttemptState } from './session';

/** The attempt outcomes that mean GPS failed. A low-accuracy reading is not a failure: it can be accepted as it is. */
const GPS_FAILED: readonly LocationAttemptState['kind'][] = [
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
 * Whether the worker may place a pin on the map now (contract 5.15). Only for an Inspection, and only when GPS failed and
 * no GPS location is recorded. A pin that was already placed can be moved. PURE.
 */
export function canOfferManualPin(session: CaptureSession): boolean {
  if (session.assignmentId === undefined) {
    return false;
  }
  const evidence = session.locationEvidence;
  if (evidence !== null) {
    return evidence.source === 'manual' && session.location.kind !== 'requesting';
  }
  return GPS_FAILED.includes(session.location.kind);
}
