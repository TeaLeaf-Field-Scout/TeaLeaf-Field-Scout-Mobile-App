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
