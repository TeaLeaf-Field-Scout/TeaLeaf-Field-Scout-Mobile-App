import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../../components/common/AppText';
import { borderWidth, colors, radius, spacing } from '../../../theme';

export interface ProfileRow {
  /** Already translated by the caller. */
  label: string;
  /** Already translated by the caller. */
  value: string;
  /** True when the value is a "Not available" placeholder rather than real data. */
  unavailable?: boolean;
  testID: string;
}

export interface ProfileCardProps {
  title: string;
  rows: ProfileRow[];
  testID: string;
}

/**
 * Figma `Card / Account` and `Card / This device`: a raised card with a heading
 * and read-only Data Rows (label 14 dp secondary, value 16 dp primary, divider
 * between rows). It only displays what it is given.
 */
export function ProfileCard({ title, rows, testID }: ProfileCardProps) {
  return (
    <View testID={testID} style={styles.card}>
      <AppText variant="headingCard" accessibilityRole="header" testID={`${testID}-title`}>
        {title}
      </AppText>
      {rows.map((row, index) => (
        <View
          key={row.testID}
          testID={row.testID}
          accessible
          accessibilityLabel={`${row.label}: ${row.value}`}
          style={[styles.row, index < rows.length - 1 ? styles.divider : null]}
        >
          <AppText variant="bodySmall" color="secondary" style={styles.label} importantForAccessibility="no">
            {row.label}
          </AppText>
          <AppText
            variant="bodyDefault"
            color={row.unavailable ? 'secondary' : 'primary'}
            style={styles.value}
            testID={`${row.testID}-value`}
            importantForAccessibility="no"
          >
            {row.value}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Figma: 16 dp radius, 1 dp border, 16 dp side padding, 14 dp top and 6 dp bottom, 2 dp gap.
  card: {
    gap: 2,
    paddingTop: 14,
    paddingBottom: 6,
    paddingHorizontal: spacing[16],
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
  row: { flexDirection: 'row', gap: spacing[12], paddingVertical: 10 },
  divider: { borderBottomWidth: borderWidth.default, borderBottomColor: colors.border.divider },
  label: { width: 116 },
  value: { flex: 1, minWidth: 0 },
});
