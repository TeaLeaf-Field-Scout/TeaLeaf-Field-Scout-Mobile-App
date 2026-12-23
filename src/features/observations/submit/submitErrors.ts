/**
 * Maps the typed failure of a failed chain step (`ChainFailure`, from `runP0Chain`) to what the worker sees. PURE: no React, no network.
 * The worker never sees a code, a status, a URL, a token, a coordinate, a note or a path: only a translated sentence chosen by the
 * KIND below. Keys live in `submit.error.*` (en, si, ta).
 */
import type { ChainFailure, ChainStepName } from '../../../services/api/p0Chain';

export type SubmitErrorKind =
  /** Sign-in ended (or no session): explain only. */
  | 'signIn'
  /** The account may not do this. */
  | 'notAllowed'
  /** Something about this observation must be fixed first; a later Submit uses a fresh key (the service does that). */
  | 'fix'
  /** The submission is in a state that needs the receipt, not a resend (expired, quarantined, finalized, stale). */
  | 'conflict'
  /** No connection, a timeout or a busy server: the same key and body are sent again. */
  | 'tryAgain'
  /** Nothing can be sent in this build. */
  | 'unavailable'
  /** The answer could not be confirmed: submit again, which reads the receipt first. */
  | 'verify';

export interface SubmitError {
  kind: SubmitErrorKind;
  /** The i18n key of the sentence. */
  messageKey: string;
  /** The step that stopped. */
  step: ChainStepName;
  /** The primary action is offered again (Submit / Try again). */
  canRetry: boolean;
  /** A shortcut to Disease & Symptoms is offered. */
  canEdit: boolean;
}

const LOCATION = ['noLocation', 'locationNotDeviceFix'];
const PHOTO = ['photoCount', 'photo_unreadable', 'file_missing', 'size_mismatch', 'too_large', 'not_jpeg', 'hash_changed', 'badPhotoFacts'];
const REJECTED_CODES = ['validation_failed', 'request_malformed', 'capture_context_immutable', 'idempotency_key_reused', 'not_found'];
const PHOTO_CODES = ['payload_too_large', 'unsupported_media_type', 'image_hash_mismatch', 'photo_count_out_of_range'];

const error = (step: ChainStepName, kind: SubmitErrorKind, messageKey: string, canRetry: boolean, canEdit = false): SubmitError => ({
  kind,
  messageKey: `submit.error.${messageKey}`,
  step,
  canRetry,
  canEdit,
});

export function mapChainFailure(step: ChainStepName, failure: ChainFailure | undefined): SubmitError {
  if (!failure || failure.kind === 'mismatch') return error(step, 'verify', 'verify', true);
  if (failure.kind === 'receipt') return error(step, 'tryAgain', 'tryAgain', true);

  if (failure.kind === 'local') {
    const reason = failure.reason;
    if (LOCATION.includes(reason)) return error(step, 'fix', 'location', true);
    if (PHOTO.includes(reason)) return error(step, 'fix', 'photo', true);
    if (reason === 'hash_unavailable') return error(step, 'fix', 'photoPrepare', true);
    if (reason === 'incomplete') return error(step, 'fix', 'details', true, true);
    if (reason === 'noScope') return error(step, 'signIn', 'signIn', false);
    return error(step, 'verify', 'verify', true); // noCreate, notReady, answer_inconsistent, receipt_inconsistent
  }

  const f = failure.failure;
  switch (f.class) {
    case 'auth':
      return f.action === 'notAllowed' ? error(step, 'notAllowed', 'notAllowed', false) : error(step, 'signIn', 'signIn', false);
    case 'notSent':
      return f.code === 'no_session' ? error(step, 'signIn', 'signIn', false) : error(step, 'unavailable', 'unavailable', false);
    case 'definite':
      if (f.code === 'submission_incomplete') return error(step, 'fix', 'incomplete', true);
      if (PHOTO_CODES.includes(f.code)) return error(step, 'fix', 'photo', true);
      if (REJECTED_CODES.includes(f.code)) return error(step, 'fix', 'rejected', true);
      return error(step, 'fix', 'rejected', true);
    case 'stateConflict':
      if (f.code === 'submission_expired') return error(step, 'conflict', 'expired', false);
      if (f.code === 'submission_quarantined') return error(step, 'conflict', 'quarantined', false);
      if (f.code === 'submission_already_finalized') return error(step, 'conflict', 'alreadyFinalized', false);
      return error(step, 'conflict', 'stale', false);
    case 'retryable':
    case 'generic':
    default:
      return error(step, 'tryAgain', 'tryAgain', true);
  }
}
