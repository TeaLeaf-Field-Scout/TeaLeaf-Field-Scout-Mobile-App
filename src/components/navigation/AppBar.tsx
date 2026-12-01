import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { borderWidth, colors, radius, spacing } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import { FocusRing } from '../selection/FocusRing';

/** Figma App Bar (Screen Kit 23:287): 56 dp below the status-bar safe area. */
export const APP_BAR_HEIGHT = 56;
/** Figma: the back button is a 48 dp target. */
export const APP_BAR_ACTION_SIZE = 48;

export interface AppBarProps {
  /** Already translated by the caller. */
  title: string;
  /**
   * Show the 48 dp back button (Figma type "Back"). Without it the bar is the
   * "Root" type: a title only.
   */
  onBack?: () => void;
  /** Spoken name of the back button, already translated. Required with `onBack`. */
  backLabel?: string;
  testID?: string;
  /**
   * Opt-in: let a long title wrap onto a second line (and keep a little room on its right) instead of ending in an ellipsis on one
   * line. Used by screens whose translated titles are long (Sinhala and Tamil). Off by default, so every other screen is unchanged.
   */
  wrapTitle?: boolean;
}

/**
 * Figma App Bar, types Root and Back.
 *
 * Root: 16 dp left padding and the title. Back: a 48 dp back target, then the
 * title. The title is Type/Heading/Section (Poppins SemiBold 20/28) in
 * `text.primary` on `background.canvas`, with a 1 dp `border.divider` below.
 *
 * Figma allows the title to truncate here and only here (single line); the full
 * title is always the accessibility label, so nothing is lost for a screen
 * reader. The top safe-area inset is added above the 56 dp bar.
 *
 * NOT IMPLEMENTED (not needed by Milestone 1): Figma's optional right-hand
 * action slot, and the "Home" type (brand logo and language selector), which
 * needs the official logo asset and the persisted language of Milestone 2.
 */
export function AppBar({ title, onBack, backLabel, testID, wrapTitle = false }: AppBarProps) {
  const insets = useSafeAreaInsets();
  const [focused, setFocused] = useState(false);

  return (
    <View
      testID={testID}
      style={[styles.bar, { paddingTop: insets.top }, onBack ? styles.barBack : styles.barRoot]}
    >
      <View style={styles.row}>
        {onBack ? (
          <Pressable
            testID="app-bar-back"
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            onPress={onBack}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={styles.back}
          >
            <Icon name="chevron-left" size="lg" color={colors.text.primary} />
            {focused ? (
              <FocusRing
                testID="app-bar-back-focus-ring"
                controlRadius={radius.full}
                borderWidth={0}
              />
            ) : null}
          </Pressable>
        ) : null}
        <AppText
          variant="headingSection"
          color="primary"
          numberOfLines={wrapTitle ? 2 : 1}
          ellipsizeMode="tail"
          accessibilityRole="header"
          accessibilityLabel={title}
          testID="app-bar-title"
          style={wrapTitle ? [styles.title, styles.titleWrap] : styles.title}
        >
          {title}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.background.canvas,
    borderBottomColor: colors.border.divider,
    borderBottomWidth: borderWidth.default,
  },
  // Figma: Root `pl-16 pr-4`, Back `px-4`.
  barRoot: { paddingLeft: spacing[16], paddingRight: spacing[4] },
  barBack: { paddingHorizontal: spacing[4] },
  row: {
    minHeight: APP_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
  },
  back: {
    width: APP_BAR_ACTION_SIZE,
    height: APP_BAR_ACTION_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, minWidth: 0 },
  // A wrapping title keeps a margin on its right and some air above and below when it takes two lines.
  titleWrap: { paddingRight: spacing[12], paddingVertical: spacing[4] },
});
