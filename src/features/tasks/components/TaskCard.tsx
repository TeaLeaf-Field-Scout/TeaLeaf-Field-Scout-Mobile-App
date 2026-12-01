import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../../components/common/AppText';
import { StatusBadge } from '../../../components/feedback/StatusBadge';
import { borderWidth, colors, radius, spacing } from '../../../theme';
import type { MyTask } from '../types';

export interface TaskCardProps {
  item: MyTask;
  onPress: () => void;
  testID?: string;
}

/**
 * Chip for the signed-in worker's own Assignment: the text the Tasks service supplied, in a neutral tone.
 * With no supplied text it renders NOTHING (never a placeholder that looks like a status). The value is opaque:
 * it is never mapped to a tone or an icon, because no status vocabulary is
 * approved. Shared by My Tasks and Task Details.
 */
export function AssignmentChip({ statusLabel, testID }: { statusLabel?: string; testID?: string }) {
  const { t } = useTranslation();
  if (!statusLabel) {
    return null;
  }
  const label = statusLabel;
  return (
    <StatusBadge
      testID={testID}
      tone="neutral"
      icon="help-circle"
      label={label}
      accessibilityLabel={`${t('tasks.assignmentLabel')}: ${label}`}
    />
  );
}

/**
 * One row of My Tasks (Figma Stage 2C "My Tasks" row). It shows ONE shared Task
 * (title and shared details) and, separately, the signed-in worker's OWN
 * Assignment. There is one card per Task: nothing here is repeated per worker,
 * and no other worker's information exists in `MyTask`.
 *
 * The Upload chip is deliberately absent: it needs a submission, which is F04.
 */
export function TaskCard({ item, onPress, testID }: TaskCardProps) {
  const { t } = useTranslation();
  const { task, assignment } = item;
  const meta = [
    task.type,
    task.division,
    task.dueDate ? t('tasks.due', { date: task.dueDate }) : t('tasks.dueNotProvided'),
  ]
    .filter((part): part is string => Boolean(part))
    .join(' · ');

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={t('tasks.openTask', { title: task.title })}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? colors.background.surface : colors.background.surfaceRaised },
      ]}
    >
      <View style={styles.body}>
        <AppText variant="headingCard" color="primary">
          {task.title}
        </AppText>
        <AppText variant="bodySmall" color="secondary">
          {meta}
        </AppText>
        {assignment.statusLabel ? (
          <View style={styles.chip}>
            <AssignmentChip testID={testID ? `${testID}-assignment` : undefined} statusLabel={assignment.statusLabel} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: spacing[12],
    padding: spacing[16],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
  },
  body: { flex: 1, minWidth: 0, gap: spacing[8] },
  chip: { alignItems: 'flex-start' },
});
