import React, { useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import {
  borderWidth,
  colors,
  controlHeight,
  focusRing,
  focusRingRadius,
  radius,
  semanticSpacing,
  spacing,
} from '../../theme';
import type { TextColorToken } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import { Spinner } from '../common/Spinner';

/**
 * Figma Button (Screen Kit, node 23:271).
 *
 * 48 dp high, hugs its label, 12 dp radius. Variants: Primary (one per
 * screen), Secondary, Tertiary (text), Destructive (genuine data loss only).
 * States: Default, Pressed, Disabled, Loading.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'destructive';
export type ButtonVisualState = 'default' | 'pressed' | 'disabled' | 'loading';

/** Figma `min-w-[88px]`. A documented component constant, not a theme token. */
export const BUTTON_MIN_WIDTH = 88;

interface Visual {
  background: string;
  border?: string;
  text: TextColorToken;
}

/** Colours per variant and state, copied from the Figma component set. */
const visuals: Record<ButtonVariant, Record<ButtonVisualState, Visual>> = {
  primary: {
    default: { background: colors.action.primary, text: 'inverse' },
    pressed: { background: colors.action.primaryPressed, text: 'inverse' },
    disabled: { background: colors.action.disabled, text: 'disabled' },
    loading: { background: colors.action.primary, text: 'inverse' },
  },
  destructive: {
    default: { background: colors.action.destructive, text: 'inverse' },
    pressed: { background: colors.action.destructivePressed, text: 'inverse' },
    disabled: { background: colors.action.disabled, text: 'disabled' },
    loading: { background: colors.action.destructive, text: 'inverse' },
  },
  secondary: {
    default: {
      background: colors.action.secondary,
      border: colors.border.strong,
      text: 'brand',
    },
    pressed: {
      background: colors.background.surface,
      border: colors.border.strong,
      text: 'brand',
    },
    disabled: {
      background: colors.action.disabled,
      border: colors.border.default,
      text: 'disabled',
    },
    loading: {
      background: colors.action.secondary,
      border: colors.border.strong,
      text: 'brand',
    },
  },
  tertiary: {
    default: { background: 'transparent', text: 'brand' },
    pressed: { background: colors.background.surface, text: 'brand' },
    disabled: { background: 'transparent', text: 'disabled' },
    loading: { background: 'transparent', text: 'brand' },
  },
};

/** Colours and text token for a variant and state (exported for tests). */
export function buttonVisual(
  variant: ButtonVariant,
  state: ButtonVisualState,
): Visual {
  return visuals[variant][state];
}

interface ContentProps {
  label: string;
  loadingLabel?: string;
  icon?: IconName;
  /** Icon after the label (Login: the arrow). Shown when not loading. */
  trailingIcon?: IconName;
  loading: boolean;
  textColor: TextColorToken;
  /** False for the invisible measuring copies, which must not animate. */
  animated?: boolean;
}

function Content({
  label,
  loadingLabel,
  icon,
  trailingIcon,
  loading,
  textColor,
  animated = true,
}: ContentProps) {
  const color = colors.text[textColor];
  return (
    <View style={styles.content}>
      {loading ? (
        animated ? (
          <Spinner size="md" color={color} />
        ) : (
          <Icon name="loader" size="md" color={color} />
        )
      ) : icon ? (
        <Icon name={icon} size="md" color={color} />
      ) : null}
      <AppText variant="labelButton" color={textColor} style={styles.label}>
        {loading ? loadingLabel : label}
      </AppText>
      {!loading && trailingIcon ? <Icon name={trailingIcon} size="md" color={color} /> : null}
    </View>
  );
}

export interface ButtonViewProps {
  label: string;
  variant: ButtonVariant;
  state: ButtonVisualState;
  icon?: IconName;
  /** Icon after the label (Login: the arrow). */
  trailingIcon?: IconName;
  /** Text shown (with a spinner) in the Loading state. */
  loadingLabel?: string;
  /** Show the keyboard / switch-access focus ring. */
  focused?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Presentational button for one variant and state. `Button` wraps it with
 * press handling; the Design Kit also renders it directly to show every state,
 * including Pressed, without a debug prop on the real component.
 *
 * Width stays the same between Default and Loading: invisible copies of both
 * contents are measured, and the visible content never gets narrower than the
 * wider of the two.
 */
export function ButtonView({
  label,
  variant,
  state,
  icon,
  trailingIcon,
  loadingLabel,
  focused = false,
  style,
  testID,
}: ButtonViewProps) {
  const visual = visuals[variant][state];
  const [idleWidth, setIdleWidth] = useState(0);
  const [loadingWidth, setLoadingWidth] = useState(0);
  const contentMinWidth = Math.max(idleWidth, loadingWidth);
  const loading = state === 'loading';

  const onIdleLayout = (e: LayoutChangeEvent) =>
    setIdleWidth(e.nativeEvent.layout.width);
  const onLoadingLayout = (e: LayoutChangeEvent) =>
    setLoadingWidth(e.nativeEvent.layout.width);

  return (
    <View
      testID={testID}
      style={[
        styles.base,
        { backgroundColor: visual.background },
        visual.border
          ? { borderColor: visual.border, borderWidth: borderWidth.default }
          : null,
        style,
      ]}
    >
      {focused ? <View pointerEvents="none" style={styles.focusRing} /> : null}
      {loadingLabel ? (
        <>
          <View
            testID="button-measure-idle"
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.measure}
            onLayout={onIdleLayout}
          >
            <Content
              label={label}
              icon={icon}
              trailingIcon={trailingIcon}
              loading={false}
              textColor={visual.text}
              animated={false}
            />
          </View>
          <View
            testID="button-measure-loading"
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.measure}
            onLayout={onLoadingLayout}
          >
            <Content
              label={label}
              loadingLabel={loadingLabel}
              loading
              textColor={visual.text}
              animated={false}
            />
          </View>
        </>
      ) : null}
      <View style={contentMinWidth ? { minWidth: contentMinWidth } : null}>
        <Content
          label={label}
          loadingLabel={loadingLabel}
          icon={icon}
          trailingIcon={trailingIcon}
          loading={loading}
          textColor={visual.text}
        />
      </View>
    </View>
  );
}

