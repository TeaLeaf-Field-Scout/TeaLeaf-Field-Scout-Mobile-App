import { borderWidth, colors, controlHeight, spacing } from '../../theme';
import type { TextColorToken } from '../../theme';

/**
 * Colours and geometry shared by the selection components (Figma Screen Kit:
 * Checkbox 71:277, Choice Chip 25:223, Selection Row 25:235).
 *
 * These are COMPONENT constants copied from Figma, not theme tokens. The theme
 * (`src/theme`) is not modified by this stage.
 *
 * PROVISIONAL ADAPTATIONS recorded for the design owner. None of them is an
 * approved change to the Figma specification:
 *
 * 1. Corner radius. Figma's checkbox box uses a 6 dp radius, which is not on the
 *    approved radius scale (0, 8, 12, 16, 999). `CHECKBOX_RADIUS` is a documented
 *    provisional component constant; the global radius tokens are unchanged.
 * 2. Icon stroke. Figma draws the 16 dp check with a fixed 2 dp stroke. The shared
 *    `Icon` keeps its stroke in a 24-unit viewBox and scales it, so the check is
 *    drawn at approximately 1.33 dp. The shared `Icon` is unchanged (it has no
 *    stroke-width option) and this is recorded for a future shared icon-system
 *    review.
 * 3. Pressed feedback. Figma defines no pressed state for these components. An
 *    unchecked or unselected control fills with `background.surface`, by analogy
 *    with Figma's pressed Secondary Button. A checked control has no extra
 *    pressed visual.
 * 4. Wrapping. Figma sets the text to no-wrap in a fixed-height row. The text
 *    wraps and the row grows, so Sinhala, Tamil and large system fonts are never
 *    cut off.
 * 5. Choice chip check stroke. Figma draws the 18 dp check with a fixed 2 dp stroke.
 *    The shared `Icon` scales its 24-unit stroke, so the check is drawn at about
 *    1.5 dp. The shared `Icon` is unchanged; recorded for a future icon-system review.
 * 6. Choice chip precedence. Figma has no Disabled + Selected variant. Disabled wins
 *    visually (no check, Disabled colours); the selected value stays truthful in the
 *    accessibility state (`checked`).
 * 7. Choice chip pressed. Figma defines none. An unselected, enabled chip fills with
 *    `background.surface` while pressed; a selected chip has no extra pressed visual.
 * 8. Adaptive equal-width row. Figma draws the Yes/No and language rows as equal-width,
 *    one-line chips and does not say what happens when a label does not fit (large
 *    system fonts, narrow screens, long Sinhala or Tamil text). `ChoiceChipGroup`
 *    measures every WORD of every label, in the selected state (the widest). While each
 *    word fits inside its chip, the row stays equal-width: a multi-word label wraps at
 *    its spaces, the chips keep equal widths and share the height of the tallest chip.
 *    When a single word cannot fit inside a chip, the whole group falls back to the wrap
 *    layout. Words are never split, and nothing is clipped, truncated or scrolled. When
 *    every label fits on one line the row is unchanged. The design owner should confirm
 *    both behaviours.
 * 9. Selection row pressed. Figma defines none. An unselected row fills with
 *    `background.surface` while pressed; a selected row has no extra pressed visual.
 * 10. Selection row wrapping. Figma clips the title and the subtitle inside a row of at
 *    least 56 dp. They wrap and the row grows, so Sinhala, Tamil and large system fonts
 *    are never cut off or truncated.
 * 11. Selection row gap. Figma spaces the rows 16 dp apart on the Division screen and
 *    10 dp apart in the disease and language sheets. 10 dp is not on the 4 dp spacing
 *    scale: it is a documented Figma-specific exception and is only available through
 *    `SelectionRowGroup`'s `itemGap`. The default is 12 dp (`semanticSpacing.listItemGap`).
 * 12. Selection row scope. There is no disabled row (Figma defines none). Figma's language
 *    sheet also draws a separate 24 dp check-circle at the right edge of the selected
 *    language row; it is not part of the Selection Row component and is not implemented.
 *    It is a deferred screen-level question for the design owner.
 */

