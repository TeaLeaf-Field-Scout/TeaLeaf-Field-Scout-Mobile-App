import React, { useEffect } from 'react';
import { ScrollView, StyleSheet, View, ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, semanticSpacing } from '../../theme';
import { useKeyboardOverlap } from './useKeyboardOverlap';

export interface ScreenProps extends ViewProps {
  /** Wrap content in a ScrollView. Defaults to true. */
  scroll?: boolean;
  /**
   * Add the top safe-area inset (and the top margin). Defaults to true. A screen
   * that renders an App Bar passes false: the App Bar owns the inset.
   */
  withTopInset?: boolean;
  /** Scrolls to the end each time this number goes up: for a message that new content above would push off screen. */
  revealEnd?: number;
}

/**
 * Standard screen container. App uses edge-to-edge rendering on Android, so
 * the top inset is applied here; the bottom inset is handled by the tab bar.
 */
export function Screen({
  scroll = true,
  withTopInset = true,
  revealEnd = 0,
  style,
  children,
  ...rest
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const { ref, overlap, scrollRef, scrollProps } = useKeyboardOverlap();
  useEffect(() => {
    if (revealEnd > 0) {
      scrollRef.current?.scrollToEnd({ animated: true });
    }
  }, [revealEnd, scrollRef]);
  const padding = {
    paddingTop: withTopInset ? insets.top + semanticSpacing.screenMargin : semanticSpacing.screenMargin,
  };

  if (scroll) {
    return (
      <View ref={ref} style={styles.root}>
        <ScrollView
          {...scrollProps}
          style={[styles.scroll, { marginBottom: overlap }]}
          contentContainerStyle={[styles.content, padding, style]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </View>
    );
  }
  return (
    <View {...rest} style={[styles.root, styles.content, padding, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background.canvas },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: semanticSpacing.screenMargin,
    paddingBottom: semanticSpacing.screenMargin,
    gap: semanticSpacing.screenMargin,
  },
});
