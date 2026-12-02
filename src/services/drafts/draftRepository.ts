import type { DraftRepository } from '../../features/observations/repositories';
import type { DraftDisplay } from '../../features/observations/types';
import type { DraftStore, DraftSummary } from './draftTypes';

/**
 * The read side of the Drafts screens over a DraftStore (DB-2). It answers the existing `DraftRepository` port, so the
 * Drafts list and Draft Details screens do not change. Wording is NOT decided here (a service cannot translate): the
 * caller supplies the labels. It is not registered anywhere until DB-2 step 9.
 *
 * - `unavailable` (no database) and `error` (a failed read) are different answers, as the screens already expect.
 * - A draft that cannot be read (a newer app version, damaged JSON) is still LISTED, with the caller's "unreadable" title,
 *   so it is never silently hidden and never deleted.
 */
export interface DraftRepositoryLabels {
  titleFor(summary: DraftSummary): string;
  metaFor?(summary: DraftSummary): string | undefined;
  updatedLabelFor(epochMs: number): string;
  unreadableTitle: string;
  unreadableMeta?: string;
}

export function createDraftRepository(store: DraftStore, labels: DraftRepositoryLabels): DraftRepository {
  const display = (summary: DraftSummary): DraftDisplay => ({
    id: summary.id,
    title: labels.titleFor(summary),
    meta: labels.metaFor?.(summary),
    updatedLabel: labels.updatedLabelFor(summary.updatedAt),
    photoCount: summary.photoCount,
  });
  const unreadable = (id: string): DraftDisplay => ({ id, title: labels.unreadableTitle, meta: labels.unreadableMeta });

  return {
    async listDrafts() {
      const out = await store.list();
      if (out.status === 'unavailable') return { kind: 'unavailable' };
      if (out.status !== 'loaded') return { kind: 'error' };
      return { kind: 'loaded', items: [...out.drafts.map(display), ...out.unreadable.map(unreadable)] };
    },
    async getDraft(draftId) {
      const out = await store.load(draftId);
      switch (out.status) {
        case 'found':
          return {
            kind: 'found',
            item: display({
              id: out.draft.id,
              step: out.draft.step,
              assignmentId: out.draft.assignmentId,
              createdAt: out.draft.createdAt,
              updatedAt: out.draft.updatedAt,
              photoCount: out.draft.photos.length,
            }),
          };
        case 'unreadable':
          return { kind: 'found', item: unreadable(draftId) };
        case 'notFound':
          return { kind: 'notFound' };
        case 'unavailable':
          return { kind: 'unavailable' };
        default:
          return { kind: 'error' };
      }
    },
  };
}
