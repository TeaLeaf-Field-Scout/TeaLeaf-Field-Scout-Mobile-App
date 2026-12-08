/**
 * THE one definition of what a photo id, a photo file name and a capture time may be (DB-2 follow-up, security review).
 *
 * A photo row stores a file NAME and a capture time that come back from the database on resume, so they are data from storage and
 * never trusted: a name is joined to a folder only through `photoPathIn`, which refuses anything that is not a plain
 * `<id>.jpg` (no path separator, no "..", no absolute path, no empty or very long name, no other character). Staging, the draft
 * validators, the restore and the orphan scan all use these constants, so their limits cannot disagree.
 */
/** The longest photo id (and so the longest name before `.jpg`). */
export const MAX_PHOTO_ID_LENGTH = 64;

export const PHOTO_ID_PATTERN = new RegExp(`^[A-Za-z0-9_-]{1,${MAX_PHOTO_ID_LENGTH}}$`);
export const PHOTO_FILE_NAME_PATTERN = new RegExp(`^[A-Za-z0-9_-]{1,${MAX_PHOTO_ID_LENGTH}}\\.jpg$`);

export const isSafePhotoId = (value: unknown): value is string => typeof value === 'string' && PHOTO_ID_PATTERN.test(value);
export const isSafePhotoFileName = (value: unknown): value is string => typeof value === 'string' && PHOTO_FILE_NAME_PATTERN.test(value);

/** `<directory>/<name>`, or null when the name is not a safe photo file name. The only way a stored name becomes a path. */
export function photoPathIn(directory: string, name: unknown): string | null {
  return isSafePhotoFileName(name) ? `${directory.replace(/\/+$/, '')}/${name}` : null;
}

/** The largest time a JavaScript Date can hold: beyond it `toISOString()` throws. */
const MAX_DATE_MS = 8_640_000_000_000_000;

/** A stored capture time that can be turned into a date: an integer number of milliseconds, positive, inside the Date range. */
export const isValidCapturedAt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_DATE_MS;
