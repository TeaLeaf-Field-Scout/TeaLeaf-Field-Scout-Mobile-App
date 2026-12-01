import React from 'react';
import { StyleSheet, View } from 'react-native';
import { focusRing, focusRingRadius } from '../../theme';

export interface FocusRingProps {
  /** Corner radius of the control the ring surrounds (not of the ring). */
  controlRadius: number;
  /**
   * Width of the border of the control the ring is drawn inside. React Native
   * positions an absolute child from the INSIDE of the border, so without this
   * the ring would sit closer to the control the thicker its border is (a
   * chip's ring would shrink by 2 dp when the chip becomes selected). With it,
   * the ring is always `focusRing.offset` clear of the control's outer edge.
   * Default 0 (a control without a border).
   */
  borderWidth?: number;
  testID?: string;
}

/**
 * The Figma focus ring (2 dp ring, 2 dp offset, Forest 900) drawn around the
 * whole interactive row of a selection control. It is an overlay that ignores
 * touches, positioned outside the row, so showing it never moves the layout.
 *
 * The row must not clip its children for the ring to be visible.
 */
export function FocusRing({ controlRadius, borderWidth = 0, testID }: FocusRingProps) {
  const outset = -(OUTSET + borderWidth);
  return (
    <View
      pointerEvents="none"
      testID={testID}
      style={[
        styles.ring,
        {
          top: outset,
          left: outset,
          right: outset,
          bottom: outset,
          borderRadius: focusRingRadius(controlRadius),
        },
      ]}
    />
  );
}

/** Distance from the control's outer edge to the outer edge of the ring: 2 dp offset + 2 dp ring. */
const OUTSET = focusRing.width + focusRing.offset;

const styles = StyleSheet.create({
  ring: {
    position: 'absolute',
    borderWidth: focusRing.width,
    borderColor: focusRing.color,
  },
});
