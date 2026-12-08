import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Spinner } from '../../../components/common/Spinner';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { semanticSpacing, spacing } from '../../../theme';
import { ListRow } from '../../home/components/ListRow';
import { useObservationDrafts } from '../../observations/hooks';
import type { DraftDisplay } from '../../observations/types';

/**
 * Drafts (Figma "Drafts / List", Empty, Loading, Couldn't Load). It reads ONLY through `useObservationDrafts()`, the existing
 * read-only `DraftRepository` hook that History and Sync Center already follow, so there is one drafts architecture and this
 * screen names no data source and invents nothing.
 *
 * States: loading; loaded with drafts (each row opens the draft); loaded and empty (a real "no drafts"); cached (saved data,
 * labelled as possibly outdated); unavailable (the release default: no repository is registered, which is NOT "no drafts");
 * error (with Try again).
 *
 * There is no delete here and no "Continue editing": saving, deleting and resuming a draft need persistent storage and
 * approved rules, which do not exist yet, so a button for them would be a lie. The one action that always works is back to the
 * Capture tab, where the observation in progress (kept only in memory) can be continued.
 */
export function DraftsScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { result, reload } = useObservationDrafts();

  // Coming back from Draft details (after a Resume or a Discard) shows the list as it is now. A focus that follows the mount just
  // asks again; the hook ignores the older answer.
  useEffect(() => navigation.addListener?.('focus', reload), [navigation, reload]);

  const renderRow = (draft: DraftDisplay) => {
    // Every row here is a draft, so no badge is drawn; a screen reader is still told.
    const second = [draft.meta, draft.updatedLabel].filter(Boolean).join(' · ');
    return (
      <ListRow
        key={draft.id}
        testID={`draft-row-${draft.id}`}
        title={draft.title}
        subtitle={second || undefined}
        accessibilityLabel={[draft.title, second, t('drafts.badgeSpoken')].filter(Boolean).join(', ')}
        onPress={() => navigation.navigate('DraftDetails', { draftId: draft.id })}
      />
    );
  };

  return (
    <AppScreen title={t('routes.drafts')} back>
      {result.kind === 'loading' ? (
        <View testID="drafts-loading" style={styles.loading}>
          <Spinner size="md" />
          <AppText variant="bodyDefault" color="secondary">{t('drafts.loading')}</AppText>
        </View>
      ) : null}

      {result.kind === 'unavailable' ? (
        <InlineMessage testID="drafts-unavailable" tone="info" title={t('drafts.unavailableTitle')} body={t('drafts.unavailableBody')} />
      ) : null}

      {result.kind === 'error' ? (
        <View style={styles.group}>
          <InlineMessage testID="drafts-error" tone="error" title={t('drafts.errorTitle')} body={t('drafts.errorBody')} />
          <Button testID="drafts-retry" variant="secondary" label={t('drafts.retry')} fullWidth onPress={reload} />
        </View>
      ) : null}

      {result.kind === 'loaded' || result.kind === 'cached' ? (
        <>
          {result.kind === 'cached' ? (
            <InlineMessage testID="drafts-cached" tone="info" title={t('drafts.cachedTitle')} body={t('drafts.cachedBody', { when: result.lastRefreshed })} />
          ) : null}
          {result.items.length === 0 ? (
            <InlineMessage testID="drafts-empty" tone="info" title={t('drafts.emptyTitle')} body={t('drafts.emptyBody')} />
          ) : (
            result.items.map(renderRow)
          )}
        </>
      ) : null}

      <Button
        testID="drafts-go-to-capture"
        variant="secondary"
        label={t('capture.goToCapture')}
        fullWidth
        onPress={() => navigation.navigate('MainTabs', { screen: 'Capture' })}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loading: { alignItems: 'center', gap: spacing[12], paddingVertical: spacing[24] },
  group: { gap: semanticSpacing.screenMargin },
});
