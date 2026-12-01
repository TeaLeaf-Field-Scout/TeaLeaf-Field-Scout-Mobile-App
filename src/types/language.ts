/** Languages supported by the app (English, Sinhala, Tamil). */
export const SUPPORTED_LANGUAGES = ['en', 'si', 'ta'] as const;

export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const DEFAULT_LANGUAGE: AppLanguage = 'en';
