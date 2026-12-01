import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../../components/buttons/Button';
import { AppText } from '../../../../components/common/AppText';
import { InfoSheet } from '../../../../components/disclosure/InfoSheet';
import { AppBar } from '../../../../components/navigation/AppBar';
import { borderWidth, colors, radius, spacing } from '../../../../theme';
import { AuthLayout } from '../../../auth/components/AuthLayout';
import { CaptureStepper } from '../../screens/captureWizard';

/**
 * The "Photos reviewed" completion view (Step 3, Image Quality Check, phase 3; Figma "Manual Review / ... · All reviewed").
 * It says how many photos were reviewed and gives a short summary of how they stand, then offers Continue. PRESENTATIONAL.
 *
 * The route shows it only when EVERY photo is reviewed, and `canContinue` is false otherwise (the button is then disabled),
 * so the worker can never leave Step 3 while a review is incomplete. The summary lists only non-zero counts, and it says
 * plainly when photos were kept after a failed check or continued without a check, so a review is never presented as better
 * than it was.
 */
export interface ReviewedSummary {
  total: number;
  passed: number;
  needsImprovement: number;
  failed: number;
  unableToCheck: number;
  /** Photos kept after a Failed result (explicit override). */
  overridden: number;
  /** Photos continued without a check (explicit acknowledgement). */
  acknowledged: number;
}

export interface PhotosReviewedViewProps {
  summary: ReviewedSummary;
  canContinue: boolean;
  onContinue: () => void;
  onBack: () => void;
}

export function PhotosReviewedView({ summary, canContinue, onContinue, onBack }: PhotosReviewedViewProps) {
  const { t } = useTranslation();
  const rows: { key: string; count: number }[] = [
    { key: 'passed', count: summary.passed },
    { key: 'needsImprovement', count: summary.needsImprovement },
    { key: 'failed', count: summary.failed },
    { key: 'unableToCheck', count: summary.unableToCheck },
    { key: 'keptAfterFailure', count: summary.overridden },
    { key: 'continuedUnchecked', count: summary.acknowledged },
  ].filter(row => row.count > 0);

  return (
    <AuthLayout
      testID="photos-reviewed-screen"
      header={<AppBar title={t('photoQuality.complete.title')} onBack={onBack} backLabel={t('nav.back')} testID="app-bar" wrapTitle />}
      footer={
        <Button
          testID="photos-reviewed-continue"
          label={t('photoQuality.complete.continue')}
          accessibilityHint={t('photoQuality.complete.continueHint')}
          fullWidth
          disabled={!canContinue}
          onPress={onContinue}
        />
      }
    >
      <CaptureStepper step="photos" />
      <View style={styles.headingRow}>
        <AppText variant="headingSubsection" accessibilityRole="header" accessibilityLiveRegion="polite" testID="photos-reviewed-heading" style={styles.heading}>
          {t('photoQuality.complete.heading', { count: summary.total })}
        </AppText>
        <InfoSheet testID="photos-reviewed-info" title={t('photoQuality.info')} triggerLabel={t('photoQuality.info')} closeLabel={t('capture.infoClose')}>
          <AppText variant="labelField" testID="photos-reviewed-mode">
            {t('photoPreview.mode')}
          </AppText>
          <AppText variant="bodyDefault" testID="photos-reviewed-body">
            {t('photoQuality.complete.body')}
          </AppText>
          <AppText variant="bodyDefault" color="secondary">
            {t('photoQuality.review.criteriaNote')}
          </AppText>
        </InfoSheet>
      </View>
      <View style={styles.card} testID="photos-reviewed-summary">
        <AppText variant="headingSubsection" accessibilityRole="header">
          {t('photoQuality.complete.summaryTitle')}
        </AppText>
        {rows.map(row => (
          <AppText key={row.key} variant="bodyDefault" testID={`photos-reviewed-${row.key}`}>
            {t(`photoQuality.complete.${row.key}`, { count: row.count })}
          </AppText>
        ))}
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  heading: { flex: 1, minWidth: 0 },
  card: {
    gap: spacing[8],
    padding: spacing[16],
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surface,
  },
});
