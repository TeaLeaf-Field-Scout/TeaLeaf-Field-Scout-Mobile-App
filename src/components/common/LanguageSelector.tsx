import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { borderWidth, colors, controlHeight, radius, spacing } from '../../theme';
import type { AppLanguage } from '../../types';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { LANGUAGE_OPTIONS } from './languageOptions';

export interface LanguageSelectorProps {
  /** The current app language (the caller reads it from the app store). */
  value: AppLanguage;
  /**
   * Opens the language sheet. The whole control is one button, as in the Figma
   * prototype: it does not switch the language itself.
   */
  onPress: () => void;
  /** The spoken name of the button, already translated (for example "Language"). */
  accessibilityLabel: string;
  /**
   * `onDark`: for a control drawn over a photo (the Login screen): the pill gets a solid light fill so the green globe and label keep
   * their contrast on any part of the picture. The default is the plain outlined pill.
   */
  tone?: 'default' | 'onDark';
  testID?: string;
}

/** Figma pill height inside the 48 dp touch target. */
const PILL_HEIGHT = 38;

/**
 * The one colour of the control: globe, label and dropdown arrow all use the approved
 * brand text token (green). Every screen that shows the language selector (Login now,
 * the Dashboard when it is built) uses this component, so they cannot drift apart. The
 * Dashboard Figma frame draws it dark; the owner approved green for consistency.
 */
const SELECTOR_COLOR = colors.text.brand;

/**
 * Compact language control (Figma Login top right): a globe icon, the selected
 * language's short label (EN, සිං or தமிழ்) and a dropdown arrow. It opens the language sheet
 * when pressed, holds no state and does not call `setLanguage`. The label is
 * drawn in its own script font whatever the UI language is, and the spoken
 * value is the full native name.
 */
export function LanguageSelector({
  value,
  onPress,
  accessibilityLabel,
  tone = 'default',
  testID,
}: LanguageSelectorProps) {
  const option = LANGUAGE_OPTIONS.find(o => o.value === value) ?? LANGUAGE_OPTIONS[1];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: option.nativeName }}
      onPress={onPress}
      style={styles.target}
    >
      <View style={[styles.pill, tone === 'onDark' ? styles.pillOnDark : null]}>
        <Icon name="globe" size="md" color={SELECTOR_COLOR} />
        <View style={styles.labelRow}>
          <AppText
            testID={`${testID ?? 'language-selector'}-label`}
            lang={option.value}
            variant="labelField"
            color="brand"
          >
            {option.shortLabel}
          </AppText>
          <Icon name="chevron-down" size="sm" color={SELECTOR_COLOR} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Figma's control sits in a 48 dp high touch target around the 38 dp pill.
  target: {
    minHeight: controlHeight.default,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[4] },
  pillOnDark: { backgroundColor: colors.background.surfaceRaised, borderColor: colors.background.surfaceRaised },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[8],
    height: PILL_HEIGHT,
    paddingHorizontal: spacing[12],
    borderRadius: radius.full,
    borderWidth: borderWidth.default,
    borderColor: colors.border.strong,
    backgroundColor: colors.background.surfaceRaised,
  },
});
