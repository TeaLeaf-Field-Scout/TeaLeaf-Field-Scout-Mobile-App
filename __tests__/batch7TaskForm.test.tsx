/**
 * @format
 *
 * Batch 7: the Task completion form on the real navigator: validation, photos, finishing into the queue, discard, sign-out and
 * the release behaviour. Synthetic data only; no camera, file or network is real.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import { useAuthStore } from '../src/features/auth/authStore';
import { getTaskPhotoState, taskPhotoTarget } from '../src/features/observations/camera/taskPhotos';
import { setCapturePorts } from '../src/features/observations/capture/ports';
import { getCaptureState, resetCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { LogoutDialog } from '../src/features/profile/components/LogoutDialog';
import { discardLocalWork } from '../src/features/sync/localWork';
import { SyncCenterScreen } from '../src/features/sync/screens/SyncCenterScreen';
import { discardTaskDraft, useTaskDraft } from '../src/features/tasks/completion/taskDraft';
import { SAMPLE_RECORDS, SAMPLE_SIGNED_IN_WORKER_REF } from '../src/features/tasks/mock/sampleTasks';
import { clearStartedTask, useStartedTask } from '../src/features/tasks/startedTask';
import { createOwnedTasksSource, setTasksSource } from '../src/features/tasks/tasksSource';
import { RootNavigator } from '../src/navigation/RootNavigator';
import type { RootStackParamList } from '../src/navigation/types';
import type { StagedPhotoMetadata } from '../src/services/camera/photoMetadata';
import { resetPhotoMetadataStoreForTests } from '../src/services/camera/photoMetadataStore';
import { getSubmissionStore, setSubmissionStore, unavailableSubmissionStore } from '../src/services/sync/submissionStore';

jest.setTimeout(60000);

const ref = createNavigationContainerRef<RootStackParamList>();
type R = ReactTestRenderer.ReactTestRenderer;
let mounted: R | null = null;

const flush = async () => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, 20));
  });
};
const run = async (work: () => void) => {
  await ReactTestRenderer.act(async () => work());
  await flush();
};
async function render(element?: React.ReactElement): Promise<R> {
  await ReactTestRenderer.act(async () => {
    mounted = ReactTestRenderer.create(
      <SafeAreaProvider>
        <NavigationContainer ref={ref}>{element ?? <RootNavigator />}</NavigationContainer>
      </SafeAreaProvider>,
    );
  });
  return mounted!;
}
const nodes = (r: R, id: string) => r.root.findAll(n => n.props.testID === id);
const has = (r: R, id: string) => nodes(r, id).length > 0;
const pressable = (r: R, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`nothing to press: ${id}`);
  return found[found.length - 1];
};
const press = (r: R, id: string) => run(() => pressable(r, id).props.onPress({}));
const type = (r: R, id: string, value: string) =>
  run(() => {
    const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onChangeText === 'function');
    found[found.length - 1].props.onChangeText(value);
  });
const texts = (r: R) => r.root.findAll(n => (n.type as unknown) === 'Text').map(n => n.children.join(''));
const input = (n: number) => `complete-task-input-sample-input-${n}`;

const openDetails = (letter: string) => run(() => (ref.navigate as (...a: unknown[]) => void)('TaskDetails', { taskId: `sample-task-${letter}` }));
async function startTask(r: R, letter: string) {
  await openDetails(letter);
  await press(r, 'task-details-start');
}

let photoNumber = 0;
const photo = (): StagedPhotoMetadata => {
  photoNumber += 1;
  return {
    id: `synthetic-photo-${photoNumber}`,
    uri: `file:///synthetic/photos/staging/synthetic-photo-${photoNumber}.jpg`,
    width: 1440,
    height: 1920,
    sizeBytes: 1000,
    mimeType: 'image/jpeg',
    capturedAt: '2030-01-01T00:00:00.000Z',
    orientation: null,
    isMirrored: null,
    flash: 'off',
  };
};
const takePhotos = (count: number) =>
  run(() => {
    for (let i = 0; i < count; i += 1) taskPhotoTarget.deliver(photo(), taskPhotoTarget.activeSessionId());
  });
const taskPhotoCount = () => {
  const state = getTaskPhotoState();
  return state.kind === 'active' ? state.session.photos.items.length : 0;
};

const requestLocation = jest.fn(async () => ({ kind: 'failed' as const }));

beforeEach(async () => {
  await i18n.changeLanguage('en');
  setSubmissionStore(null);
  setCapturePorts({ location: { requestLocation } });
  requestLocation.mockClear();
  useAuthStore.setState({ signedIn: true });
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    mounted?.unmount();
    mounted = null;
    await new Promise<void>(resolve => setTimeout(resolve, 100));
  });
  discardLocalWork();
  discardTaskDraft();
  clearStartedTask();
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
  setCapturePorts(null);
  setTasksSource(null);
  setSubmissionStore(null);
});

describe('the form', () => {
  test('says the work is lost on close, shows the Division as the only location, and uses no GPS and no pin', async () => {
    const r = await render();
    await startTask(r, 'b');
    expect(texts(r)).toContain(en.tasks.complete.lostTitle);
    expect(texts(r)).toContain(en.tasks.complete.lostBody);
    expect(texts(r)).toContain('Sample division 1');
    expect(texts(r)).toContain(en.tasks.complete.locationNote);
    expect(has(r, input(1))).toBe(true);
    expect(has(r, 'complete-task-photos')).toBe(true);
    expect(has(r, 'complete-task-notes')).toBe(true);
    expect(requestLocation).not.toHaveBeenCalled();
    expect(getCaptureState().kind).toBe('idle');
    expect(r.root.findAll(n => /manual-pin|capture-map|map-pin-picker/.test(String(n.props.testID)))).toHaveLength(0);
  });

  test('finishing with missing items queues nothing and says what is missing; entries are kept', async () => {
    const r = await render();
    await startTask(r, 'b');
    expect(has(r, 'complete-task-problems')).toBe(false);
    await type(r, input(1), '4');
    await takePhotos(2);
    await press(r, 'complete-task-finish');
    expect(has(r, 'complete-task-problems')).toBe(true);
    expect(texts(r)).toContain(en.tasks.complete.inputError);
    expect(texts(r)).toContain('Add 3 more photos.');
    expect(getSubmissionStore().list()).toEqual([]);
    expect(useTaskDraft.getState().answers['sample-input-1']).toBe('4');
    expect(taskPhotoCount()).toBe(2);
    expect(useStartedTask.getState().taskId).toBe('sample-task-b');
    // Each refused tap asks the page to scroll its summary back into view.
    const reveals = () => Math.max(...r.root.findAll(n => typeof n.props.revealEnd === 'number').map(n => n.props.revealEnd));
    expect(reveals()).toBe(1);
    await press(r, 'complete-task-finish');
    expect(reveals()).toBe(2);
  });

  test('a complete form is queued once as version 1, releases the Task and offers no second start', async () => {
    const r = await render();
    await startTask(r, 'b');
    await type(r, input(1), '4');
    await type(r, input(2), '2.5');
    await type(r, 'complete-task-notes', 'Sample note');
    await takePhotos(5);
    const finish = pressable(r, 'complete-task-finish');
    await run(() => {
      finish.props.onPress({});
      finish.props.onPress({});
    });
    const queue = getSubmissionStore().list();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ kind: 'taskCompletion', subjectId: 'sample-task-b' });
    expect(queue[0].revisions).toHaveLength(1);
    expect(queue[0].revisions[0]).toMatchObject({
      version: 1,
      status: 'queued',
      payload: { assignmentId: 'sample-task-b', division: 'Sample division 1', notes: 'Sample note', photoIds: expect.any(Array) },
    });
    expect((queue[0].revisions[0].payload as { photoIds: string[] }).photoIds).toHaveLength(5);
    expect(texts(r)).toContain(en.tasks.complete.queuedTitle);
    expect(useStartedTask.getState().taskId).toBeUndefined();
    expect(useTaskDraft.getState().taskId).toBeUndefined();
    expect(getTaskPhotoState().kind).toBe('idle');
    await run(() => ref.goBack());
    expect(texts(r)).toContain(en.tasks.complete.queuedBody);
    expect(r.root.findAll(n => n.props.testID === 'task-details-queued').length).toBeGreaterThan(0);
    expect(has(r, 'task-details-start')).toBe(false);
    // Another assignment can be started now.
    await run(() => ref.goBack());
    await openDetails('c');
    expect(pressable(r, 'task-details-start').props.disabled).toBeFalsy();
  });

  test('a Task with no photos needed shows no photo section; required notes are enforced', async () => {
    const r = await render();
    await startTask(r, 'c');
    expect(has(r, 'complete-task-photos')).toBe(false);
    await run(() => ref.goBack());
    await run(() => clearStartedTask());
    await run(() => ref.goBack());
    await startTask(r, 'd');
    await press(r, 'complete-task-finish');
    expect(texts(r)).toContain(en.tasks.complete.notesError);
    await type(r, 'complete-task-notes', 'Done');
    await press(r, 'complete-task-finish');
    expect(getSubmissionStore().list()).toHaveLength(1);
  });

  test('photos stop at the cap and a photo can be removed after a confirmation', async () => {
    const r = await render();
    await startTask(r, 'b');
    await takePhotos(10);
    expect(pressable(r, 'complete-task-take-photo').props.disabled).toBe(true);
    expect(() => taskPhotoTarget.deliver(photo(), taskPhotoTarget.activeSessionId())).toThrow(/limitReached/);
    await press(r, 'complete-task-photo-remove-0');
    expect(taskPhotoCount()).toBe(10);
    await press(r, 'remove-photo-dialog-confirm');
    expect(taskPhotoCount()).toBe(9);
    // A Task photo never reaches the observation.
    expect(getCaptureState().kind).toBe('idle');
  });

  test('an unknown requirement mode blocks finishing and shows the value as received', async () => {
    setTasksSource(
      createOwnedTasksSource(
        {
          tasks: [{ ...SAMPLE_RECORDS.tasks[1], requirements: { inputs: [], photosMode: 'Sometimes', notesMode: 'Optional' } }],
          assignments: [{ workerRef: SAMPLE_SIGNED_IN_WORKER_REF, taskId: 'sample-task-b', statusLabel: 'Assigned' }],
        },
        SAMPLE_SIGNED_IN_WORKER_REF,
      ),
    );
    const r = await render();
    await startTask(r, 'b');
    expect(has(r, 'complete-task-blocked-unknownPhotos')).toBe(true);
    expect(texts(r).join(' ')).toContain('Sometimes');
    expect(has(r, 'complete-task-finish')).toBe(false);
  });

  test('discard asks first, then deletes the entries and releases the Task', async () => {
    const r = await render();
    await startTask(r, 'b');
    await type(r, input(1), '4');
    await takePhotos(1);
    await press(r, 'complete-task-discard');
    await press(r, 'complete-task-discard-dialog-cancel');
    expect(taskPhotoCount()).toBe(1);
    await press(r, 'complete-task-discard');
    await press(r, 'complete-task-discard-dialog-confirm');
    expect(ref.getCurrentRoute()?.name).toBe('TaskDetails');
    expect(useStartedTask.getState().taskId).toBeUndefined();
    expect(useTaskDraft.getState().taskId).toBeUndefined();
    expect(getTaskPhotoState().kind).toBe('idle');
    expect(getSubmissionStore().list()).toEqual([]);
  });

  test('a release build (no queue) shows that the form is not available', async () => {
    setSubmissionStore(unavailableSubmissionStore);
    const r = await render();
    await startTask(r, 'b');
    expect(texts(r)).toContain(en.tasks.complete.title);
    expect(has(r, 'complete-task-finish')).toBe(false);
    expect(has(r, input(1))).toBe(false);
  });
});

describe('what the phone holds', () => {
  async function queueTaskC(r: R) {
    await startTask(r, 'c');
    await type(r, 'complete-task-input-sample-input-4', 'yes');
    await press(r, 'complete-task-finish');
  }

  test('Sync Center lists it as waiting and not sent, in place of "nothing to sync"', async () => {
    const r = await render();
    await queueTaskC(r);
    await run(() => (ref.navigate as (...a: unknown[]) => void)('SyncCenter'));
    expect(texts(r)).toContain(en.sync.phoneTitle);
    expect(texts(r)).toContain(en.sync.phoneBody);
    expect(texts(r)).toContain(en.sync.status.queued);
    expect(texts(r)).toContain('Version 1');
    expect(has(r, 'sync-unavailable')).toBe(false);
  });

  test('with an empty queue Sync Center is unchanged', async () => {
    const r = await render(<SyncCenterScreen />);
    await flush();
    expect(has(r, 'sync-unavailable')).toBe(true);
    expect(has(r, 'sync-phone-queue')).toBe(false);
  });

  test('sign-out warns, needs a second confirmation, and then deletes entries and the queue', async () => {
    const r = await render();
    await queueTaskC(r);
    await act(() => mounted!.unmount());
    const dialog = await render(<LogoutDialog visible onCancel={() => {}} testID="out" />);
    expect(texts(dialog)).toContain(en.profile.logoutUnsentWorkTitle);
    expect(texts(dialog)).toContain(en.profile.logoutUnsentWorkBody);
    await press(dialog, 'out-discard');
    expect(useAuthStore.getState().signedIn).toBe(true);
    expect(getSubmissionStore().list()).toHaveLength(1);
    await press(dialog, 'out-confirm');
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(getSubmissionStore().list()).toEqual([]);
    expect(useTaskDraft.getState().taskId).toBeUndefined();
  });

  test('with nothing on the phone the sign-out dialog is the ordinary one', async () => {
    const dialog = await render(<LogoutDialog visible onCancel={() => {}} testID="out" />);
    expect(texts(dialog)).toContain(en.profile.logoutTitle);
    expect(has(dialog, 'out-discard')).toBe(false);
  });
});

const act = (work: () => void) => ReactTestRenderer.act(async () => work());
