import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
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
import { isCorrectionsSampleActive } from '../correctionsPort';
import { revisionStateFor } from '../revisionState';
import type { CorrectionRequest } from '../types';
import { useCorrections } from '../useCorrections';

/** The selected items as the supervisor wrote them, in order. */
export const itemsText = (items: readonly string[]) => items.filter(item => item.trim() !== '').join(', ');

function Row({ correction, onPress }: { correction: CorrectionRequest; onPress: () => void }) {
  const { t } = useTranslation();
  const queue = useSubmissions();
  const state = revisionStateFor(correction, queue);
  const open = correction.status.trim().toLowerCase() === 'requested' && state.kind === 'none';
  return (
    <Pressable
      testID={`review-row-${correction.id}`}
      accessibilityRole="button"
      accessibilityLabel={t('corrections.openRequest', { id: correction.id })}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { backgroundColor: pressed ? colors.background.surface : colors.background.surfaceRaised }]}
    >
      <View style={styles.body}>
        <AppText variant="headingCard" color="primary">
          {correction.observationId}
        </AppText>
        <AppText variant="bodySmall" color="secondary">
          {t('corrections.listMeta', { id: correction.id, revision: correction.revision })}
        </AppText>
        {correction.items.length > 0 ? (
          <AppText variant="bodySmall" color="secondary" testID={`review-row-${correction.id}-items`}>
            {t('corrections.itemsLine', { items: itemsText(correction.items) })}
          </AppText>
        ) : null}
        <View style={styles.chip}>
          <CorrectionChip testID={`review-row-${correction.id}-status`} correction={correction} state={state} />
        </View>
        {open ? (
          <AppText variant="bodySmall" color="secondary" testID={`review-row-${correction.id}-helper`}>
            {t('corrections.helper')}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * Review Requests (Batch 8): the correction requests a reviewer made for this worker's observations, read through the
 * `CorrectionsPort`. Reached from More only (the five tabs stay fixed; it needs a design pass). In a debug build a labelled fake
 * supplies synthetic requests; in a release build the port is `unavailable` and the screen says so. Nothing is sent anywhere.
 */
export function ReviewRequestsScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { result, reload } = useCorrections();

  return (
    <AppScreen title={t('routes.reviewRequests')} back>
      {isCorrectionsSampleActive() ? <InlineMessage testID="review-sample-banner" tone="info" title={t('corrections.sampleData')} /> : null}

      {result.kind === 'loading' ? (
        <View testID="review-loading" style={styles.loading}>
          <Spinner size="md" />
          <AppText variant="bodyDefault" color="secondary">
            {t('corrections.loading')}
          </AppText>
        </View>
      ) : null}
      {result.kind === 'unavailable' ? (
        <InlineMessage testID="review-unavailable" tone="info" title={t('corrections.unavailableTitle')} body={t('corrections.unavailableBody')} />
      ) : null}
      {result.kind === 'empty' ? (
        <InlineMessage testID="review-empty" tone="info" title={t('corrections.emptyTitle')} body={t('corrections.emptyBody')} />
      ) : null}
      {result.kind === 'error' ? (
        <View style={styles.group}>
          <InlineMessage testID="review-error" tone="error" title={t('corrections.errorTitle')} body={t('corrections.errorBody')} />
          <Button testID="review-retry" variant="secondary" label={t('corrections.retry')} onPress={reload} fullWidth />
        </View>
      ) : null}
      {result.kind === 'loaded'
        ? result.items.map(correction => (
            <Row key={correction.id} correction={correction} onPress={() => navigation.navigate('CorrectionDetails', { correctionId: correction.id })} />
          ))
        : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing[12] },
  group: { gap: spacing[12] },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: spacing[12],
    padding: spacing[16],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
  },
  body: { flex: 1, minWidth: 0, gap: spacing[8] },
  chip: { alignItems: 'flex-start' },
});
