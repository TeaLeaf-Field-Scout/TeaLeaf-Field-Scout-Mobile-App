import { cleanupSessionPhotos } from '../../services/camera/photoCleanup';
import { getSubmissionStore, useSubmissions } from '../../services/sync/submissionStore';
import type { Submission, SubmissionPhoto } from '../../services/sync/submissionStore';
import { useAuthStore } from '../auth/authStore';
import { discardTaskDraft, hasTaskEntries, useTaskDraft } from '../tasks/completion/taskDraft';
import { useTaskPhotos } from '../observations/camera/taskPhotos';
import { useRevisionPhotos } from '../observations/camera/revisionPhotos';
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

export function discardLocalWork(): void {
  const store = getSubmissionStore();
  const photos = queuedPhotos(store.list());
  discardTaskDraft();
  discardRevision();
  store.clear();
  if (photos.length > 0) {
    cleanupSessionPhotos(photos).catch(() => undefined);
  }
}

useAuthStore.subscribe((state, previous) => {
  if (previous.signedIn && !state.signedIn) discardLocalWork();
});
