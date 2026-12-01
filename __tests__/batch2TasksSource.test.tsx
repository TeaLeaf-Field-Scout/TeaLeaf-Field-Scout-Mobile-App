/**
 * @format
 *
 * Batch 2, item 2: the labelled sample Tasks source is for debug builds only. In a release build with no Tasks service the tabs say
 * "No tasks available yet". `__DEV__` is switched per test (the source reads it when it is first asked for).
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { TaskDetailsScreen } from '../src/features/tasks/screens/TaskDetailsScreen';
import { TasksScreen } from '../src/features/tasks/screens/TasksScreen';
import { getTasksSource, isTasksSampleActive, setTasksSource, unavailableTasksSource } from '../src/features/tasks/tasksSource';
import type { TasksSource } from '../src/features/tasks/tasksSource';
import { useAppStore } from '../src/store';
import { createTestRenderer, hostElements } from '../test-utils/render';

jest.setTimeout(60000);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => {} }),
  useRoute: () => ({ params: { taskId: 'sample-task-a' } }),
}));

const globals = globalThis as unknown as { __DEV__: boolean };
const realDev = globals.__DEV__;
const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 8; i += 1) await ReactTestRenderer.act(async () => Promise.resolve());
};
const render = async (element: React.ReactElement): Promise<Renderer> => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
// One per card: the status chip inside a card has the card's testID with an `-assignment` suffix.
const rows = (r: Renderer) =>
  r.root.findAll(n => /^task-row-(?!.*-assignment$)/.test(String(n.props.testID ?? '')) && typeof n.type === 'string');

afterEach(async () => {
  globals.__DEV__ = realDev;
  setTasksSource(null);
  await t.unmountAll();
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});

describe('debug build (__DEV__ true)', () => {
  beforeEach(() => {
    globals.__DEV__ = true;
    setTasksSource(null);
  });

  test('the default source is the labelled sample: four sample assignments and the banner', async () => {
    expect(isTasksSampleActive()).toBe(true);
    const result = await getTasksSource().listMyTasks();
    expect(result.kind).toBe('loaded');
    const r = await render(<TasksScreen />);
    expect(has(r, 'tasks-sample-banner')).toBe(true);
    expect(rows(r)).toHaveLength(4);
    expect(has(r, 'tasks-unavailable')).toBe(false);
  });

  test('Task Details shows the sample task and its banner', async () => {
    const r = await render(<TaskDetailsScreen />);
    expect(has(r, 'task-details-sample-banner')).toBe(true);
    expect(has(r, 'task-details-task')).toBe(true);
  });
});

describe('release build (__DEV__ false)', () => {
  beforeEach(() => {
    globals.__DEV__ = false;
    setTasksSource(null);
  });

  test('the default source is "unavailable": no sample tasks ever, and the sample banner is not active', async () => {
    expect(getTasksSource()).toBe(unavailableTasksSource);
    expect(isTasksSampleActive()).toBe(false);
    expect(await getTasksSource().listMyTasks()).toEqual({ kind: 'unavailable' });
    expect(await getTasksSource().getMyTask('sample-task-a')).toEqual({ kind: 'unavailable' });
  });

  test('My Tasks says "No tasks available yet", shows no task row and no sample banner', async () => {
    const r = await render(<TasksScreen />);
    expect(has(r, 'tasks-unavailable')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.tasks.unavailableTitle, en.tasks.unavailableBody]));
    expect(en.tasks.unavailableTitle).toBe('No tasks available yet');
    expect(rows(r)).toHaveLength(0);
    expect(has(r, 'tasks-sample-banner')).toBe(false);
    expect(texts(r).join(' ')).not.toMatch(/Sample task/i);
    expect(has(r, 'tasks-empty')).toBe(false); // not the same as "no assigned tasks"
  });

  test('Task Details says the same and invents nothing', async () => {
    const r = await render(<TaskDetailsScreen />);
    expect(has(r, 'task-details-unavailable')).toBe(true);
    expect(has(r, 'task-details-task')).toBe(false);
    expect(has(r, 'task-details-sample-banner')).toBe(false);
    expect(texts(r).join(' ')).not.toMatch(/Sample task/i);
  });

  test('a registered real source still replaces the default (the approved adapter later), and then the banner stays off', async () => {
    const source: TasksSource = {
      async listMyTasks() {
        return { kind: 'loaded', tasks: [{ task: { id: 'x1', title: 'Synthetic task X' }, assignment: { taskId: 'x1' } }] };
      },
      async getMyTask() {
        return { kind: 'notFound' };
      },
    };
    setTasksSource(source);
    expect(isTasksSampleActive()).toBe(false);
    const r = await render(<TasksScreen />);
    expect(rows(r)).toHaveLength(1);
    expect(has(r, 'tasks-unavailable')).toBe(false);
    expect(has(r, 'tasks-sample-banner')).toBe(false);
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('%s: the unavailable message is translated', async (language, bundle) => {
    expect(bundle.tasks.unavailableTitle).not.toBe(en.tasks.unavailableTitle);
    expect(bundle.tasks.unavailableBody).not.toBe(en.tasks.unavailableBody);
    await ReactTestRenderer.act(async () => {
      useAppStore.getState().setLanguage(language);
      await i18n.changeLanguage(language);
    });
    const r = await render(<TasksScreen />);
    expect(texts(r)).toContain(bundle.tasks.unavailableTitle);
  });
});
