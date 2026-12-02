import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Spinner } from '../../../components/common/Spinner';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { useSubmissions } from '../../../services/sync/submissionStore';
import { borderWidth, colors, radius, spacing } from '../../../theme';
import { CorrectionChip } from '../components/CorrectionChip';
import { currencyOf, editableFor, isOpen } from '../correctionRules';
import { isCorrectionsSampleActive } from '../correctionsPort';
import { refreshHeld, useReviseDraft } from '../reviseDraft';
import { beginRevision } from '../revisionSession';
import { revisionStateFor } from '../revisionState';
import { useCorrection } from '../useCorrections';
import type { CorrectionRequest } from '../types';

function Field({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View testID={testID} accessible accessibilityLabel={`${label}: ${value}`} style={styles.row}>
      <AppText variant="bodySmall" color="secondary" style={styles.rowLabel}>
        {label}
      </AppText>
      <AppText variant="bodyDefault" color="primary" style={styles.rowValue}>
        {value}
      </AppText>
    </View>
  );
}

/**
 * One review request (Batch 8, contract 8.29): the observation id, the request id, the items the reviewer selected (all of them
 * stay visible, in the reviewer's own words, and an item the app does not know is shown as it was written), the full message,
 * the revision being corrected and the request version. The Division is read-only (8.21). The entry to the revision is here;
 * the editing is on the revise screen.
 */
export function CorrectionDetailsScreen() {
  const { t } = useTranslation();
  const route = useRoute<RouteProp<RootStackParamList, 'CorrectionDetails'>>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { result, reload } = useCorrection(route.params?.correctionId);
  const queue = useSubmissions();
  const draft = useReviseDraft();

  const open = (correction: CorrectionRequest) => {
    beginRevision(correction);
    navigation.navigate('ReviseObservation', { correctionId: correction.id });
  };

  return (
    <AppScreen title={t('routes.correctionDetails')} back>
      {isCorrectionsSampleActive() ? <InlineMessage testID="correction-sample-banner" tone="info" title={t('corrections.sampleData')} /> : null}

      {result.kind === 'loading' ? (
        <View testID="correction-loading" style={styles.loading}>
          <Spinner size="md" />
          <AppText variant="bodyDefault" color="secondary">
            {t('corrections.loading')}
          </AppText>
        </View>
      ) : null}
      {result.kind === 'unavailable' ? (
        <InlineMessage testID="correction-unavailable" tone="info" title={t('corrections.unavailableTitle')} body={t('corrections.unavailableBody')} />
      ) : null}
      {result.kind === 'notFound' ? (
        <InlineMessage testID="correction-not-found" tone="warning" title={t('corrections.details.notFoundTitle')} body={t('corrections.details.notFoundBody')} />
      ) : null}
      {result.kind === 'error' ? (
        <View style={styles.group}>
          <InlineMessage testID="correction-error" tone="error" title={t('corrections.errorTitle')} body={t('corrections.errorBody')} />
          <Button testID="correction-retry" variant="secondary" label={t('corrections.retry')} onPress={reload} fullWidth />
        </View>
      ) : null}

      {result.kind === 'found'
        ? (() => {
            const correction = result.correction;
            const state = revisionStateFor(correction, queue);
            const editable = editableFor(correction);
            const resuming = draft?.correctionId === correction.id;
            // The worker has a revision running for THIS request and the request is no longer the one it answers (contract 8.23).
            const heldCurrency = resuming && draft ? currencyOf({ correctionVersion: draft.heldVersion }, correction) : 'current';
            return (
              <>
                <View testID="correction-card" style={styles.card}>
                  <AppText variant="headingCard" color="primary" accessibilityRole="header">
                    {correction.observationId}
                  </AppText>
                  <View style={styles.chip}>
                    <CorrectionChip testID="correction-status" correction={correction} state={state} />
                  </View>
                  {state.kind === 'none' && isOpen(correction) ? (
                    <AppText variant="bodySmall" color="secondary" testID="correction-helper">
                      {t('corrections.helper')}
                    </AppText>
                  ) : null}
                  <Field testID="correction-id" label={t('corrections.details.requestId')} value={correction.id} />
                  <Field testID="correction-revision" label={t('corrections.details.revision')} value={String(correction.revision)} />
                  <Field testID="correction-version" label={t('corrections.details.version')} value={String(correction.correctionVersion)} />
                </View>

                <View testID="correction-items" style={styles.card}>
                  <AppText variant="headingCard" color="primary" accessibilityRole="header">
                    {t('corrections.details.items')}
                  </AppText>
                  {correction.items.length === 0 ? (
                    <AppText variant="bodyDefault" color="secondary" testID="correction-no-items">
                      {t('corrections.details.noItems')}
                    </AppText>
                  ) : (
                    correction.items.map((item, index) => (
                      <AppText key={`${index}-${item}`} variant="bodyDefault" color="primary" testID={`correction-item-${index}`}>
                        {`• ${item}`}
                      </AppText>
                    ))
                  )}
                </View>

                <View testID="correction-message-card" style={styles.card}>
                  <AppText variant="headingCard" color="primary" accessibilityRole="header">
                    {t('corrections.details.message')}
                  </AppText>
                  <AppText variant="bodyDefault" color="primary" testID="correction-message">
                    {correction.message}
                  </AppText>
                </View>

                {editable.divisionNote ? (
                  <InlineMessage testID="correction-division-note" tone="info" title={t('corrections.division.title')} body={t('corrections.division.body')} />
                ) : null}

                {heldCurrency !== 'current' ? (
                  <View style={styles.group}>
                    <InlineMessage
                      testID="correction-stale"
                      tone="warning"
                      title={t(`corrections.stale.${heldCurrency}Title`)}
                      body={t(`corrections.stale.${heldCurrency}Body`)}
                    />
                    {heldCurrency === 'superseded' ? (
                      <Button testID="correction-use-updated" variant="secondary" label={t('corrections.stale.update')} onPress={() => refreshHeld(correction)} fullWidth />
                    ) : null}
                  </View>
                ) : null}

                {state.kind === 'submitted' || state.kind === 'applied' ? (
                  <InlineMessage
                    testID="correction-answered"
                    tone="info"
                    title={t(state.kind === 'submitted' ? 'corrections.status.submitted' : 'corrections.status.applied')}
                    body={t(state.kind === 'submitted' ? 'corrections.details.answeredSubmitted' : 'corrections.details.answeredApplied', { version: state.version })}
                  />
                ) : null}

                {state.kind === 'none' && isOpen(correction) ? (
                  <Button
                    testID="correction-revise"
                    label={t(resuming ? 'corrections.details.continue' : 'corrections.details.revise')}
                    onPress={() => open(correction)}
                    fullWidth
                  />
                ) : null}
              </>
            );
          })()
        : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing[12] },
  group: { gap: spacing[12] },
  chip: { alignItems: 'flex-start' },
  card: {
    alignSelf: 'stretch',
    gap: spacing[12],
    padding: spacing[16],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[12] },
  rowLabel: { width: '40%' },
  rowValue: { flex: 1, minWidth: 0 },
});
