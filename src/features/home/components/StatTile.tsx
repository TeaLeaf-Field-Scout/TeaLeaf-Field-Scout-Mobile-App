import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import type { IconName } from '../../../components/common/Icon';
import { borderWidth, colors, radius, spacing, touchTargetMin } from '../../../theme';

/** Figma Stat Tile (node 353:12489) is 115 x 106 dp. Its height is the constant here; its width comes from the row. */
export const STAT_TILE_MIN_HEIGHT = 106;

export interface StatTileProps {
  /** Any icon from the registry (Figma: `file-text`, `clock`, `alert-circle`). */
  icon: IconName;
  /**
   * The number to show, supplied by the caller. Zero is a normal value and is
   * shown as "0". It is displayed as given: no rounding, abbreviation or
   * formatting is applied.
   */
  value: number;
  /** The name of the count, already translated (for example "Drafts"). */
  label: string;
  /**
   * Spoken text. Defaults to "<label>: <value>", so a screen reader announces
   * the name and the number together.
   */
  accessibilityLabel?: string;
  /** Row layout from the parent. The tile grows to fill its share of a row. */
  style?: StyleProp<ViewStyle>;
  /** The short form of the Home counters strip: the number and the name on one wrapping line, no icon. */
  compact?: boolean;
  /** Draw the number in the error colour (a count that needs attention). Never the only signal: the name says what it is. */
  alert?: boolean;
  testID?: string;
}

/**
 * A statistics tile (Figma "Stat Tile"): an icon, a large number and a label.
 * It is generic: it does not know "Drafts", "Pending sync" or "Failed", holds no
 * data and invents no sync or failure behaviour. The caller supplies the icon,
 * the number and the words.
 *
 * Three of them sit in a row with 8 dp between (Figma `Local counters`). Each
 * has `flex: 1`, so on any screen width the row stays equal thirds, and a label
 * that wraps (Sinhala and Tamil are longer) makes the tile taller instead of
 * clipping.
 */
export function StatTile({ icon, value, label, accessibilityLabel, style, compact = false, alert = false, testID = 'stat-tile' }: StatTileProps) {
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={accessibilityLabel ?? `${label}: ${value}`}
      style={[styles.root, compact && styles.compact, style]}
    >
      {compact ? null : <Icon name={icon} size="md" color={colors.text.secondary} />}
      <AppText
        variant={compact ? 'headingCard' : 'headingPage'}
        color="primary"
        style={alert ? styles.alert : undefined}
        testID={`${testID}-value`}
      >
        {String(value)}
      </AppText>
      <AppText variant="bodySmall" color="secondary" testID={`${testID}-label`}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  // Figma: vertical, 4 dp gap, 12 dp padding, radius 12, `surface-raised` fill, 1 dp `border.default`.
  root: {
    flex: 1,
    minWidth: 0,
    minHeight: STAT_TILE_MIN_HEIGHT,
    gap: spacing[4],
    padding: spacing[12],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
  alert: { color: colors.status.error },
  compact: { flex: 0, minHeight: touchTargetMin, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center' },
});
