import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { borderWidth, radius, spacing } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import { feedbackTones } from './feedbackTones';
import type { FeedbackTone } from './feedbackTones';

export interface StatusBadgeProps {
  /** Visible text. Already translated by the caller. */
  label: string;
  /** Any icon from the registry. */
  icon: IconName;
  tone: FeedbackTone;
  /**
   * The full sentence a screen reader speaks. Required on purpose: the badge
   * is short, and what it names (a sync, review or task state) must be said
   * out loud. The caller translates it.
   */
  accessibilityLabel: string;
  testID?: string;
}

/**
 * Figma status badge (Screen Kit Status/* families, node 24:401 and siblings).
 *
 * A pill with a 16 dp icon and a Label/Status text. It is a presentational
 * primitive with NO vocabulary: it does not know any upload, review, task,
 * quarantine or correction value, and it never chooses its own tone. Mapping a
 * state to a label, icon, tone and spoken sentence belongs to the module that
 * owns that state.
 *
 * Figma sets the label to no-wrap and a 30 dp height. Here the label wraps and
 * the badge grows vertically, because status text is never truncated and
 * Sinhala and Tamil labels are longer. A one-line label measures 30 dp. Figma
 * has no wrapped state, so how a wrapped badge looks is not specified there.
 *
 * PROVISIONAL RESPONSIVE ADAPTATION, not an approved Figma change. Figma specifies radius 999 on a one-line, no-wrap badge and has no wrapped state. 16 dp (radius.card) renders the identical pill on one line; the design owner should confirm the wrapped appearance.
 *
 * Figma draws the 1 dp border outside the padding (4 dp + 20 dp line + 4 dp +
 * 2 x 1 dp = 30 dp), the same as React Native, so no padding compensation.
 */
export function StatusBadge({
  label,
  icon,
  tone,
  accessibilityLabel,
  testID,
}: StatusBadgeProps) {
  const colors = feedbackTones[tone];
  const pill: ViewStyle = {
    backgroundColor: colors.surface,
    borderColor: colors.border,
  };

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      style={[styles.pill, pill]}
    >
      <View style={styles.icon}>
        <Icon name={icon} size="sm" color={colors.foreground} />
      </View>
      <AppText
        variant="labelStatus"
        style={[styles.label, { color: colors.foreground }]}
      >
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    // The icon stays on the first line when the label wraps; on one line it is
    // centred, because the 2 dp offset below centres 16 dp on a 20 dp line.
    alignItems: 'flex-start',
    // Hug the content, like Figma. The row still shrinks to the parent's width.
    alignSelf: 'flex-start',
    // Figma: 6 dp between icon and label (off the spacing scale, as in FieldMessage).
    gap: 6,
    paddingLeft: spacing[8],
    paddingRight: spacing[12],
    paddingVertical: spacing[4],
    borderWidth: borderWidth.default,
    // PROVISIONAL RESPONSIVE ADAPTATION (see the note on StatusBadge above).
    // React Native clamps a radius to half the height, so 16 dp draws the same
    // pill on one line (15 dp). A radius of 999 on a wrapped badge would curve
    // across the top-left corner and cut into the icon, so wrapped badges keep
    // rounded corners instead of a stadium shape.
    borderRadius: radius.card,
  },
  icon: { marginTop: 2 },
  // Lets a long label wrap inside the available width instead of overflowing.
  label: { flexShrink: 1 },
});