/** Figma `Box`: 22 dp square (Checkbox 71:266). */
export const CHECKBOX_BOX_SIZE = 22;

/** Figma check icon inside the checked box: 16 dp (`size/icon/sm`). */
export const CHECKBOX_CHECK_SIZE = 16;

/** PROVISIONAL component constant (see note 1): Figma `rounded-[6px]`. */
export const CHECKBOX_RADIUS = 6;

/** Figma: whole row is the target, 48 dp (`size/touch-target/min`). */
export const CHECKBOX_ROW_MIN_HEIGHT = controlHeight.default;

/** Figma row: 12 dp padding above and below, 12 dp between box and text. */
export const CHECKBOX_ROW_PADDING_VERTICAL = spacing[12];
export const CHECKBOX_ROW_GAP = spacing[12];

/** Figma: 2 dp between the label and the helper text. Not on the 4 dp scale. */
export const CHECKBOX_TEXT_GAP = 2;

export interface CheckboxBoxVisual {
  background: string;
  borderColor: string;
  /** 0 for the checked box: Figma draws it filled, with no border. */
  borderWidth: number;
}

/**
 * The box per state, copied from the Figma Checkbox component set (71:277).
 * `pressed` is the provisional adaptation described in note 3, and applies to
 * an unchecked box only.
 */
export const checkboxBoxVisuals = {
  unchecked: {
    background: colors.background.surfaceRaised,
    borderColor: colors.border.strong,
    borderWidth: borderWidth.strong,
  },
  uncheckedPressed: {
    background: colors.background.surface,
    borderColor: colors.border.strong,
    borderWidth: borderWidth.strong,
  },
  checked: {
    background: colors.action.primary,
    borderColor: colors.action.primary,
    borderWidth: 0,
  },
} as const satisfies Record<string, CheckboxBoxVisual>;

/** The box visual for the given state. A checked box has no pressed variant. */
export function checkboxBoxVisual(checked: boolean, pressed: boolean): CheckboxBoxVisual {
  if (checked) {
    return checkboxBoxVisuals.checked;
  }
  return pressed ? checkboxBoxVisuals.uncheckedPressed : checkboxBoxVisuals.unchecked;
}

/** The check glyph is white on the green box (Figma stroke `white`). */
export const CHECKBOX_CHECK_COLOR = colors.text.inverse;

// ---------------------------------------------------------------------------
// Choice chip (Figma Screen Kit 25:223)
// ---------------------------------------------------------------------------

/** Figma: 48 dp tall chip (`size/touch-target/min`). A minimum: wrapped labels grow it. */
export const CHIP_MIN_HEIGHT = controlHeight.default;

/**
 * Figma `px-[16px]`. The border sits inside the chip box, so the Figma widths
 * (default 81, selected 107) already include it and no compensation is needed.
 */
export const CHIP_PADDING_HORIZONTAL = spacing[16];

/** Vertical padding that only matters once a label wraps; a one-line chip stays 48 dp. */
export const CHIP_PADDING_VERTICAL = spacing[8];

/** Figma: 6 dp between the check and the label. Not on the 4 dp scale. */
export const CHIP_GAP = 6;

/** Figma: the check in a selected chip is 18 dp (not an `iconSize` token). */
export const CHIP_ICON_SIZE = 18;

/** Figma: 8 dp between chips, in a wrapping row and in an equal-width row. */
export const CHIP_GROUP_GAP = spacing[8];

export type ChipVisualState = 'default' | 'pressed' | 'selected' | 'disabled';

export interface ChipVisual {
  background: string;
  borderColor: string;
  borderWidth: number;
  text: TextColorToken;
}

/**
 * The chip per state, copied from the Figma Choice Chip component set (25:223).
 * `pressed` is the provisional adaptation (note 7) for an unselected chip only.
 */
export const chipVisuals = {
  default: {
    background: colors.background.surfaceRaised,
    borderColor: colors.border.strong,
    borderWidth: borderWidth.default,
    text: 'primary',
  },
  pressed: {
    background: colors.background.surface,
    borderColor: colors.border.strong,
    borderWidth: borderWidth.default,
    text: 'primary',
  },
  selected: {
    background: colors.background.surface,
    borderColor: colors.brand.primary,
    borderWidth: borderWidth.strong,
    text: 'brand',
  },
  disabled: {
    background: colors.background.surfaceSubtle,
    borderColor: colors.border.default,
    borderWidth: borderWidth.default,
    text: 'disabled',
  },
} as const satisfies Record<ChipVisualState, ChipVisual>;

