import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { APP_NAME, IS_DEV } from '../../../app/config/env';
import { AppText } from '../../../components/common/AppText';
import { CollapsibleDetails } from '../../../components/disclosure/CollapsibleDetails';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { spacing } from '../../../theme';
import { ListRow } from '../../home/components/ListRow';

const STEPS = ['location', 'photos', 'details', 'validation', 'review'] as const;

/**
 * Help & about. What the app is for, how an observation goes (the same step names the capture screens show), the build type,
 * and the way to the Storage & network help. There is no in-app support contact: the approved guidance is to contact the
 * estate administrator, with no invented names or numbers. Read-only, no data, no network.
 */
export function HelpAboutScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const build = t(IS_DEV ? 'help.buildDevelopment' : 'help.buildRelease');

  return (
    <AppScreen title={t('routes.helpAbout')} back>
      <View testID="help-about" style={styles.section}>
        <AppText variant="headingCard" accessibilityRole="header">
          {APP_NAME}
        </AppText>
        <AppText variant="bodyDefault" color="secondary" testID="help-about-purpose">
          {t('help.purpose')}
        </AppText>
      </View>
      <CollapsibleDetails testID="help-steps" label={t('help.stepsTitle')}>
        {STEPS.map((step, index) => (
          <AppText key={step} variant="bodyDefault" testID={`help-step-${step}`}>
            {`${index + 1}. ${t(`capture.steps.${step}`)}: ${t(`capture.stepHints.${step}`)}`}
          </AppText>
        ))}
      </CollapsibleDetails>
      <ListRow
        testID="help-storage-network"
        title={t('profile.helpTitle')}
        subtitle={t('profile.helpSubtitle')}
        onPress={() => navigation.navigate('StorageNetworkHelp')}
      />
      <View testID="help-support" style={styles.section}>
        <AppText variant="headingCard" accessibilityRole="header">
          {t('storageHelp.dTitle')}
        </AppText>
        <AppText variant="bodyDefault" color="secondary">
          {t('storageHelp.dBody')}
        </AppText>
      </View>
      <View testID="help-build" accessible accessibilityLabel={`${t('help.buildType')}: ${build}`}>
        <AppText variant="bodySmall" color="secondary" testID="help-build-type-value">
          {build}
        </AppText>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing[8] },
});
