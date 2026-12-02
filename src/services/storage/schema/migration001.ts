import type { Migration } from '../migrations';

/**
 * Migration 1 (DB-2): drafts and their photos. Additive only.
 *
 * - `capture_draft`: one observation in progress, keyed by the capture session id (a random UUID). `session_json` is the
 *   saved session, versioned by `session_version`. No company column (one database per account and company, D-5, D-7).
 *   No minimum or maximum photo count is stored anywhere: that rule is read when needed, so a contract change needs no
 *   migration.
 * - `observation_photo`: one photo, pointing at its file by FILE NAME only (never bytes, never an absolute path). Exactly one
 *   owner column is set (the CHECK). Only `draft_id` has a foreign key now; `observation_id` and `report_assignment_id`
 *   exist already so that DB-3 and DB-5 move a photo to its new owner without rebuilding this table (an additive
 *   migration could not make `draft_id` nullable later).
 * - There is no ON DELETE CASCADE (migrations may not delete): the app removes photo rows, then the draft row, in one
 *   transaction.
 * - `assignment_id` has a normal, NON-unique index: the assignment contract has no clause that allows only one draft per
 *   assignment (decision D2-9).
 *
 * Until DB-2 is accepted this migration may still change (debug builds only, no real data). After that it is immutable and
 * its fingerprint is pinned in `migrations.test.ts`; later changes are new versions.
 */
export const MIGRATION_001_DRAFTS_AND_PHOTOS: Migration = {
  version: 1,
  statements: [
    `CREATE TABLE capture_draft(
  id TEXT PRIMARY KEY NOT NULL,
  step TEXT NOT NULL,
  capture_mode TEXT NOT NULL CHECK (capture_mode IN ('normal', 'specialized')),
  assignment_id TEXT,
  session_json TEXT NOT NULL,
  session_version INTEGER NOT NULL CHECK (session_version >= 1),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`,
    `CREATE TABLE observation_photo(
  id TEXT PRIMARY KEY NOT NULL,
  draft_id TEXT REFERENCES capture_draft(id),
  observation_id TEXT,
  report_assignment_id TEXT,
  position INTEGER NOT NULL,
  file_name TEXT NOT NULL UNIQUE,
  sha256 TEXT,
  size_bytes INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  mime TEXT NOT NULL,
  captured_at INTEGER NOT NULL,
  orientation INTEGER,
  quality_json TEXT,
  manual_check_json TEXT,
  file_state TEXT NOT NULL DEFAULT 'present' CHECK (file_state IN ('present', 'missing')),
  thumb_name TEXT,
  CHECK ((draft_id IS NOT NULL) + (observation_id IS NOT NULL) + (report_assignment_id IS NOT NULL) = 1)
)`,
    'CREATE UNIQUE INDEX observation_photo_draft_position ON observation_photo(draft_id, position)',
    'CREATE INDEX capture_draft_updated ON capture_draft(updated_at)',
    'CREATE INDEX capture_draft_assignment ON capture_draft(assignment_id)',
  ],
};
