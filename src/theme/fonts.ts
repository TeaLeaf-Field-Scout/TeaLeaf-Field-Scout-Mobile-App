import type { AppLanguage } from '../types';

/**
 * Font file names (without `.ttf`) for the approved font set.
 *
 * On Android, React Native resolves `fontFamily` from the file name in
 * `android/app/src/main/assets/fonts`, and it does not map `fontWeight` to
 * custom files, so every style names an exact file and `fontWeight` is never
 * set alongside it. See `assets/fonts/FONTS.md`.
 *
 * Known deviation: the Inter files are the "18pt" optical-size instances,
 * which differ slightly from Figma's default Inter optical size.
 */
export const fontFiles = {
  Poppins: {
    500: 'Poppins-Medium',
    600: 'Poppins-SemiBold',
  },
  Inter: {
    400: 'Inter_18pt-Regular',
    500: 'Inter_18pt-Medium',
    600: 'Inter_18pt-SemiBold',
  },
  NotoSansSinhala: {
    400: 'NotoSansSinhala-Regular',
    500: 'NotoSansSinhala-Medium',
    600: 'NotoSansSinhala-SemiBold',
  },
  NotoSansTamil: {
    400: 'NotoSansTamil-Regular',
    500: 'NotoSansTamil-Medium',
    600: 'NotoSansTamil-SemiBold',
  },
} as const;

export type FontFamilyName = keyof typeof fontFiles;
export type LatinFontFamily = 'Poppins' | 'Inter';
export type ScriptWeight = keyof (typeof fontFiles)['NotoSansSinhala'];

/**
 * Font file for a Figma style (Latin family + weight) in a given language.
 * English uses the Figma family (Poppins or Inter); Sinhala and Tamil use the
 * Noto family of the same weight, since Poppins and Inter have no Sinhala or
 * Tamil glyphs.
 */
export function fontFileFor(
  family: LatinFontFamily,
  weight: number,
  language: AppLanguage = 'en',
): string {
  if (language === 'si') {
    return fontFiles.NotoSansSinhala[weight as ScriptWeight];
  }
  if (language === 'ta') {
    return fontFiles.NotoSansTamil[weight as ScriptWeight];
  }
  return (fontFiles[family] as Record<number, string>)[weight];
}

const SINHALA_RANGE = /[඀-෿]/;
const TAMIL_RANGE = /[஀-௿]/;

/**
 * Script of a piece of text: `'si'` or `'ta'` when it contains Sinhala or
 * Tamil characters, otherwise `undefined` (use the UI language).
 */
export function detectScript(text: string): 'si' | 'ta' | undefined {
  if (SINHALA_RANGE.test(text)) {
    return 'si';
  }
  if (TAMIL_RANGE.test(text)) {
    return 'ta';
  }
  return undefined;
}
