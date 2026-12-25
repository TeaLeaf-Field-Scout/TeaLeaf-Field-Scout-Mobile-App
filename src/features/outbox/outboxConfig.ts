/**
 * The outbox limits, in ONE place so a policy change is a one-line edit (owner-approved values, slice O1).
 * Nothing else in the app may hold a copy of these numbers; the tests read them from here.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Total send attempts of one entry, over all its steps, before it needs attention. */
export const OUTBOX_MAX_ATTEMPTS = 8;

/** Entries that are not yet accepted by the server (any state before `finalized`), per signed-in user. */
export const OUTBOX_MAX_UNSENT_ENTRIES = 10;

/** How long an entry that was never created on the server may wait before it needs attention. */
export const OUTBOX_MAX_AGE_NOT_CREATED_MS = 30 * DAY_MS;

/** How long a `done` entry is kept on the phone as local proof of what was sent. */
export const OUTBOX_DONE_RETENTION_MS = 7 * DAY_MS;

/**
 * Persisted backoff (slice O3), stored in `next_attempt_at`: after the n-th failed attempt the entry waits
 * `min(CAP, BASE * 2^(n-1))` milliseconds, reduced by a random 0 to JITTER fraction (so the wait is between 50% and 100% of that
 * with JITTER 0.5). A server `Retry-After` is a floor. First waits (no jitter): 5 s, 10 s, 20 s, 40 s, 80 s, 160 s, 320 s, 640 s.
 */
export const OUTBOX_BACKOFF_BASE_MS = 5_000;
export const OUTBOX_BACKOFF_CAP_MS = 15 * 60 * 1000;
export const OUTBOX_BACKOFF_JITTER = 0.5;

/**
 * How long a step may stay `sending` before the runner treats the answer as lost and reads the receipt first. The upload and finalize
 * values are the backend's own idempotency lease (120 s and 30 s); the create value is the same as finalize (a small JSON request).
 */
export const OUTBOX_LEASE_MS = { create: 30_000, upload: 120_000, finalize: 30_000 } as const;
