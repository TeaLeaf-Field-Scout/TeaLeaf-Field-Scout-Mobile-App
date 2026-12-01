/**
 * @format
 *
 * F01: Task vs Assignment UI. The screens read the signed-in worker's own tasks
 * through a TasksSource. The data here is sample data, not a Tasks contract.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { RootNavigator } from '../src/navigation/RootNavigator';
import { useAuthStore } from '../src/features/auth/authStore';
import type { RootStackParamList } from '../src/navigation/types';
import { createOwnedTasksSource, getTasksSource, setTasksSource } from '../src/features/tasks/tasksSource';
import type { TaskRecords, TasksSource } from '../src/features/tasks/tasksSource';
import { SAMPLE_RECORDS, SAMPLE_SIGNED_IN_WORKER_REF } from '../src/features/tasks/mock/sampleTasks';
import type { MyTask, TasksResult } from '../src/features/tasks/types';
import { useAppStore } from '../src/store';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
const fs = require('fs');
const path = require('path');

type R = ReactTestRenderer.ReactTestRenderer;

const ref = createNavigationContainerRef<RootStackParamList>();

// Phase 3: the app shows the sign-in flow until the user is signed in. These tests are
// about the signed-in app, so they start signed in (the auth store, in memory).
beforeEach(() => {
  useAuthStore.setState({ signedIn: true });
});

const mounted: R[] = [];

function Harness() {
  return (
    <SafeAreaProvider>
      <NavigationContainer ref={ref}>
        <RootNavigator />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

async function render(): Promise<R> {
  let renderer!: R;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Harness />);
  });
  mounted.push(renderer);
  return renderer;
}

const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};

beforeEach(async () => {
  await setLanguage('en');
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    while (mounted.length) {
      mounted.pop()!.unmount();
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  });
  setTasksSource(null);
  jest.restoreAllMocks();
});

const control = (r: R, id: string) => {
  const node = r.root.findAll(
    (n) =>
      n.props.testID === id &&
      typeof n.props.onPress === 'function' &&
      typeof n.props.accessibilityRole === 'string',
  )[0];
  if (!node) {
    throw new Error(`No control with testID "${id}"`);
  }
  return node;
};
const has = (r: R, id: string) => r.root.findAll((n) => n.props.testID === id).length > 0;
const press = async (r: R, id: string) => {
  await ReactTestRenderer.act(async () => {
    control(r, id).props.onPress({});
  });
};
const texts = (r: R) =>
  r.root.findAll((n) => (n.type as unknown) === 'Text').map((n) => n.children.join(''));
const route = () => ref.getCurrentRoute();
const openTasks = async (r: R) => press(r, 'tab-tasks');

/** A source that returns fixed results. Used for the states the sample never returns. */
const fixedSource = (list: TasksResult | (() => Promise<TasksResult>), details?: TasksSource['getMyTask']): TasksSource => ({
  listMyTasks: typeof list === 'function' ? list : async () => list,
  getMyTask: details ?? (async () => ({ kind: 'notFound' })),
});

const item = (id: string, title: string, statusLabel?: string): MyTask => ({
  task: { id, title },
  assignment: statusLabel ? { taskId: id, statusLabel } : { taskId: id },
});

// ---------------------------------------------------------------------------
// Data-access layer: ownership is enforced before anything reaches a screen
// ---------------------------------------------------------------------------

