import { draftProblem, DRAFT_SESSION_VERSION, photoProblem } from '../src/services/drafts/draftTypes';
import type {
  DeleteOutcome,
  DraftStore,
  DraftSummary,
  ListOutcome,
  LoadOutcome,
  NewPhoto,
  PersistedDraft,
  PersistedPhoto,
  PhotoStore,
  ReadOutcome,
  RemovePhotoOutcome,
  WriteOutcome,
} from '../src/services/drafts/draftTypes';

/**
 * In-memory DraftStore and PhotoStore for TESTS ONLY. It follows the same rules as the SQL implementation (one
 * transaction per write, positions 1..n, file names unique, a photo needs its draft) and is checked by the same contract
 * test (`draftStoreContract.ts`), so a UI or cleanup test written against it means the same as one against the database.
 */
interface Row {
  draft: Omit<PersistedDraft, 'photos'>;
}

export class InMemoryDraftStores {
  private drafts = new Map<string, Row>();
  private photosByDraft = new Map<string, PersistedPhoto[]>();
  private failure: 'storageFull' | 'failed' | null = null;
  /** The last deleteFile callback ran while this was true (so a test can see it ran inside the "queue"). */
  deleteCalls = 0;

  /** The next write fails with this outcome and changes nothing. */
  failNextWrite(kind: 'storageFull' | 'failed'): void {
    this.failure = kind;
  }

  /** A row written directly, as an older or newer app would have written it. */
  async seedRaw(row: { id: string; sessionJson: string; sessionVersion: number; step?: string }): Promise<void> {
    this.drafts.set(row.id, {
      draft: {
        id: row.id,
        step: row.step ?? 'photos',
        captureMode: 'specialized',
        assignmentId: null,
        sessionJson: row.sessionJson,
        sessionVersion: row.sessionVersion,
        createdAt: 1,
        updatedAt: 1,
      },
    });
    this.photosByDraft.set(row.id, []);
  }

  private takeFailure(): WriteOutcome | null {
    if (this.failure === null) {
      return null;
    }
    const kind = this.failure;
    this.failure = null;
    return { status: kind };
  }

  private allFiles(): Set<string> {
    return new Set([...this.photosByDraft.values()].flatMap(list => list.map(p => p.fileName)));
  }

  private readable(row: Row): 'ok' | 'NEWER_VERSION' | 'DAMAGED' {
    if (row.draft.sessionVersion > DRAFT_SESSION_VERSION) return 'NEWER_VERSION';
    try {
      JSON.parse(row.draft.sessionJson);
      return 'ok';
    } catch {
      return 'DAMAGED';
    }
  }

  readonly draftStore: DraftStore = {
    save: async (draft): Promise<WriteOutcome> => {
      const failed = this.takeFailure();
      if (failed) return failed;
      if (draftProblem(draft) !== null) return { status: 'failed' };
      // File names are unique across all drafts.
      const others = new Set([...this.photosByDraft.entries()].filter(([id]) => id !== draft.id).flatMap(([, list]) => list.map(p => p.fileName)));
      if (draft.photos.some(p => others.has(p.fileName))) return { status: 'failed' };
      const before = this.photosByDraft.get(draft.id) ?? [];
      const keep = new Set(draft.photos.map(p => p.fileName));
      const removedFiles = before.filter(p => !keep.has(p.fileName)).map(p => p.fileName);
      const { photos, ...rest } = draft;
      this.drafts.set(draft.id, { draft: { ...rest } });
      this.photosByDraft.set(draft.id, photos.map(p => ({ ...p })));
      return { status: 'saved', removedFiles };
    },
    load: async (id): Promise<LoadOutcome> => {
      const row = this.drafts.get(id);
      if (!row) return { status: 'notFound' };
      const state = this.readable(row);
      if (state !== 'ok') return { status: 'unreadable', reason: state };
      return { status: 'found', draft: { ...row.draft, photos: (this.photosByDraft.get(id) ?? []).map(p => ({ ...p })) } };
    },
    list: async (): Promise<ListOutcome> => {
      const drafts: DraftSummary[] = [];
      const unreadable: string[] = [];
      for (const [id, row] of this.drafts) {
        if (this.readable(row) !== 'ok') {
          unreadable.push(id);
          continue;
        }
        drafts.push({
          id,
          step: row.draft.step,
          assignmentId: row.draft.assignmentId,
          createdAt: row.draft.createdAt,
          updatedAt: row.draft.updatedAt,
          photoCount: (this.photosByDraft.get(id) ?? []).length,
        });
      }
      drafts.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
      return { status: 'loaded', drafts, unreadable };
    },
    discard: async (id): Promise<WriteOutcome> => {
      const failed = this.takeFailure();
      if (failed) return failed;
      const removedFiles = (this.photosByDraft.get(id) ?? []).map(p => p.fileName);
      this.drafts.delete(id);
      this.photosByDraft.delete(id);
      return { status: 'saved', removedFiles };
    },
  };

  readonly photoStore: PhotoStore = {
    add: async (draftId, photo: NewPhoto): Promise<WriteOutcome> => {
      const failed = this.takeFailure();
      if (failed) return failed;
      const list = this.photosByDraft.get(draftId);
      if (!list || photoProblem(photo) !== null || this.allFiles().has(photo.fileName)) return { status: 'failed' };
      if ([...this.photosByDraft.values()].some(l => l.some(p => p.id === photo.id))) return { status: 'failed' };
      list.push({ ...photo, position: list.length + 1 });
      return { status: 'saved', removedFiles: [] };
    },
    remove: async (photoId): Promise<RemovePhotoOutcome> => {
      const failed = this.takeFailure();
      if (failed) return failed as RemovePhotoOutcome;
      for (const [draftId, list] of this.photosByDraft) {
        const index = list.findIndex(p => p.id === photoId);
        if (index >= 0) {
          const [gone] = list.splice(index, 1);
          this.photosByDraft.set(draftId, list.map((p, i) => ({ ...p, position: i + 1 })));
          return { status: 'saved', fileName: gone.fileName };
        }
      }
      return { status: 'notFound' };
    },
    markMissing: async (photoId): Promise<WriteOutcome> => {
      const failed = this.takeFailure();
      if (failed) return failed;
      for (const list of this.photosByDraft.values()) {
        const photo = list.find(p => p.id === photoId);
        if (photo) {
          photo.fileState = 'missing';
          return { status: 'saved', removedFiles: [] };
        }
      }
      return { status: 'failed' };
    },
    listForDraft: async (draftId): Promise<ReadOutcome<readonly PersistedPhoto[]>> => ({
      status: 'ok',
      value: (this.photosByDraft.get(draftId) ?? []).map(p => ({ ...p })),
    }),
    referencedFiles: async (): Promise<ReadOutcome<readonly string[]>> => ({ status: 'ok', value: [...this.allFiles()].sort() }),
    deleteIfUnreferenced: async (fileName, deleteFile): Promise<DeleteOutcome> => {
      if (this.allFiles().has(fileName)) return { status: 'kept' };
      try {
        this.deleteCalls += 1;
        return (await deleteFile()) ? { status: 'deleted' } : { status: 'notDeleted' };
      } catch {
        return { status: 'notDeleted' };
      }
    },
  };
}
