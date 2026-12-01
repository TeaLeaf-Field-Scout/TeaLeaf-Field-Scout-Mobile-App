/**
 * Spacing scale in dp (1 Figma px at 1x = 1 React Native dp).
 * Source: Figma "03 — Foundations: Spacing & Geometry" (page 6:4),
 * variables `--tl-space-*`. Confirmed mobile scale: 4 dp base plus 20 and 40.
 */
export const spacing = {
  4: 4,
  8: 8,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
  40: 40,
  48: 48,
  64: 64,
} as const;

export type SpaceStep = keyof typeof spacing;

/** Semantic spacing: aliases of the scale (Figma `space/semantic/*`). */
export const semanticSpacing = {
  /** Icon <-> label gap. */
  inlineGap: spacing[8],
  /** Label <-> control <-> helper. */
  fieldGap: spacing[4],
  /** Button/input horizontal padding. */
  controlPaddingX: spacing[16],
  cardPadding: spacing[16],
  /** Between list items. */
  listItemGap: spacing[12],
  /** Horizontal screen margin. */
  screenMargin: spacing[16],
  sectionGap: spacing[24],
  /** Dialog / sheet padding. */
  modalPadding: spacing[24],
  /** Major vertical rhythm. */
  pageRhythm: spacing[32],
} as const;

export type SemanticSpacingToken = keyof typeof semanticSpacing;
