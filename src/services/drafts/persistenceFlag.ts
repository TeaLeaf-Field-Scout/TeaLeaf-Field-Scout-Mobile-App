/**
 * The explicit "persistence enabled" flag (DB-2). It decides how photo files are deleted:
 *
 * - OFF (the default, in every build, until DB-2 step 6): no photo row can exist, so a photo file is deleted at once, as
 *   before (rule R5). Nothing consults the database.
 * - ON: a photo row may reference any file, so a file is deleted only through `PhotoStore.deleteIfUnreferenced`, and when
 *   the store is unavailable, locked or failing NOTHING is deleted (rule R2).
 *
 * It is a flag, not "is the store available": an unavailable store must never read as "no rows, delete freely".
 * Step 6 turns it on, before any save can happen, so there is no gap in which a row exists while the flag is off.
 */
let enabled = false;

/** True only in a debug build AND after `setPersistenceEnabled(true)`. A release build can never read true. */
export const isPersistenceEnabled = (): boolean => __DEV__ && enabled;

/**
 * Turns the flag on or off. In a release build turning it ON is ignored (it stays off, whatever calls this), so release
 * builds keep today's immediate delete and persist nothing (decision D-6: debug builds only, synthetic references, until
 * Identity exists). The only caller outside tests is the debug installer in `src/dev/db/` (a source scan checks that).
 */
export function setPersistenceEnabled(on: boolean): void {
  enabled = on && __DEV__;
}
