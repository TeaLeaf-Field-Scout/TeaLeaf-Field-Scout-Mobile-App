import { cleanupSessionPhotos } from '../../services/camera/photoCleanup';
import { getSubmissionStore, useSubmissions } from '../../services/sync/submissionStore';
import type { Submission, SubmissionPhoto } from '../../services/sync/submissionStore';
import { useAuthStore } from '../auth/authStore';
import { discardTaskDraft, hasTaskEntries, useTaskDraft } from '../tasks/completion/taskDraft';
import { lockWorkspaceSession } from '../../services/workspaceRuntime/workspaceSession';
import { getDraftAutosave } from '../observations/capture/draftPersistence';
import { taskPhotosSettled, useTaskPhotos } from '../observations/camera/taskPhotos';
import { revisionPhotosSettled, useRevisionPhotos } from '../observations/camera/revisionPhotos';
import { discardRevision } from '../corrections/revisionSession';
import { hasReviseDraft, useReviseDraft } from '../corrections/reviseDraft';

/**
 * Work that exists only on this phone, only in memory: Task entries and the submission queue. It belongs to the signed-in
 * worker, so it is thrown away at sign-out (the sign-out dialog warns first) and the next worker never sees it.
 */

/** The files the queue refers to. */
function queuedPhotos(items: readonly Submission[]): SubmissionPhoto[] {
  const all = items.flatMap(item => item.revisions.flatMap(revision => (revision.payload as { photos?: SubmissionPhoto[] }).photos ?? []));
  return [...new Map(all.map(photo => [photo.id, photo])).values()];
}

/** Revisions that have not reached a server: what signing out would lose. */
const hasUnsent = (items: readonly Submission[]) => items.some(item => item.revisions.some(revision => revision.status !== 'uploaded'));

export function useHasUnsentWork(): boolean {
  const items = useSubmissions();
  useTaskDraft();
  useTaskPhotos();
  useReviseDraft();
  useRevisionPhotos();
  return hasTaskEntries() || hasReviseDraft() || hasUnsent(items);
}

/**
 * Throws the in-memory work away. The state changes at once; the returned promise resolves when the PHOTO FILES of it have been
 * dealt with (deleted through the draft-aware choke point, or kept because the database could not answer).
 */
export function discardLocalWork(): Promise<void> {
  const store = getSubmissionStore();
  const photos = queuedPhotos(store.list());
  discardTaskDraft();
  discardRevision();
  store.clear();
  const queued = photos.length > 0 ? cleanupSessionPhotos(photos).then(() => undefined, () => undefined) : Promise.resolve();
  return Promise.all([queued, taskPhotosSettled(), revisionPhotosSettled()]).then(() => undefined, () => undefined);
}

/**
 * What happens after a sign-out, IN THIS ORDER (DB-2 step 8):
 * 1. the in-memory Task, revision and queued photos are deleted (they need the database to be open, because every delete asks
 *    "does a row reference this file?"; a locked database would leave them behind as orphans);
 * 2. every draft save that was already asked for finishes (the observation in progress was saved or reset before sign-out);
 * 3. the workspace is locked (never closed). Drafts, their photos and the key are kept.
 * Never throws.
 */
export async function afterSignOut(): Promise<void> {
  try {
    await discardLocalWork();
    await getDraftAutosave()?.flush();
  } catch {
    // Whatever failed, the workspace must still be locked below.
  }
  await lockWorkspaceSession();
}

useAuthStore.subscribe((state, previous) => {
  if (previous.signedIn && !state.signedIn) {
    afterSignOut().catch(() => undefined);
  }
});
