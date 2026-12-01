import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import { FocusRing } from './FocusRing';
import {
  CHIP_CHECK_COLOR,
  CHIP_GAP,
  CHIP_ICON_SIZE,
  CHIP_MIN_HEIGHT,
  CHIP_PADDING_HORIZONTAL,
  CHIP_PADDING_VERTICAL,
  chipVisualState,
  chipVisuals,
} from './selectionVisuals';

export interface ChoiceChipViewProps {
  /** Already translated by the caller. */
  label: string;
  selected: boolean;
  /** Figma Disabled state. It takes precedence over the selected look. */
  disabled?: boolean;
  /** Provisional pressed fill (see `selectionVisuals.ts`). */
  pressed?: boolean;
  /** Show the keyboard / switch-access focus ring around the whole chip. */
  focused?: boolean;
  /** Fill the width given by the parent (used by the equal-width layout). */
  fullWidth?: boolean;
  testID?: string;
}

/**
 * Presentational chip for one state. `ChoiceChip` wraps it with press
 * handling; the Design Kit also renders it directly to show the pressed and
 * focused states without a debug prop on the real component.
 *
 * Figma Choice Chip (Screen Kit 25:223): 48 dp tall, 16 dp horizontal padding,
 * fully rounded, Type/Label/Field label.
 * - Default: `surfaceRaised`, 1 dp `border.strong`, `text.primary`.
 * - Selected: `background.surface`, 2 dp `brand.primary`, `text.brand`, and an
 *   18 dp check before the label (so the state is never colour alone).
 * - Disabled: `surfaceSubtle`, 1 dp `border.default`, `text.disabled`.
 *
 * PROVISIONAL adaptations (none is an approved Figma change; see
 * `selectionVisuals.ts`): the label wraps and the chip grows past 48 dp
 * (Figma: no-wrap, fixed 48 dp), the pressed fill, the check stroke of about
 * 1.5 dp (Figma: 2 dp), and Disabled winning over Selected.
 */
export function ChoiceChipView({
  label,
  selected,
  disabled = false,
  pressed = false,
  focused = false,
  fullWidth = false,
  testID,
}: ChoiceChipViewProps) {
  const state = chipVisualState({ selected, disabled, pressed });
  const visual = chipVisuals[state];

  return (
    <View
      testID={testID}
      style={[
        styles.chip,
        fullWidth ? styles.fullWidth : styles.hug,
        {
          backgroundColor: visual.background,
          borderColor: visual.borderColor,
          borderWidth: visual.borderWidth,
        },
      ]}
    >
      {state === 'selected' ? (
        <Icon name="check" size={CHIP_ICON_SIZE} color={CHIP_CHECK_COLOR} />
      ) : null}
      <AppText variant="labelField" color={visual.text} style={styles.label}>
        {label}
      </AppText>
      {focused ? (
        <FocusRing
          testID="chip-focus-ring"
          controlRadius={radius.full}
          borderWidth={visual.borderWidth}
        />
      ) : null}
    </View>
  );
}

export interface ChoiceChipProps {
  /** Already translated by the caller. */
  label: string;
  /** Controlled: this component keeps no selection state of its own. */
  selected: boolean;
  disabled?: boolean;
  /** Fill the width given by the parent (used by the equal-width layout). */
  fullWidth?: boolean;
  /**
   * Called when an enabled, unselected chip is pressed. It is not called for a
   * selected chip (a single choice cannot be deselected) or a disabled one.
   */
  onPress: () => void;
  /** Spoken name when it differs from the visible label. */
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * Figma Choice Chip: a single-choice option. Controlled only: it reports a
 * press and the caller decides what becomes selected. It stores nothing.
 *
 * Accessibility: `accessibilityRole="radio"` with
 * `accessibilityState {checked, disabled}`. `checked` always reflects
 * `selected`, even when the chip is disabled. The check glyph is decorative:
 * the state is carried by the accessibility state, and for sighted users also
 * by the check, the thicker border and the text colour (not colour alone).
 * Use it through `ChoiceChipGroup`, which adds the radiogroup semantics.
 */
export function ChoiceChip({
  label,
  selected,
  disabled = false,
  fullWidth = false,
  onPress,
  accessibilityLabel,
  testID,
}: ChoiceChipProps) {
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={() => {
        if (disabled || selected) {
          return;
        }
        onPress();
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={fullWidth ? styles.fullWidth : styles.hug}
    >
      {({ pressed }) => (
        <ChoiceChipView
          label={label}
          selected={selected}
          disabled={disabled}
          pressed={pressed}
          focused={focused}
          fullWidth={fullWidth}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: CHIP_MIN_HEIGHT,
    paddingHorizontal: CHIP_PADDING_HORIZONTAL,
    paddingVertical: CHIP_PADDING_VERTICAL,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: CHIP_GAP,
    borderRadius: radius.full,
  },
  // Hugs its label, but never wider than the row, so a long label wraps.
  hug: { alignSelf: 'flex-start', maxWidth: '100%' },
  // Fills the width given by the parent and, in an equal-width row, the height of the
  // tallest chip (`flexGrow`), so the chips of a row are equal in width and height.
  fullWidth: { alignSelf: 'stretch', flexGrow: 1 },
  // The label shrinks and wraps, centred, instead of overflowing (Figma: no-wrap).
  label: { flexShrink: 1, textAlign: 'center' },
});
