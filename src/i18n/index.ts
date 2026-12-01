import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../types';
import en from './locales/en.json';
import si from './locales/si.json';
import ta from './locales/ta.json';

/**
 * i18next setup. Resources are bundled and loaded synchronously.
 * It starts in English; the saved language (if any) is applied before the first screen (services/preferences).
 * Sinhala and Tamil strings are provisional pending fluent-speaker review.
 */
export const resources = {
  en: { translation: en },
  si: { translation: si },
  ta: { translation: ta },
} as const;

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    initAsync: false,
    interpolation: { escapeValue: false },
  });
}

export default i18n;
