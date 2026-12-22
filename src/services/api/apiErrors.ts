/**
 * How a Capture API failure is classified (mobile P0, slice 1). CLASSIFICATION ONLY: nothing here retries, waits or stores.
 * Slice 6 (outbox and retry rules) reads `class` and `retryAfterMs`.
 *
 * RULES
 * - The answer is decided by the `code` field of the response body and by nothing else. The HTTP status and any message text are
 *   never used to pick a class; an unknown, missing or non-string code is the safe `generic` failure.
 * - The table follows the backend registry (`src/common/errors/error-registry.ts` of the Capture service), not the DTO draft.
 * - A failure never carries a token, a header, a request body or a server message: only fixed values.
 */
export type FailureClass =
  /** Sign in again. No retry. Keep the unsent data. */
  | 'auth'
  /** The request itself is wrong or refused for good. A retry with the same request cannot succeed. */
  | 'definite'
  /** The submission is in a state that needs its receipt read first (stale generation, version conflict, expired, finalized...). */
  | 'stateConflict'
  /** Try again later with the SAME idempotency key, after a backoff (`retryAfterMs` when the server said so). */
  | 'retryable'
  /** Unknown or unusable answer. Not retried automatically; the caller decides. */
  | 'generic'
  /** Nothing was sent (no base URL, or no session). */
  | 'notSent';

export type AuthAction = 'signInAgain' | 'notAllowed';

/** Codes the backend registry defines. */
export const KNOWN_CODES = {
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
} as const satisfies Record<string, FailureClass>;

export type KnownCode = keyof typeof KNOWN_CODES;

/** Codes made by the client itself (never read from a response). */
export type LocalCode = 'api_unavailable' | 'no_session' | 'network_error' | 'timeout' | 'bad_response' | 'unknown';

const FORBIDDEN_CODES: readonly string[] = ['auth.forbidden', 'auth.forbidden_role', 'auth.forbidden_scope'];

export interface ApiFailure {
  class: FailureClass;
  code: KnownCode | LocalCode;
  /** For `auth`: sign in again, or the worker is not allowed to do this. */
  action?: AuthAction;
  /** The HTTP status, for diagnostics only. It never decides the class. */
  status?: number;
  /** Backoff the server asked for (`Retry-After` seconds, else `details.retryAfterSeconds`), in milliseconds. */
  retryAfterMs?: number;
  /** The server's correlation id, when it is well formed. Safe to show to support. */
  correlationId?: string;
}

export const isKnownCode = (value: unknown): value is KnownCode =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(KNOWN_CODES, value);

const MAX_RETRY_AFTER_MS = 5 * 60 * 1000;

const clampRetry = (seconds: number): number => Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);

/** `Retry-After` as whole seconds (the HTTP-date form is not used by this API and is ignored). */
export function parseRetryAfter(header: unknown, details: unknown): number | undefined {
  if (typeof header === 'string' && /^\d{1,6}$/.test(header.trim())) {
    return clampRetry(Number(header.trim()));
  }
  const seconds = (details as { retryAfterSeconds?: unknown } | null | undefined)?.retryAfterSeconds;
  return typeof seconds === 'number' && Number.isSafeInteger(seconds) && seconds >= 0 ? clampRetry(seconds) : undefined;
}

const CORRELATION_ID = /^[A-Za-z0-9_-]{8,64}$/;

/** Classifies a failed response from its parsed body. `body` may be anything (or undefined when it was not JSON). */
export function classifyFailure(
  status: number,
  body: unknown,
  headers: { retryAfter?: string | null; correlationId?: string | null },
): ApiFailure {
  const record = body !== null && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  const correlation = typeof record?.correlationId === 'string' ? record.correlationId : headers.correlationId;
  const correlationId = typeof correlation === 'string' && CORRELATION_ID.test(correlation) ? correlation : undefined;
  const code = record?.code;
  if (!isKnownCode(code)) {
    return { class: 'generic', code: 'unknown', status, ...(correlationId ? { correlationId } : {}) };
  }
  const failureClass: FailureClass = KNOWN_CODES[code];
  const failure: ApiFailure = { class: failureClass, code, status };
  if (failureClass === 'auth') {
    failure.action = FORBIDDEN_CODES.includes(code) ? 'notAllowed' : 'signInAgain';
  }
  if (failureClass === 'retryable') {
    const retryAfterMs = parseRetryAfter(headers.retryAfter, record?.details);
    if (retryAfterMs !== undefined) {
      failure.retryAfterMs = retryAfterMs;
    }
  }
  if (correlationId) {
    failure.correlationId = correlationId;
  }
  return failure;
}

/** True when the worker must sign in again (the two codes of the rule, and every other session or token problem). */
export const needsSignIn = (failure: ApiFailure): boolean => failure.class === 'auth' && failure.action === 'signInAgain';