/** The check glyph in a selected chip is drawn in `text.brand` (Figma: the brand-text green stroke). */
export const CHIP_CHECK_COLOR = colors.text.brand;

export interface ChipFlags {
  selected: boolean;
  disabled: boolean;
  pressed: boolean;
}

/**
 * The one place that decides a chip's visual state. Precedence, highest first:
 * Disabled, Selected, Pressed, Default. A selected chip has no pressed visual.
 */
export function chipVisualState({ selected, disabled, pressed }: ChipFlags): ChipVisualState {
  if (disabled) {
    return 'disabled';
  }
  if (selected) {
    return 'selected';
  }
  return pressed ? 'pressed' : 'default';
}

// ---------------------------------------------------------------------------
// Selection row (Figma Screen Kit 25:235)
// ---------------------------------------------------------------------------

/**
 * Figma `min-h-[56px]`: the row is at least 56 dp high, which is also the touch target
 * (the minimum is 48 dp). A component constant: it is not the capture button token.
 */
export const ROW_MIN_HEIGHT = 56;

/** Figma row padding: 16 dp at the sides, 12 dp above and below. */
export const ROW_PADDING_HORIZONTAL = spacing[16];
export const ROW_PADDING_VERTICAL = spacing[12];

/** Figma: 12 dp between the radio and the text. */
export const ROW_GAP = spacing[12];

/** Figma: 2 dp between the title and the subtitle. Not on the 4 dp scale. */
export const ROW_TEXT_GAP = 2;

/** Figma `Radio`: a 22 dp circle with a 2 dp ring. */
export const ROW_RADIO_SIZE = 22;
export const ROW_RADIO_BORDER = borderWidth.strong;

/** Figma selected radio: the dot has a 5 dp radius, so it is 10 dp across. */
export const ROW_RADIO_DOT_SIZE = 10;

/**
 * The gap between the rows of a group, in dp. Only these three are approved:
 * - 12: the default (`semanticSpacing.listItemGap`);
 * - 16: the Division list;
 * - 10: the disease and language sheets. PROVISIONAL, Figma-specific exception (note 11):
 *   it is not on the spacing scale.
 */
export type SelectionRowItemGap = 10 | 12 | 16;

export const rowGroupGap = {
  default: spacing[12],
  wide: spacing[16],
  compact: 10,
} as const satisfies Record<string, SelectionRowItemGap>;

export type RowVisualState = 'default' | 'pressed' | 'selected';

export interface RowVisual {
  background: string;
  borderColor: string;
  borderWidth: number;
}

/**
 * The row per state, copied from the Figma Selection Row component set (25:235).
 * `pressed` is the provisional adaptation (note 9) for an unselected row only.
 */
export const rowVisuals = {
  default: {
    background: colors.background.surfaceRaised,
    borderColor: colors.border.default,
    borderWidth: borderWidth.default,
  },
  pressed: {
    background: colors.background.surface,
    borderColor: colors.border.default,
    borderWidth: borderWidth.default,
  },
  selected: {
    background: colors.background.surface,
    borderColor: colors.brand.primary,
    borderWidth: borderWidth.strong,
  },
} as const satisfies Record<RowVisualState, RowVisual>;

/** The radio per state: an empty `border.strong` ring, or a `brand.primary` ring with a dot. */
export const radioVisuals = {
  unselected: { borderColor: colors.border.strong },
  selected: { borderColor: colors.brand.primary, dotColor: colors.brand.primary },
} as const;

export interface RowFlags {
  selected: boolean;
  pressed: boolean;
}

/**
 * The one place that decides a row's visual state. Precedence, highest first:
 * Selected, Pressed, Default. A selected row has no pressed visual.
 */
export function rowVisualState({ selected, pressed }: RowFlags): RowVisualState {
  if (selected) {
    return 'selected';
  }
  return pressed ? 'pressed' : 'default';
}
