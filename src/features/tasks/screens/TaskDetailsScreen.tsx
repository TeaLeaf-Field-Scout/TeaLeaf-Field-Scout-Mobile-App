import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { CollapsibleDetails } from '../../../components/disclosure/CollapsibleDetails';
import { InfoSheet } from '../../../components/disclosure/InfoSheet';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { StatusBadge } from '../../../components/feedback/StatusBadge';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { useSubmissions } from '../../../services/sync/submissionStore';
import { borderWidth, colors, radius, spacing } from '../../../theme';
import { beginObservation, useObservationInProgress } from '../../observations/screens/captureWizard';
import { assignmentKind, blockingAssignment, isInProgressStatus, isOpenStatus, isOverdue, requirementSummary } from '../assignmentRules';
import { MyTaskStates } from '../components/MyTaskStates';
import { AssignmentChip } from '../components/TaskCard';
import { findCompletion } from '../completion/taskDraft';
import { markTaskStarted, useStartedTask } from '../startedTask';
import { isTasksSampleActive } from '../tasksSource';
import type { MyTask } from '../types';
import { useMyTask, useMyTasks } from '../useMyTasks';

function Field({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View testID={testID} accessible accessibilityLabel={`${label}: ${value}`} style={styles.row}>
      <AppText variant="bodySmall" color="secondary" style={styles.rowLabel}>
        {label}
      </AppText>
      <AppText variant="bodyDefault" color="primary" style={styles.rowValue}>
        {value}
      </AppText>
    </View>
  );
}

/**
 * Start or Continue for one assignment (contract 3.27, 3.28). The type decides the flow: an Inspection opens the capture
 * wizard, a Task opens its completion screen and captures no GPS. Nothing is offered for a type or status the app does
 * not know. While another assignment is active, or another observation is in progress, the button is disabled and says why.
 */
function StartAssignment({ item }: { item: MyTask }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { result: list } = useMyTasks();
  const observation = useObservationInProgress();
  const startedTaskId = useStartedTask((state) => state.taskId);
  const queue = useSubmissions();

  const { task, assignment } = item;
  const kind = assignmentKind(task.type);
  // Finished on this phone: no second submission may be started for it (contract 3.29).
  if (findCompletion(queue, task.id)) {
    return <InlineMessage testID="task-details-queued" tone="success" title={t('tasks.complete.queuedTitle')} body={t('tasks.complete.queuedBody')} />;
  }
  // Until the list is known, another active assignment cannot be ruled out.
  if (!kind || !isOpenStatus(assignment.statusLabel) || list.kind === 'loading' || list.kind === 'error') {
    return null;
  }

  // An assignment finished on this phone no longer counts as the active one.
  const all = (list.kind === 'loaded' || list.kind === 'cached' ? list.tasks : []).filter(other => !findCompletion(queue, other.task.id));
  const localActive = observation.assignmentId ?? startedTaskId;
  const blocker = blockingAssignment(task.id, all, localActive);
  const captureBusy = !blocker && kind === 'inspection' && observation.active && observation.assignmentId !== task.id;
  const blocked = Boolean(blocker) || captureBusy;
  const resume = localActive === task.id || isInProgressStatus(assignment.statusLabel);

  const open = () => {
    if (blocked) return;
    if (kind === 'inspection') {
      beginObservation(navigation, task.id);
      return;
    }
    markTaskStarted(task.id);
    navigation.navigate('CompleteTask', { taskId: task.id });
  };

  return (
    <View style={styles.group}>
      {blocker ? (
        <InlineMessage
          testID="task-details-blocked"
          tone="warning"
          title={t('tasks.blockedTitle')}
          body={t('tasks.blockedBody', { title: blocker.task.title })}
        />
      ) : null}
      {captureBusy ? (
        <InlineMessage
          testID="task-details-capture-busy"
          tone="warning"
          title={t('tasks.captureBusyTitle')}
          body={t('tasks.captureBusyBody')}
        />
      ) : null}
      <Button
        testID="task-details-start"
        label={t(resume ? 'tasks.continue' : 'tasks.start')}
        disabled={blocked}
        onPress={open}
        fullWidth
      />
    </View>
  );
}