describe('TasksSource: the signed-in worker only ever gets their own Assignments', () => {
  // Test-only data: another worker's assignment, built here and NOT in the fixture.
  const records: TaskRecords = {
    tasks: [
      { id: 't1', title: 'Shared task', category: 'Synthetic category', ...({ secretNote: 'x' } as object) },
      { id: 't2', title: 'Other task' },
    ],
    assignments: [
      { workerRef: 'me', taskId: 't1', statusLabel: 'Supplied value' },
      { workerRef: 'someone-else', taskId: 't1', statusLabel: 'Their value' },
      { workerRef: 'someone-else', taskId: 't2' },
    ],
  };
  const source = createOwnedTasksSource(records, 'me');

  test('the list holds one entry per shared Task, with only the signed-in worker\'s Assignment', async () => {
    const result = await source.listMyTasks();
    expect(result.kind).toBe('loaded');
    if (result.kind !== 'loaded') return;
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0].task.id).toBe('t1');
    expect(result.tasks[0].assignment).toEqual({ taskId: 't1', statusLabel: 'Supplied value' });
  });

  test('another worker\'s assignment is not returned, even when asked for by id', async () => {
    expect(await source.getMyTask('t2')).toEqual({ kind: 'notFound' });
    expect(await source.getMyTask('missing')).toEqual({ kind: 'notFound' });
  });

  test('nothing about any worker leaks: no worker reference, no other status, no unknown fields', async () => {
    const list = await source.listMyTasks();
    const one = await source.getMyTask('t1');
    const json = JSON.stringify([list, one]);
    expect(json).not.toMatch(/workerRef|someone-else|Their value|secretNote/);
    if (one.kind !== 'found') throw new Error('expected found');
    expect(Object.keys(one.item.assignment).sort()).toEqual(['statusLabel', 'taskId']);
    expect(Object.keys(one.item.task).sort()).toEqual(['category', 'id', 'title']);
  });

  test('a supplied type passes through as a plain string, and unknown fields still do not', async () => {
    const withType: TaskRecords = {
      tasks: [{ id: 'k', title: 'Typed', type: 'Opaque value', ...({ unknownField: 'x' } as object) }],
      assignments: [{ workerRef: 'me', taskId: 'k' }],
    };
    const one = await createOwnedTasksSource(withType, 'me').getMyTask('k');
    if (one.kind !== 'found') throw new Error('expected found');
    expect(one.item.task.type).toBe('Opaque value');
    expect(Object.keys(one.item.task).sort()).toEqual(['id', 'title', 'type']);
  });

  test('a worker with no assignments gets the empty result', async () => {
    expect(await createOwnedTasksSource(records, 'nobody').listMyTasks()).toEqual({ kind: 'empty' });
  });
});

describe('the sample fixture', () => {
  test('every assignment in it belongs to the one signed-in worker: no other worker exists in the file', () => {
    const refs = new Set(SAMPLE_RECORDS.assignments.map((a) => a.workerRef));
    expect([...refs]).toEqual([SAMPLE_SIGNED_IN_WORKER_REF]);
  });

  test('it has four assignments, one status record each, all "Assigned"', () => {
    expect(SAMPLE_RECORDS.tasks).toHaveLength(4);
    expect(SAMPLE_RECORDS.assignments).toHaveLength(4);
    expect(SAMPLE_RECORDS.assignments.every((a) => a.statusLabel === 'Assigned')).toBe(true);
  });

  test('the default source is the sample and lists those four assignments', async () => {
    const result = await getTasksSource().listMyTasks();
    expect(result.kind).toBe('loaded');
    if (result.kind === 'loaded') {
      expect(result.tasks.map((x) => x.task.id)).toEqual(['sample-task-a', 'sample-task-b', 'sample-task-c', 'sample-task-d']);
    }
  });
});

// ---------------------------------------------------------------------------
// My Tasks
// ---------------------------------------------------------------------------

