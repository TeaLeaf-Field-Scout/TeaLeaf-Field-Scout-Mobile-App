import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import { FocusRing } from './FocusRing';
import {
  CHECKBOX_BOX_SIZE,
  CHECKBOX_CHECK_COLOR,
  CHECKBOX_RADIUS,
  CHECKBOX_ROW_GAP,
  CHECKBOX_ROW_MIN_HEIGHT,
  CHECKBOX_ROW_PADDING_VERTICAL,
  CHECKBOX_TEXT_GAP,
  checkboxBoxVisual,
} from './selectionVisuals';

export interface CheckboxViewProps {
  /** Already translated by the caller. */
  label: string;
  /** Supporting text under the label. Optional. Already translated. */
  helper?: string;
  checked: boolean;
  /** Provisional pressed fill (see `selectionVisuals.ts`). */
  pressed?: boolean;
  /** Show the keyboard / switch-access focus ring around the whole row. */
  focused?: boolean;
  testID?: string;
}

/**
 * Presentational checkbox row for one state. `Checkbox` wraps it with press
 * handling; the Design Kit also renders it directly to show the pressed and
 * focused states without a debug prop on the real component.
 *
 * Figma Checkbox (Screen Kit 71:277): a 22 dp box, a 12 dp gap, then a
 * Type/Label/Field label and an optional Type/Helper/Default helper, 2 dp
 * apart. The row is at least 48 dp high and top-aligned, as in Figma.
 *
 * The label and helper wrap and the row grows (Figma: no-wrap): a provisional
 * responsive adaptation for Sinhala, Tamil and large system fonts, not an
 * approved Figma change. The box radius (6 dp) and the check stroke (about 1.33
 * dp instead of Figma's 2 dp) are also provisional; see `selectionVisuals.ts`.
 */
export function CheckboxView({
  label,
  helper,
  checked,
  pressed = false,
  focused = false,
  testID,
}: CheckboxViewProps) {
  const box = checkboxBoxVisual(checked, pressed);

  return (
    <View testID={testID} style={styles.row}>
      <View
        testID="checkbox-box"
        style={[
          styles.box,
          {
            backgroundColor: box.background,
            borderColor: box.borderColor,
            borderWidth: box.borderWidth,
          },
        ]}
      >
        {checked ? <Icon name="check" size="sm" color={CHECKBOX_CHECK_COLOR} /> : null}
      </View>
      <View style={styles.text}>
        <AppText variant="labelField" color="primary">
          {label}
        </AppText>
        {helper ? (
          <AppText variant="helperDefault" color="secondary">
            {helper}
          </AppText>
        ) : null}
      </View>
      {focused ? (
        <FocusRing testID="checkbox-focus-ring" controlRadius={radius.control} />
      ) : null}
    </View>
  );
}

export interface CheckboxProps {
  /** Already translated by the caller. */
  label: string;
  helper?: string;
  /** Controlled: this component keeps no checked state of its own. */
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  testID?: string;
}

/**
 * Figma Checkbox: the whole row is the touch target. Controlled only: it
 * reports the requested value and the caller decides what to do with it. It
 * stores nothing and has no meaning of its own (it is not tied to Remember Me
 * or to any other setting).
 *
 * There is no disabled variant, because Figma defines none.
 *
 * Accessibility: `accessibilityRole="checkbox"` with
 * `accessibilityState {checked}`. The label is the spoken name and the helper
 * is the hint. The check glyph is decorative, so the state is never colour
 * alone for a sighted user and is spoken by the state for a screen-reader user.
 */
export function Checkbox({ label, helper, checked, onCheckedChange, testID }: CheckboxProps) {
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityHint={helper}
      accessibilityState={{ checked }}
      onPress={() => onCheckedChange(!checked)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={styles.pressable}
    >
      {({ pressed }) => (
        <CheckboxView
          label={label}
          helper={helper}
          checked={checked}
          pressed={pressed}
          focused={focused}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { alignSelf: 'stretch' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: CHECKBOX_ROW_GAP,
    minHeight: CHECKBOX_ROW_MIN_HEIGHT,
    paddingVertical: CHECKBOX_ROW_PADDING_VERTICAL,
  },
  box: {
    width: CHECKBOX_BOX_SIZE,
    height: CHECKBOX_BOX_SIZE,
    borderRadius: CHECKBOX_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Wraps, instead of Figma's no-wrap, so long text is never cut off.
  text: { flex: 1, minWidth: 0, gap: CHECKBOX_TEXT_GAP },
});