/**
 * Task Details. The route carries only `taskId`. The assignment and the signed-in worker's own status are both read
 * through the `TasksSource`, so there is no way to open another worker's assignment from here. The Division is
 * read-only. The instructions are collapsed; the "What you need to submit" line is built from the requirements.
 */
export function TaskDetailsScreen() {
  const { t } = useTranslation();
  const route = useRoute<RouteProp<RootStackParamList, 'TaskDetails'>>();
  const { result, reload } = useMyTask(route.params?.taskId);
  const item = result.kind === 'found' ? result.item : null;

  return (
    <AppScreen title={t('routes.taskDetails')} back>
      {isTasksSampleActive() ? <InlineMessage testID="task-details-sample-banner" tone="info" title={t('tasks.sampleData')} /> : null}

      <MyTaskStates testID="task-details" result={result} reload={reload} />

      {item ? (
        <>
          <View testID="task-details-task" style={styles.card}>
            <View style={styles.heading}>
              <AppText variant="headingCard" color="primary" accessibilityRole="header" style={styles.title}>
                {item.task.title}
              </AppText>
              <InfoSheet
                testID="task-details-info"
                title={t('tasks.infoLabel')}
                triggerLabel={t('tasks.infoLabel')}
                closeLabel={t('tasks.infoClose')}
              >
                <AppText variant="bodyDefault">{t('tasks.yourAssignmentNote')}</AppText>
              </InfoSheet>
            </View>
            {item.task.type ? (
              <Field testID="task-details-task-type" label={t('tasks.fieldTaskType')} value={item.task.type} />
            ) : null}
            {assignmentKind(item.task.type) !== 'inspection' && item.task.category ? (
              <Field testID="task-details-category" label={t('tasks.fieldCategory')} value={item.task.category} />
            ) : null}
            {item.task.division ? (
              <Field testID="task-details-division" label={t('tasks.fieldDivision')} value={item.task.division} />
            ) : null}
            {item.task.priority ? <Field label={t('tasks.fieldPriority')} value={item.task.priority} /> : null}
            <Field testID="task-details-due" label={t('tasks.fieldDueDate')} value={item.task.dueDate ?? t('tasks.dueNotProvided')} />
            {/* A label only, from the device clock: it never blocks Start. */}
            {isOverdue(item.task.dueDate, new Date()) ? (
              <View style={styles.badge}>
                <StatusBadge
                  testID="task-details-overdue"
                  tone="warning"
                  icon="alert-triangle"
                  label={t('tasks.overdue')}
                  accessibilityLabel={t('tasks.overdue')}
                />
              </View>
            ) : null}
            <View testID="task-details-assignment" style={styles.row}>
              <AppText variant="bodySmall" color="secondary" style={styles.rowLabel}>
                {t('tasks.fieldStatus')}
              </AppText>
              {item.assignment.statusLabel ? (
                <View style={styles.badge}>
                  <AssignmentChip testID="task-details-status" statusLabel={item.assignment.statusLabel} />
                </View>
              ) : (
                <AppText testID="task-details-status-unavailable" variant="bodyDefault" color="secondary">
                  {t('tasks.statusNotAvailable')}
                </AppText>
              )}
            </View>
          </View>

          <CollapsibleDetails testID="task-details-instructions" label={t('tasks.fieldInstructions')}>
            <AppText variant="bodyDefault">{item.task.instructions ?? t('tasks.instructionsNotProvided')}</AppText>
          </CollapsibleDetails>

          <View testID="task-details-summary" style={styles.card}>
            <View style={styles.field}>
              <AppText variant="caption" color="secondary">
                {t('tasks.submitTitle')}
              </AppText>
              <AppText variant="bodyDefault" color="primary">
                {requirementSummary(t as never, item.task)}
              </AppText>
            </View>
          </View>

          <StartAssignment item={item} />
        </>
      ) : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing[12] },
  card: {
    alignSelf: 'stretch',
    gap: spacing[12],
    padding: spacing[16],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  title: { flex: 1, minWidth: 0 },
  // The text keeps the full width: on Android a self-sized caption with letter spacing loses its last word.
  field: { gap: spacing[4] },
  badge: { alignItems: 'flex-start' },
  // The label keeps a third of the row; both texts wrap and are never cut.
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[12] },
  rowLabel: { width: '34%' },
  rowValue: { flex: 1, minWidth: 0 },
});
