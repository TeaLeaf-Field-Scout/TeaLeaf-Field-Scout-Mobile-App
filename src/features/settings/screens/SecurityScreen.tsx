import React, { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { CollapsibleDetails } from '../../../components/disclosure/CollapsibleDetails';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { ListRow } from '../../home/components/ListRow';
import { useHomeSummary } from '../../home/useHomeSummary';
import { LogoutDialog } from '../../profile/components/LogoutDialog';
import { ProfileCard } from '../../profile/components/ProfileCard';
import { unsentFromHome } from '../../profile/profileInfo';

/**
 * Security. It shows only what is true of this build: the session is active on this device, offline unlock is not available,
 * and an observation in progress is kept only in memory. The two actions are real: Change password opens its screen, and Sign
 * out opens the same confirmation as Profile and Home. Nothing here claims encryption, a device lock or biometrics.
 */
export function SecurityScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { result } = useHomeSummary();
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <AppScreen title={t('routes.security')} back>
      <InlineMessage testID="security-note" tone="info" title={t('security.noteTitle')} body={t('security.noteBody')} />
      <CollapsibleDetails testID="security-details" label={t('profile.deviceTitle')}>
        <ProfileCard
          testID="security-device"
          title={t('profile.deviceTitle')}
          rows={[
            { testID: 'security-session', label: t('profile.session'), value: t('profile.sessionActive') },
            { testID: 'security-offline-unlock', label: t('profile.offlineUnlock'), value: t('profile.notAvailable'), unavailable: true },
          ]}
        />
      </CollapsibleDetails>
      <ListRow
        testID="security-change-password"
        title={t('changePassword.rowTitle')}
        subtitle={t('changePassword.rowSubtitle')}
        onPress={() => navigation.navigate('ChangePassword')}
      />
      <Button testID="security-sign-out" variant="secondary" icon="log-out" label={t('profile.signOut')} fullWidth onPress={() => setConfirmOpen(true)} />
      <LogoutDialog
        visible={confirmOpen}
        unsent={unsentFromHome(result)}
        onCancel={() => setConfirmOpen(false)}
        testID="security-logout-dialog"
      />
    </AppScreen>
  );
}
