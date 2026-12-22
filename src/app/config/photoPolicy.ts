/**
 * Photo counts of one observation: Inspections, independent observations and resubmissions, counted on the whole photo
 * set (assignment contract 5.13). The ONE place these numbers live: the count is still pending policy approval.
 * Task photo rules come from the assignment itself; only the app's cap for a Task is here (contract 4.11).
 */
/**
 * P0 SWITCH (mobile P0 slice 3, compat item 14). The Capture API of P0 rejects any photo count other than exactly 1
 * (`photoLimits` 1 and 1, 422 `photo_count_out_of_range`). While this is `true`, the one-photo rule REPLACES the 5-10 rule for
 * every observation. Set it to `false` to restore 5-10; nothing else needs to change.
 */
export const P0_SINGLE_PHOTO = true;
/** The two positions of the switch (exported so a test can check both). */
export const photoLimitsFor = (single: boolean): { min: number; max: number } => (single ? { min: 1, max: 1 } : { min: 5, max: 10 });
export const OBSERVATION_MIN_PHOTOS = photoLimitsFor(P0_SINGLE_PHOTO).min;
export const OBSERVATION_MAX_PHOTOS = photoLimitsFor(P0_SINGLE_PHOTO).max;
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
