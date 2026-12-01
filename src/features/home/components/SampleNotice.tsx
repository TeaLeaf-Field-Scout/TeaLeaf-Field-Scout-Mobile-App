import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../../components/common/AppText';
import { InfoSheet } from '../../../components/disclosure/InfoSheet';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { spacing } from '../../../theme';

/**
 * The "Sample data" label of the screens that show the Home sample (Home, Profile): always visible while sample data is
 * shown, with the longer sentence behind the information button.
 */
export function SampleNotice({ testID }: { testID: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <View style={styles.message}>
        <InlineMessage testID={testID} tone="info" title={t('home.sampleTitle')} />
      </View>
      <InfoSheet testID={`${testID}-info`} title={t('home.sampleTitle')} triggerLabel={t('home.sampleInfo')} closeLabel={t('home.infoClose')}>
        <AppText variant="bodyDefault" testID={`${testID}-body`}>
          {t('home.sampleBody')}
        </AppText>
      </InfoSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[4] },
  message: { flex: 1, minWidth: 0 },
});
