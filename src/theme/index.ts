// Primitives are exported for the token layer and tests only.
// Components must consume semantic tokens (`colors`, `spacing`, ...).
export { brandPalette, supplementaryPalette } from './primitives';
export type { BrandPaletteKey, SupplementaryPaletteKey } from './primitives';

export { colors, PROVISIONAL_SEMANTIC_COLORS } from './colors';
export type { Colors, ColorGroup, TextColorToken } from './colors';

export { typography, textStyle } from './typography';
export type { TypographyVariant } from './typography';

export { wordmarkColors } from './wordmark';
export { onPhoto } from './onPhoto';
export { fontFiles, fontFileFor, detectScript } from './fonts';
export type { FontFamilyName, LatinFontFamily, ScriptWeight } from './fonts';

export { spacing, semanticSpacing } from './spacing';
export type { SpaceStep, SemanticSpacingToken } from './spacing';

export { radius } from './radius';
export type { RadiusToken } from './radius';

export {
  controlHeight,
  touchTargetMin,
  iconSize,
  iconStrokeWidth,
  borderWidth,
  focusRing,
  focusRingRadius,
  layout,
} from './size';
export type { ControlHeightToken, IconSizeToken } from './size';

export { elevation } from './elevation';
export type { ElevationLevel } from './elevation';
