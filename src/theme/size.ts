import { colors } from './colors';

/**
 * Sizing, border and focus tokens in dp.
 * Source: Figma page 6:4, variables `--tl-size-*`.
 */

/** Control heights (min height; content may grow for wrapped text). */
export const controlHeight = {
  /** `size/control/height-sm`: exception for dense lists (still needs a 48 dp hit area). */
  compact: 40,
  /** `size/control/height-md`: default. */
  default: 48,
  /** `size/control/height-lg`: capture CTA. */
  capture: 56,
} as const;

/** `size/touch-target/min`: minimum touch target (Figma: 48). */
export const touchTargetMin = controlHeight.default;

/** Icon sizes (`size/icon/*`). Lucide only, 2 dp stroke. */
export const iconSize = {
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
} as const;

/**
 * Icon stroke width: 2 dp outline, round caps (Figma "Icon", page 23:3).
 * Expressed in the icon's 24 dp viewBox, so it scales with the icon size.
 */
export const iconStrokeWidth = 2;

/** `size/border/width-*`. Strong = selected / error. */
export const borderWidth = {
  default: 1,
  strong: 2,
} as const;

/**
 * Focus treatment: 2 dp ring, 2 dp offset, Forest 900
 * (keyboard / switch-access / TalkBack focus).
 */
export const focusRing = {
  width: 2,
  offset: 2,
  color: colors.border.focus,
} as const;

/** Corner radius of the focus ring around a control of the given radius. */
export function focusRingRadius(controlRadius: number): number {
  return controlRadius + focusRing.offset;
}

/** Documented layout limits (page 6:4 "Layout & sizing rules"). */
export const layout = {
  /** Minimum tested component width. */
  minComponentWidth: 280,
  /** Maximum content width on tablets. */
  contentMaxWidth: 600,
  /** Maximum dialog width. */
  dialogMaxWidth: 560,
} as const;

export type ControlHeightToken = keyof typeof controlHeight;
export type IconSizeToken = keyof typeof iconSize;
