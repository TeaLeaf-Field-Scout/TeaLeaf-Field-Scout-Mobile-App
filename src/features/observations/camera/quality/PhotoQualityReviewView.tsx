import React, { useState } from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../../components/buttons/Button';
import { AppText } from '../../../../components/common/AppText';
import { CollapsibleDetails } from '../../../../components/disclosure/CollapsibleDetails';
import { InfoSheet } from '../../../../components/disclosure/InfoSheet';
import { Icon } from '../../../../components/common/Icon';
import { Spinner } from '../../../../components/common/Spinner';
import { AppBar } from '../../../../components/navigation/AppBar';
import { borderWidth, colors, radius, spacing } from '../../../../theme';
import { AuthLayout } from '../../../auth/components/AuthLayout';
import { CaptureStepper } from '../../screens/captureWizard';
import { PhotoQualityConfirmDialog } from './PhotoQualityConfirmDialog';
import type { QualityConfirmKind } from './PhotoQualityConfirmDialog';
import { QualityStatusBadge } from './QualityStatusBadge';
import {
  CRITERIA_ORDER,
  OUTCOME_ACTIONS,
  actionHintKey,
  actionLabelKey,
  criterionLabelKey,
  outcomeBodyKey,
  outcomeHeadingKey,
  reasonKey,
  reviewKindOf,
  valueText,
} from './photoQualityModel';
import type { ReviewAction } from './photoQualityModel';
import type { PhotoQualityResult, QualityOutcome } from './photoQualityTypes';

/**
 * The "Review photos" view for ONE photo (Step 3, Image Quality Check, phase 3; Figma "Manual Review / ... · Photo i of n").
 * PRESENTATIONAL: the route gives it the photo, where its check stands and the report, and it calls back. It decides nothing
 * about the session.
 *
 * WHAT THE WORKER SEES. The photo (whole, never cropped), the position ("Photo 2 of 5"), how many are reviewed, the overall
 * result as a badge (icon and text) with a heading and a plain sentence, and a card with one row per APPROVED criterion
 * (Sharpness & focus, Lighting & exposure, Resolution, File validity): its status, a plain-language reason and, where it
 * means something to a person, the measured value. Internal reason codes are never shown. Leaf Coverage and Disease
 * Visibility are not criteria and do not appear.
 *
 * SHORT SCREEN. Position, photo, result badge, heading, one sentence and the actions. The mode, the reviewed count and the
 * criteria are under "Why" (open by itself for a Failed photo); "a technical check only" is behind the information button.
 *
 * ACTIONS come from `OUTCOME_ACTIONS` and nothing else:
 * - Passed: Use photo / Retake photo.
 * - Needs Improvement: Retake photo (recommended) / Use this photo anyway.
 * - Failed: Retake photo (recommended) / Keep this photo anyway, which asks for an explicit confirmation first.
 * - Unable to Check: Check again / Retake photo / Continue without a check, which asks for an explicit acknowledgement.
 * While the photo is still being checked there are no actions. No action deletes or replaces a photo by itself.
 */
export interface PhotoQualityReviewViewProps {
  photo: { id: string; uri: string };
  /** 0-based position and the number of photos. */
  index: number;
  total: number;
  reviewedCount: number;
  /** Where this photo's check stands. `notChecked` and `running` show the in-progress state. */
  status: QualityOutcome | 'notChecked' | 'running';
  /** The structured report, when the check completed. `null` for a check that could not run. */
  report: PhotoQualityResult | null;
  /** The worker settled this photo (Use / Keep / Continue), with that decision. */
  onDecide: (kind: 'used' | 'overridden' | 'acknowledged') => void;
  onRetake: () => void;
  onRetry: () => void;
  onBack: () => void;
}

