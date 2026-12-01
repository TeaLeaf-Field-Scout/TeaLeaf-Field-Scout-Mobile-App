// DEBUG ONLY (part of the Design Kit; see DesignKitScreen).
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../components/common/AppText';
import { colors, semanticSpacing } from '../../theme';

/** A titled Design Kit section with its Figma reference. */
export function Section({
  title,
  figma,
  children,
}: {
  title: string;
  figma: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <AppText variant="headingSection">{title}</AppText>
      <AppText variant="caption" color="muted">
        Figma: {figma}
      </AppText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: semanticSpacing.listItemGap,
    paddingTop: semanticSpacing.sectionGap,
    borderTopWidth: 1,
    borderTopColor: colors.border.divider,
  },
});
