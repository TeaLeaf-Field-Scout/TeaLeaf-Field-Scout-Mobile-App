import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Spinner } from '../../../components/common/Spinner';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { useConnectivity } from '../../../services/connectivity';
import { spacing } from '../../../theme';
import { TaskCard } from '../components/TaskCard';
import { isTasksSampleActive } from '../tasksSource';
import { useMyTasks } from '../useMyTasks';

/**
 * My Tasks (F01). It lists the signed-in worker's own tasks from the active
 * `TasksSource`: one card per shared Task, each with that worker's own
 * Assignment. In a debug build the labelled sample source is the default, so a banner says the data is not from the Tasks service.
 * In a release build with no Tasks service the screen says "No tasks available yet" (`unavailable`) and shows no tasks and no banner.
 *
 * States: loading, empty, error (with retry), loaded, and cached. `cached` is a
 * UI state only in F01: nothing is stored or synced, and the sample source
 * never returns it.
 */
export function TasksScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { result, reload } = useMyTasks();
  // Offline: a short notice. It never hides a list that is already loaded, and `unknown` is not offline.
  const offline = useConnectivity() === 'offline';

  return (
    <AppScreen title={t('tabs.tasks')}>
      {isTasksSampleActive() ? <InlineMessage testID="tasks-sample-banner" tone="info" title={t('tasks.sampleData')} /> : null}

      {offline ? <InlineMessage testID="tasks-offline" tone="offline" title={t('tasks.offlineTitle')} body={t('tasks.offlineBody')} /> : null}

      {result.kind === 'loading' ? (
        <View testID="tasks-loading" style={styles.loading}>
          <Spinner size="md" />
          <AppText variant="bodyDefault" color="secondary">
            {t('tasks.loading')}
          </AppText>
        </View>
      ) : null}

      {result.kind === 'unavailable' ? (
        <InlineMessage
          testID="tasks-unavailable"
          tone="info"
          title={t('tasks.unavailableTitle')}
          body={t('tasks.unavailableBody')}
        />
      ) : null}

      {result.kind === 'empty' ? (
        <InlineMessage
          testID="tasks-empty"
          tone="info"
          title={t('tasks.emptyTitle')}
          body={t('tasks.emptyBody')}
        />
      ) : null}

      {result.kind === 'error' ? (
        <View style={styles.group}>
          <InlineMessage
            testID="tasks-error"
            tone="error"
            title={t('tasks.errorTitle')}
            body={t('tasks.errorBody')}
          />
          <Button testID="tasks-retry" variant="secondary" label={t('tasks.retry')} onPress={reload} fullWidth />
        </View>
      ) : null}

      {result.kind === 'cached' ? (
        <InlineMessage
          testID="tasks-cached"
          tone="offline"
          title={t('tasks.cachedTitle')}
          body={t('tasks.cachedBody', { when: result.lastRefreshed })}
        />
      ) : null}

      {result.kind === 'loaded' || result.kind === 'cached'
        ? result.tasks.map((item) => (
            <TaskCard
              key={item.task.id}
              testID={`task-row-${item.task.id}`}
              item={item}
              onPress={() => navigation.navigate('TaskDetails', { taskId: item.task.id })}
            />
          ))
        : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing[12] },
  group: { gap: spacing[12] },
});
