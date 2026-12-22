/**
 * @format
 */

import { classifyFailure, isKnownCode, KNOWN_CODES, needsSignIn, parseRetryAfter } from '../src/services/api/apiErrors';
import type { FailureClass } from '../src/services/api/apiErrors';

const NO_HEADERS = {};

/** The expected class of every code of the backend registry (error-registry.ts of the Capture service). */
const EXPECTED: Record<string, FailureClass> = {
  request_malformed: 'definite',
  'auth.token_missing': 'auth',
  'auth.token_malformed': 'auth',
  'auth.token_invalid': 'auth',
  'auth.token_expired': 'auth',
  'auth.session_invalid': 'auth',
  'auth.forbidden': 'auth',
  'auth.forbidden_role': 'auth',
  'auth.forbidden_scope': 'auth',
  'auth.device_revoked': 'auth',
  not_found: 'definite',
  manifest_changed: 'stateConflict',
  submission_generation_stale: 'stateConflict',
  submission_version_conflict: 'stateConflict',
  submission_already_finalized: 'stateConflict',
  request_in_progress: 'retryable',
  submission_expired: 'stateConflict',
  payload_too_large: 'definite',
  unsupported_media_type: 'definite',
  validation_failed: 'definite',
  photo_count_out_of_range: 'definite',
  capture_context_immutable: 'definite',
  idempotency_key_reused: 'definite',
  image_hash_mismatch: 'definite',
  submission_incomplete: 'definite',
  submission_quarantined: 'stateConflict',
  rate_limited: 'retryable',
  'auth.unavailable': 'retryable',
};

describe('error classification (from the body code only)', () => {
  it('has exactly the backend registry codes, no more and no fewer', () => {
    expect(Object.keys(KNOWN_CODES).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(Object.entries(EXPECTED))('%s is %s', (code, expectedClass) => {
    const failure = classifyFailure(400, { code, correlationId: 'corr-12345678' }, NO_HEADERS);
    expect(failure).toMatchObject({ class: expectedClass, code, correlationId: 'corr-12345678' });
  });

  it('auth.session_invalid and auth.device_revoked: sign in again, never retry', () => {
    for (const code of ['auth.session_invalid', 'auth.device_revoked']) {
      const failure = classifyFailure(code === 'auth.device_revoked' ? 403 : 401, { code }, NO_HEADERS);
      expect(failure.class).toBe('auth');
      expect(failure.action).toBe('signInAgain');
      expect(needsSignIn(failure)).toBe(true);
      expect(failure.retryAfterMs).toBeUndefined();
    }
  });

  it('a scope or role denial is "not allowed", not a sign-in', () => {
    for (const code of ['auth.forbidden', 'auth.forbidden_role', 'auth.forbidden_scope']) {
      const failure = classifyFailure(403, { code }, NO_HEADERS);
      expect(failure).toMatchObject({ class: 'auth', action: 'notAllowed' });
      expect(needsSignIn(failure)).toBe(false);
    }
  });

  it('the HTTP status never decides: a known code wins over any status, an unknown code is generic whatever the status', () => {
    expect(classifyFailure(200, { code: 'validation_failed' }, NO_HEADERS).class).toBe('definite');
    expect(classifyFailure(500, { code: 'not_found' }, NO_HEADERS).class).toBe('definite');
    for (const status of [400, 401, 403, 404, 409, 413, 415, 422, 429, 500, 503]) {
      expect(classifyFailure(status, { code: 'something_new' }, NO_HEADERS)).toMatchObject({ class: 'generic', code: 'unknown', status });
    }
  });

  it('unknown, missing, non-string and inherited codes are the safe generic failure', () => {
    for (const body of [undefined, null, 'text', 42, [], {}, { code: 7 }, { code: null }, { code: '' }, { code: 'constructor' }, { code: '__proto__' }, { message: 'auth.session_invalid' }]) {
      expect(classifyFailure(401, body, NO_HEADERS)).toMatchObject({ class: 'generic', code: 'unknown' });
    }
    expect(isKnownCode('toString')).toBe(false);
  });

  it('a message in the body is never used to classify', () => {
    const failure = classifyFailure(401, { message: 'auth.session_invalid', error: 'auth.device_revoked' }, NO_HEADERS);
    expect(failure.class).toBe('generic');
  });

  it('429 and 503 are retryable with the same key; Retry-After (seconds) wins over details, and is bounded', () => {
    expect(classifyFailure(503, { code: 'auth.unavailable' }, { retryAfter: '5' })).toMatchObject({ class: 'retryable', retryAfterMs: 5000 });
    expect(classifyFailure(429, { code: 'rate_limited', details: { retryAfterSeconds: 9 } }, NO_HEADERS)).toMatchObject({ retryAfterMs: 9000 });
    expect(classifyFailure(429, { code: 'rate_limited', details: { retryAfterSeconds: 9 } }, { retryAfter: '2' })).toMatchObject({ retryAfterMs: 2000 });
    expect(classifyFailure(503, { code: 'auth.unavailable' }, { retryAfter: '999999' }).retryAfterMs).toBe(300000);
    expect(classifyFailure(503, { code: 'auth.unavailable' }, NO_HEADERS).retryAfterMs).toBeUndefined();
    expect(classifyFailure(409, { code: 'request_in_progress' }, NO_HEADERS).class).toBe('retryable');
  });

  it('parseRetryAfter ignores dates, negatives and junk', () => {
    expect(parseRetryAfter('Wed, 21 Oct 2026 07:28:00 GMT', undefined)).toBeUndefined();
    expect(parseRetryAfter('-3', undefined)).toBeUndefined();
    expect(parseRetryAfter('1.5', undefined)).toBeUndefined();
    expect(parseRetryAfter(null, { retryAfterSeconds: -1 })).toBeUndefined();
    expect(parseRetryAfter(null, { retryAfterSeconds: 1.5 })).toBeUndefined();
  });

  it('keeps a well formed correlation id only', () => {
    expect(classifyFailure(404, { code: 'not_found' }, { correlationId: 'abc-12345678' }).correlationId).toBe('abc-12345678');
    expect(classifyFailure(404, { code: 'not_found', correlationId: 'bad id!' }, { correlationId: 'also bad' }).correlationId).toBeUndefined();
  });
});
