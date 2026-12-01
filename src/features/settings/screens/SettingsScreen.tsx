import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../../components/common/AppText';
import { LANGUAGE_OPTIONS } from '../../../components/common/languageOptions';
import { AppScreen } from '../../../components/navigation/AppScreen';
import { SelectionRowGroup } from '../../../components/selection/SelectionRowGroup';
import { useAppStore } from '../../../store';
import { spacing } from '../../../theme';
import type { AppLanguage } from '../../../types';

/**
 * Settings. The one setting that works is the app language: choosing a language changes it at once through the existing app
 * store, and the three names are fixed (each in its own script) so a worker can always find their own.
 * No other setting exists, and none is shown as if it did.
 */
export function SettingsScreen() {
  const { t } = useTranslation();
  const language = useAppStore(s => s.language);
  const setLanguage = useAppStore(s => s.setLanguage);

  return (
    <AppScreen title={t('routes.settings')} back>
      <View testID="settings-language" style={styles.section}>
        <AppText variant="headingCard" accessibilityRole="header">
          {t('settings.languageTitle')}
        </AppText>
        <SelectionRowGroup
          testID="settings-language-options"
          accessibilityLabel={t('settings.languageTitle')}
          itemGap={10}
          value={language}
          onValueChange={code => setLanguage(code as AppLanguage)}
          options={LANGUAGE_OPTIONS.map(option => ({ value: option.value, title: option.nativeName, subtitle: option.englishName }))}
        />
        <AppText testID="settings-language-note" variant="bodySmall" color="secondary">
          {t('settings.languageNote')}
        </AppText>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing[12] },
});
