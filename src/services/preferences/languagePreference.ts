import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES } from '../../types';
import type { AppLanguage } from '../../types';

/**
 * The saved UI language: a non-sensitive preference ("en", "si" or "ta"). With the remembered Worker ID
 * (`rememberedWorkerId.ts`, a non-secret identifier, only while Remember Worker ID is on) it is one of the only two things this app
 * keeps in AsyncStorage. Never store a password, token, session, observation, photo, GPS or any personal
 * data here; those have their own, protected places.
 */
export const LANGUAGE_STORAGE_KEY = 'tealeaf.preference.language';

export function isAppLanguage(value: unknown): value is AppLanguage {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/** The saved language, or English when nothing valid is saved or storage fails. It never throws. */
export async function loadLanguagePreference(): Promise<AppLanguage> {
  try {
    const stored = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isAppLanguage(stored) ? stored : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

/** Saves the language. A failed write is ignored (the language still changes for this session); it never throws. */
export async function saveLanguagePreference(language: AppLanguage): Promise<boolean> {
  try {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    return true;
  } catch {
    return false;
  }
}
