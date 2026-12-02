/**
 * Photo counts of one observation: Inspections, independent observations and resubmissions, counted on the whole photo
 * set (assignment contract 5.13). The ONE place these numbers live: the count is still pending policy approval.
 * Task photo rules come from the assignment itself; only the app's cap for a Task is here (contract 4.11).
 */
export const OBSERVATION_MIN_PHOTOS = 5;
export const OBSERVATION_MAX_PHOTOS = 10;
/** A Task holds at most this many photos, or the assignment's minimum if that is higher. */
export const TASK_PHOTO_CAP = 10;

/** The photo count rule of one observation. */
export interface PhotoRequirement {
  min: number;
  max: number;
}

/**
 * The ONE place that answers "how many photos does this observation need". Today it is the constants above for every
 * observation. A supervisor-set count would plug in HERE (read from the assignment or the config snapshot) without a
 * database migration: neither a draft row nor its saved session stores a minimum or a maximum, so a restored draft is
 * simply checked against whatever the rule is at that time. The argument is unused until the contract decides.
 */
export function photoRequirementFor(_assignment?: { id: string } | null): PhotoRequirement {
  return { min: OBSERVATION_MIN_PHOTOS, max: OBSERVATION_MAX_PHOTOS };
}

/** How many photos are still needed to reach the minimum (0 once it is met). */
export const missingPhotos = (count: number): number => Math.max(0, photoRequirementFor().min - count);
