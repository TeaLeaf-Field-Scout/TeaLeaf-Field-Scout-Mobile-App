import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../../components/buttons/Button';
import { AppText } from '../../../../components/common/AppText';
import { CollapsibleDetails } from '../../../../components/disclosure/CollapsibleDetails';
import { Spinner } from '../../../../components/common/Spinner';
import { AppBar } from '../../../../components/navigation/AppBar';
import { borderWidth, colors, radius, spacing } from '../../../../theme';
import { AuthLayout } from '../../../auth/components/AuthLayout';
import { CaptureStepper } from '../../screens/captureWizard';
import { QualityStatusBadge } from './QualityStatusBadge';
import type { DisplayStatus } from './photoQualityModel';

/**
 * The "Photo check" view (Step 3, Image Quality Check, phase 3; Figma "Photo Check / Specialized · Checking N photos"):
 * how many photos are being checked, which one is being checked now, and each photo's own state. PRESENTATIONAL: the route
 * gives it the rows (from the session) and it calls back. It never starts or reads a check itself.
 *
 * Honesty: a row shows `Checking` only while that photo is really in flight, `Waiting` until its turn, and a result only
 * when the session holds one. Nothing here ever shows Passed for a photo that was not checked.
 */
export interface CheckingRow {
  id: string;
  /** 1-based position, shown as "Photo 2". */
  number: number;
  status: DisplayStatus;
}

export interface PhotoCheckingViewProps {
  rows: readonly CheckingRow[];
  onCancel: () => void;
  onBack: () => void;
}

export function PhotoCheckingView({ rows, onCancel, onBack }: PhotoCheckingViewProps) {
  const { t } = useTranslation();
  const total = rows.length;
  const current = rows.findIndex(row => row.status === 'running');
  const finished = rows.filter(row => row.status !== 'running' && row.status !== 'waiting').length;
  return (
    <AuthLayout
      testID="photo-check-screen"
      header={<AppBar title={t('photoQuality.checking.title')} onBack={onBack} backLabel={t('nav.back')} testID="app-bar" wrapTitle />}
      footer={
        <Button
          testID="photo-check-cancel"
          variant="secondary"
          label={t('photoQuality.checking.cancel')}
          accessibilityHint={t('photoQuality.checking.cancelHint')}
          fullWidth
          onPress={onCancel}
        />
      }
    >
      <CaptureStepper step="photos" />
      <View style={styles.headingRow}>
        <Spinner accessibilityLabel={t('photoQuality.checking.spinner')} testID="photo-check-spinner" />
        <AppText variant="headingSubsection" accessibilityRole="header" testID="photo-check-heading" style={styles.heading}>
          {t('photoQuality.checking.heading', { count: total })}
        </AppText>
      </View>
      {current >= 0 ? (
        <AppText variant="labelField" testID="photo-check-progress" accessibilityLiveRegion="polite">
          {t('photoQuality.checking.progress', { current: current + 1, total })}
        </AppText>
      ) : (
        <AppText variant="labelField" testID="photo-check-progress" accessibilityLiveRegion="polite">
          {t('photoQuality.gallery.progress', { reviewed: finished, total })}
        </AppText>
      )}

      <CollapsibleDetails testID="photo-check-details" label={t('capture.location.details')}>
      <AppText variant="labelField" testID="photo-check-mode">
        {t('photoPreview.mode')}
      </AppText>
      <AppText variant="bodyDefault" color="secondary" testID="photo-check-running">
        {t('photoQuality.checking.running')}
      </AppText>
      <View style={styles.card} testID="photo-check-list">
        <AppText variant="headingSubsection" accessibilityRole="header">
          {t('photoQuality.checking.listTitle')}
        </AppText>
        {rows.map(row => (
          <View key={row.id} style={styles.row} testID={`photo-check-row-${row.number - 1}`}>
            <AppText variant="bodyDefault" style={styles.rowLabel}>
              {t('photoQuality.checking.photo', { number: row.number })}
            </AppText>
            <QualityStatusBadge status={row.status} subject={t('photoQuality.checking.photo', { number: row.number })} testID={`photo-check-badge-${row.number - 1}`} />
          </View>
        ))}
      </View>
      </CollapsibleDetails>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  heading: { flex: 1 },
  card: {
    gap: spacing[12],
    padding: spacing[16],
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[8], flexWrap: 'wrap' },
  rowLabel: { flexShrink: 1 },
});
