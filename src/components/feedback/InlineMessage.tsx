import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { borderWidth, colors, radius, spacing } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import { feedbackTones } from './feedbackTones';
import type { FeedbackTone, ToneColors } from './feedbackTones';

export type InlineMessageTone = Exclude<FeedbackTone, 'neutral'> | 'offline';

export interface InlineMessageProps {
  tone: InlineMessageTone;
  /** Always shown (Figma: "Always icon + title + text"). Already translated. */
  title: string;
  /** Supporting text. Optional (Figma `showBody`). Already translated. */
  body?: string;
  testID?: string;
}

/** Icon per tone, from the Figma Banner variants (node 24:530). */
export const INLINE_MESSAGE_ICON: Record<InlineMessageTone, IconName> = {
  info: 'info',
  warning: 'alert-triangle',
  error: 'alert-circle',
  success: 'check-circle',
  offline: 'wifi-off',
};

/**
 * Offline is a dark Forest panel with inverse text and icon (Figma). It means
 * the device has no connection or the service is unreachable, and never that
 * records were or were not accepted by the server.
 */
const OFFLINE: ToneColors = {
  surface: colors.background.inverse,
  border: colors.background.inverse,
  foreground: colors.text.inverse,
};

/** Figma: Error and Warning are announced as alerts. */
const ALERT_TONES: readonly InlineMessageTone[] = ['error', 'warning'];

/** Title and body as one spoken sentence, without doubling the punctuation. */
export function spokenMessage(title: string, body?: string): string {
  if (!body) {
    return title;
  }
  return /[.!?…]$/.test(title.trim()) ? `${title} ${body}` : `${title}. ${body}`;
}

/**
 * Figma Banner (Screen Kit node 24:530), named InlineMessage here: an inline
 * feedback panel with a 24 dp icon, a title and optional supporting text.
 *
 * It only presents what it is given. It has no action, dismiss, timer or
 * queue: Figma puts any action in a separate Button beside it. It never
 * decides when a message appears.
 *
 * The text wraps and the panel grows vertically (Sinhala and Tamil are
 * longer). One title and one body line measure 68 dp: 12 + 20 + 2 + 20 + 12
 * plus the 1 dp border, which Figma and React Native both draw outside the
 * padding.
 */
export function InlineMessage({ tone, title, body, testID }: InlineMessageProps) {
  const palette = tone === 'offline' ? OFFLINE : feedbackTones[tone];
  const panel: ViewStyle = {
    backgroundColor: palette.surface,
    borderColor: palette.border,
  };
  const isAlert = ALERT_TONES.includes(tone);

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole={isAlert ? 'alert' : 'text'}
      accessibilityLabel={spokenMessage(title, body)}
      style={[styles.panel, panel]}
    >
      <Icon name={INLINE_MESSAGE_ICON[tone]} size="lg" color={palette.foreground} />
      <View style={styles.text}>
        <AppText variant="labelField" style={{ color: palette.foreground }}>
          {title}
        </AppText>
        {body ? (
          <AppText
            variant="bodySmall"
            color={tone === 'offline' ? 'inverse' : 'primary'}
          >
            {body}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    alignSelf: 'stretch',
    gap: spacing[12],
    paddingHorizontal: spacing[16],
    paddingVertical: spacing[12],
    borderWidth: borderWidth.default,
    borderRadius: radius.control,
  },
  // Figma: 2 dp between the title and the body (off the spacing scale).
  text: { flex: 1, gap: 2 },
});
