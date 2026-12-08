import { getDraftStore } from '../../services/drafts/draftStoreHolder';
import type { DraftStore, PersistedDraft } from '../../services/drafts/draftTypes';
import type { DraftRepository } from '../observations/repositories';
import type { DraftDisplay } from '../observations/types';

/**
 * The persistent read model behind the Drafts screens (DB-2 step 9): the `DraftRepository` the screens already read, answered
 * from the saved drafts (`DraftStore`). It is registered only while a workspace is open and only in a debug build
 * (`src/dev/db/installPersistence.ts`); a release build keeps the `unavailable` default, so no screen shows drafts that do not exist.
 *
 * - `unavailable` from the store (locked, no workspace) stays `unavailable`: it is NEVER shown as "no drafts".
 * - A draft that cannot be used (a newer version of the app saved it, or its data is damaged) is LISTED as unreadable and kept
 *   (ruling D2-10); it has no Resume.
 * - Nothing here writes. Resume and Discard are separate, explicit actions (`resumeDraft`, `discardSavedDraft`).
 * - The words come from the language files through `t`, evaluated on every call, so a language change shows on the next load.
 */
export type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface PersistentDraftDeps {
  drafts?: () => DraftStore;
  t: Translate;
  /** Formats a time for display. Default: local `YYYY-MM-DD HH:mm`. */
  format?: (epochMs: number) => string;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const formatLocalTime = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const KNOWN_STEPS = ['start', 'location', 'photos', 'details', 'validation', 'review'];

export function createPersistentDraftRepository(deps: PersistentDraftDeps): DraftRepository {
  const store = () => (deps.drafts ?? getDraftStore)();
  const format = deps.format ?? formatLocalTime;
  const { t } = deps;

  const stepName = (step: string) => (KNOWN_STEPS.includes(step) ? t(`capture.steps.${step}`) : step);

  const readable = (draft: { id: string; step: string; updatedAt: number; photoCount: number; missingPhotos: number }): DraftDisplay => ({
    id: draft.id,
    title: t('drafts.rowTitle'),
    meta: stepName(draft.step),
    updatedLabel: t('drafts.updatedAt', { when: format(draft.updatedAt) }),
    photoCount: draft.photoCount,
    saved: { readable: true, missingPhotos: draft.missingPhotos, step: draft.step },
  });

  const unreadable = (id: string): DraftDisplay => ({
    id,
    title: t('drafts.unreadableTitle'),
    meta: t('drafts.unreadableMeta'),
    saved: { readable: false, missingPhotos: 0 },
  });

  const fromDraft = (draft: PersistedDraft): DraftDisplay =>
    readable({
      id: draft.id,
      step: draft.step,
      updatedAt: draft.updatedAt,
      photoCount: draft.photos.length,
      missingPhotos: draft.photos.filter(photo => photo.fileState === 'missing').length,
    });

  return {
    async listDrafts() {
      const answer = await store().list();
      if (answer.status === 'unavailable') return { kind: 'unavailable' };
      if (answer.status !== 'loaded') return { kind: 'error' };
      const items = [
        ...[...answer.drafts]
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map(draft => readable({ id: draft.id, step: draft.step, updatedAt: draft.updatedAt, photoCount: draft.photoCount, missingPhotos: 0 })),
        ...answer.unreadable.map(unreadable),
      ];
      return { kind: 'loaded', items };
    },

    async getDraft(draftId) {
      const answer = await store().load(draftId);
      switch (answer.status) {
        case 'found':
          return { kind: 'found', item: fromDraft(answer.draft) };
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
