import { colors } from './colors';

/**
 * Elevation: exactly the two documented levels (Figma page 6:4).
 * Field names match React Native's `boxShadow` value shape.
 *
 * Rules: shadows never define a boundary on their own (they vanish in
 * sunlight). Cards also need `border.default`; overlays always come with a
 * scrim or a border. Values are approximations across platforms; nothing
 * applies them yet.
 */
export const elevation = {
  /** `Elevation/1 — Raised`: optional subtle lift for cards. */
  raised: {
    offsetX: 0,
    offsetY: 1,
    blurRadius: 3,
    spreadRadius: 0,
    color: colors.effect.shadow,
  },
  /** `Elevation/2 — Overlay`: bottom sheets, dialogs, snackbars. */
  overlay: {
    offsetX: 0,
    offsetY: 4,
    blurRadius: 16,
    spreadRadius: 0,
    color: colors.effect.shadow,
  },
} as const;

export type ElevationLevel = keyof typeof elevation;