describe('My Tasks', () => {
  test('shows the sample-data banner and one card per shared Task', async () => {
    const r = await render();
    await openTasks(r);
    expect(has(r, 'tasks-sample-banner')).toBe(true);
    expect(texts(r)).toContain('Sample data — Not from the Tasks service');
    for (const id of ['sample-task-a', 'sample-task-b', 'sample-task-c', 'sample-task-d']) {
      expect(has(r, `task-row-${id}`)).toBe(true);
    }
    // One card per shared Task: each title appears exactly once.
    for (const title of [
      'Sample task A: follow-up inspection',
      'Sample task B: check lower rows',
      'Sample task C: spot check',
      'Sample task D: record readings',
    ]) {
      expect(texts(r).filter((s) => s === title)).toHaveLength(1);
    }
  });

  test('each card shows shared details and the worker\'s own status exactly as supplied, with no placeholder', async () => {
    const r = await render();
    await openTasks(r);
    const all = texts(r);
    expect(all).toContain('Inspection · Sample division 1 · Due 2026-01-15');
    // A task with no due date says so, with no invented date.
    expect(all).toContain('Task · Sample division 1 · Due date not provided');
    expect(all.filter((s) => s === 'Assigned')).toHaveLength(4);
    expect(all).not.toContain('Status from Tasks service');
    expect(all).not.toContain(en.tasks.statusNotAvailable);
    // The category is a Task Details field only.
    expect(all).not.toContain('Sample category');
    expect(all).not.toContain(en.tasks.fieldCategory);
  });

  test('there is no Upload chip and no invented status value', async () => {
    const r = await render();
    await openTasks(r);
    // The Home tab stays mounted behind My Tasks and has its own "Pending sync" counter label; this test is about My Tasks.
    const joined = texts(r).filter((text) => text !== en.home.pendingSync).join('|');
    expect(joined).not.toMatch(/upload|received|confirmed|fully synced|pending|completed|in progress/i);
  });

  test('an assignment status the source supplies is shown as supplied, in the same neutral chip', async () => {
    setTasksSource(fixedSource({ kind: 'loaded', tasks: [item('x', 'Task X', 'Value from source')] }));
    const r = await render();
    await openTasks(r);
    expect(texts(r)).toContain('Value from source');
    expect(texts(r)).not.toContain('Status from Tasks service');
  });

  test('loading shows a loading state and neither the empty state nor any card', async () => {
    setTasksSource(fixedSource(() => new Promise<TasksResult>(() => {})));
    const r = await render();
    await openTasks(r);
    expect(has(r, 'tasks-loading')).toBe(true);
    expect(has(r, 'tasks-empty')).toBe(false);
    expect(texts(r)).toContain('Loading tasks…');
  });

  test('empty explains there are no assignments', async () => {
    setTasksSource(fixedSource({ kind: 'empty' }));
    const r = await render();
    await openTasks(r);
    expect(has(r, 'tasks-empty')).toBe(true);
    expect(has(r, 'tasks-loading')).toBe(false);
    expect(texts(r)).toContain(en.tasks.emptyTitle);
  });

  test('error shows a plain message and a retry that loads the tasks', async () => {
    let calls = 0;
    setTasksSource(
      fixedSource(async () => {
        calls += 1;
        if (calls === 1) {
          throw new Error('offline');
        }
        return { kind: 'loaded', tasks: [item('x', 'Task X')] };
      }),
    );
    const r = await render();
    await openTasks(r);
    expect(has(r, 'tasks-error')).toBe(true);
    expect(texts(r)).toContain(en.tasks.errorTitle);
    await press(r, 'tasks-retry');
    expect(has(r, 'tasks-error')).toBe(false);
    expect(has(r, 'task-row-x')).toBe(true);
  });

  test('cached is a labelled UI state: it says when the list was last refreshed and still shows the tasks', async () => {
    setTasksSource(
      fixedSource({ kind: 'cached', tasks: [item('x', 'Task X')], lastRefreshed: 'sample time' }),
    );
    const r = await render();
    await openTasks(r);
    expect(has(r, 'tasks-cached')).toBe(true);
    expect(texts(r)).toContain(en.tasks.cachedTitle);
    const banner = r.root.findAll((n) => (n.type as unknown) === 'View' && n.props.testID === 'tasks-cached')[0];
    expect(banner.props.accessibilityLabel).toContain('Last refreshed sample time');
    expect(has(r, 'task-row-x')).toBe(true);
  });

  test('pressing a card opens Task Details with the task id as the only parameter', async () => {
    const r = await render();
    await openTasks(r);
    await press(r, 'task-row-sample-task-b');
    expect(route()?.name).toBe('TaskDetails');
    expect(route()?.params).toEqual({ taskId: 'sample-task-b' });
  });
});

// ---------------------------------------------------------------------------
// Task Details
// ---------------------------------------------------------------------------

