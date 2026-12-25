import { sha256Hex } from './sha256';
import type { OutboxEntry, OutboxRepository, OwnerScope } from './outboxTypes';

/**
 * The enqueue hand-off (slice O4): when the worker presses Submit, ONE transaction
 *   (a) inserts the outbox entry and its three operation rows (keys and the create body saved now),
 *   (b) changes the photo's owner from the draft to the entry (`draft_id` to NULL and `observation_id` to the entry id in ONE
 *       UPDATE, so the exactly-one-owner CHECK holds at every moment), and
 *   (c) deletes the draft row.
 * A failure at any step rolls ALL of it back: the draft and its photo are exactly as they were. The 10-entry cap is enforced inside
 * the same transaction by the repository (`enqueue`). The photo FILE is not touched here.
 *
 * Pure database work: no network, no file system, no clock (the caller passes `createdAt`), nothing is logged.
 */
export interface HandOffInput {
  readonly scope: OwnerScope;
  readonly entryId: string;
  readonly clientId: string;
  readonly clientImageId: string;
  /** The photo row id (the draft's one photo). */
  readonly photoId: string;
  /** The draft (capture session) id. */
  readonly draftId: string;
  /** The create body, serialised ONCE here and never rebuilt. */
  readonly bodyJson: string;
  readonly photoSha256: string;
  readonly keys: { readonly create: string; readonly upload: string; readonly finalize: string };
  readonly createdAt: number;
}

export type HandOffResult =
  | { readonly status: 'ok'; readonly entry: OutboxEntry }
  /** The outbox already holds the maximum of unsent entries: nothing was changed. */
  | { readonly status: 'cap_reached'; readonly max: number }
  | { readonly status: 'unavailable' | 'storageFull' | 'failed' };

class HandOffRefused extends Error {
  constructor() {
    super('hand-off refused');
    Object.setPrototypeOf(this, HandOffRefused.prototype);
  }
}

export async function handOffToOutbox(repo: OutboxRepository, input: HandOffInput): Promise<HandOffResult> {
  const outcome = await repo.enqueue(
    input.scope,
    { id: input.entryId, clientId: input.clientId, clientImageId: input.clientImageId, photoId: input.photoId, draftOriginId: input.draftId, createdAt: input.createdAt },
    [
      { step: 'create', idempotencyKey: input.keys.create, bodyJson: input.bodyJson, bodySha256: sha256Hex(input.bodyJson) },
      { step: 'upload', idempotencyKey: input.keys.upload, bodyJson: null, bodySha256: input.photoSha256 },
      { step: 'finalize', idempotencyKey: input.keys.finalize, bodyJson: null, bodySha256: null },
    ],
    async tx => {
      // (b) one UPDATE: the photo must be this draft's, and exactly one row changes.
      const moved = await tx.execute('UPDATE observation_photo SET draft_id = NULL, observation_id = ? WHERE id = ? AND draft_id = ?', [input.entryId, input.photoId, input.draftId]);
      if (moved.rowsAffected !== 1) throw new HandOffRefused();
      // The draft must hold no other photo (P0 allows exactly one): a leftover row would be lost with the draft.
      const rest = await tx.execute('SELECT count(*) AS n FROM observation_photo WHERE draft_id = ?', [input.draftId]);
      if (Number(rest.rows[0]?.n ?? 0) !== 0) throw new HandOffRefused();
      // (c) the draft row.
      const removed = await tx.execute('DELETE FROM capture_draft WHERE id = ?', [input.draftId]);
      if (removed.rowsAffected !== 1) throw new HandOffRefused();
    },
  );
  switch (outcome.status) {
    case 'ok':
      return { status: 'ok', entry: outcome.value };
    case 'cap_reached':
      return { status: 'cap_reached', max: outcome.max };
    case 'unavailable':
    case 'storageFull':
      return { status: outcome.status };
    default:
      return { status: 'failed' };
  }
}
