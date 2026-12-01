/**
 * Colour PRIMITIVES (Layer A). Raw values only; components must never import
 * these directly. They consume the semantic tokens in `colors.ts`.
 *
 * Source: Figma "01 — Foundations: Colour" (page 6:2).
 */

/**
 * Supplied brand palette. Exact values, never altered.
 * Figma variables: `--tl-prim-brand-*`.
 */
export const brandPalette = {
  green600: '#338732', // Primary Green 600
  green700: '#2C642B', // Green 700
  green800: '#265526', // Green 800
  forest900: '#214622', // Forest Green 900
  leaf: '#4C8A40', // Leaf Green
  red700: '#BA1E0F', // Red 700
  dangerRed800: '#A1120B', // Danger Red 800
  red900: '#800E08', // Dark Red 900
  surfaceGreen: '#EAF3E8', // Surface Green
  canvas: '#F6F8F4', // Canvas Background
} as const;

/**
 * PROVISIONAL: supplementary recommendations.
 *
 * Figma states these are NOT supplied brand colours. They are design
 * recommendations (neutrals, amber, blue, red-50, scrim, shadow) chosen by
 * calculated contrast and they REQUIRE APPROVAL. Any semantic token that
 * aliases one of these is therefore also provisional (see
 * `PROVISIONAL_SEMANTIC_COLORS` in `colors.ts`).
 * Figma variables: `--tl-prim-supplementary-*`, `--tl-prim-scrim-56`,
 * `--tl-prim-shadow-12`.
 */
export const supplementaryPalette = {
  neutral0: '#FFFFFF',
  neutral100: '#EDF0EB',
  neutral200: '#DCE3D9',
  neutral300: '#C9D2C6',
  neutral500: '#7A8577',
  neutral600: '#5A6458',
  neutral700: '#454E44',
  neutral900: '#1B2119',
  amber50: '#FFF4DC',
  amber600: '#B06F0A',
  amber800: '#7A4A00',
  blue50: '#E7F0F8',
  blue800: '#1D4E7A',
  red50: '#FBEBE9',
  /** #1B2119 at 56% (8-digit hex, alpha 0x8F). */
  scrim56: '#1B21198F',
  /** #1B2119 at 12% (8-digit hex, alpha 0x1F). */
  shadow12: '#1B21191F',
} as const;

export type BrandPaletteKey = keyof typeof brandPalette;
export type SupplementaryPaletteKey = keyof typeof supplementaryPalette;
