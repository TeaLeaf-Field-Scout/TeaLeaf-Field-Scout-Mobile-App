import React, { useState } from 'react';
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
import { discardSavedDraft } from '../../observations/capture/discardSavedDraft';
import { resumeDraft } from '../../observations/capture/resumeDraft';
import type { ResumeResult } from '../../observations/capture/resumeDraft';
import { openResumedObservation } from '../../observations/screens/captureWizard';
import { DiscardObservationDialog } from '../../observations/screens/DiscardObservationDialog';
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
 * RESUME AND DISCARD (DB-2 step 9). They appear ONLY for a draft saved on this phone (`item.saved`, supplied by the persistent
 * read model in a debug build); a sample or any other source gets neither, because the buttons would claim a capability that
 * source does not have. Resume brings the draft back as the observation in progress (never automatic) and opens the wizard at the SAVED step;
 * it is refused, with a message, while another observation is open. Discard asks first ("Discard this draft?"); only the
 * confirmation removes anything, the row first and then the photo files (`discardSavedDraft`). An unreadable draft has no Resume.
 * No Figma exists for these two actions yet: the layout is minimal, from the design kit, and needs a design pass.
 */
export function DraftDetailsScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const draftId = useRoute<RouteProp<RootStackParamList, 'DraftDetails'>>().params?.draftId;
  // A missing id is asked as "" and answered "not found" by the repository; the hook never asks for anyone else's draft.
  const { result, reload } = useObservationDraftDetails(draftId ?? '');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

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
        ...(item.saved && item.saved.missingPhotos > 0
          ? [{ testID: 'draft-missing-photos', label: t('drafts.missingPhotos'), value: String(item.saved.missingPhotos) }]
          : []),
      ]
    : [];

  const saved = item?.saved;

  const resume = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const outcome = await resumeDraft(draftId ?? '');
    setBusy(false);
    if (outcome.status === 'resumed') {
      // At the saved step (D2-F1): the Capture start screen would move a location-step session back to `start`.
      openResumedObservation(navigation);
      return;
    }
    setProblem(RESUME_PROBLEM[outcome.status]);
  };

  const discard = async () => {
    setConfirming(false);
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const outcome = await discardSavedDraft(draftId ?? '');
    setBusy(false);
    if (outcome === 'discarded') {
      navigation.navigate('Drafts');
      return;
    }
    setProblem(outcome === 'storageFull' ? 'drafts.discardStorageFull' : outcome === 'unavailable' ? 'drafts.resumeUnavailable' : 'drafts.discardFailed');
  };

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

      {saved ? (
        <View style={styles.group}>
          {problem ? <InlineMessage testID="draft-action-problem" tone="error" title={t(problem)} /> : null}
          {saved.readable ? (
            <Button testID="draft-resume" variant="primary" label={t('drafts.resume')} fullWidth disabled={busy} onPress={resume} />
          ) : null}
          <Button testID="draft-discard" variant="secondary" label={t('drafts.discard')} fullWidth disabled={busy} onPress={() => setConfirming(true)} />
        </View>
      ) : null}

      <DiscardObservationDialog
        testID="draft-discard-dialog"
        visible={confirming}
        onConfirm={discard}
        onCancel={() => setConfirming(false)}
        strings={{ title: t('drafts.discardTitle'), body: t('drafts.discardBody'), confirm: t('drafts.discardConfirm'), keep: t('drafts.discardKeep') }}
      />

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

/** The message for a Resume that did not resume. */
const RESUME_PROBLEM: Record<Exclude<ResumeResult['status'], 'resumed'>, string> = {
  sessionActive: 'drafts.resumeSessionActive',
  unreadable: 'drafts.resumeUnreadable',
  notFound: 'drafts.resumeFailed',
  unavailable: 'drafts.resumeUnavailable',
  noFileSystem: 'drafts.resumeFailed',
  failed: 'drafts.resumeFailed',
};

const styles = StyleSheet.create({
  loading: { alignItems: 'center', paddingVertical: spacing[24] },
  group: { gap: semanticSpacing.screenMargin },
});
