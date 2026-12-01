import type { TextStyle } from 'react-native';
import type { AppLanguage } from '../types';
import { fontFileFor, fontFiles } from './fonts';

/**
 * Typography scale. Source: Figma "02 — Foundations: Typography"
 * (page 6:3), text styles `Type/*`. Sizes are dp; line heights sit on the
 * 4 dp grid; letter spacing is in dp.
 *
 * System font scaling stays enabled: components must never turn it off.
 * `lineHeight` is explicit per style, as React Native requires.
 */

type HeadingFamily = 'Poppins';
type BodyFamily = 'Inter';

interface TypeStyle<F extends keyof typeof fontFiles, W extends number> {
  /** Figma text-style name, kept for traceability. */
  figmaName: string;
  family: F;
  weight: W;
  /** Font file name (not registered until Stage 2). */
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  /** Tabular digits (Figma Type/Numeric/Default). */
  tabularDigits?: boolean;
}

function style<F extends keyof typeof fontFiles, W extends keyof (typeof fontFiles)[F]>(
  figmaName: string,
  family: F,
  weight: W,
  fontSize: number,
  lineHeight: number,
  letterSpacing = 0,
  tabularDigits = false,
): TypeStyle<F, Extract<W, number>> {
  return {
    figmaName,
    family,
    weight: weight as Extract<W, number>,
    fontFamily: fontFiles[family][weight] as unknown as string,
    fontSize,
    lineHeight,
    letterSpacing,
    ...(tabularDigits ? { tabularDigits } : null),
  };
}

const P: HeadingFamily = 'Poppins';
const I: BodyFamily = 'Inter';

export const typography = {
  display: style('Type/Display', P, 600, 32, 40),
  headingPage: style('Type/Heading/Page', P, 600, 24, 32),
  headingSection: style('Type/Heading/Section', P, 600, 20, 28),
  headingSubsection: style('Type/Heading/Subsection', P, 500, 18, 26),
  headingCard: style('Type/Heading/Card', P, 600, 16, 24),
  bodyLarge: style('Type/Body/Large', I, 400, 18, 28),
  bodyDefault: style('Type/Body/Default', I, 400, 16, 24),
  bodySmall: style('Type/Body/Small', I, 400, 14, 20),
  labelField: style('Type/Label/Field', I, 600, 14, 20, 0.1),
  labelButton: style('Type/Label/Button', I, 600, 16, 24, 0.1),
  labelStatus: style('Type/Label/Status', I, 600, 14, 20, 0.1),
  helperDefault: style('Type/Helper/Default', I, 400, 14, 20),
  helperError: style('Type/Helper/Error', I, 500, 14, 20),
  caption: style('Type/Caption', I, 400, 12, 16, 0.2),
  numericDefault: style('Type/Numeric/Default', I, 500, 16, 24, 0, true),
  labelNav: style('Type/Label/Nav', I, 600, 12, 16, 0.2),
} as const;

export type TypographyVariant = keyof typeof typography;

/**
 * React Native text style for a variant: exact font file, size, line height,
 * letter spacing and tabular digits.
 *
 * `fontFamily` is the font file for the language (Poppins/Inter in English,
 * Noto Sans Sinhala/Tamil otherwise). `fontWeight` is deliberately not set:
 * Android does not map weights 500/600 onto custom fonts, the file name
 * already carries the weight.
 */
export function textStyle(
  variant: TypographyVariant,
  language: AppLanguage = 'en',
): TextStyle {
  const t = typography[variant];
  return {
    fontFamily: fontFileFor(t.family, t.weight, language),
    fontSize: t.fontSize,
    lineHeight: t.lineHeight,
    // Letter spacing splits Tamil and Sinhala glyph clusters (conjuncts), so it is Latin-only.
    letterSpacing: language === 'en' ? t.letterSpacing : 0,
    ...('tabularDigits' in t ? { fontVariant: ['tabular-nums'] as const } : null),
  };
}