describe('Task Details', () => {
  const open = async (r: R, taskId: string) => {
    await ReactTestRenderer.act(async () => {
      (ref.navigate as (...a: unknown[]) => void)('TaskDetails', { taskId });
    });
  };

  test('shows the assignment and, separately, the worker\'s own status', async () => {
    const r = await render();
    await open(r, 'sample-task-a');
    expect(has(r, 'task-details-sample-banner')).toBe(true);
    expect(has(r, 'task-details-task')).toBe(true);
    expect(has(r, 'task-details-assignment')).toBe(true);
    const all = texts(r);
    expect(all).toContain('Sample task A: follow-up inspection');
    expect(all).toContain('2026-01-15');
    expect(all).toContain('Assigned');
    expect(all).not.toContain('Status from Tasks service');
    // The ownership note is one tap away, behind the information button.
    expect(all).not.toContain(en.tasks.yourAssignmentNote);
    await press(r, 'task-details-info-trigger');
    expect(texts(r)).toContain(en.tasks.yourAssignmentNote);
    // The task checklist was removed from the worker-facing requirements (Batch 3, decision C): none is shown.
    expect(texts(r).join('|')).not.toMatch(/checklist/i);
  });

  test('a status that is not supplied says so', async () => {
    setTasksSource(fixedSource({ kind: 'empty' }, async () => ({ kind: 'found', item: item('x', 'Task X') })));
    const r = await render();
    await open(r, 'x');
    expect(texts(r)).toContain(en.tasks.statusNotAvailable);
    expect(has(r, 'task-details-status-unavailable')).toBe(true);
  });

  test('a supplied type is shown as supplied, under a "Type" label, and a Task shows its category', async () => {
    const r = await render();
    await open(r, 'sample-task-b');
    expect(has(r, 'task-details-task-type')).toBe(true);
    expect(texts(r)).toContain(en.tasks.fieldTaskType);
    expect(texts(r)).toContain('Task');
    expect(has(r, 'task-details-category')).toBe(true);
    expect(texts(r)).toContain('Sample category');
  });

  test('no type or category row is shown when none is supplied', async () => {
    setTasksSource(fixedSource({ kind: 'empty' }, async () => ({ kind: 'found', item: item('x', 'Task X') })));
    const r = await render();
    await open(r, 'x');
    expect(has(r, 'task-details-task')).toBe(true);
    expect(has(r, 'task-details-task-type')).toBe(false);
    expect(has(r, 'task-details-category')).toBe(false);
    expect(texts(r)).not.toContain(en.tasks.fieldTaskType);
  });

  test('an unrecognised type is shown unchanged and chooses nothing', async () => {
    setTasksSource(
      fixedSource({ kind: 'empty' }, async () => ({
        kind: 'found',
        item: { task: { id: 'x', title: 'Task X', type: 'Any value at all 123' }, assignment: { taskId: 'x', statusLabel: 'Assigned' } },
      })),
    );
    const r = await render();
    await open(r, 'x');
    expect(texts(r)).toContain('Any value at all 123');
    expect(has(r, 'task-details-task')).toBe(true);
    expect(has(r, 'task-details-start')).toBe(false);
  });

  test('a task without a due date says so, with no invented date', async () => {
    const r = await render();
    await open(r, 'sample-task-d');
    const due = r.root.findAll((n) => n.props.testID === 'task-details-due')[0];
    expect(due).toBeDefined();
    expect(texts(r)).toContain('Due date not provided');
  });

  test('an unknown task id is "not available", not an error and not another worker\'s data', async () => {
    const r = await render();
    await open(r, 'does-not-exist');
    expect(has(r, 'task-details-not-found')).toBe(true);
    expect(has(r, 'task-details-task')).toBe(false);
  });

  test('a task that is assigned only to another worker cannot be opened by id', async () => {
    const records: TaskRecords = {
      tasks: [{ id: 'theirs', title: 'Their task' }],
      assignments: [{ workerRef: 'someone-else', taskId: 'theirs' }],
    };
    setTasksSource(createOwnedTasksSource(records, 'me'));
    const r = await render();
    await open(r, 'theirs');
    expect(has(r, 'task-details-not-found')).toBe(true);
    expect(texts(r)).not.toContain('Their task');
  });

  test('loading and error states, and retry, work', async () => {
    let calls = 0;
    setTasksSource(
      fixedSource({ kind: 'empty' }, async () => {
        calls += 1;
        if (calls === 1) {
          throw new Error('offline');
        }
        return { kind: 'found', item: item('x', 'Task X') };
      }),
    );
    const r = await render();
    await open(r, 'x');
    expect(has(r, 'task-details-error')).toBe(true);
    await press(r, 'task-details-retry');
    expect(has(r, 'task-details-error')).toBe(false);
    expect(texts(r)).toContain('Task X');

    setTasksSource(fixedSource({ kind: 'empty' }, () => new Promise(() => {})));
    await ReactTestRenderer.act(async () => {
      (ref.navigate as (...a: unknown[]) => void)('TaskDetails', { taskId: 'y' });
    });
    expect(has(r, 'task-details-loading')).toBe(true);
  });

  test('it has Back and the translated "Task" title, and shows no checklist, outcome or report', async () => {
    const r = await render();
    await open(r, 'sample-task-a');
    expect(has(r, 'app-bar-back')).toBe(true);
    const joined = texts(r).join('|');
    expect(joined).not.toMatch(/checklist|outcome|report/i);
    // "Submit" appears only in the heading of the requirements line: there is no submit action here.
    expect(joined.replace(en.tasks.submitTitle, '')).not.toMatch(/submit/i);
  });
});

