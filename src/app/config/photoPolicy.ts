/**
 * Photo counts of one observation: Inspections, independent observations and resubmissions, counted on the whole photo
 * set (assignment contract 5.13). The ONE place these numbers live: the count is still pending policy approval.
 * Task photo rules come from the assignment itself; only the app's cap for a Task is here (contract 4.11).
 */
export const OBSERVATION_MIN_PHOTOS = 5;
export const OBSERVATION_MAX_PHOTOS = 10;
/** A Task holds at most this many photos, or the assignment's minimum if that is higher. */
export const TASK_PHOTO_CAP = 10;

/** How many photos are still needed to reach the minimum (0 once it is met). */
export const missingPhotos = (count: number): number => Math.max(0, OBSERVATION_MIN_PHOTOS - count);
