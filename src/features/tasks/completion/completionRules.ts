import { TASK_PHOTO_CAP } from '../../../app/config/photoPolicy';
import type { Task, TaskRequirements } from '../types';

/**
 * What a Task completion needs (docs/ASSIGNMENT_CONTRACT.md 4.1 to 4.23). Pure functions. A mode the app does not know is
 * never guessed: it blocks (contract 4.21).
 */
const norm = (value: string | undefined) => value?.trim().toLowerCase();

export type PhotoRule = { kind: 'required'; minimum: number } | { kind: 'optional' } | { kind: 'none' } | { kind: 'unknown'; raw: string };
export type NotesRule = 'required' | 'optional' | 'none' | 'unknown';

export function photoRule(needs: TaskRequirements): PhotoRule {
  switch (norm(needs.photosMode)) {
    case 'required':
      // Required with no number asks for one photo (contract 4.22).
      return { kind: 'required', minimum: Math.max(1, needs.minimumPhotos ?? 1) };
    case 'optional':
      return { kind: 'optional' };
    case 'not required':
      return { kind: 'none' };
    default:
      return { kind: 'unknown', raw: needs.photosMode };
  }
}

export function notesRule(needs: TaskRequirements): NotesRule {
  const mode = norm(needs.notesMode);
  return mode === 'required' ? 'required' : mode === 'optional' ? 'optional' : mode === 'not required' ? 'none' : 'unknown';
}

/** The most photos a Task completion may hold: 10, or the assignment's minimum if that is higher (contract 4.11). */
export function photoCap(needs: TaskRequirements | undefined): number {
  const rule = needs && photoRule(needs);
  return Math.max(TASK_PHOTO_CAP, rule && rule.kind === 'required' ? rule.minimum : 0);
}

/** A reason the form cannot be finished at all, whatever the worker enters. */
export type CompletionBlock = 'noRequirements' | 'noDivision' | 'unknownPhotos' | 'unknownNotes';

export function completionBlock(task: Task): CompletionBlock | null {
  const needs = task.requirements;
  if (!needs) return 'noRequirements';
  // The Division IS the location of a Task (contract 4.17).
  if (!task.division?.trim()) return 'noDivision';
  if (photoRule(needs).kind === 'unknown') return 'unknownPhotos';
  if (notesRule(needs) === 'unknown') return 'unknownNotes';
  return null;
}

export interface CompletionEntries {
  /** By input ID. */
  answers: Readonly<Record<string, string>>;
  notes: string;
  photoCount: number;
}

export interface CompletionProblems {
  /** IDs of required inputs that are empty. */
  inputs: string[];
  /** How many photos are still missing. */
  photosMissing: number;
  notes: boolean;
}

export function completionProblems(needs: TaskRequirements, entries: CompletionEntries): CompletionProblems {
  const rule = photoRule(needs);
  return {
    inputs: needs.inputs.filter(input => input.required && !entries.answers[input.id]?.trim()).map(input => input.id),
    photosMissing: rule.kind === 'required' ? Math.max(0, rule.minimum - entries.photoCount) : 0,
    notes: notesRule(needs) === 'required' && !entries.notes.trim(),
  };
}

export function hasProblems(problems: CompletionProblems): boolean {
  return problems.inputs.length > 0 || problems.photosMissing > 0 || problems.notes;
}

/** What a Task completion carries (contract 4.18). The completion time is the queued revision's `createdAt`. No GPS. */
export interface TaskCompletionPayload {
  assignmentId: string;
  /** The assignment's Division as received: the only location of a Task. */
  division: string;
  answers: { inputId: string; value: string }[];
  photoIds: string[];
  notes?: string;
}

export function completionPayload(
  task: Task,
  needs: TaskRequirements,
  entries: Omit<CompletionEntries, 'photoCount'> & { photoIds: readonly string[] },
): TaskCompletionPayload {
  const payload: TaskCompletionPayload = {
    assignmentId: task.id,
    division: task.division ?? '',
    answers: needs.inputs
      .map(input => ({ inputId: input.id, value: entries.answers[input.id] ?? '' }))
      .filter(answer => answer.value.trim() !== ''),
    photoIds: photoRule(needs).kind === 'none' ? [] : [...entries.photoIds],
  };
  if (notesRule(needs) !== 'none' && entries.notes.trim() !== '') payload.notes = entries.notes;
  return payload;
}
