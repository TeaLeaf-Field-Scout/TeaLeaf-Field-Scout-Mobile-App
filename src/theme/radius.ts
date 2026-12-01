/**
 * Border radius in dp. Source: Figma page 6:4, variables `--tl-radius-*`.
 * Approved scale: 0, 8, 12, 16, 999.
 */
const scale = {
  none: 0,
  small: 8,
  medium: 12,
  large: 16,
  pill: 999,
} as const;

export const radius = {
  none: scale.none,
  /** Thumbnails, small chips. */
  sm: scale.small,
  /** Buttons, inputs. */
  control: scale.medium,
  /** Cards. */
  card: scale.large,
  /** Dialogs and bottom-sheet top corners. */
  dialog: scale.large,
  /** Badges and pills (fully rounded). */
  full: scale.pill,
} as const;

export type RadiusToken = keyof typeof radius;
