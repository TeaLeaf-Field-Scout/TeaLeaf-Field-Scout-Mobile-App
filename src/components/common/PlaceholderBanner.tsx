import React from 'react';
import { StyleSheet, View } from 'react-native';
import { borderWidth, colors, radius, semanticSpacing } from '../../theme';
import { AppText } from './AppText';

export interface PlaceholderBannerProps {
  message: string;
}

/** Visible notice that a screen is a Phase 1 placeholder. */
export function PlaceholderBanner({ message }: PlaceholderBannerProps) {
  return (
    <View style={styles.container} accessibilityRole="alert">
      <AppText variant="label" style={{ color: colors.status.warning }}>
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.status.warningSurface,
    borderColor: colors.status.warningGraphic,
    borderWidth: borderWidth.default,
    borderRadius: radius.card,
    padding: semanticSpacing.cardPadding,
  },
});
