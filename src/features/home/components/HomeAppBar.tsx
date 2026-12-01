import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import type { IconName } from '../../../components/common/Icon';
import { LanguageSelector } from '../../../components/common/LanguageSelector';
import { APP_BAR_ACTION_SIZE, APP_BAR_HEIGHT } from '../../../components/navigation/AppBar';
import { FocusRing } from '../../../components/selection/FocusRing';
import { borderWidth, colors, radius, spacing } from '../../../theme';
import type { AppLanguage } from '../../../types';

/**
 * The approved green TeaLeaf Field Scout logo (see `assets/images/ASSETS.md`).
 * Referenced here directly, not through the authentication components.
 */
const LOGO = require('../../../../assets/images/brand/tealeaf-field-scout-logo-green.png');

/** Figma `App Bar / Home / v1.3` (node 353:12500): the logo is 32 x 32 dp. */
export const HOME_APP_BAR_LOGO_SIZE = 32;

export interface HomeAppBarProps {
  /** The bar title, already translated by the caller (Figma: "Field Scout"). */
  title: string;
  /** The current app language, shown by the language selector. */
  language: AppLanguage;
  /** Called when the language selector is pressed. This component opens nothing. */
  onLanguagePress: () => void;
  /** Spoken name of the language selector, already translated. */
  languageLabel: string;
  /** Called when the Profile action is pressed. This component navigates nowhere. */
  onProfilePress: () => void;
  /** Spoken name of the Profile action, already translated. */
  profileLabel: string;
  /** Called when the Logout action is pressed. This component signs nobody out. */
  onLogoutPress: () => void;
  /** Spoken name of the Logout action, already translated. */
  logoutLabel: string;
  testID?: string;
}

interface BarActionProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  testID: string;
}

/** A 48 x 48 dp icon action (Figma `Profile action` and `Logout action`). */
function BarAction({ icon, label, onPress, testID }: BarActionProps) {
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={styles.action}
    >
      <Icon name={icon} size="lg" color={colors.text.primary} />
      {focused ? (
        <FocusRing
          testID={`${testID}-focus-ring`}
          controlRadius={radius.full}
          borderWidth={0}
        />
      ) : null}
    </Pressable>
  );
}

/**
 * Home App Bar (Figma `App Bar / Home / v1.3`, 393 x 56 dp below the status-bar
 * safe area): the logo, the title, the language selector, and the Profile and
 * Logout actions.
 *
 * It is presentational only. The language selector is the existing
 * `LanguageSelector`; every action is a callback. It opens no sheet, navigates
 * nowhere and signs nobody out.
 *
 * Narrow screens: the logo, the language selector and the two 48 dp actions keep
 * their size, so every target stays 48 dp. The title takes the remaining width
 * and truncates to one line with an ellipsis, so it can never overlap them. Its
 * full text is always the accessibility label.
 */
export function HomeAppBar({
  title,
  language,
  onLanguagePress,
  languageLabel,
  onProfilePress,
  profileLabel,
  onLogoutPress,
  logoutLabel,
  testID = 'home-app-bar',
}: HomeAppBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View testID={testID} style={[styles.bar, { paddingTop: insets.top }]}>
      <View style={styles.row}>
        <Image
          testID={`${testID}-logo`}
          source={LOGO}
          accessible={false}
          importantForAccessibility="no"
          style={styles.logo}
          resizeMode="contain"
          // The file is large; let Android decode it at the displayed size.
          resizeMethod="resize"
        />
        <AppText
          variant="headingSection"
          color="primary"
          numberOfLines={1}
          ellipsizeMode="tail"
          accessibilityRole="header"
          accessibilityLabel={title}
          testID={`${testID}-title`}
          style={styles.title}
        >
          {title}
        </AppText>
        <View style={styles.language}>
          <LanguageSelector
            testID={`${testID}-language`}
            value={language}
            onPress={onLanguagePress}
            accessibilityLabel={languageLabel}
          />
        </View>
        <BarAction
          testID={`${testID}-profile`}
          icon="user"
          label={profileLabel}
          onPress={onProfilePress}
        />
        <BarAction
          testID={`${testID}-logout`}
          icon="log-out"
          label={logoutLabel}
          onPress={onLogoutPress}
        />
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
  // Figma: `pl-16 pr-4`, 8 dp between the items, vertically centred.
  row: {
    minHeight: APP_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[8],
    paddingLeft: spacing[16],
    paddingRight: spacing[4],
  },
  logo: {
    width: HOME_APP_BAR_LOGO_SIZE,
    height: HOME_APP_BAR_LOGO_SIZE,
    flexShrink: 0,
  },
  // The title gives way first; the controls never shrink.
  title: { flex: 1, minWidth: 0 },
  language: { flexShrink: 0 },
  action: {
    width: APP_BAR_ACTION_SIZE,
    height: APP_BAR_ACTION_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
