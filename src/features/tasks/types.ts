/**
 * Worker-side assignment view model (docs/ASSIGNMENT_CONTRACT.md sections 3 and 4).
 *
 * These are UI view types, NOT an approved wire format: the contract names no field
 * or wire value. The web side owns the definitions. The app copies only the fields
 * below (unknown ones are ignored) and shows a value it does not know as received.
 *
 * Two separate concepts:
 * - `Task`: the definition of one assignment (an Inspection or a Task);
 * - `Assignment`: the signed-in worker's own status on it.
 * `Task.id` is the server's assignment ID, treated as an opaque string.
 *
 * Neither type carries another worker's name, id, progress or report, and
 * `Assignment` carries no worker identity at all. Ownership is enforced where the
 * data is read (see `tasksSource.ts`), not only in the UI.
 */

/** One single-line text input of a Task (contract 4.1 to 4.4). */
export interface TaskInput {
  /** Stable server ID: answers are sent against it. */
  id: string;
  name: string;
  required: boolean;
}

/** What a Task asks for. Modes are kept as received ("Required", "Optional", "Not required" are the known ones). */
export interface TaskRequirements {
  inputs: TaskInput[];
  photosMode: string;
  /** Applies only when `photosMode` is Required. */
  minimumPhotos?: number;
  notesMode: string;
}

/** The assignment definition. Every field except `id` and `title` is only shown when supplied. */
export interface Task {
  /** Opaque identifier used as the `taskId` route parameter. */
  id: string;
  title: string;
  /** "Inspection" or "Task" as received. It chooses the capture flow; any other value is shown and starts nothing. */
  type?: string;
  /** A Task's category: display text only, nothing depends on its value. */
  category?: string;
  /** Estate, as supplied. */
  estate?: string;
  /** The assignment's Division, as supplied. Read-only, and never the worker's own Division changed. */
  division?: string;
  /** Supervisor instructions. */
  instructions?: string;
  priority?: string;
  /** ISO 8601 date, `YYYY-MM-DD`. */
  dueDate?: string;
  /** A Task's requirements. An Inspection uses the fixed observation form instead. */
  requirements?: TaskRequirements;
}

/** The signed-in worker's own status on one assignment. */
export interface Assignment {
  taskId: string;
  /**
   * The status exactly as the source supplied it. It is displayed as text; the only
   * thing that depends on it is whether Start or Continue is offered
   * (`assignmentRules.ts`). When absent, the details say it is not available.
   */
  statusLabel?: string;
}

/** One assignment definition together with the signed-in worker's own status on it. */
export interface MyTask {
  task: Task;
  assignment: Assignment;
}

/** What the My Tasks list can be in. `cached` is a UI state only in F01. */
export type TasksResult =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'error' }
  | { kind: 'loaded'; tasks: MyTask[] }
  | { kind: 'cached'; tasks: MyTask[]; lastRefreshed: string }
  /** No tasks source is connected (a release build before the Tasks service exists). NOT the same as "no tasks". */
  | { kind: 'unavailable' };

/** What Task Details can be in. */
export type MyTaskResult =
  | { kind: 'loading' }
  | { kind: 'found'; item: MyTask }
  | { kind: 'notFound' }
  | { kind: 'error' }
  | { kind: 'unavailable' };
