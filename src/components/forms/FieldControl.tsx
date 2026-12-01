import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import {
  colors,
  controlHeight,
  radius,
  semanticSpacing,
} from '../../theme';
import { Icon } from '../common/Icon';
import { useFieldContext } from './Field';
import {
  FIELD_MULTILINE_MIN_HEIGHT,
  fieldPadding,
  fieldVisuals,
} from './fieldState';

export interface FieldControlProps {
  /** Taller control (112 dp minimum) that grows with its content. */
  multiline?: boolean;
  /**
   * The whole control is being pressed (Select). Figma specifies no pressed
   * state for fields, so this PROVISIONALLY uses the pale `background.surface`
   * that Figma uses for pressed Secondary and Tertiary buttons.
   */
  pressed?: boolean;
  /** Icon or button after the value (eye toggle, chevron). */
  trailing?: React.ReactNode;
  /** Decorative icon before the value (Login: ID card, lock). */
  leading?: React.ReactNode;
  children: React.ReactNode;
  testID?: string;
}

/**
 * The bordered control box of a Field. Its colours come from the state derived
 * by the enclosing `Field`, so it takes no `state` prop. In the ReadOnly state
 * it shows Figma's 16 dp lock after the value.
 *
 * Figma draws the border inside its padding, but React Native draws it
 * outside, so the padding is reduced by the border width. That keeps the text
 * from moving 1 dp when the border thickens on focus.
 */
export function FieldControl({
  multiline = false,
  pressed = false,
  trailing,
  leading,
  children,
  testID,
}: FieldControlProps) {
  const { state } = useFieldContext();
  const visual = fieldVisuals[state];
  const hasTrailing = trailing !== undefined && trailing !== null && trailing !== false;
  const border = visual.borderWidth;

  // Only an interactive (default, focused, error) control reacts to a press.
  const isPressed = pressed && visual.background === colors.background.surfaceRaised;

  const stateStyle: ViewStyle = {
    backgroundColor: isPressed ? colors.background.surface : visual.background,
    borderColor: visual.borderColor,
    borderWidth: border,
    minHeight: multiline ? FIELD_MULTILINE_MIN_HEIGHT : controlHeight.default,
    alignItems: multiline ? 'flex-start' : 'center',
    paddingLeft: fieldPadding.horizontal - border,
    paddingRight:
      (hasTrailing ? fieldPadding.trailingRight : fieldPadding.horizontal) - border,
    paddingVertical: multiline ? fieldPadding.multilineVertical - border : 0,
  };

  return (
    <View testID={testID} style={[styles.base, stateStyle]}>
      {leading !== undefined && leading !== null && leading !== false ? leading : null}
      <View style={styles.main}>{children}</View>
      {hasTrailing ? trailing : null}
      {state === 'readOnly' ? (
        <View style={multiline ? styles.lockTop : null} testID="field-readonly-lock">
          <Icon name="lock" size="sm" color={colors.text.muted} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    gap: semanticSpacing.inlineGap,
    borderRadius: radius.control,
    marginTop: semanticSpacing.fieldGap,
  },
  main: { flex: 1 },
  // Align the lock with the first line of a multiline value.
  lockTop: { marginTop: 4 },
});
