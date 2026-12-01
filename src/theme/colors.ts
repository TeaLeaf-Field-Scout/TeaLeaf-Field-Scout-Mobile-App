import { brandPalette as b, supplementaryPalette as s } from './primitives';

/**
 * Semantic colour tokens (Layer B). Each token aliases exactly one primitive.
 * Components use these, never raw hex. Mirrors Figma `color/{role}/{variant}`
 * (page 6:2, variables `--tl-color-*`).
 *
 * Documented usage rules (Figma "Usage guidance"):
 * - Green 600 (`brand.primary`, `action.primary`) is NOT normal text on canvas
 *   or surface-green (4.22:1 / 3.97:1). Use `text.brand` (Green 700).
 * - Inputs and control boundaries use `border.strong` (>= 3:1).
 *   `border.default` is decorative separation only.
 * - Canvas and Surface Green are 1.06:1 apart: always separate them with
 *   `border.default` or a `background.surfaceRaised` (white) surface.
 * - Never communicate state by colour alone: pair with a text label and icon.
 * - Green = action/progress, red = error/destructive only.
 */
export const colors = {
  brand: {
    primary: b.green600,
    primaryHover: b.green700,
    primaryPressed: b.green800,
    forest: b.forest900,
    leaf: b.leaf,
  },
  background: {
    canvas: b.canvas,
    surface: b.surfaceGreen,
    surfaceRaised: s.neutral0,
    surfaceSubtle: s.neutral100,
    inverse: b.forest900,
  },
  text: {
    primary: s.neutral900,
    secondary: s.neutral700,
    muted: s.neutral600,
    inverse: s.neutral0,
    brand: b.green700,
    disabled: s.neutral500,
  },
  border: {
    /** Decorative separation only; NOT an input boundary. */
    default: s.neutral300,
    divider: s.neutral200,
    /** Input and control boundaries. */
    strong: s.neutral500,
    focus: b.forest900,
    error: b.dangerRed800,
  },
  action: {
    primary: b.green600,
    primaryPressed: b.green800,
    secondary: s.neutral0,
    destructive: b.dangerRed800,
    destructivePressed: b.red900,
    disabled: s.neutral100,
  },
  status: {
    success: b.green700,
    successSurface: b.surfaceGreen,
    warning: s.amber800,
    warningGraphic: s.amber600,
    warningSurface: s.amber50,
    error: b.dangerRed800,
    /** Icons and accents only; error text uses `error`. */
    errorGraphic: b.red700,
    errorSurface: s.red50,
    info: s.blue800,
    infoSurface: s.blue50,
    neutral: s.neutral600,
    neutralSurface: s.neutral100,
  },
  overlay: {
    scrim: s.scrim56,
  },
  effect: {
    shadow: s.shadow12,
  },
} as const;

export type Colors = typeof colors;
export type ColorGroup = keyof Colors;
/** Tokens that may be used as text colours. */
export type TextColorToken = keyof Colors['text'];

const provisionalValues: ReadonlySet<string> = new Set(Object.values(s));

/**
 * Semantic tokens that alias a PROVISIONAL supplementary primitive
 * (unapproved recommendations), as `color/{group}/{name}` paths.
 * Derived automatically so it cannot drift from the token definitions.
 */
export const PROVISIONAL_SEMANTIC_COLORS: readonly string[] = Object.entries(
  colors,
).flatMap(([group, tokens]) =>
  Object.entries(tokens as Record<string, string>)
    .filter(([, value]) => provisionalValues.has(value))
    .map(([name]) => `color/${group}/${name}`),
);
