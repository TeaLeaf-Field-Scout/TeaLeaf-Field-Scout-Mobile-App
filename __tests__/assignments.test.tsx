/**
 * @format
 *
 * Assignments (contract 3.27, 3.28, 4.14): the rules, the "What you need to submit" line, routing by type and the one
 * active assignment. Synthetic data only.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import { OBSERVATION_MAX_PHOTOS, OBSERVATION_MIN_PHOTOS } from '../src/app/config/photoPolicy';
import { useAuthStore } from '../src/features/auth/authStore';
import { discardCaptureSession, getCaptureState, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import {
  assignmentKind,
  blockingAssignment,
  isOpenStatus,
  isOverdue,
  requirementSummary,
} from '../src/features/tasks/assignmentRules';
import { SAMPLE_RECORDS, SAMPLE_SIGNED_IN_WORKER_REF } from '../src/features/tasks/mock/sampleTasks';
import { clearStartedTask, useStartedTask } from '../src/features/tasks/startedTask';
import { createOwnedTasksSource, setTasksSource } from '../src/features/tasks/tasksSource';
import type { TaskRecords } from '../src/features/tasks/tasksSource';
import type { MyTask, Task } from '../src/features/tasks/types';
import { RootNavigator } from '../src/navigation/RootNavigator';
import type { RootStackParamList } from '../src/navigation/types';

jest.setTimeout(60000);

const t = i18n.t.bind(i18n) as unknown as (key: string, options?: Record<string, unknown>) => string;
const sample = (id: string): Task => SAMPLE_RECORDS.tasks.find((task) => task.id === `sample-task-${id}`)!;
const entry = (id: string, statusLabel?: string): MyTask => ({ task: { id, title: id }, assignment: { taskId: id, statusLabel } });

describe('rules', () => {
  test('the type decides the flow; letter case does not matter; anything else decides nothing', () => {
    expect(assignmentKind('Inspection')).toBe('inspection');
    expect(assignmentKind('task')).toBe('task');
    expect(assignmentKind('Survey')).toBeNull();
    expect(assignmentKind(undefined)).toBeNull();
  });

  test('only Assigned and In progress are open', () => {
    expect(['Assigned', 'In progress', 'IN PROGRESS'].every(isOpenStatus)).toBe(true);
    expect(['Completed', 'Cancelled', 'Something new', undefined].some(isOpenStatus)).toBe(false);
  });

  test('overdue is after the due date on the device clock; a bad or missing date is never overdue', () => {
    const now = new Date(2030, 2, 10, 0, 5);
    expect(isOverdue('2030-03-09', now)).toBe(true);
    expect(isOverdue('2030-03-10', now)).toBe(false);
    expect(isOverdue('2030-03-11', now)).toBe(false);
    expect(isOverdue('09/03/2030', now)).toBe(false);
    expect(isOverdue(undefined, now)).toBe(false);
  });

  test('one active assignment: the one started here, or another reported In progress', () => {
    const list = [entry('a', 'Assigned'), entry('b', 'Assigned'), entry('c', 'In progress')];
    expect(blockingAssignment('a', list, undefined)?.task.id).toBe('c');
    expect(blockingAssignment('c', list, undefined)).toBeUndefined();
    expect(blockingAssignment('a', list, 'b')?.task.id).toBe('b');
    expect(blockingAssignment('b', list, 'b')).toBeUndefined();
    expect(blockingAssignment('a', [entry('a', 'Assigned'), entry('b', 'Assigned')], undefined)).toBeUndefined();
    // Started here but since closed by the web side: it blocks nothing.
    expect(blockingAssignment('a', [entry('a', 'Assigned'), entry('b', 'Cancelled')], 'b')).toBeUndefined();
  });

  test('the requirements line is built from the fields', async () => {
    await i18n.changeLanguage('en');
    expect(requirementSummary(t, sample('a'))).toBe(
      `Location, suspected disease, symptoms, severity and ${OBSERVATION_MIN_PHOTOS} to ${OBSERVATION_MAX_PHOTOS} photos`,
    );
    expect(requirementSummary(t, sample('b'))).toBe('2 required / 1 optional inputs · 5+ photos required · completion notes optional');
    expect(requirementSummary(t, sample('c'))).toBe('1 required / 0 optional inputs · no photos needed · completion notes optional');
    expect(requirementSummary(t, sample('d'))).toBe('0 required / 1 optional inputs · photos optional · completion notes required');
  });

  test('unknown modes are shown as received; a minimum counts only when photos are Required', async () => {
    await i18n.changeLanguage('en');
    const task: Task = {
      id: 'x',
      title: 'x',
      type: 'Task',
      requirements: { inputs: [], photosMode: 'Sometimes', minimumPhotos: 3, notesMode: 'Voice' },
    };
    expect(requirementSummary(t, task)).toBe('no inputs · photos: Sometimes · completion notes: Voice');
    expect(requirementSummary(t, { ...task, requirements: { ...task.requirements!, photosMode: 'Required', minimumPhotos: 1 } })).toContain(
      '1+ photo required',
    );
    expect(requirementSummary(t, { id: 'y', title: 'y', type: 'Task' })).toBe(en.tasks.summary.notProvided);
  });

  test('unknown requirement fields never pass the port', async () => {
    const records: TaskRecords = {
      tasks: [
        {
          id: 'k',
          title: 'k',
          requirements: {
            inputs: [{ id: 'i', name: 'n', required: true, ...({ unit: 'x' } as object) }],
            photosMode: 'Optional',
            notesMode: 'Optional',
            ...({ gps: true } as object),
          },
        },
      ],
      assignments: [{ workerRef: 'me', taskId: 'k' }],
    };
    const result = await createOwnedTasksSource(records, 'me').getMyTask('k');
    expect(JSON.stringify(result)).not.toMatch(/unit|gps/);
  });
});

// ---------------------------------------------------------------------------
// Routing and the one active assignment, on the real navigator
// ---------------------------------------------------------------------------

const ref = createNavigationContainerRef<RootStackParamList>();
type R = ReactTestRenderer.ReactTestRenderer;
let mounted: R | null = null;

const flush = async () => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
  });
};

async function render(): Promise<R> {
  await ReactTestRenderer.act(async () => {
    mounted = ReactTestRenderer.create(
      <SafeAreaProvider>
        <NavigationContainer ref={ref}>
          <RootNavigator />
        </NavigationContainer>
      </SafeAreaProvider>,
    );
  });
  return mounted!;
}

const open = async (taskId: string) => {
  await ReactTestRenderer.act(async () => {
    (ref.navigate as (...a: unknown[]) => void)('TaskDetails', { taskId });
  });
  await flush();
};
const back = async () => {
  await ReactTestRenderer.act(async () => {
    ref.goBack();
  });
  await flush();
};
/** The nodes with this testID on the screen on view (earlier screens stay mounted below it). */
const nodes = (r: R, id: string) => r.root.findAll((n) => n.props.testID === id);
const startButton = (r: R) => {
  const found = r.root.findAll((n) => n.props.testID === 'task-details-start' && typeof n.props.onPress === 'function');
  return found.length ? found[found.length - 1] : null;
};
const isDisabled = (node: ReactTestRenderer.ReactTestInstance) => node.props.disabled === true;
const pressStart = async (r: R) => {
  await ReactTestRenderer.act(async () => {
    startButton(r)!.props.onPress({});
  });
  await flush();
};
const route = () => ref.getCurrentRoute();
const texts = (r: R) => r.root.findAll((n) => (n.type as unknown) === 'Text').map((n) => n.children.join(''));

