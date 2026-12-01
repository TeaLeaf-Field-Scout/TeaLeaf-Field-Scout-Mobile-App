import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { radius, spacing } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import { feedbackTones } from './feedbackTones';

/**
 * The three tones that are specified and approved: `success` (the green
 * surface), `warning` and `error`. Figma has no `ErrorState` or `SuccessState`;
 * this one component covers them through `tone`.
 */
export type ResultTone = 'success' | 'warning' | 'error';

export interface ResultStateProps {
  tone: ResultTone;
  /** Any icon from the registry. The glyph is the caller's choice. */
  icon: IconName;
  /** Already translated by the caller. */
  title: string;
  /** Supporting text. Optional. Already translated by the caller. */
  body?: string;
  testID?: string;
}

/** Figma component constants (not theme tokens): the icon circle and its icon. */
export const RESULT_ICON_CIRCLE = 72;
export const RESULT_ICON_SIZE = 36;

/**
 * Figma "Result" block: a 72 dp icon circle, a title and optional supporting
 * text, centred. Figma has no Screen Kit component for it. It is repeated 10
 * times on the field-worker screens (nodes such as 98:6408, 31:1942 and
 * 31:1004), always with the same geometry.
 *
 * Verified in Figma (all 10 instances): 72 dp circle, 36 dp icon, title
 * Type/Heading/Page (Poppins SemiBold 24/32) in `text.primary`, supporting
 * text Type/Body/Default (Inter 16/24) in `text.secondary`, centred, 12 dp gap,
 * 16 dp top padding. The icon is drawn in the tone's text colour on the tone's
 * surface: error `status.error` on `errorSurface`, warning `status.warning` on
 * `warningSurface`, success `status.success` on the green surface.
 *
 * NOT IMPLEMENTED, and documented rather than guessed:
 * - Session Locked (Figma 27:279) uses the green surface, but a locked session
 *   is not a success. It stays deferred until its meaning is confirmed, and it
 *   is deliberately not modelled as `success`.
 * - Two instances ("Added to the sync queue", 31:1992, and "Revision
 *   resubmitted", 35:2936) use the blue info surface. Only success, warning and
 *   error are approved, so there is no `info` tone and those two cannot be
 *   shown as designed yet.
 *
 * PROVISIONAL VISUAL DEVIATION — approved for this implementation stage only. Figma specifies a fixed 2 dp icon stroke. The shared Icon scales its 24-unit stroke, producing approximately 3 dp at 36 dp. The shared Icon component remains unchanged. Record this discrepancy for future shared icon-system review; it is not an approved change to the Figma specification.
 *
 * Presentation only: no actions (Figma puts any Button after the block), no
 * navigation, API, timer or status mapping. The caller chooses the tone, icon
 * and text. The container is a polite live region so a screen reader announces
 * a result that replaces the content, where React Native supports it (Android;
 * it is ignored on iOS).
 */
export function ResultState({ tone, icon, title, body, testID }: ResultStateProps) {
  const colors = feedbackTones[tone];
  const circle: ViewStyle = { backgroundColor: colors.surface };

  return (
    <View testID={testID} accessibilityLiveRegion="polite" style={styles.container}>
      <View style={[styles.circle, circle]}>
        <Icon name={icon} size={RESULT_ICON_SIZE} color={colors.foreground} />
      </View>
      <AppText
        variant="headingPage"
        color="primary"
        accessibilityRole="header"
        style={styles.text}
      >
        {title}
      </AppText>
      {body ? (
        <AppText variant="bodyDefault" color="secondary" style={styles.text}>
          {body}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: spacing[12],
    paddingTop: spacing[16],
  },
  circle: {
    width: RESULT_ICON_CIRCLE,
    height: RESULT_ICON_CIRCLE,
    // A radius larger than half the side is clamped, so this is a circle (36 dp).
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Fill the width like Figma (`min-w-full`), so every line is centred across it.
  text: { alignSelf: 'stretch', textAlign: 'center' },
});
