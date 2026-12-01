import { create } from 'zustand';
import { AppLanguage, DEFAULT_LANGUAGE } from '../types';
import { saveLanguagePreference } from '../services/preferences/languagePreference';

export interface AppState {
  /** Selected UI language. Saved on change and restored at start-up (see services/preferences). */
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
}

export const useAppStore = create<AppState>((set) => ({
  language: DEFAULT_LANGUAGE,
  setLanguage: (language) => {
    set({ language });
    // The screen changes at once; saving is best effort and never blocks or throws.
    saveLanguagePreference(language);
  },
}));