beforeEach(async () => {
  await i18n.changeLanguage('en');
  useAuthStore.setState({ signedIn: true });
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    mounted?.unmount();
    mounted = null;
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  });
  resetCaptureSession();
  clearStartedTask();
  setTasksSource(null);
});

describe('Task Details: routing by type', () => {
  test('an Inspection opens the capture wizard, and the observation carries the assignment ID', async () => {
    const r = await render();
    await open('sample-task-a');
    expect(nodes(r, 'task-details-overdue').length).toBeGreaterThan(0);
    await pressStart(r);
    expect(route()?.name).toBe('CaptureLocation');
    const state = getCaptureState();
    expect(state.kind === 'active' && state.session.assignmentId).toBe('sample-task-a');
    expect(useStartedTask.getState().taskId).toBeUndefined();
    await back();
    // Back on Task Details the same assignment is continued, not started again.
    expect(texts(r)).toContain(en.tasks.continue);
    expect(isDisabled(startButton(r)!)).toBe(false);
  });

  test('a Task opens Complete task with the requirements line and starts no observation and no GPS', async () => {
    const r = await render();
    await open('sample-task-b');
    expect(nodes(r, 'task-details-overdue')).toHaveLength(0);
    await pressStart(r);
    expect(route()?.name).toBe('CompleteTask');
    expect(route()?.params).toEqual({ taskId: 'sample-task-b' });
    expect(texts(r)).toContain('2 required / 1 optional inputs · 5+ photos required · completion notes optional');
    expect(nodes(r, 'complete-task-finish').length).toBeGreaterThan(0);
    expect(getCaptureState().kind).toBe('idle');
  });

  test('instructions are collapsed until opened', async () => {
    const r = await render();
    await open('sample-task-b');
    expect(texts(r)).not.toContain(sample('b').instructions);
    await ReactTestRenderer.act(async () => {
      nodes(r, 'task-details-instructions-header').find((n) => typeof n.props.onPress === 'function')!.props.onPress({});
    });
    expect(texts(r)).toContain(sample('b').instructions);
  });
});

