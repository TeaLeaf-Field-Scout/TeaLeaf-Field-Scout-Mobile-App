import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Spinner } from '../../../components/common/Spinner';
import { CollapsibleDetails } from '../../../components/disclosure/CollapsibleDetails';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { spacing } from '../../../theme';
import { useAuthStore } from '../../auth/authStore';
import { ListRow } from '../../home/components/ListRow';
import { SampleNotice } from '../../home/components/SampleNotice';
import { useHomeSummary } from '../../home/useHomeSummary';
import { LogoutDialog } from '../components/LogoutDialog';
import { ProfileCard } from '../components/ProfileCard';
import type { ProfileRow } from '../components/ProfileCard';
import { scopeFromHome, unsentFromHome } from '../profileInfo';
import { unsentValueText } from '../unsentText';

/**
 * Development-only: tells this screen whether the Home data it shows is the
 * labelled SAMPLE data (so it can say so). Loaded only inside a `__DEV__` check,
 * like the Home screen, so a release bundle contains none of it.
 */
const homeSampleDev = __DEV__
  ? (require('../../../dev/home/installHomeSample') as typeof import('../../../dev/home/installHomeSample'))
  : null;

/**
 * Profile (Figma `Profile / Read-only / v2.0`, 353:20660). READ-ONLY, and it shows
 * only what the app really has:
 *
 * - "Worker ID you entered (not verified)": the ID typed at sign-in, kept only after a successful sign-in with Remember Me on, in
 *   memory only. It is NOT an authenticated identity (the demo sign-in accepts any ID), so it is never labelled "Signed in as".
 * - "Role": not available (no source supplies it).
 * - "Scope": the assigned estate and Division, only when the Home data source
 *   supplied them. It is plain text: the Division cannot be changed here.
 * - "Session": active on this device (the in-memory signed-in flag).
 * - "Offline unlock": not available (the policy is pending).
 * - "Unsent records": drafts + waiting + failed, from the Home counters, or not
 *   available when the source gave none.
 *
 * SHORT SCREEN: the account rows, one read-only line, Change password and Sign out; this device's rows, the help row and
 * the longer notes open under "Device and storage".
 *
 * Nothing is invented: every missing value says "Not available". The
 * "Change password" row opens the `ChangePassword` route, and the "Storage & network
 * help" row opens the `StorageNetworkHelp` route (both F2.5). The generic `HelpAbout`
 * route stays reachable from More > Help & about.
 * Sign out opens the same confirmation dialog as the Home Logout action.
 */
export function ProfileScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const workerId = useAuthStore(s => s.rememberedWorkerId);
  const { result } = useHomeSummary();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const sampleActive = homeSampleDev?.isHomeSampleActive() ?? false;

  const scope = scopeFromHome(result);
  const unsent = unsentFromHome(result);
  const na = t('profile.notAvailable');
  // While the Home data loads, the two rows that depend on it say "Loading…" instead of a false "Not available".
  const loading = result.kind === 'loading';
  const loadingText = t('profile.loading');

  const accountRows: ProfileRow[] = [
    workerId
      ? { testID: 'profile-worker', label: t('profile.workerIdEntered'), value: workerId }
      : { testID: 'profile-worker', label: t('profile.workerIdEntered'), value: t('profile.workerUnavailable'), unavailable: true },
    { testID: 'profile-role', label: t('profile.role'), value: na, unavailable: true },
    loading
      ? { testID: 'profile-scope', label: t('profile.scope'), value: loadingText, unavailable: true }
      : scope
      ? {
          testID: 'profile-scope',
          label: t('profile.scope'),
          value: t('home.scopeSummary', { estate: scope.estate, division: scope.division }),
        }
      : { testID: 'profile-scope', label: t('profile.scope'), value: na, unavailable: true },
  ];
  const deviceRows: ProfileRow[] = [
    { testID: 'profile-session', label: t('profile.session'), value: t('profile.sessionActive') },
    { testID: 'profile-offline-unlock', label: t('profile.offlineUnlock'), value: na, unavailable: true },
    {
      testID: 'profile-unsent',
      label: t('profile.unsent'),
      value: loading ? loadingText : unsentValueText(t, unsent),
      unavailable: loading || unsent.kind === 'unavailable',
    },
  ];

  return (
    <AppScreen title={t('routes.profile')} back>
      {sampleActive ? <SampleNotice testID="profile-sample-banner" /> : null}
      {loading ? (
        <View testID="profile-loading" style={styles.loading}>
          <Spinner size="md" />
          <AppText variant="bodyDefault" color="secondary">
            {t('profile.loading')}
          </AppText>
        </View>
      ) : null}
      <ProfileCard testID="profile-account" title={t('profile.accountTitle')} rows={accountRows} />
      <InlineMessage testID="profile-readonly-banner" tone="info" title={t('profile.readOnlyShort')} />
      <ListRow
        testID="profile-change-password"
        title={t('changePassword.rowTitle')}
        subtitle={t('changePassword.rowSubtitle')}
        onPress={() => navigation.navigate('ChangePassword')}
      />
      <CollapsibleDetails testID="profile-device-details" label={t('profile.deviceDetails')}>
        <ProfileCard testID="profile-device" title={t('profile.deviceTitle')} rows={deviceRows} />
        <ListRow
          testID="profile-help"
          title={t('profile.helpTitle')}
          subtitle={t('profile.helpSubtitle')}
          onPress={() => navigation.navigate('StorageNetworkHelp')}
        />
        <AppText variant="bodySmall" color="secondary" testID="profile-banner-note">
          {t('profile.bannerBody')}
        </AppText>
        <AppText variant="bodySmall" color="secondary" testID="profile-tokens-note">
          {t('profile.tokensNote')}
        </AppText>
      </CollapsibleDetails>
      <Button
        testID="profile-sign-out"
        variant="secondary"
        icon="log-out"
        label={t('profile.signOut')}
        fullWidth
        onPress={() => setConfirmOpen(true)}
      />
      <LogoutDialog
        visible={confirmOpen}
        unsent={unsent}
        onCancel={() => setConfirmOpen(false)}
        testID="profile-logout-dialog"
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing[12] },
});