// ---------------------------------------------------------------------------
// Languages
// ---------------------------------------------------------------------------

describe('translations', () => {
  test.each(['si', 'ta'] as const)('%s: the banner and the status-unavailable text are translated', async (lang) => {
    const locale = lang === 'si' ? si : ta;
    expect(locale.tasks.sampleData).not.toBe(en.tasks.sampleData);
    expect(locale.tasks.statusNotAvailable).not.toBe(en.tasks.statusNotAvailable);
    const r = await render();
    await setLanguage(lang);
    await openTasks(r);
    expect(texts(r)).toContain(locale.tasks.sampleData);
    expect(texts(r)).not.toContain(locale.tasks.statusNotAvailable);
  });
});

// ---------------------------------------------------------------------------
// Scope guards
// ---------------------------------------------------------------------------

describe('F01 scope', () => {
  const read = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'tasks', ...parts), 'utf8');
  const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const files = [
    ['types.ts'],
    ['tasksSource.ts'],
    ['mock', 'sampleTasks.ts'],
    ['useMyTasks.ts'],
    ['assignmentRules.ts'],
    ['startedTask.ts'],
    ['components', 'TaskCard.tsx'],
    ['components', 'MyTaskStates.tsx'],
    ['screens', 'CompleteTaskScreen.tsx'],
    ['screens', 'TasksScreen.tsx'],
    ['screens', 'TaskDetailsScreen.tsx'],
  ];

  test('no network, API, storage or database code, and no data-layer imports', () => {
    const forbidden =
      /\b(fetch|axios|XMLHttpRequest|AsyncStorage|SecureStore|Keychain|NetInfo|queryClient|useQuery|useMutation|op-sqlite|SqlCipher|sqlite|LocalDatabase|WorkspaceManager)\b|services\/(storage|workspace|api)/i;
    for (const parts of files) {
      expect(forbidden.test(code(read(...parts)))).toBe(false);
    }
  });

  test('no status enum; the only status values are the open ones of the contract, in one rules file and the sample data', () => {
    for (const parts of files) {
      const source = code(read(...parts));
      expect(source).not.toMatch(/\benum\b/);
      expect(source).not.toMatch(/'(pending|in_progress|submitted|completed|draft|received|confirmed)'/i);
      if (parts[0] !== 'assignmentRules.ts' && parts[0] !== 'mock') {
        expect(source).not.toMatch(/'(assigned|in progress)'/i);
      }
    }
  });

  test('no Upload chip, Tree ID or AI diagnosis', () => {
    for (const parts of files) {
      expect(code(read(...parts))).not.toMatch(/upload|tree\s*id|diagnos/i);
    }
  });

  test('no capture mode, template name or task-type list is defined or inferred', () => {
    for (const parts of files) {
      expect(code(read(...parts))).not.toMatch(
        /capture\s*mode|Normal Capture|Specialized|Tea Leaf Capture|Fertili[sz]er|Pruning|Weed Removal|Drainage|Tree Inspection|Disease Inspection|General Field Inspection/i,
      );
    }
  });

  test('the sample fixture is clearly labelled as sample data', () => {
    expect(read('mock', 'sampleTasks.ts')).toMatch(/SAMPLE DATA\. NOT FROM THE TASKS SERVICE/);
  });
});
