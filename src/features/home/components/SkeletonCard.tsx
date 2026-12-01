import React from 'react';
import { StyleSheet, View } from 'react-native';
import { borderWidth, colors, radius, spacing } from '../../../theme';

/** Figma "Skeleton task card" (node 353:12518): three bars, 12 dp high with a 6 dp radius. */
export const SKELETON_BAR_HEIGHT = 12;
/** The three bar widths in the Figma Loading frame (dp). */
export const SKELETON_BAR_WIDTHS = [220, 280, 96] as const;

export interface SkeletonCardProps {
  testID?: string;
}

/**
 * A loading placeholder shaped like a task card (Figma Home / Loading, about
 * 361 x 86 dp): a bordered card with three grey bars.
 *
 * Purely visual and static: no data, no timer, no animation and no loading
 * logic. It is hidden from screen readers, because the screen's own loading
 * caption announces that content is loading.
 *
 * The bars use the Figma widths but are capped at the card's inner width, so on
 * a narrow screen they shrink instead of overflowing.
 */
export function SkeletonCard({ testID = 'skeleton-card' }: SkeletonCardProps) {
  return (
    <View
      testID={testID}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={styles.card}
    >
      {SKELETON_BAR_WIDTHS.map((width, index) => (
        <View
          key={width}
          testID={`${testID}-bar-${index}`}
          style={[styles.bar, { width }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Figma: vertical, 8 dp gap, 16 dp padding, radius 12, `surface-raised` fill, 1 dp `border.default`.
  card: {
    alignSelf: 'stretch',
    gap: spacing[8],
    padding: spacing[16],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
  bar: {
    height: SKELETON_BAR_HEIGHT,
    maxWidth: '100%',
    // Figma: radius 6, which is half the bar height (not a step of the radius scale).
    borderRadius: SKELETON_BAR_HEIGHT / 2,
    backgroundColor: colors.background.surfaceSubtle,
  },
});
