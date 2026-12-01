import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../../components/common/AppText';
import { CollapsibleDetails } from '../../../components/disclosure/CollapsibleDetails';
import { AppScreen } from '../../../components/navigation/AppScreen';

/** The five topics, in Figma order (section 14, "Help / Storage & Network" 353:20761). */
const TOPICS = ['a', 'b', 'c', 'd', 'e'] as const;

/**
 * Storage & network help (Figma 353:20761). Reached from Profile.
 *
 * TRUTH RULE. Every sentence describes what THIS build actually does today. The
 * Figma wording ("Drafts, photos and queued records are listed here", "Sign in
 * again, nothing is deleted") describes features that are not built, so it is not
 * used. Where a capability does not exist yet, the answer says so:
 * - nothing is saved: no observations, drafts or photos are stored on the device
 *   yet, and only the sign-in state and the language choice are kept, in memory
 *   only (they are gone when the app closes);
 * - the app has no real connection check (the connectivity port's default is
 *   "unknown"), so it cannot say whether you are online, and offline capture does
 *   not exist yet;
 * - nothing is uploaded, retried or synced in the background yet, and the Sync
 *   Center is not built;
 * - there is no in-app support contact; the only guidance is the approved
 *   "contact your estate administrator", with no invented names or numbers;
 * - low storage: advice about the phone's own settings. The app deletes nothing.
 *
 * It is read-only content, one collapsed heading per topic: no data, no network or storage.
 * Update these strings when the capabilities they describe are actually built.
 */
export function StorageNetworkHelpScreen() {
  const { t } = useTranslation();

  return (
    <AppScreen title={t('routes.storageNetworkHelp')} back>
      {TOPICS.map(topic => (
        <CollapsibleDetails
          key={topic}
          testID={`storage-help-${topic}`}
          label={t(`storageHelp.${topic}Title`)}
          labelTestID={`storage-help-${topic}-title`}
        >
          <AppText variant="bodyDefault" color="secondary" testID={`storage-help-${topic}-body`}>
            {t(`storageHelp.${topic}Body`)}
          </AppText>
        </CollapsibleDetails>
      ))}
    </AppScreen>
  );
}
