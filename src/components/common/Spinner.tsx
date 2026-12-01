import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import { colors } from '../../theme';
import type { IconSizeToken } from '../../theme';
import { useReducedMotion } from '../../utils/useReducedMotion';
import { Icon } from './Icon';

export interface SpinnerProps {
  /** Icon size token or exact dp. Default: `md` (20). */
  size?: IconSizeToken | number;
  /** Stroke colour; pass a semantic colour token value. */
  color?: string;
  /**
   * Spoken label. A spinner is decorative by default (the control that owns
   * it announces the busy state); set this only for a standalone spinner.
   */
  accessibilityLabel?: string;
  testID?: string;
}

/** Full turn duration. */
const SPIN_DURATION_MS = 900;

/**
 * Loading indicator: the Lucide `loader` (open arc) icon, rotating forever.
 *
 * Figma draws a static icon and only says "spinner", so the rotation is an
 * implementation choice. When the system asks to reduce motion, or the
 * setting is not known yet, the icon stays still and no animation is started.
 */
export function Spinner({
  size = 'md',
  color = colors.text.primary,
  accessibilityLabel,
  testID,
}: SpinnerProps) {
  const reduceMotion = useReducedMotion();
  const turn = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Animate only once reduce-motion is known to be off (`false`); stay still
    // while it is unknown (`null`) or on (`true`).
    if (reduceMotion !== false) {
      turn.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: SPIN_DURATION_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, turn]);

  const rotate = turn.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const accessibility = accessibilityLabel
    ? {
        accessible: true,
        accessibilityRole: 'progressbar' as const,
        accessibilityLabel,
      }
    : {
        accessible: false,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants' as const,
      };

  return (
    <Animated.View
      testID={testID}
      style={{ transform: [{ rotate }] }}
      {...accessibility}
    >
      <Icon name="loader" size={size} color={color} />
    </Animated.View>
  );
}
