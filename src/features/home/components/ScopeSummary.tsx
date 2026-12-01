import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { borderWidth, colors, radius, spacing } from '../../../theme';

/** Figma Scope Summary: the two text lines are 2 dp apart (not a spacing-scale step). */
const TEXT_GAP = 2;

export interface ScopeSummaryProps {
  /**
   * The assigned scope line, already formatted and translated by the caller
   * (Figma: "Estate EST-001 · Division DIV-001"). Shown exactly as supplied:
   * this component never builds, validates or invents Division values.
   */
  summary: string;
  /**
   * An optional secondary line, already translated (Figma: "Scope last verified
   * 08:12"). Omitted when not supplied.
   */
  meta?: string;
  /**
   * Spoken text of the whole summary. Defaults to the summary line followed by
   * the secondary line.
   */
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * Scope Summary, Figma state "Current" (node 353:12486, about 361 x 72 dp): the
 * worker's assigned Division, shown READ-ONLY.
 *
 * There is deliberately no control here: nothing to select, edit or switch, and
 * no press callback. A Division is assigned by an authorised Supervisor or
 * Administrator, so this only displays what it is given. (Figma's "Changed"
 * state is an isolated reference with unapproved wording and is not built.)
 */
export function ScopeSummary({ summary, meta, accessibilityLabel, testID = 'scope-summary' }: ScopeSummaryProps) {
  const spoken = accessibilityLabel ?? [summary, meta].filter(Boolean).join('. ');

  return (
    <View testID={testID} accessible accessibilityLabel={spoken} style={styles.root}>
      <Icon name="map" size="lg" color={colors.text.brand} />
      <View style={styles.text}>
        <AppText variant="headingCard" color="primary" testID={`${testID}-summary`}>
          {summary}
        </AppText>
        {meta ? (
          <AppText variant="bodySmall" color="secondary" testID={`${testID}-meta`}>
            {meta}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Figma: horizontal, 12 dp gap, 12 / 16 padding, radius 12, `surface` fill, 1 dp `border.default`.
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[12],
    paddingVertical: spacing[12],
    paddingHorizontal: spacing[16],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surface,
  },
  // The text may wrap (Sinhala and Tamil are longer), so the row grows.
  text: { flex: 1, minWidth: 0, gap: TEXT_GAP },
});
