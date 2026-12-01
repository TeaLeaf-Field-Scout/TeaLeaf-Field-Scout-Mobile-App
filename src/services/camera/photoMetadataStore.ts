import type { StagedPhotoMetadata } from './photoMetadata';

/**
 * In-memory photo metadata store (Camera module, phase C6.1), keyed by photo id.
 *
 * WHY IT EXISTS. The capture session holds a photo as `{ id, uri }` only (the shared `CapturedPhoto` is
 * deliberately unchanged, decision D-C2). The full facts a capture produced (dimensions, size, time,
 * orientation, mirroring, flash) therefore live HERE, next to the camera module, until a later phase decides
 * where they are persisted. It stores exactly the C5 `StagedPhotoMetadata`: no path (only the `file://` URI),
 * no location, no workspace, backend or observation id.
 *
 * RULES
 * - IN MEMORY ONLY. Nothing is written anywhere; the store is gone when the app closes.
 * - It never overwrites: setting an id that exists is refused (`false`), so a duplicate can never replace the
 *   facts of an earlier photo.
 * - Values are copied in and copied out and frozen, so a caller cannot change what is stored.
 * - It does not know about the capture session or about files. Removing a photo's metadata does not delete
 *   its file, and removing a photo from the session does not remove its metadata (cleanup is phase C8).
 */
const store = new Map<string, Readonly<StagedPhotoMetadata>>();

const frozenCopy = (metadata: StagedPhotoMetadata): Readonly<StagedPhotoMetadata> => Object.freeze({ ...metadata });

/** Stores the metadata under its id. Returns false (and changes nothing) when the id is empty or already stored. */
export function setPhotoMetadata(metadata: StagedPhotoMetadata): boolean {
  if (typeof metadata.id !== 'string' || metadata.id === '' || store.has(metadata.id)) {
    return false;
  }
  store.set(metadata.id, frozenCopy(metadata));
  return true;
}

/** The stored metadata of a photo, or undefined when there is none. */
export function getPhotoMetadata(id: string): Readonly<StagedPhotoMetadata> | undefined {
  const found = store.get(id);
  return found === undefined ? undefined : frozenCopy(found);
}

export function hasPhotoMetadata(id: string): boolean {
  return store.has(id);
}

/** Removes one photo's metadata. Returns whether something was removed. The file is not touched. */
export function removePhotoMetadata(id: string): boolean {
  return store.delete(id);
}

/** How many photos have metadata stored. */
export function photoMetadataCount(): number {
  return store.size;
}

/** Tests only: forgets everything. */
export function resetPhotoMetadataStoreForTests(): void {
  store.clear();
}
