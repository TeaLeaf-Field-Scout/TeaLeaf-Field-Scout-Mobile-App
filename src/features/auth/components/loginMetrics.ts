import { useWindowDimensions } from 'react-native';
import { useAppStore } from '../../../store';
import type { AppLanguage } from '../../../types';

/**
 * Sizes of the restyled Login screen, derived from the window so the whole page fits on one screen at the default settings
 * (owner decision 2026-11-23, docs/DEVIATIONS.md). They shrink smoothly between a 640 dp and an 800 dp tall window and stay at
 * the "full" values above that, so a Redmi 13C (about 360 x 800 dp) and other common phones fit without a fixed pixel guess.
 *
 * Nothing here touches an interactive size: buttons, fields, the checkbox, the language control and the links keep their 48 dp
 * targets. The page still scrolls as a safety net (large text, Sinhala/Tamil, small phones, the offline banner, the keyboard).
 */

const SHORT = 640;
const TALL = 800;

const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

export interface LoginMetrics {
  /** Space between the blocks of the page. */
  gap: number;
  brandIcon: number;
  brandTitle: { size: number; line: number };
  brandSub: { size: number; line: number };
  headline: { size: number; line: number };
  subtitle: { size: number; line: number };
  /** Space between the lines of the tagline block. */
  taglineGap: number;
  /** The outlined feature tile (not interactive). */
  tile: number;
  featureIcon: 'md' | 'lg';
  cardPadding: number;
  /** Space between the heading, the form, the button inside the card. */
  cardGap: number;
  formGap: number;
  /** "Remember Worker ID" and "Forgot password?" share one row (English, default text size, a normal-width phone only). */
  inlineRemember: boolean;
}

export function loginMetrics(height: number, width: number, fontScale: number, language: AppLanguage = 'en'): LoginMetrics {
  const t = Math.min(1, Math.max(0, (height - SHORT) / (TALL - SHORT)));
  return {
    gap: lerp(6, 8, t),
    brandIcon: lerp(36, 40, t),
    brandTitle: { size: lerp(22, 26, t), line: lerp(26, 30, t) },
    brandSub: { size: 11, line: 15 },
    headline: { size: lerp(20, 22, t), line: lerp(25, 28, t) },
    subtitle: { size: 13, line: 18 },
    taglineGap: lerp(4, 6, t),
    tile: lerp(32, 36, t),
    featureIcon: t < 0.5 ? 'md' : 'lg',
    cardPadding: 16,
    cardGap: lerp(10, 12, t),
    formGap: lerp(10, 12, t),
    // Only English: the Tamil and Sinhala labels are long and need the room, so they stack (with the helper) and never share the row.
    inlineRemember: language === 'en' && fontScale < 1.15 && width >= 340,
  };
}

/** Tagline block sizes. Steps 0-2 are the ORIGINAL restyle sizes (commit 75c7ea6) scaled 1.0 / 0.92 / 0.85; step 3 is the compact set. */
export const TAGLINE_STEPS = [1, 0.92, 0.85] as const;
export const TAGLINE_COMPACT_STEP = TAGLINE_STEPS.length;

export interface TaglineSizes {
  headline: { size: number; line: number };
  subtitle: { size: number; line: number };
  gap: number;
  accent: { width: number; height: number };
}

export function taglineSizes(step: number, m: LoginMetrics): TaglineSizes {
  if (step >= TAGLINE_COMPACT_STEP) {
    return { headline: m.headline, subtitle: m.subtitle, gap: m.taglineGap, accent: { width: 48, height: 3 } };
  }
  const k = TAGLINE_STEPS[Math.max(0, step)];
  const r = (n: number) => Math.round(n * k);
  // Original: display 32/40, bodyLarge 18/28, gap 12, accent bar 56 x 4. The eyebrow (caption 12/16) is never scaled.
  return { headline: { size: r(32), line: r(40) }, subtitle: { size: r(18), line: r(28) }, gap: r(12), accent: { width: r(56), height: 4 } };
}

/** One-way step down: only when the content is taller than the room and a smaller step exists. Never steps back up (no oscillation). */
export function nextTaglineStep(step: number, contentHeight: number, availableHeight: number): number {
  return contentHeight > availableHeight + 0.5 && step < TAGLINE_COMPACT_STEP ? step + 1 : step;
}

export function useLoginMetrics(): LoginMetrics {
  const { height, width, fontScale } = useWindowDimensions();
  const language = useAppStore(s => s.language);
  return loginMetrics(height, width, fontScale, language);
}

/**
 * A rough model of the natural height (dp) of the page at the default text size, English, online, keyboard closed. It uses the
 * known fixed heights (48 dp controls, line heights) and a typical line count for the wrapped text, so a test can check the design
 * budget. It is NOT a measurement: the real check is on the device (see docs/DEVIATIONS.md).
 */
export function estimatedLoginHeight(m: LoginMetrics, insets: { top: number; bottom: number }, cardTextLines = 1, subtitleLines = 2) {
  const topRow = 48;
  const brand = Math.max(m.brandIcon, m.brandTitle.line + m.brandSub.line);
  const tagline = 16 + m.taglineGap + 2 * m.headline.line + m.taglineGap + 4 + m.taglineGap + subtitleLines * m.subtitle.line;
  const field = 20 + 4 + 48; // label + gap + input
  const rememberRow = m.inlineRemember ? 48 : 48 + m.formGap + 48;
  const form = 2 * field + rememberRow + 2 * m.formGap;
  const heading = 28 + 4 + cardTextLines * 20;
  const card = 2 * m.cardPadding + heading + m.cardGap + form + m.cardGap + 48;
  const features = m.tile + 4 + 2 * 16;
  const blocks = [topRow, brand, tagline, card, features];
  return insets.top + m.gap + blocks.reduce((a, b) => a + b, 0) + (blocks.length - 1) * m.gap + m.gap + insets.bottom;
}
