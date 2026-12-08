import type { DraftStore, PhotoStore } from './draftTypes';

/**
 * The active stores, the same pattern as the other ports: UNAVAILABLE by default. A release build, a locked workspace and a
 * workspace that was never created all leave them unavailable, so every caller gets "unavailable" and nothing is saved.
 * Nothing is registered by the app until DB-2 step 6 (after the draft-aware cleanup is finished and tested).
 */
const unavailable = { status: 'unavailable' } as const;

export const unavailableDraftStore: DraftStore = {
  save: async () => unavailable,
  load: async () => unavailable,
  list: async () => unavailable,
  discard: async () => unavailable,
};

export const unavailablePhotoStore: PhotoStore = {
  add: async () => unavailable,
  remove: async () => unavailable,
  markMissing: async () => unavailable,
  listForDraft: async () => unavailable,
  referencedFiles: async () => unavailable,
  deleteIfUnreferenced: async () => unavailable,
};

let draftStore: DraftStore = unavailableDraftStore;
let photoStore: PhotoStore = unavailablePhotoStore;

export const getDraftStore = (): DraftStore => draftStore;
export const getPhotoStore = (): PhotoStore => photoStore;

/** True while real stores are registered (a workspace is open). False in a release build and while the workspace is locked. */
export const areDraftStoresAvailable = (): boolean => draftStore !== unavailableDraftStore;

/** Registers the stores (or restores the unavailable ones with `null`). */
export function setDraftStores(next: { drafts: DraftStore; photos: PhotoStore } | null): void {
  draftStore = next?.drafts ?? unavailableDraftStore;
  photoStore = next?.photos ?? unavailablePhotoStore;
}
