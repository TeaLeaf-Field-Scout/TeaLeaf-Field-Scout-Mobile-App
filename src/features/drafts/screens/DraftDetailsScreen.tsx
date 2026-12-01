import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { Spinner } from '../../../components/common/Spinner';
import { CollapsibleDetails } from '../../../components/disclosure/CollapsibleDetails';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { semanticSpacing, spacing } from '../../../theme';
import { useObservationDraftDetails } from '../../observations/hooks';
import { ProfileCard } from '../../profile/components/ProfileCard';
import type { ProfileRow } from '../../profile/components/ProfileCard';

/**
 * Draft details (Figma "Drafts / Detail"). It reads ONLY through `useObservationDraftDetails(id)`, the existing read-only
 * `DraftRepository` hook, which asks the repository for that one draft (`getDraft`). It shows exactly the fields the repository
 * supplied: no step, time or note is invented, and a field the repository did not supply is left out.
 *
 * States: loading; found; cached (saved data, labelled as possibly outdated); not found (the repository answered and has no such
 * draft); unavailable (the release default: no repository is registered); error (with Try again).
 *
 * There is no "Delete draft" and no "Continue editing": deleting needs approved rules and ownership of the staged photos, and
 * resuming needs session restoration, neither of which exists. Showing those buttons would claim a capability the app lacks.
 */
export function DraftDetailsScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const draftId = useRoute<RouteProp<RootStackParamList, 'DraftDetails'>>().params?.draftId;
  // A missing id is asked as "" and answered "not found" by the repository; the hook never asks for anyone else's draft.
  const { result, reload } = useObservationDraftDetails(draftId ?? '');

  const item = result.kind === 'found' || result.kind === 'cached' ? result.item : undefined;
  // The local ID and the exact time are technical: under "Details".
  const technical: ProfileRow[] = item
    ? [
        { testID: 'draft-local-id', label: t('drafts.localId'), value: item.id },
        ...(item.updatedLabel !== undefined ? [{ testID: 'draft-edited', label: t('drafts.lastEdited'), value: item.updatedLabel }] : []),
      ]
    : [];
  const rows: ProfileRow[] = item
    ? [
        ...(item.meta !== undefined ? [{ testID: 'draft-summary', label: t('drafts.summary'), value: item.meta }] : []),
        ...(item.photoCount !== undefined ? [{ testID: 'draft-photos', label: t('drafts.photosLabel'), value: String(item.photoCount) }] : []),
      ]
    : [];

  return (
    <AppScreen title={t('routes.draftDetails')} back>
      {result.kind === 'loading' ? (
        <View testID="draft-details-loading" style={styles.loading}>
          <Spinner size="md" />
        </View>
      ) : null}

      {result.kind === 'cached' ? (
        <InlineMessage testID="draft-details-cached" tone="info" title={t('drafts.cachedTitle')} body={t('drafts.cachedBody', { when: result.lastRefreshed })} />
      ) : null}

      {item ? (
        <>
          <ProfileCard testID="draft-card" title={item.title} rows={rows} />
          <CollapsibleDetails testID="draft-technical" label={t('capture.location.details')}>
            <ProfileCard testID="draft-technical-card" title={t('drafts.badge')} rows={technical} />
          </CollapsibleDetails>
        </>
      ) : null}

      {result.kind === 'unavailable' ? (
        <InlineMessage testID="draft-details-unavailable" tone="info" title={t('draftDetails.unavailableTitle')} body={t('draftDetails.unavailableBody')} />
      ) : null}

      {result.kind === 'notFound' ? (
        <InlineMessage testID="draft-details-not-found" tone="info" title={t('draftDetails.notFoundTitle')} body={t('draftDetails.notFoundBody')} />
      ) : null}

      {result.kind === 'error' ? (
        <View style={styles.group}>
          <InlineMessage testID="draft-details-error" tone="error" title={t('drafts.errorTitle')} body={t('drafts.errorBody')} />
          <Button testID="draft-details-retry" variant="secondary" label={t('drafts.retry')} fullWidth onPress={reload} />
        </View>
      ) : null}

      <Button testID="draft-details-to-drafts" variant="secondary" label={t('routes.drafts')} fullWidth onPress={() => navigation.navigate('Drafts')} />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loading: { alignItems: 'center', paddingVertical: spacing[24] },
  group: { gap: semanticSpacing.screenMargin },
});