interface ButtonBaseProps {
  label: string;
  /** Default: `primary`. Use one Primary per screen. */
  variant?: ButtonVariant;
  onPress?: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  /** Leading icon (20 dp), shown when not loading. */
  icon?: IconName;
  /** Icon (20 dp) after the label, shown when not loading (Login: the arrow). */
  trailingIcon?: IconName;
  /** Stretch to the full width of the parent instead of hugging the label. */
  fullWidth?: boolean;
  /** Overrides the spoken label (default: the label, or the loading label). */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  /** Layout style for the outer pressable (margins, flex). */
  style?: StyleProp<ViewStyle>;
}

export type ButtonProps = ButtonBaseProps &
  (
    | { loading?: false; loadingLabel?: string }
    | {
        loading: true;
        /** Progress text, e.g. "Saving…". Required while loading; set per use. */
        loadingLabel: string;
      }
  );

/**
 * Pressable Figma button. Accessibility follows Figma's note:
 * `accessibilityRole="button"` with `accessibilityState {disabled, busy}`.
 * While loading, presses are ignored (the button is busy, not disabled).
 *
 * Pressed visuals come from Figma. Keyboard / switch-access focus draws the
 * Figma focus ring (2 dp Forest 900, 2 dp offset).
 */
export function Button({
  label,
  variant = 'primary',
  onPress,
  disabled = false,
  icon,
  trailingIcon,
  fullWidth = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
  loading = false,
  loadingLabel,
}: ButtonProps) {
  const [focused, setFocused] = useState(false);

  const handlePress = (event: GestureResponderEvent) => {
    if (disabled || loading) {
      return;
    }
    onPress?.(event);
  };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (loading ? loadingLabel : label)}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled}
      onPress={handlePress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[fullWidth ? styles.fullWidth : styles.hug, style]}
    >
      {({ pressed }) => (
        <ButtonView
          label={label}
          variant={variant}
          icon={icon}
          trailingIcon={trailingIcon}
          loadingLabel={loadingLabel}
          focused={focused}
          state={
            disabled ? 'disabled' : loading ? 'loading' : pressed ? 'pressed' : 'default'
          }
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: controlHeight.default,
    minWidth: BUTTON_MIN_WIDTH,
    paddingHorizontal: spacing[20],
    // Not in Figma (fixed 48 dp height). 12 + 24 (line) + 12 = 48, so a
    // single line is unchanged, and a wrapped label keeps breathing room.
    paddingVertical: spacing[12],
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: semanticSpacing.inlineGap,
  },
  // Long or Sinhala/Tamil labels wrap instead of truncating.
  label: { flexShrink: 1, textAlign: 'center' },
  // Invisible copy used only to measure a content width.
  measure: {
    position: 'absolute',
    top: 0,
    left: 0,
    opacity: 0,
  },
  // Figma focus ring: 2 dp ring, 2 dp offset, around the control.
  focusRing: {
    position: 'absolute',
    top: -(focusRing.width + focusRing.offset),
    left: -(focusRing.width + focusRing.offset),
    right: -(focusRing.width + focusRing.offset),
    bottom: -(focusRing.width + focusRing.offset),
    borderWidth: focusRing.width,
    borderColor: focusRing.color,
    borderRadius: focusRingRadius(radius.control),
  },
  hug: { alignSelf: 'flex-start' },
  fullWidth: { alignSelf: 'stretch' },
});
