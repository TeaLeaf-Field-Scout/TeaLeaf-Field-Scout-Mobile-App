import { OBSERVATION_MAX_PHOTOS, OBSERVATION_MIN_PHOTOS } from '../../app/config/photoPolicy';
import type { MyTask, Task } from './types';

/**
 * The few things the app itself decides about an assignment (docs/ASSIGNMENT_CONTRACT.md 3.27, 3.28, 4.14). Pure functions:
 * no clock but the one passed in, no storage, no network. A value that is not one of the known ones decides nothing.
 */

/** Known values are matched without regard to letter case; anything else stays what it is. */
const norm = (value: string | undefined) => value?.trim().toLowerCase();

/** Which flow the type opens. The type decides it, never the category. `null`: a type the app does not know. */
export function assignmentKind(type: string | undefined): 'inspection' | 'task' | null {
  const value = norm(type);
  return value === 'inspection' || value === 'task' ? value : null;
}

/** Statuses on which Start or Continue is offered (contract 3.28). */
export function isOpenStatus(status: string | undefined): boolean {
  const value = norm(status);
  return value === 'assigned' || value === 'in progress';
}

export function isInProgressStatus(status: string | undefined): boolean {
  return norm(status) === 'in progress';
}

/**
 * Past the due date by the DEVICE clock (local date). A label only: it never blocks anything. A date that is not
 * `YYYY-MM-DD` gets no label.
 */
export function isOverdue(dueDate: string | undefined, now: Date): boolean {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return false;
  const pad = (n: number) => String(n).padStart(2, '0');
  return dueDate < `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * The OTHER assignment that stops `targetId` from being started, if any (contract 3.27): the one started on this device
 * (while it is still open), otherwise another one reported "In progress". Continuing an assignment that is itself in
 * progress is not starting a second one.
 */
export function blockingAssignment(targetId: string, items: readonly MyTask[], localActiveId: string | undefined): MyTask | undefined {
  const open = items.filter((item) => isOpenStatus(item.assignment.statusLabel));
  const local = open.find((item) => item.task.id === localActiveId);
  if (local) return local.task.id === targetId ? undefined : local;
  if (open.some((item) => item.task.id === targetId && isInProgressStatus(item.assignment.statusLabel))) return undefined;
  return open.find((item) => item.task.id !== targetId && isInProgressStatus(item.assignment.statusLabel));
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The "What you need to submit" line, built from the fields (never parsed from text). */
export function requirementSummary(t: Translate, task: Task): string {
  const kind = assignmentKind(task.type);
  if (kind === 'inspection') {
    return t('tasks.summary.inspection', { min: OBSERVATION_MIN_PHOTOS, max: OBSERVATION_MAX_PHOTOS });
  }
  const needs = task.requirements;
  if (kind !== 'task' || !needs) return t('tasks.summary.notProvided');

  const required = needs.inputs.filter((input) => input.required).length;
  const inputs = needs.inputs.length
    ? t('tasks.summary.inputs', { required, optional: needs.inputs.length - required })
    : t('tasks.summary.noInputs');

  const photosMode = norm(needs.photosMode);
  const photos =
    photosMode === 'required'
      ? needs.minimumPhotos
        ? t('tasks.summary.photosRequired', { count: needs.minimumPhotos })
        : t('tasks.summary.photosRequiredPlain')
      : photosMode === 'optional'
        ? t('tasks.summary.photosOptional')
        : photosMode === 'not required'
          ? t('tasks.summary.photosNone')
          : t('tasks.summary.photosOther', { mode: needs.photosMode });

  const notesMode = norm(needs.notesMode);
  const notes =
    notesMode === 'required'
      ? t('tasks.summary.notesRequired')
      : notesMode === 'optional'
        ? t('tasks.summary.notesOptional')
        : notesMode === 'not required'
          ? t('tasks.summary.notesNone')
          : t('tasks.summary.notesOther', { mode: needs.notesMode });

  return [inputs, photos, notes].join(' · ');
}
