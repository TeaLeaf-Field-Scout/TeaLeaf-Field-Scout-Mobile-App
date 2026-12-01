import { useEffect, useState } from 'react';
import i18n from '../../i18n';
import { useAppStore } from '../../store';
import { loadLanguagePreference } from './languagePreference';

/**
 * Restores the saved language once at start-up. It returns false until the language is applied to both the store and
 * i18next, so the app never shows English for a moment and then switches. The read is local and fast; any failure
 * falls back to English inside `loadLanguagePreference`, so this always becomes true.
 */
export function useLanguageHydration(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const language = await loadLanguagePreference();
      useAppStore.setState({ language });
      try {
        await i18n.changeLanguage(language);
      } catch {
        // Keep going: the text then stays in the current language.
      }
      if (!cancelled) {
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return ready;
}
