import { create } from 'zustand';
import { getSubmissionStore, useSubmissions } from '../../../services/sync/submissionStore';
import type { Submission } from '../../../services/sync/submissionStore';
import { clearStartedTask } from '../startedTask';
import type { Task } from '../types';
import { completionBlock, completionPayload, completionProblems, hasProblems, photoCap } from './completionRules';
import type { CompletionProblems } from './completionRules';
import { discardTaskPhotos, getTaskPhotoState, releaseTaskPhotos, startTaskPhotos } from '../../observations/camera/taskPhotos';

/**
 * What the worker has entered for the one started Task. IN MEMORY ONLY: it is lost when the app closes and is thrown away at
 * sign-out (`features/sync/localWork.ts`). Photos are in `taskPhotos.ts`.
 */
export interface TaskDraft {
  taskId?: string;
  /** By input ID. */
  answers: Readonly<Record<string, string>>;
  notes: string;
}

const EMPTY: TaskDraft = { taskId: undefined, answers: {}, notes: '' };

export const useTaskDraft = create<TaskDraft>(() => EMPTY);

/** Opens the entries for `task`. Entries already open for it are kept; entries of another Task are thrown away. */
export function openTaskDraft(task: Task): void {
  if (useTaskDraft.getState().taskId === task.id) return;
  startTaskPhotos(photoCap(task.requirements));
  useTaskDraft.setState({ ...EMPTY, taskId: task.id });
}

export function setTaskAnswer(inputId: string, value: string): void {
  useTaskDraft.setState(state => ({ answers: { ...state.answers, [inputId]: value } }));
}

export function setTaskNotes(notes: string): void {
  useTaskDraft.setState({ notes });
}

/** Whether anything would be lost by throwing the entries away. */
export function hasTaskEntries(): boolean {
  const { taskId, answers, notes } = useTaskDraft.getState();
  const photos = getTaskPhotoState();
  return (
    taskId !== undefined &&
    (notes.trim() !== '' || Object.values(answers).some(value => value.trim() !== '') || (photos.kind === 'active' && photos.session.photos.items.length > 0))
  );
}

/** Throws the entries and their photo files away. The caller releases the started Task when that is wanted. */
export function discardTaskDraft(): void {
  discardTaskPhotos();
  useTaskDraft.setState(EMPTY);
}

export type FinishResult =
  | { kind: 'queued' }
  | { kind: 'invalid'; problems: CompletionProblems }
  /** The form cannot be finished: blocked, not open for this Task, no store, or a conflicting earlier submission. */
  | { kind: 'refused' };

/**
 * Puts the completion in the queue as ONE submission and releases the Task. Nothing is sent and nothing is saved: the queue is
 * in memory. A second call for the same Task finds no open entries and changes nothing.
 */
export function finishTask(task: Task): FinishResult {
  const { taskId, answers, notes } = useTaskDraft.getState();
  const photos = getTaskPhotoState();
  const needs = task.requirements;
  if (taskId !== task.id || !needs || completionBlock(task) !== null || photos.kind !== 'active') return { kind: 'refused' };

  const photoIds = photos.session.photos.items.map(item => item.id);
  const problems = completionProblems(needs, { answers, notes, photoCount: photoIds.length });
  if (hasProblems(problems)) return { kind: 'invalid', problems };

  const payload = completionPayload(task, needs, { answers, notes, photoIds });
  const result = getSubmissionStore().enqueue({
    kind: 'taskCompletion',
    subjectId: task.id,
    title: task.title,
    payload: {
      ...payload,
      // The files the queue now refers to (a Task that asks for no photos keeps none).
      photos: payload.photoIds.length ? photos.session.photos.items.map(({ id, uri }) => ({ id, uri })) : [],
    },
  });
  if (result.kind !== 'queued' && result.kind !== 'alreadyQueued') return { kind: 'refused' };

  if (payload.photoIds.length) releaseTaskPhotos();
  else discardTaskPhotos();
  useTaskDraft.setState(EMPTY);
  clearStartedTask();
  return { kind: 'queued' };
}

/** The completion queued for a Task, if any. */
export const findCompletion = (items: readonly Submission[], taskId: string): Submission | undefined =>
  items.find(item => item.kind === 'taskCompletion' && item.subjectId === taskId);

export function useQueuedCompletion(taskId: string | undefined): Submission | undefined {
  const items = useSubmissions();
  return taskId === undefined ? undefined : findCompletion(items, taskId);
}
