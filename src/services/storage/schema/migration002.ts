import type { Migration } from '../migrations';

/**
 * Migration 2 (outbox, slice O1): the durable queue of observations that were submitted on the phone and still have to reach
 * the server. Additive only (CREATE TABLE and CREATE INDEX); migration 1 is not touched.
 *
 * - `outbox_entry`: one submitted observation. It is OWNED by one signed-in user (`owner_user`, the session subject) and tied
 *   to one estate and division; the repository never reads or writes without all three. The owner is stored inside the
 *   encrypted workspace database. `client_id` is the server path id of the pending submission. `photo_id` and
 *   `draft_origin_id` are plain ids (no foreign key): slice O4 moves the photo row to its new owner and removes the draft in
 *   the same transaction as the insert. `state` holds the state machine (no separate offline state: offline is derived from
 *   `next_attempt_at`). `pause_reason` is set only while the state is `paused_*` and holds the rest state to return to.
 *   Times are epoch milliseconds, like the draft tables.
 * - `outbox_operation`: one row per server step (create, upload, finalize). The idempotency key is fixed when the row is
 *   written; the body and its SHA-256 are saved BEFORE the first send and never replaced, so a retry sends exactly the same
 *   bytes. The upload step has no JSON body (the photo file is the body); its `body_sha256` may hold the photo hash.
 * - There is no ON DELETE CASCADE (migrations may not delete): the app removes the operation rows, then the entry, in one
 *   transaction.
 *
 * PHOTO FILES ARE NOT ENCRYPTED BY THE APP (decision D-9, kept for the pilot): they rely on the app sandbox and Android's
 * file-based encryption. Only the database (this table included) is encrypted by SQLCipher. This is a known limitation.
 *
 * Until slice O3 is accepted this migration may still change (debug builds only, no real data). After that it is immutable and
 * its fingerprint is pinned in `migrations.test.ts`; later changes are new versions.
 */
export const MIGRATION_002_OUTBOX: Migration = {
  version: 2,
  statements: [
    `CREATE TABLE outbox_entry(
  id TEXT PRIMARY KEY NOT NULL,
  owner_user TEXT NOT NULL CHECK (length(owner_user) > 0),
  estate_id TEXT NOT NULL CHECK (length(estate_id) > 0),
  division_id TEXT NOT NULL CHECK (length(division_id) > 0),
  client_id TEXT NOT NULL UNIQUE,
  client_image_id TEXT NOT NULL,
  photo_id TEXT NOT NULL,
  draft_origin_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('queued', 'creating', 'created', 'uploading', 'uploaded', 'finalizing', 'finalized', 'done', 'paused_signin', 'paused_revoked', 'paused_scope', 'needs_attention', 'conflict')),
  pause_reason TEXT CHECK (pause_reason IS NULL OR pause_reason IN ('queued', 'created', 'uploaded')),
  attempts_total INTEGER NOT NULL DEFAULT 0 CHECK (attempts_total >= 0),
  next_attempt_at INTEGER,
  last_failure_class TEXT,
  last_failure_code TEXT,
  last_http_status INTEGER,
  observation_id TEXT,
  revision_id TEXT,
  image_ids_json TEXT,
  finalized_at INTEGER,
  generation INTEGER,
  manifest_version INTEGER,
  submission_version INTEGER,
  server_expires_at INTEGER,
  restart_allowed INTEGER CHECK (restart_allowed IS NULL OR restart_allowed IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((pause_reason IS NOT NULL) = (state IN ('paused_signin', 'paused_revoked', 'paused_scope')))
)`,
    `CREATE TABLE outbox_operation(
  entry_id TEXT NOT NULL REFERENCES outbox_entry(id),
  step TEXT NOT NULL CHECK (step IN ('create', 'upload', 'finalize')),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) > 0),
  body_json TEXT,
  body_sha256 TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'done')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  updated_at INTEGER NOT NULL,
  UNIQUE (entry_id, step)
)`,
    'CREATE INDEX outbox_entry_owner_scope ON outbox_entry(owner_user, estate_id, division_id, state)',
    'CREATE INDEX outbox_entry_due ON outbox_entry(state, next_attempt_at)',
  ],
};
