import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { feedbackTones } from '../../../components/feedback/feedbackTones';
import { borderWidth, radius, spacing } from '../../../theme';
import type { ConnectivityState } from '../../../services/connectivity';

/** Figma "Connection Badge" (Login top row): a 38 dp pill, not the 30 dp status badge. */
export const CONNECTION_BADGE_HEIGHT = 38;

export interface ConnectionBadgeProps {
  state: ConnectivityState;
  /** Visible text for each state, already translated (Figma: "Online" / "Offline"). */
  onlineLabel: string;
  offlineLabel: string;
  /** The full sentences a screen reader speaks, already translated. */
  onlineAccessibilityLabel: string;
  offlineAccessibilityLabel: string;
  testID?: string;
}

/**
 * Online / Offline indicator for the Login screens: an icon AND a word, so the
 * state is never shown by colour alone (wifi on a green pill, wifi-off on a
 * neutral one).
 *
 * It is drawn here, with the shared tone colours, icon and text style, instead
 * of reusing `StatusBadge`: Figma's connection badge is 38 dp high where the
 * status badge is 30 dp, and the shared `StatusBadge` must not change size for
 * every other use.
 *
 * `unknown` renders NOTHING. Without real detection the app cannot say it is
 * online or offline, so it shows no badge rather than a misleading one.
 */
export function ConnectionBadge({
  state,
  onlineLabel,
  offlineLabel,
  onlineAccessibilityLabel,
  offlineAccessibilityLabel,
  testID,
}: ConnectionBadgeProps) {
  if (state === 'unknown') {
    return null;
  }
  const online = state === 'online';
  const tone = feedbackTones[online ? 'success' : 'neutral'];

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={
        online ? onlineAccessibilityLabel : offlineAccessibilityLabel
      }
      style={[
        styles.pill,
        { backgroundColor: tone.surface, borderColor: tone.border },
      ]}
    >
      <Icon
        name={online ? 'wifi' : 'wifi-off'}
        size="sm"
        color={tone.foreground}
      />
      <AppText variant="labelStatus" style={{ color: tone.foreground }}>
        {online ? onlineLabel : offlineLabel}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    // Figma: 6 dp between icon and label.
    gap: 6,
    minHeight: CONNECTION_BADGE_HEIGHT,
    // 8 dp above and below the 20 dp label plus the 1 dp border = 38 dp.
    paddingVertical: spacing[8],
    paddingLeft: spacing[8] + 2,
    paddingRight: spacing[12],
    borderWidth: borderWidth.default,
    borderRadius: radius.full,
  },
});
