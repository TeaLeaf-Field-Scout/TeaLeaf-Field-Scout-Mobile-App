import type { AppLanguage } from '../../types';

/**
 * The three app languages, each named in its own script (as the Figma language
 * sheet shows them), with the English name used as the sheet's subtitle (Figma:
 * "සිංහල / Sinhala", "தமிழ் / Tamil"). `shortLabel` is the compact label the
 * Login language control shows (EN, සිං, தமிழ்). All names are fixed and are NOT
 * translated: a worker must be able to find their own language whatever the
 * current UI language is. The order is Figma's: Sinhala, English, Tamil.
 */
export const LANGUAGE_OPTIONS: readonly {
  value: AppLanguage;
  nativeName: string;
  englishName: string;
  shortLabel: string;
}[] = [
  { value: 'si', nativeName: 'සිංහල', englishName: 'Sinhala', shortLabel: 'සිං' },
  { value: 'en', nativeName: 'English', englishName: 'English', shortLabel: 'EN' },
  { value: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', shortLabel: 'தமிழ்' },
];
