import type { TFunction } from 'i18next';
import type { UnsentCount } from './profileInfo';

/**
 * The words for an `UnsentCount`, shared by every screen that shows it (Sync Center, Profile and the three sign-out
 * dialogs), so they cannot disagree (BUG-02). Sample wins over saved data: a made-up number is labelled as made up.
 * No wording says "stored", because nothing here is read from storage.
 */

/** The value of an "Unsent records" row. An unknown figure is "Not available", never 0. */
export function unsentValueText(t: TFunction, unsent: UnsentCount): string {
  if (unsent.kind === 'unavailable') {
    return t('profile.notAvailable');
  }
  if (unsent.sample) {
    return t('profile.unsentValueSample', { count: unsent.count });
  }
  if (unsent.cachedAt !== undefined) {
    return t('profile.unsentValueCached', { count: unsent.count, when: unsent.cachedAt });
  }
  return t('profile.unsentValue', { count: unsent.count });
}

/** The sign-out dialog's line, or `null` when the figure is unknown (the line is left out, not shown as 0). */
export function unsentLineText(t: TFunction, unsent: UnsentCount | undefined): string | null {
  if (unsent === undefined || unsent.kind === 'unavailable') {
    return null;
  }
  if (unsent.sample) {
    return t('profile.logoutUnsentSample', { count: unsent.count });
  }
  if (unsent.cachedAt !== undefined) {
    return t('profile.logoutUnsentCached', { count: unsent.count, when: unsent.cachedAt });
  }
  return t('profile.logoutUnsent', { count: unsent.count });
}
