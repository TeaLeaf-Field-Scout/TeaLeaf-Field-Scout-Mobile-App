import { createOwnedTasksSource } from '../tasksSource';
import type { TaskRecords, TasksSource } from '../tasksSource';

/**
 * SAMPLE DATA. NOT FROM THE TASKS SERVICE.
 *
 * Temporary, illustrative data so the assignment screens can be shown before a
 * Tasks service exists. It follows docs/ASSIGNMENT_CONTRACT.md but is not an
 * approved wire format and not production data. Every value below is made up for
 * the demonstration. The screens say so with a visible banner.
 *
 * The four assignments belong to the signed-in worker. Nothing here names,
 * identifies or describes any other worker: another worker's assignment, progress
 * or report is not in this file, and so cannot reach a screen. The web side allows
 * one open assignment per worker; four are listed here so that every requirement
 * mode can be seen, and the app handles a list (contract 3.23).
 *
 * One due date is in the past on purpose, to show the overdue label.
 */

/** A stand-in for the signed-in worker. There is no authentication yet. */
export const SAMPLE_SIGNED_IN_WORKER_REF = 'sample-signed-in-worker';

export const SAMPLE_RECORDS: TaskRecords = {
  tasks: [
    {
      id: 'sample-task-a',
      title: 'Sample task A: follow-up inspection',
      type: 'Inspection',
      estate: 'Sample estate 1',
      division: 'Sample division 1',
      instructions: 'Sample instructions: walk the assigned rows and record what you find.',
      priority: 'High',
      dueDate: '2026-01-15',
    },
    {
      id: 'sample-task-b',
      title: 'Sample task B: check lower rows',
      type: 'Task',
      category: 'Sample category',
      estate: 'Sample estate 1',
      division: 'Sample division 1',
      instructions: 'Sample instructions: check the lower rows.',
      priority: 'Medium',
      dueDate: '2099-12-31',
      requirements: {
        inputs: [
          { id: 'sample-input-1', name: 'Sample rows checked', required: true },
          { id: 'sample-input-2', name: 'Sample quantity (kg)', required: true },
          { id: 'sample-input-3', name: 'Sample remark', required: false },
        ],
        photosMode: 'Required',
        minimumPhotos: 5,
        notesMode: 'Optional',
      },
    },
    {
      id: 'sample-task-c',
      title: 'Sample task C: spot check',
      type: 'Task',
      category: 'Sample category',
      estate: 'Sample estate 1',
      division: 'Sample division 1',
      instructions: 'Sample instructions: spot check one section.',
      priority: 'Low',
      dueDate: '2099-12-31',
      requirements: {
        inputs: [{ id: 'sample-input-4', name: 'Sample section checked', required: true }],
        photosMode: 'Not required',
        notesMode: 'Optional',
      },
    },
    {
      id: 'sample-task-d',
      title: 'Sample task D: record readings',
      type: 'Task',
      category: 'Sample category',
      estate: 'Sample estate 1',
      division: 'Sample division 1',
      instructions: 'Sample instructions: record the readings and describe them.',
      priority: 'Medium',
      requirements: {
        inputs: [{ id: 'sample-input-5', name: 'Sample reading', required: false }],
        photosMode: 'Optional',
        notesMode: 'Required',
      },
    },
  ],
  assignments: ['a', 'b', 'c', 'd'].map((letter) => ({
    workerRef: SAMPLE_SIGNED_IN_WORKER_REF,
    taskId: `sample-task-${letter}`,
    statusLabel: 'Assigned',
  })),
};

export function createSampleTasksSource(): TasksSource {
  return createOwnedTasksSource(SAMPLE_RECORDS, SAMPLE_SIGNED_IN_WORKER_REF);
}
