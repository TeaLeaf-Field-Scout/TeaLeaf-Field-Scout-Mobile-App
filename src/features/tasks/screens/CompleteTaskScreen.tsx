import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { ConfirmDialog } from '../../../components/dialogs/ConfirmDialog';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { TextField } from '../../../components/forms/TextField';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { getSubmissionStore } from '../../../services/sync/submissionStore';
import { useTaskPhotos } from '../../observations/camera/taskPhotos';
import { spacing } from '../../../theme';
import { assignmentKind, isOpenStatus, requirementSummary } from '../assignmentRules';
import { completionBlock, completionProblems, notesRule, photoRule } from '../completion/completionRules';
import type { CompletionBlock } from '../completion/completionRules';
import { discardTaskDraft, finishTask, openTaskDraft, setTaskAnswer, setTaskNotes, useQueuedCompletion, useTaskDraft } from '../completion/taskDraft';
import { TaskPhotosSection } from '../completion/TaskPhotosSection';
import { MyTaskStates } from '../components/MyTaskStates';
import { clearStartedTask } from '../startedTask';
import { isTasksSampleActive } from '../tasksSource';
import type { MyTask } from '../types';
import { useMyTask } from '../useMyTasks';

/**
 * Complete task: the completion form of a Task assignment (contract 4). Its location is the assignment's Division, read-only:
 * no GPS and no map pin. Finishing puts ONE submission in the queue; nothing is sent or saved, and the screen says that the
 * work is lost when the app closes. With no queue (a release build) it shows what has to be submitted and that the form is
 * not available.
 */
export function CompleteTaskScreen() {
  const { t } = useTranslation();
  const route = useRoute<RouteProp<RootStackParamList, 'CompleteTask'>>();
  const { result, reload } = useMyTask(route.params?.taskId);
  const item = result.kind === 'found' ? result.item : null;
  // Counts the refused Finish taps, so the summary and the button are scrolled back into view.
  const [refused, setRefused] = useState(0);

  return (
    <AppScreen title={t('routes.completeTask')} back revealEnd={refused}>
      {isTasksSampleActive() ? <InlineMessage testID="complete-task-sample-banner" tone="info" title={t('tasks.sampleData')} /> : null}

      <MyTaskStates testID="complete-task" result={result} reload={reload} />

      {item ? (
        <>
          <AppText variant="headingCard" accessibilityRole="header" testID="complete-task-title">
            {item.task.title}
          </AppText>
          <View testID="complete-task-summary" style={styles.field}>
            <AppText variant="caption" color="secondary">
              {t('tasks.submitTitle')}
            </AppText>
            <AppText variant="bodyDefault">{requirementSummary(t as never, item.task)}</AppText>
          </View>
          <CompletionBody item={item} onRefused={() => setRefused(count => count + 1)} />
        </>
      ) : null}
    </AppScreen>
  );
}

function CompletionBody({ item, onRefused }: { item: MyTask; onRefused: () => void }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queued = useQueuedCompletion(item.task.id);

  if (queued) {
    return (
      <>
        <InlineMessage testID="complete-task-queued" tone="success" title={t('tasks.complete.queuedTitle')} body={t('tasks.complete.queuedBody')} />
        <Button
          testID="complete-task-to-list"
          variant="secondary"
          label={t('tasks.complete.toList')}
          fullWidth
          onPress={() => navigation.popTo('MainTabs', { screen: 'Tasks' })}
        />
      </>
    );
  }
  // Task completion only: another type has no form here.
  if (assignmentKind(item.task.type) !== 'task' || !getSubmissionStore().available) {
    return <InlineMessage testID="complete-task-unavailable-form" tone="info" title={t('tasks.complete.title')} body={t('tasks.complete.body')} />;
  }
  if (!isOpenStatus(item.assignment.statusLabel)) {
    return <InlineMessage testID="complete-task-not-open" tone="info" title={t('tasks.complete.notOpen')} />;
  }
  return <CompletionForm item={item} onRefused={onRefused} />;
}

