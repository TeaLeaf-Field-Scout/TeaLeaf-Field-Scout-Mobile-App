import { borderWidth, colors, spacing } from '../../theme';
import type { TextColorToken } from '../../theme';

/**
 * Figma Field states (Screen Kit, node 24:359).
 *
 * The state is DERIVED from independent flags, never set directly, so a field
 * can never be in two conflicting states.
 */
export type FieldState = 'default' | 'focused' | 'error' | 'disabled' | 'readOnly';

export interface FieldFlags {
  disabled?: boolean;
  readOnly?: boolean;
  /** An error message. Empty or whitespace means "no error". */
  error?: string;
  focused?: boolean;
}

/** True when `error` carries a real message. */
export function hasError(error: string | undefined): error is string {
  return typeof error === 'string' && error.trim().length > 0;
}

/**
 * The one place that decides a field's state. Precedence, highest first:
 * Disabled, ReadOnly, Error, Focused, Default.
 *
 * Consequences: a Disabled or ReadOnly field never shows an error, and an
 * Error field keeps its error border while it is focused.
 */
export function deriveFieldState({
  disabled,
  readOnly,
  error,
  focused,
}: FieldFlags): FieldState {
  if (disabled) {
    return 'disabled';
  }
  if (readOnly) {
    return 'readOnly';
  }
  if (hasError(error)) {
    return 'error';
  }
  if (focused) {
    return 'focused';
  }
  return 'default';
}

export interface FieldVisual {
  background: string;
  borderColor: string;
  borderWidth: number;
  /** Colour of the value text. */
  valueText: TextColorToken;
}

/** Control colours per state, copied from the Figma Field component set. */
export const fieldVisuals: Record<FieldState, FieldVisual> = {
  default: {
    background: colors.background.surfaceRaised,
    borderColor: colors.border.strong,
    borderWidth: borderWidth.default,
    valueText: 'primary',
  },
  focused: {
    background: colors.background.surfaceRaised,
    borderColor: colors.border.focus,
    borderWidth: borderWidth.strong,
    valueText: 'primary',
  },
  error: {
    background: colors.background.surfaceRaised,
    borderColor: colors.border.error,
    borderWidth: borderWidth.strong,
    valueText: 'primary',
  },
  disabled: {
    background: colors.background.surfaceSubtle,
    borderColor: colors.border.default,
    borderWidth: borderWidth.default,
    valueText: 'disabled',
  },
  readOnly: {
    background: colors.background.surfaceSubtle,
    borderColor: colors.border.divider,
    borderWidth: borderWidth.default,
    valueText: 'primary',
  },
};

/** Figma `h-[112px]` for the Multiline control (it grows with its content). */
export const FIELD_MULTILINE_MIN_HEIGHT = 112;

/** Horizontal and vertical control padding, from Figma (dp). */
export const fieldPadding = {
  /** Left padding, and right padding when nothing trails the value. */
  horizontal: spacing[16],
  /** Right padding when a trailing icon (eye, chevron) follows the value. */
  trailingRight: spacing[12],
  /** Top and bottom padding of the Multiline control. */
  multilineVertical: spacing[12],
} as const;
