import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Spinner } from '../../../components/common/Spinner';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { spacing } from '../../../theme';
import type { MyTaskResult } from '../types';

/** Every state of one assignment that is not "found": loading, unavailable, not found, and error with retry. */
export function MyTaskStates({ result, reload, testID }: { result: MyTaskResult; reload: () => void; testID: string }) {
  const { t } = useTranslation();

  if (result.kind === 'loading') {
    return (
      <View testID={`${testID}-loading`} style={styles.loading}>
        <Spinner size="md" />
        <AppText variant="bodyDefault" color="secondary">
          {t('tasks.loading')}
        </AppText>
      </View>
    );
  }
  if (result.kind === 'unavailable') {
    return (
      <InlineMessage testID={`${testID}-unavailable`} tone="info" title={t('tasks.unavailableTitle')} body={t('tasks.unavailableBody')} />
    );
  }
  if (result.kind === 'notFound') {
    return (
      <InlineMessage testID={`${testID}-not-found`} tone="warning" title={t('tasks.notFoundTitle')} body={t('tasks.notFoundBody')} />
    );
  }
  if (result.kind === 'error') {
    return (
      <View style={styles.group}>
        <InlineMessage testID={`${testID}-error`} tone="error" title={t('tasks.errorTitle')} body={t('tasks.errorBody')} />
        <Button testID={`${testID}-retry`} variant="secondary" label={t('tasks.retry')} onPress={reload} fullWidth />
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing[12] },
  group: { gap: spacing[12] },
});