function CompletionForm({ item, onRefused }: { item: MyTask; onRefused: () => void }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { task } = item;
  const draft = useTaskDraft();
  const photos = useTaskPhotos();
  // Messages show once the worker has tried to finish; they then follow what is entered.
  const [tried, setTried] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    openTaskDraft(task);
  }, [task]);

  const open = draft.taskId === task.id;
  const answers = open ? draft.answers : {};
  const notes = open ? draft.notes : '';
  const photoCount = open && photos.kind === 'active' ? photos.session.photos.items.length : 0;

  const discard = () => {
    setConfirming(false);
    discardTaskDraft();
    clearStartedTask();
    navigation.goBack();
  };

  const block = completionBlock(task);
  const needs = task.requirements;
  const discardControls = (
    <>
      <Button testID="complete-task-discard" variant="tertiary" label={t('tasks.complete.discard')} fullWidth onPress={() => setConfirming(true)} />
      <ConfirmDialog
        testID="complete-task-discard-dialog"
        visible={confirming}
        title={t('tasks.complete.discardTitle')}
        body={t('tasks.complete.discardBody')}
        confirmLabel={t('tasks.complete.discardConfirm')}
        cancelLabel={t('tasks.complete.discardKeep')}
        onConfirm={discard}
        onCancel={() => setConfirming(false)}
      />
    </>
  );

  if (block || !needs) {
    return (
      <>
        <InlineMessage testID={`complete-task-blocked-${block}`} tone="warning" title={t('tasks.complete.blockedTitle')} body={blockText(t, block, needs)} />
        {discardControls}
      </>
    );
  }

  const photo = photoRule(needs);
  const note = notesRule(needs);
  const problems = completionProblems(needs, { answers, notes, photoCount });
  const missing = problems.inputs.length > 0 || problems.photosMissing > 0 || problems.notes;

  return (
    <>
      <InlineMessage testID="complete-task-not-saved" tone="warning" title={t('tasks.complete.lostTitle')} body={t('tasks.complete.lostBody')} />

      <View testID="complete-task-location" style={styles.field}>
        <AppText variant="caption" color="secondary">
          {t('tasks.complete.locationTitle')}
        </AppText>
        <AppText variant="bodyDefault">{task.division}</AppText>
        <AppText variant="bodySmall" color="secondary">
          {t('tasks.complete.locationNote')}
        </AppText>
      </View>

      {needs.inputs.map(input => {
        const shared = {
          testID: `complete-task-input-${input.id}`,
          label: input.name,
          value: answers[input.id] ?? '',
          onChangeText: (value: string) => setTaskAnswer(input.id, value),
          error: tried && problems.inputs.includes(input.id) ? t('tasks.complete.inputError') : undefined,
        };
        return input.required ? (
          <TextField key={input.id} {...shared} required requiredLabel={t('auth.common.required')} />
        ) : (
          <TextField key={input.id} {...shared} helper={t('tasks.complete.optional')} />
        );
      })}

      {photo.kind === 'required' || photo.kind === 'optional' ? (
        <TaskPhotosSection
          rule={photo}
          error={tried && problems.photosMissing > 0 ? t('tasks.complete.photosMissing', { count: problems.photosMissing }) : undefined}
        />
      ) : null}

      {note === 'required' ? (
        <TextField
          testID="complete-task-notes"
          label={t('tasks.complete.notes')}
          multiline
          required
          requiredLabel={t('auth.common.required')}
          value={notes}
          onChangeText={setTaskNotes}
          error={tried && problems.notes ? t('tasks.complete.notesError') : undefined}
        />
      ) : note === 'optional' ? (
        <TextField testID="complete-task-notes" label={t('tasks.complete.notes')} helper={t('tasks.complete.optional')} multiline value={notes} onChangeText={setTaskNotes} />
      ) : null}

      {tried && missing ? <InlineMessage testID="complete-task-problems" tone="error" title={t('tasks.complete.fixTitle')} /> : null}

      <Button
        testID="complete-task-finish"
        label={t('tasks.complete.finish')}
        accessibilityHint={t('tasks.complete.finishHint')}
        fullWidth
        onPress={() => {
          setTried(true);
          if (missing) {
            onRefused();
          }
          finishTask(task);
        }}
      />
      {discardControls}
    </>
  );
}

function blockText(t: ReturnType<typeof useTranslation>['t'], block: CompletionBlock | null, needs: MyTask['task']['requirements']): string {
  switch (block) {
    case 'noDivision':
      return t('tasks.complete.blockedDivision');
    case 'unknownPhotos':
      return t('tasks.complete.blockedPhotos', { mode: needs?.photosMode });
    case 'unknownNotes':
      return t('tasks.complete.blockedNotes', { mode: needs?.notesMode });
    default:
      return t('tasks.complete.blockedRequirements');
  }
}

const styles = StyleSheet.create({
  field: { gap: spacing[4] },
});
