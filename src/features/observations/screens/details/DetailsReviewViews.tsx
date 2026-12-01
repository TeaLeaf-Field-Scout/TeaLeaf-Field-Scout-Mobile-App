import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../../../components/buttons/Button';
import { AppText } from '../../../../components/common/AppText';
import { InlineMessage } from '../../../../components/feedback/InlineMessage';
import { borderWidth, colors, radius, spacing } from '../../../../theme';

/**
 * The read-only views of the Validation and Review steps. PRESENTATION ONLY: they show strings they are given and report one
 * press (Edit). They hold no state, check nothing and decide nothing; the screen calculates the results and chooses the words.
 */

export interface ReviewLine {
  id: string;
  text: string;
}

export interface ValidationResultViewProps {
  /** Lines for the issues that should be fixed. Empty: none were found. */
  blocking: readonly ReviewLine[];
  blockingTitle: string;
  /** Shown instead when there is nothing to fix. It must say only what was checked. */
  noneTitle: string;
  notices: readonly ReviewLine[];
  noticesTitle: string;
  editLabel: string;
  onEdit: () => void;
  /** One short line: what has not been checked. */
  notCheckedBody: string;
  testID?: string;
}

export function ValidationResultView({
  blocking,
  blockingTitle,
  noneTitle,
  notices,
  noticesTitle,
  editLabel,
  onEdit,
  notCheckedBody,
  testID = 'details-validation',
}: ValidationResultViewProps) {
  return (
    <View testID={testID} style={styles.stack}>
      {blocking.length > 0 ? (
        <InlineMessage
          testID={`${testID}-blocking`}
          tone="warning"
          title={blockingTitle}
          body={blocking.map(line => `• ${line.text}`).join('\n')}
        />
      ) : (
        <InlineMessage testID={`${testID}-none`} tone="info" title={noneTitle} />
      )}
      {notices.length > 0 ? (
        <InlineMessage
          testID={`${testID}-notices`}
          tone="info"
          title={noticesTitle}
          body={notices.map(line => `• ${line.text}`).join('\n')}
        />
      ) : null}
      <Button testID={`${testID}-edit`} variant="secondary" label={editLabel} fullWidth onPress={onEdit} />
      <AppText variant="bodySmall" color="secondary" testID={`${testID}-not-checked`}>
        {notCheckedBody}
      </AppText>
    </View>
  );
}

export interface SummaryRowView {
  id: string;
  label: string;
  text: string;
  /** Shown quieter, for "Not provided" and "Not available yet". */
  muted: boolean;
}

export interface SummaryCardProps {
  title: string;
  rows: readonly SummaryRowView[];
  testID?: string;
}

/** A read-only card: a heading, then each label over its value. */
export function SummaryCard({ title, rows, testID = 'details-summary' }: SummaryCardProps) {
  return (
    <View testID={testID} style={styles.card}>
      <AppText variant="headingSubsection" accessibilityRole="header">
        {title}
      </AppText>
      {rows.map(row => (
        <View key={row.id} testID={`${testID}-row-${row.id}`} accessible accessibilityLabel={`${row.label}: ${row.text}`} style={styles.row}>
          <AppText variant="labelField" color="secondary" importantForAccessibility="no">
            {row.label}
          </AppText>
          <AppText variant="bodyDefault" color={row.muted ? 'muted' : 'primary'} importantForAccessibility="no">
            {row.text}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing[16] },
  card: {
    gap: spacing[12],
    padding: spacing[16],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
  row: { gap: spacing[4] },
});
