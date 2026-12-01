import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import type { IconName } from '../../../components/common/Icon';
import { colors, radius, spacing } from '../../../theme';

/** Figma Empty State (node 353:12511): the icon circle is 64 dp and its icon 32 dp. */
export const EMPTY_STATE_CIRCLE_SIZE = 64;

export interface HomeEmptyStateProps {
  /** Already translated by the caller (Figma: "No observations yet"). */
  title: string;
  /** Already translated by the caller (Figma: "Observations are listed here."). */
  body: string;
  /** The illustration; the Home camera icon unless a screen needs its own (for example the map pin of a missing location). */
  icon?: IconName;
  testID?: string;
}

/**
 * The Home "empty" content (Figma `Empty State`, 361 x 202 dp): a camera icon in
 * a soft circle, a title and one line of text, all centred. It says there is
 * nothing to list. It holds no data and is not an error: it is only shown when
 * the source answered with a summary that has no records.
 *
 * Figma draws it directly on the screen, with no card, fill or border around it.
 */
export function HomeEmptyState({ title, body, icon = 'camera', testID = 'home-empty' }: HomeEmptyStateProps) {
  return (
    <View testID={testID} style={styles.root}>
      <View testID={`${testID}-circle`} style={styles.circle}>
        <Icon name={icon} size="xl" color={colors.text.brand} />
      </View>
      <AppText variant="headingSubsection" color="primary" style={styles.centered} testID={`${testID}-title`}>
        {title}
      </AppText>
      <AppText variant="bodyDefault" color="secondary" style={styles.centered} testID={`${testID}-body`}>
        {body}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  // Figma: vertical, centred, 12 dp gap, 32 dp above and below and 24 dp at the sides.
  root: {
    alignItems: 'center',
    gap: spacing[12],
    paddingVertical: spacing[32],
    paddingHorizontal: spacing[24],
  },
  circle: {
    width: EMPTY_STATE_CIRCLE_SIZE,
    height: EMPTY_STATE_CIRCLE_SIZE,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background.surface,
  },
  centered: { textAlign: 'center' },
});