export function PhotoQualityReviewView({ photo, index, total, reviewedCount, status, report, onDecide, onRetake, onRetry, onBack }: PhotoQualityReviewViewProps) {
  const { t } = useTranslation();
  // In LANDSCAPE the footer's buttons sit side by side in one row (instead of stacked), so the actions take one button height and the
  // review content keeps most of the short screen. The content still scrolls above the pinned footer.
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [confirming, setConfirming] = useState<{ kind: QualityConfirmKind; decision: 'used' | 'overridden' | 'acknowledged' } | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const waiting = status === 'notChecked' || status === 'running';
  const outcome: QualityOutcome | null = waiting ? null : status;
  const actions = outcome ? OUTCOME_ACTIONS[outcome] : null;
  const pagerLabel = t('photoPreview.pager', { current: index + 1, total });

  const press = (action: ReviewAction) => {
    if (action === 'retake') {
      onRetake();
      return;
    }
    if (action === 'retry') {
      onRetry();
      return;
    }
    const decision = reviewKindOf(action);
    if (decision === null) {
      return;
    }
    if (actions && actions.confirmation !== null && (action === 'keepAnyway' || action === 'continueWithout')) {
      setConfirming({ kind: actions.confirmation, decision });
      return;
    }
    onDecide(decision);
  };

  const button = (action: ReviewAction, variant: 'primary' | 'secondary' | 'tertiary') => {
    const node = (
      <Button
        key={action}
        testID={`photo-quality-action-${action}`}
        variant={variant}
        label={t(actionLabelKey(action))}
        accessibilityHint={t(actionHintKey(action))}
        fullWidth
        onPress={() => press(action)}
      />
    );
    // In a row each button takes an equal share; a long label wraps inside its button (the Button allows it).
    return landscape ? (
      <View key={action} style={styles.footerCell}>
        {node}
      </View>
    ) : (
      node
    );
  };

  return (
    <AuthLayout
      testID="photo-quality-screen"
      header={<AppBar title={t('photoQuality.review.title')} onBack={onBack} backLabel={t('nav.back')} testID="app-bar" wrapTitle />}
      footer={
        actions ? (
          <View style={landscape ? styles.footerRow : styles.footer} testID="photo-quality-footer-actions">
            {button(actions.primary, 'primary')}
            {actions.others.map((action, position) => button(action, position === 0 && actions.primary === 'retry' ? 'secondary' : 'tertiary'))}
          </View>
        ) : undefined
      }
    >
      <CaptureStepper step="photos" />
      <View style={styles.pagerRow}>
        <AppText variant="labelField" testID="photo-quality-pager" accessibilityLiveRegion="polite" style={styles.flex}>
          {pagerLabel}
        </AppText>
        <InfoSheet testID="photo-quality-info" title={t('photoQuality.info')} triggerLabel={t('photoQuality.info')} closeLabel={t('capture.infoClose')}>
          <AppText variant="bodyDefault" testID="photo-quality-criteria-note">
            {t('photoQuality.review.criteriaNote')}
          </AppText>
        </InfoSheet>
      </View>

      <View style={[styles.slot, landscape ? styles.slotLandscape : null]}>
        {imageFailed ? (
          <View style={styles.unavailable} testID="photo-quality-image-unavailable">
            <Icon name="image" color={colors.text.inverse} />
            <AppText variant="bodyDefault" color="inverse" style={styles.centered}>
              {t('photoPreview.unavailableTitle')}
            </AppText>
          </View>
        ) : (
          <Image
            testID="photo-quality-image"
            source={{ uri: photo.uri }}
            style={styles.image}
            resizeMode="contain"
            resizeMethod="resize"
            accessible
            accessibilityRole="image"
            accessibilityLabel={t('photoPreview.imageLabel', { current: index + 1, total })}
            onError={() => setImageFailed(true)}
          />
        )}
      </View>

      {waiting ? (
        <View style={styles.checking} testID="photo-quality-checking" accessible accessibilityLiveRegion="polite" accessibilityLabel={t('photoQuality.review.checkingThis')}>
          <QualityStatusBadge status="running" testID="photo-quality-badge" />
          <View style={styles.checkingRow}>
            <Spinner />
            <AppText variant="bodyDefault" style={styles.flex}>
              {t('photoQuality.review.checkingThis')}
            </AppText>
          </View>
          <AppText variant="bodySmall" color="secondary">
            {t('photoQuality.review.checkingThisHint')}
          </AppText>
        </View>
      ) : (
        <>
          <QualityStatusBadge status={outcome as QualityOutcome} testID="photo-quality-badge" />
          <AppText variant="headingSubsection" accessibilityRole="header" accessibilityLiveRegion="polite" testID="photo-quality-heading">
            {t(outcomeHeadingKey(outcome as QualityOutcome))}
          </AppText>
          <AppText variant="bodyDefault" color="secondary" testID="photo-quality-body">
            {t(outcomeBodyKey(outcome as QualityOutcome))}
          </AppText>

        </>
      )}

      <CollapsibleDetails testID="photo-quality-why" label={t('photoQuality.why')} errorOpen={status === 'failed'}>
        <AppText variant="labelField" testID="photo-quality-mode">
          {t('photoPreview.mode')}
        </AppText>
        <AppText variant="bodySmall" color="secondary" testID="photo-quality-reviewed">
          {t('photoQuality.review.reviewed', { reviewed: reviewedCount, total })}
        </AppText>
          {report && !waiting ? (
            <View style={styles.card} testID="photo-quality-criteria">
              <AppText variant="headingSubsection" accessibilityRole="header">
                {t('photoQuality.review.criteriaTitle')}
              </AppText>
              {CRITERIA_ORDER.map(criterion => {
                const result = report.criteria.find(item => item.criterion === criterion);
                if (!result) {
                  return null;
                }
                const value = valueText(result);
                return (
                  <View key={criterion} style={styles.criterion} testID={`photo-quality-criterion-${criterion}`}>
                    <View style={styles.criterionHead}>
                      <AppText variant="labelField">
                        {t(criterionLabelKey(criterion))}
                      </AppText>
                      <QualityStatusBadge status={result.outcome} subject={t(criterionLabelKey(criterion))} testID={`photo-quality-criterion-${criterion}-badge`} />
                    </View>
                    <AppText variant="bodySmall" color="secondary" testID={`photo-quality-criterion-${criterion}-reason`}>
                      {t(reasonKey(criterion, result.reason))}
                    </AppText>
                    {value ? (
                      <AppText variant="bodySmall" color="secondary" testID={`photo-quality-criterion-${criterion}-value`}>
                        {t(value.key, value.params)}
                      </AppText>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}
      </CollapsibleDetails>

      <PhotoQualityConfirmDialog
        visible={confirming !== null}
        kind={confirming?.kind ?? 'override'}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const decision = confirming?.decision;
          setConfirming(null);
          if (decision) {
            onDecide(decision);
          }
        }}
      />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing[8] },
  footerRow: { flexDirection: 'row', alignItems: 'stretch', gap: spacing[8] },
  footerCell: { flex: 1 },
  flex: { flex: 1 },
  pagerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  slot: { height: 204, borderRadius: radius.card, overflow: 'hidden', backgroundColor: colors.background.inverse },
  // A shorter photo frame in landscape, so more of the review is visible without scrolling.
  slotLandscape: { height: 140 },
  image: { width: '100%', height: '100%' },
  unavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[8], padding: spacing[16] },
  centered: { textAlign: 'center' },
  checking: { gap: spacing[8] },
  checkingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  card: {
    gap: spacing[12],
    padding: spacing[16],
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surface,
  },
  criterion: { gap: spacing[4] },
  // The name above its badge: side by side, a long Sinhala or Tamil name was squeezed to a letter per line at large text.
  criterionHead: { gap: spacing[4] },
});
