import type { Assignment, MyTask, MyTaskResult, Task, TaskRequirements, TasksResult } from './types';

/**
 * Where the worker-side screens get their assignments: the READ-ONLY assignments port. Nothing is written through it.
 *
 * The screens depend only on this interface. F01 ships ONE implementation, an
 * in-memory sample (`mock/sampleTasks.ts`). It is not a Tasks API contract and
 * it does no network, storage or database work. Phase 3 replaces it with an
 * adapter built on the approved contract.
 *
 * OWNERSHIP IS ENFORCED HERE, in the data-access layer. A source only ever
 * returns the signed-in worker's own Assignments, so a screen cannot display
 * another worker's data by accident, and a route cannot select a different
 * worker's Assignment: `getMyTask` takes a task id and nothing else.
 */
export interface TasksSource {
  /** The signed-in worker's own tasks, each with that worker's own Assignment. */
  listMyTasks(): Promise<TasksResult>;
  /** One of the signed-in worker's own tasks. Anything else is `notFound`. */
  getMyTask(taskId: string): Promise<MyTaskResult>;
}

/**
 * A stored assignment record as an adapter might hold it. `workerRef` exists
 * ONLY so `createOwnedTasksSource` can filter; it never leaves this module.
 */
export interface StoredAssignment {
  workerRef: string;
  taskId: string;
  statusLabel?: string;
}

export interface TaskRecords {
  tasks: Task[];
  assignments: StoredAssignment[];
}

/** Copies only the known `Task` fields, so unknown extra fields never pass through. */
function toTask(task: Task): Task {
  const out: Task = { id: task.id, title: task.title };
  for (const key of ['type', 'category', 'estate', 'division', 'instructions', 'priority', 'dueDate'] as const) {
    if (task[key] !== undefined) out[key] = task[key];
  }
  if (task.requirements !== undefined) out.requirements = toRequirements(task.requirements);
  return out;
}

function toRequirements(source: TaskRequirements): TaskRequirements {
  const out: TaskRequirements = {
    inputs: source.inputs.map(({ id, name, required }) => ({ id, name, required })),
    photosMode: source.photosMode,
    notesMode: source.notesMode,
  };
  if (source.minimumPhotos !== undefined) out.minimumPhotos = source.minimumPhotos;
  return out;
}

/** Copies only the known `Assignment` fields. The worker reference is dropped here. */
function toAssignment(stored: StoredAssignment): Assignment {
  const out: Assignment = { taskId: stored.taskId };
  if (stored.statusLabel !== undefined) out.statusLabel = stored.statusLabel;
  return out;
}

/**
 * An in-memory source for ONE signed-in worker. It filters the records to that
 * worker's own assignments before anything else happens, and returns copies
 * with only the public fields (`Task`, `Assignment`), so no worker reference,
 * and nothing about another worker, can reach a screen.
 */
export function createOwnedTasksSource(
  records: TaskRecords,
  signedInWorkerRef: string,
  options: { delayMs?: number } = {},
): TasksSource {
  const own = (): MyTask[] => {
    const items: MyTask[] = [];
    for (const stored of records.assignments) {
      if (stored.workerRef !== signedInWorkerRef) continue;
      const task = records.tasks.find((candidate) => candidate.id === stored.taskId);
      if (!task) continue;
      items.push({ task: toTask(task), assignment: toAssignment(stored) });
    }
    return items;
  };
  const wait = () =>
    options.delayMs ? new Promise<void>((resolve) => setTimeout(resolve, options.delayMs)) : Promise.resolve();

  return {
    async listMyTasks() {
      await wait();
      const tasks = own();
      return tasks.length ? { kind: 'loaded', tasks } : { kind: 'empty' };
    },
    async getMyTask(taskId) {
      await wait();
      const item = own().find((candidate) => candidate.task.id === taskId);
      return item ? { kind: 'found', item } : { kind: 'notFound' };
    },
  };
}

/**
 * The release default: no Tasks service is connected, so there are no tasks to show. It answers `unavailable`, which the screens say
 * plainly ("No tasks available yet"). It is NOT an empty list and it never returns sample tasks.
 */
export const unavailableTasksSource: TasksSource = {
  async listMyTasks() {
    return { kind: 'unavailable' };
  },
  async getMyTask() {
    return { kind: 'unavailable' };
  },
};

// The sample source is loaded lazily (a `require` inside the function) so this
// module and the fixture do not import each other at load time.
let active: TasksSource | null = null;
let sampleActive = false;

/**
 * The active source. In a DEBUG build (`__DEV__`) it defaults to the labelled sample; in a RELEASE build it defaults to the
 * `unavailable` source, so sample tasks can never reach a release build. The approved adapter replaces both later (`setTasksSource`).
 * `__DEV__` is read here, when the source is first asked for, so a test can switch it.
 */
export function getTasksSource(): TasksSource {
  if (!active) {
    if (__DEV__) {
      const { createSampleTasksSource } = require('./mock/sampleTasks') as typeof import('./mock/sampleTasks');
      active = createSampleTasksSource();
      sampleActive = true;
    } else {
      active = unavailableTasksSource;
      sampleActive = false;
    }
  }
  return active;
}

/** True only while the labelled sample is the active source (a debug build with nothing else registered). Drives the "Sample data" banner. */
export function isTasksSampleActive(): boolean {
  getTasksSource();
  return sampleActive;
}

/** Swap the source (tests now, the approved adapter later). Pass `null` to restore the build default (sample in debug, unavailable in release). */
export function setTasksSource(source: TasksSource | null): void {
  active = source;
  sampleActive = false;
}
