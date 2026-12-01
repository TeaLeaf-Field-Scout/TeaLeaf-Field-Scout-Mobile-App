import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, spacing, touchTargetMin } from '../../theme';
import { AppText } from './AppText';

/**
 * The app's one slide switch. Every on/off setting uses it, so they all look and behave the same.
 *
 * - A visible TRACK in both states: OFF is the neutral control border colour (`border.strong`, documented as at least 3:1 against the
 *   white card) with the thumb at the start; ON is the green action colour with the thumb slid to the other end. The thumb is white in
 *   both states and is therefore visible against either track.
 * - A small STATE WORD ("On" / "Off", already translated by the caller) beside the track, so the state is never shown by colour or
 *   position alone.
 * - The touch target is at least 48 dp high and wide (`touchTargetMin`); the track itself is smaller and sits inside it.
 * - Accessibility: role "switch" with `checked` state (the screen reader announces it and its change), a spoken name and an optional hint.
 * - No animation: the thumb jumps, so reduced-motion settings need no special case.
 *
 * It is controlled: it shows `value` and reports a request through `onValueChange`; it keeps no state of its own. Generic: no feature code.
 */

export const SWITCH_TRACK_WIDTH = 52;
export const SWITCH_TRACK_HEIGHT = 32;
export const SWITCH_THUMB_SIZE = 24;
const THUMB_INSET = (SWITCH_TRACK_HEIGHT - SWITCH_THUMB_SIZE) / 2;

/** The track colours, exported so a test can check their contrast against the card. */
export const SWITCH_TRACK_OFF_COLOR = colors.border.strong;
export const SWITCH_TRACK_ON_COLOR = colors.action.primary;
export const SWITCH_THUMB_COLOR = colors.background.surfaceRaised;

export interface SwitchProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  /** The spoken name of the switch. Already translated. */
  accessibilityLabel: string;
  accessibilityHint?: string;
  /** The word shown while the switch is on (for example "On"). Already translated. */
  onText: string;
  /** The word shown while the switch is off (for example "Off"). Already translated. */
  offText: string;
  disabled?: boolean;
  testID?: string;
}

export function Switch({ value, onValueChange, accessibilityLabel, accessibilityHint, onText, offText, disabled = false, testID }: SwitchProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={[styles.target, disabled ? styles.disabled : null]}
    >
      <AppText testID={testID ? `${testID}-state` : undefined} variant="labelField" style={styles.word}>
        {value ? onText : offText}
      </AppText>
      <View
        testID={testID ? `${testID}-track` : undefined}
        style={[styles.track, { backgroundColor: value ? SWITCH_TRACK_ON_COLOR : SWITCH_TRACK_OFF_COLOR }]}
      >
        <View
          testID={testID ? `${testID}-thumb` : undefined}
          style={[styles.thumb, value ? styles.thumbOn : styles.thumbOff]}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The 48 dp target: the word and the track sit in it, aligned to the end of the row.
  target: {
    minWidth: touchTargetMin,
    minHeight: touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: spacing[8],
  },
  disabled: { opacity: 0.5 },
  word: { flexShrink: 1 },
  track: { width: SWITCH_TRACK_WIDTH, height: SWITCH_TRACK_HEIGHT, borderRadius: radius.full, justifyContent: 'center' },
  thumb: {
    position: 'absolute',
    width: SWITCH_THUMB_SIZE,
    height: SWITCH_THUMB_SIZE,
    borderRadius: radius.full,
    backgroundColor: SWITCH_THUMB_COLOR,
  },
  thumbOff: { left: THUMB_INSET },
  thumbOn: { left: SWITCH_TRACK_WIDTH - SWITCH_THUMB_SIZE - THUMB_INSET },
});
