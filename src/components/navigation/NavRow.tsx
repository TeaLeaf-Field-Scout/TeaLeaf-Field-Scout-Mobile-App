import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { borderWidth, colors, radius, spacing } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import { FocusRing } from '../selection/FocusRing';
import { ROW_MIN_HEIGHT } from '../selection/selectionVisuals';

export interface NavRowProps {
  /** Already translated by the caller. */
  title: string;
  onPress: () => void;
  /** Spoken name when it differs from the title. */
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * A full-width row that opens another screen (the More menu, the Home quick
 * actions): the title and a right chevron. At least 56 dp high; the whole row
 * is the target; the title wraps and the row grows.
 *
 * PROVISIONAL: Figma defines no menu row. It reuses the Selection Row's
 * geometry and tokens (56 dp minimum, 16 / 12 dp padding, radius `control`,
 * 1 dp `border.default`, `surfaceRaised`), with the shared focus ring and the
 * surface fill while pressed, and the registered `chevron-right` icon. The
 * design owner should confirm it.
 */
export function NavRow({ title, onPress, accessibilityLabel, testID }: NavRowProps) {
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={styles.pressable}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.row,
            { backgroundColor: pressed ? colors.background.surface : colors.background.surfaceRaised },
          ]}
        >
          <AppText variant="bodyDefault" color="primary" style={styles.title}>
            {title}
          </AppText>
          <Icon name="chevron-right" size="lg" color={colors.text.secondary} />
          {focused ? (
            <FocusRing
              testID="nav-row-focus-ring"
              controlRadius={radius.control}
              borderWidth={borderWidth.default}
            />
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { alignSelf: 'stretch' },
  row: {
    minHeight: ROW_MIN_HEIGHT,
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[12],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
  },
  title: { flex: 1, minWidth: 0 },
});
