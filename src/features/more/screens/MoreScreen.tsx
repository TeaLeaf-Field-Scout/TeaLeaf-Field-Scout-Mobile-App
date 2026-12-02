import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { AppScreen } from '../../../components/navigation/AppScreen';
import { NavRow } from '../../../components/navigation/NavRow';
import type { RootStackParamList } from '../../../navigation/types';

/**
 * Debug-only entry to the Design Kit. Loaded with `require` inside the
 * `__DEV__` check so release builds do not contain it.
 */
const DesignKitEntry = __DEV__
  ? (require('../../../dev/DesignKitEntry') as typeof import('../../../dev/DesignKitEntry'))
      .DesignKitEntry
  : null;

/** Debug-only entry for the local database foundation checks (D-19). Same guard as the Design Kit. */
const DbDevEntry = __DEV__
  ? (require('../../../dev/db/DbDevEntry') as typeof import('../../../dev/db/DbDevEntry')).DbDevEntry
  : null;

/** Debug-only controls for the Review Requests device checks (Batch 8): they drive the labelled fake service. Same guard as the Design Kit. */
const CorrectionsDevEntry = __DEV__
  ? (require('../../../dev/corrections/CorrectionsDevEntry') as typeof import('../../../dev/corrections/CorrectionsDevEntry')).CorrectionsDevEntry
  : null;

/**
 * More: the secondary areas (requirements section 5.1) as navigation rows.
 * Language is chosen in Settings (and from the Home app bar), so it is not
 * repeated here. Sign out lives in Security and Profile.
 */
export function MoreScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  return (
    <AppScreen title={t('tabs.more')}>
      <NavRow testID="more-history" title={t('routes.history')} onPress={() => navigation.navigate('History')} />
      <NavRow testID="more-drafts" title={t('routes.drafts')} onPress={() => navigation.navigate('Drafts')} />
      <NavRow testID="more-review-requests" title={t('routes.reviewRequests')} onPress={() => navigation.navigate('ReviewRequests')} />
      <NavRow testID="more-sync" title={t('routes.syncCenter')} onPress={() => navigation.navigate('SyncCenter')} />
      <NavRow testID="more-scope" title={t('routes.scopeSelect')} onPress={() => navigation.navigate('ScopeSelect')} />
      <NavRow testID="more-profile" title={t('routes.profile')} onPress={() => navigation.navigate('Profile')} />
      <NavRow testID="more-settings" title={t('routes.settings')} onPress={() => navigation.navigate('Settings')} />
      <NavRow testID="more-security" title={t('routes.security')} onPress={() => navigation.navigate('Security')} />
      <NavRow testID="more-help" title={t('routes.helpAbout')} onPress={() => navigation.navigate('HelpAbout')} />

      {DesignKitEntry ? <DesignKitEntry /> : null}
      {DbDevEntry ? <DbDevEntry /> : null}
      {CorrectionsDevEntry ? <CorrectionsDevEntry /> : null}
    </AppScreen>
  );
}
