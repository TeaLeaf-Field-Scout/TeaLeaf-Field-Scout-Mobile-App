import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius } from '../../theme';
import { AppText } from '../common/AppText';
import { FocusRing } from './FocusRing';
import {
  ROW_GAP,
  ROW_MIN_HEIGHT,
  ROW_PADDING_HORIZONTAL,
  ROW_PADDING_VERTICAL,
  ROW_RADIO_BORDER,
  ROW_RADIO_DOT_SIZE,
  ROW_RADIO_SIZE,
  ROW_TEXT_GAP,
  radioVisuals,
  rowVisualState,
  rowVisuals,
} from './selectionVisuals';

export interface SelectionRowViewProps {
  /** Already translated by the caller. */
  title: string;
  /** Supporting text under the title. Optional. Already translated by the caller. */
  subtitle?: string;
  selected: boolean;
  /** Provisional pressed fill (see `selectionVisuals.ts`). */
  pressed?: boolean;
  /** Show the keyboard / switch-access focus ring around the whole row. */
  focused?: boolean;
  testID?: string;
}

/**
 * Presentational row for one state. `SelectionRow` wraps it with press
 * handling; the Design Kit also renders it directly to show the pressed and
 * focused states without a debug prop on the real component.
 *
 * Figma Selection Row (Screen Kit 25:235): at least 56 dp high, 16 dp side and
 * 12 dp vertical padding, a 12 dp gap, radius 12, a 22 dp radio and the text
 * (Type/Body/Default title, optional Type/Body/Small subtitle, 2 dp apart).
 * - Unselected: `surfaceRaised`, 1 dp `border.default`, an empty 2 dp
 *   `border.strong` radio ring.
 * - Selected: `background.surface`, 2 dp `brand.primary`, a `brand.primary`
 *   ring with a 10 dp dot. The state is never colour alone: the dot, the
 *   thicker border and the fill all change.
 *
 * The radio is drawn with plain views from the Figma SVG geometry (a 22 dp
 * circle, a 2 dp ring, a dot of radius 5), so no new asset or dependency is
 * needed.
 *
 * PROVISIONAL adaptations (none is an approved Figma change; see
 * `selectionVisuals.ts`): the title and the subtitle wrap and the row grows
 * (Figma clips them), and the pressed fill.
 */
export function SelectionRowView({
  title,
  subtitle,
  selected,
  pressed = false,
  focused = false,
  testID,
}: SelectionRowViewProps) {
  const visual = rowVisuals[rowVisualState({ selected, pressed })];
  const radio = selected ? radioVisuals.selected : radioVisuals.unselected;

  return (
    <View
      testID={testID}
      style={[
        styles.row,
        {
          backgroundColor: visual.background,
          borderColor: visual.borderColor,
          borderWidth: visual.borderWidth,
        },
      ]}
    >
      <View testID="selection-row-radio" style={[styles.radio, { borderColor: radio.borderColor }]}>
        {selected ? (
          <View
            testID="selection-row-dot"
            style={[styles.dot, { backgroundColor: radioVisuals.selected.dotColor }]}
          />
        ) : null}
      </View>
      <View style={styles.text}>
        <AppText variant="bodyDefault" color="primary">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="bodySmall" color="secondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {focused ? (
        <FocusRing
          testID="selection-row-focus-ring"
          controlRadius={radius.control}
          borderWidth={visual.borderWidth}
        />
      ) : null}
    </View>
  );
}

export interface SelectionRowProps {
  /** Already translated by the caller. */
  title: string;
  /** Supporting text under the title. Optional. Already translated by the caller. */
  subtitle?: string;
  /** Controlled: this component keeps no selection state of its own. */
  selected: boolean;
  /**
   * Called when an unselected row is pressed. It is not called for the selected
   * row: a single choice cannot be deselected.
   */
  onPress: () => void;
  /** Spoken name when it differs from the title (and subtitle). */
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * Figma Selection Row: a full-width, single-choice option ("Radio list row for
 * single selection (division picker, catalogue picker). Whole row is the
 * target."). Controlled only: it reports a press and the caller decides what
 * becomes selected. It stores nothing, and the options it shows always come
 * from the caller (scoped data or a versioned catalogue).
 *
 * There is no disabled variant, because Figma defines none.
 *
 * Accessibility: `accessibilityRole="radio"` with `accessibilityState
 * {checked}`. The spoken name is the title, followed by the subtitle when there
 * is one, unless `accessibilityLabel` is given. Use it through
 * `SelectionRowGroup`, which adds the radiogroup semantics.
 */
export function SelectionRow({
  title,
  subtitle,
  selected,
  onPress,
  accessibilityLabel,
  testID,
}: SelectionRowProps) {
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      accessibilityState={{ checked: selected }}
      onPress={() => {
        if (selected) {
          return;
        }
        onPress();
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={styles.pressable}
    >
      {({ pressed }) => (
        <SelectionRowView
          title={title}
          subtitle={subtitle}
          selected={selected}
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
    minHeight: ROW_MIN_HEIGHT,
    paddingHorizontal: ROW_PADDING_HORIZONTAL,
    paddingVertical: ROW_PADDING_VERTICAL,
    flexDirection: 'row',
    alignItems: 'center',
    gap: ROW_GAP,
    borderRadius: radius.control,
  },
  radio: {
    width: ROW_RADIO_SIZE,
    height: ROW_RADIO_SIZE,
    borderRadius: ROW_RADIO_SIZE / 2,
    borderWidth: ROW_RADIO_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: ROW_RADIO_DOT_SIZE,
    height: ROW_RADIO_DOT_SIZE,
    borderRadius: ROW_RADIO_DOT_SIZE / 2,
  },
  // Wraps, instead of Figma's clipping, so long text is never cut off.
  text: { flex: 1, minWidth: 0, gap: ROW_TEXT_GAP },
});