describe('Task Details: one active assignment', () => {
  test('after a Task is started, no other assignment can be started; sign-out forgets it', async () => {
    const r = await render();
    await open('sample-task-b');
    await pressStart(r);
    await back();
    expect(texts(r)).toContain(en.tasks.continue);
    await back();
    await open('sample-task-a');
    expect(nodes(r, 'task-details-blocked').length).toBeGreaterThan(0);
    expect(isDisabled(startButton(r)!)).toBe(true);
    await pressStart(r);
    expect(route()?.name).toBe('TaskDetails');
    expect(getCaptureState().kind).toBe('idle');
    await ReactTestRenderer.act(async () => {
      useAuthStore.getState().signOut();
    });
    expect(useStartedTask.getState().taskId).toBeUndefined();
  });

  test('a started Inspection blocks a Task until its observation is discarded', async () => {
    const r = await render();
    await open('sample-task-a');
    await pressStart(r);
    await back();
    await back();
    await open('sample-task-b');
    expect(isDisabled(startButton(r)!)).toBe(true);
    await ReactTestRenderer.act(async () => {
      discardCaptureSession();
    });
    expect(isDisabled(startButton(r)!)).toBe(false);
    expect(nodes(r, 'task-details-blocked')).toHaveLength(0);
  });

  test('an independent observation in progress is never replaced by an Inspection', async () => {
    startCaptureSession();
    const r = await render();
    await open('sample-task-a');
    expect(nodes(r, 'task-details-capture-busy').length).toBeGreaterThan(0);
    expect(isDisabled(startButton(r)!)).toBe(true);
    await pressStart(r);
    const state = getCaptureState();
    expect(state.kind === 'active' && state.session.assignmentId).toBeFalsy();
  });

  test('an assignment reported In progress is continued and blocks the others', async () => {
    const records: TaskRecords = {
      tasks: [
        { id: 'p', title: 'Synthetic P', type: 'Task' },
        { id: 'q', title: 'Synthetic Q', type: 'Task' },
      ],
      assignments: [
        { workerRef: SAMPLE_SIGNED_IN_WORKER_REF, taskId: 'p', statusLabel: 'In progress' },
        { workerRef: SAMPLE_SIGNED_IN_WORKER_REF, taskId: 'q', statusLabel: 'Assigned' },
      ],
    };
    setTasksSource(createOwnedTasksSource(records, SAMPLE_SIGNED_IN_WORKER_REF));
    const r = await render();
    await open('p');
    expect(texts(r)).toContain(en.tasks.continue);
    expect(isDisabled(startButton(r)!)).toBe(false);
    await back();
    await open('q');
    expect(isDisabled(startButton(r)!)).toBe(true);
    expect(texts(r)).toContain(i18n.t('tasks.blockedBody', { title: 'Synthetic P' }));
  });

  test.each(['Completed', 'Cancelled', 'Something new'])('status "%s" is shown as received and offers no action', async (status) => {
    setTasksSource(
      createOwnedTasksSource(
        { tasks: [{ id: 'p', title: 'Synthetic P', type: 'Task' }], assignments: [{ workerRef: 'me', taskId: 'p', statusLabel: status }] },
        'me',
      ),
    );
    const r = await render();
    await open('p');
    expect(texts(r)).toContain(status);
    expect(startButton(r)).toBeNull();
  });
});
