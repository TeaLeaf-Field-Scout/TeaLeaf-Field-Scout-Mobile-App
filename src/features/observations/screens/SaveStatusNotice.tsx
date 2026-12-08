import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../../components/common/AppText';
import { InfoSheet } from '../../../components/disclosure/InfoSheet';
import { spacing } from '../../../theme';
import { useDraftSaveStatus } from '../capture/draftPersistence';

/**
 * "Not saved yet", on Start and every step, with the full truth (in memory only) one tap away.
 *
 * With persistence ON (a debug build with a workspace open) it says what the autosave really did (DB-2 step 9): "Saved on this
 * phone" ONLY after a committed save, "Saving…" while changes are waiting or on their way, and "Not saved: ..." with the reason when
 * the phone is full or the save failed. With persistence off (every release build, and a locked workspace) the status is
 * `off`/`none`/`unavailable` and the words are exactly the old ones, because nothing is saved.
 */
export function NotSavedNotice({ testID = 'capture-not-saved' }: { testID?: string }) {
  const { t } = useTranslation();
  const status = useDraftSaveStatus();
  const kind = status.kind;
  if (kind === 'saved' || kind === 'saving' || kind === 'pending' || kind === 'storageFull' || kind === 'failed') {
    const words = {
      saved: ['drafts.savedShort', 'drafts.savedBody'],
      saving: ['drafts.saving', 'drafts.savingBody'],
      pending: ['drafts.saving', 'drafts.savingBody'],
      storageFull: ['drafts.storageFullShort', 'drafts.storageFullBody'],
      failed: ['drafts.failedShort', 'drafts.failedBody'],
    }[kind];
    return (
      <View testID={testID} style={styles.notSaved}>
        <AppText testID={`${testID}-status-${kind}`} variant="labelField" color="secondary" style={styles.notSavedText}>
          {t(words[0])}
        </AppText>
        <InfoSheet testID={`${testID}-info`} title={t(words[0])} triggerLabel={t('capture.notSavedInfo')} closeLabel={t('capture.infoClose')}>
          <AppText variant="bodyDefault">{t(words[1])}</AppText>
        </InfoSheet>
      </View>
    );
  }
  return (
    <View testID={testID} style={styles.notSaved}>
      <AppText variant="labelField" color="secondary" style={styles.notSavedText}>
        {t('capture.notSavedShort')}
      </AppText>
      <InfoSheet testID={`${testID}-info`} title={t('capture.notSavedTitle')} triggerLabel={t('capture.notSavedInfo')} closeLabel={t('capture.infoClose')}>
        <AppText variant="bodyDefault">{t('capture.notSavedBody')}</AppText>
      </InfoSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  notSaved: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  // `flex: 1` keeps the whole width: the text wraps instead of being cut.
  notSavedText: { flex: 1, minWidth: 0 },
});
