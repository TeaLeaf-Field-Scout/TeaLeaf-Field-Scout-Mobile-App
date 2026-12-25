import { createDraftAutosave } from '../src/features/observations/capture/draftAutosave';
import { restoreDraft } from '../src/features/observations/capture/draftSessionCodec';
import type { AutosaveDeps } from '../src/features/observations/capture/draftAutosave';
import { startTaskPhotos, taskPhotoTarget } from '../src/features/observations/camera/taskPhotos';
import { setDraftStores } from '../src/services/drafts/draftStoreHolder';
import type { DraftStore, PersistedDraft, WriteOutcome } from '../src/services/drafts/draftTypes';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { InMemoryDraftStores } from '../test-utils/InMemoryDraftStores';
import { addPhoto, createCaptureStore, metaFor, photoFileOf, photoIdOf, SESSION_ID, startSession, tick } from '../test-utils/sessionFixtures';

/** Everything the autosave touches, replaced by controllable fakes: the capture store, timers, the draft store and the files. */
function harness(options: { persistence?: boolean; holdSaves?: boolean } = {}) {
  const capture = createCaptureStore();
  const fs = new FakeCameraFs();
  const inner = new InMemoryDraftStores();
  const calls: string[] = [];
  const held: Array<() => void> = [];
  const releaseOne = () => held.shift()?.();
  let hold = options.holdSaves ?? false;
  let forced: WriteOutcome | null = null;

  const drafts: DraftStore = {
    save: async (draft: PersistedDraft) => {
      calls.push(`save:${draft.step}:${draft.photos.length}`);
      if (hold) await new Promise<void>(resolve => held.push(resolve));
      if (forced) {
        const outcome = forced;
        forced = null;
        return outcome;
      }
      return inner.draftStore.save(draft);
    },
    load: id => inner.draftStore.load(id),
    list: () => inner.draftStore.list(),
    discard: async id => {
      calls.push(`discard:${id.slice(0, 4)}`);
      if (hold) await new Promise<void>(resolve => held.push(resolve));
      return inner.draftStore.discard(id);
    },
  };
  setDraftStores({ drafts, photos: inner.photoStore });

  const timers: Array<{ id: number; run: () => void; ms: number }> = [];
  let timerId = 0;
  const background: Array<(background: boolean) => void> = [];
  const metaById = new Map<string, ReturnType<typeof metaFor>>();
  let persistence = options.persistence ?? true;

  const deps: AutosaveDeps = {
    getState: capture.getState,
    subscribe: capture.subscribe,
    getDraftStore: () => drafts,
    loadFs: () => ({ ok: true, value: fs }),
    persistenceEnabled: () => persistence,
    metadataOf: id => metaById.get(id),
    now: () => 1_900_000_000_000,
    setTimer: (run, ms) => {
      const id = ++timerId;
      timers.push({ id, run, ms });
      return id;
    },
    clearTimer: handle => {
      const at = timers.findIndex(t => t.id === handle);
      if (at >= 0) timers.splice(at, 1);
    },
    subscribeBackground: listener => {
      background.push(listener);
      return () => undefined;
    },
    debounceMs: 600,
  };
  const autosave = createDraftAutosave(deps);
  autosave.start();

  const settle = async () => {
    for (let i = 0; i < 20; i++) await new Promise<void>(resolve => setTimeout(resolve, 0));
  };
  return {
    capture,
    fs,
    inner,
    drafts,
    autosave,
    calls,
    timers,
    settle,
    hold: (on: boolean) => (hold = on),
    releaseOne,
    forceNext: (outcome: WriteOutcome) => (forced = outcome),
    goBackground: () => background.forEach(listener => listener(true)),
    runTimer: () => timers.shift()?.run(),
    setPersistence: (on: boolean) => (persistence = on),
    addPhoto: (n: number) => {
      metaById.set(photoIdOf(n), metaFor(fs, n));
      addPhoto(capture, fs, n);
    },
    setNotes: (notes: string) => capture.dispatch({ type: 'detailsChanged', patch: { notes }, now: tick() }),
    goToStep: (step: 'location' | 'photos' | 'details') => capture.dispatch({ type: 'goToStep', step, now: tick() }),
  };
}

type Harness = ReturnType<typeof harness>;
const savedDraft = async (h: Harness) => h.inner.draftStore.load(SESSION_ID);

afterEach(() => {
  setDraftStores(null);
});

describe('what triggers a save', () => {
  test('persistence off: nothing is saved, no timer is set, the status says off', async () => {
    const h = harness({ persistence: false });
    startSession(h.capture);
    h.addPhoto(1);
    h.setNotes('x');
    await h.settle();
    expect(h.calls).toEqual([]);
    expect(h.timers).toHaveLength(0);
    expect(h.autosave.status()).toEqual({ kind: 'off' });
  });

  test('a freshly started, untouched session is not saved', async () => {
    const h = harness();
    startSession(h.capture);
    await h.settle();
    expect(h.calls).toEqual([]);
    expect(h.autosave.status()).toEqual({ kind: 'none' });
  });

  test('an ordinary change waits for a quiet moment and is saved once', async () => {
    const h = harness();
    startSession(h.capture);
    h.goToStep('location'); // immediate: first real content
    await h.settle();
    h.calls.length = 0;
    h.setNotes('a'); // not a step or photo change
    expect(h.calls).toEqual([]);
    expect(h.timers).toHaveLength(1);
    expect(h.autosave.status()).toEqual({ kind: 'pending' });
    h.runTimer();
    await h.settle();
    expect(h.calls).toEqual(['save:location:0']);
    expect(h.autosave.status()).toMatchObject({ kind: 'saved' });
  });

  test('many quick changes are coalesced into ONE save of the latest state', async () => {
    const h = harness();
    startSession(h.capture);
    h.goToStep('location');
    h.goToStep('photos');
    h.goToStep('details');
    await h.settle();
    h.calls.length = 0;
    for (const notes of ['a', 'ab', 'abc', 'abcd', 'abcde']) h.setNotes(notes);
    expect(h.timers).toHaveLength(1); // each change replaced the timer
    h.runTimer();
    await h.settle();
    expect(h.calls).toHaveLength(1);
    const loaded = await savedDraft(h);
    expect(loaded.status === 'found' && JSON.parse(loaded.draft.sessionJson).details.notes).toBe('abcde');
  });

  test.each([
    ['a step change', (h: Harness) => h.goToStep('location')],
    ['a photo added', (h: Harness) => h.addPhoto(1)],
  ])('%s is saved at once, with no delay', async (_name, act) => {
    const h = harness();
    startSession(h.capture);
    act(h);
    expect(h.calls).toHaveLength(1);
    expect(h.timers).toHaveLength(0);
    await h.settle();
    expect((await savedDraft(h)).status).toBe('found');
  });

  test('a photo removed or replaced is saved at once', async () => {
    const h = harness();
    startSession(h.capture);
    h.addPhoto(1);
    h.addPhoto(2);
    await h.settle();
    h.calls.length = 0;
    h.capture.dispatch({ type: 'photoRemoved', photoId: photoIdOf(1), now: tick() });
    expect(h.calls).toEqual(['save:start:1']);
    h.fs.stage(photoFileOf(3));
    h.capture.dispatch({ type: 'photoReplaced', photoId: photoIdOf(2), photo: { id: photoIdOf(3), uri: h.fs.uriOf(photoFileOf(3)) }, now: tick() });
    expect(h.calls).toEqual(['save:start:1', 'save:start:1']);
    expect(h.timers).toHaveLength(0);
  });

  test('going to the background saves the waiting change now, without waiting for the timer', async () => {
    const h = harness();
    startSession(h.capture);
    h.goToStep('location');
    await h.settle();
    h.calls.length = 0;
    h.setNotes('typed just before leaving');
    expect(h.calls).toEqual([]);
    h.goBackground();
    expect(h.calls).toEqual(['save:location:0']);
    expect(h.timers).toHaveLength(0); // the pending timer was cancelled by the save
    await h.settle();
    const loaded = await savedDraft(h);
    expect(loaded.status === 'found' && JSON.parse(loaded.draft.sessionJson).details.notes).toBe('typed just before leaving');
  });

  test('a change that leaves the saved content unchanged writes nothing', async () => {
    const h = harness();
    startSession(h.capture);
    h.goToStep('location');
    await h.settle();
    h.calls.length = 0;
    await h.autosave.flush();
    await h.autosave.flush();
    expect(h.calls).toEqual([]);
  });
});

describe('"saved" is claimed only after the commit', () => {
  test('while the write is in flight the status is saving, never saved; saved appears after it commits', async () => {
    const h = harness({ holdSaves: true });
    startSession(h.capture);
    h.addPhoto(1);
    await h.settle();
    expect(h.autosave.status()).toEqual({ kind: 'saving' });
    expect((await savedDraft(h)).status).toBe('notFound');
    h.releaseOne();
    await h.settle();
    expect(h.autosave.status()).toMatchObject({ kind: 'saved' });
    expect((await savedDraft(h)).status).toBe('found');
  });

  test('a newer change made while the write was in flight keeps the status at pending', async () => {
    const h = harness({ holdSaves: true });
    startSession(h.capture);
    h.addPhoto(1);
    h.setNotes('newer'); // timer pending
    h.releaseOne();
    await h.settle();
    expect(h.autosave.status()).toEqual({ kind: 'pending' });
  });

  test('every outcome that is not a commit is reported, never shown as saved', async () => {
    for (const [outcome, expected] of [
      [{ status: 'unavailable' }, 'unavailable'],
      [{ status: 'storageFull' }, 'storageFull'],
      [{ status: 'failed' }, 'failed'],
    ] as const) {
      const h = harness();
      startSession(h.capture);
      h.forceNext(outcome);
      h.addPhoto(1);
      await h.settle();
      expect(h.autosave.status().kind).toBe(expected);
      expect((await savedDraft(h)).status).toBe('notFound'); // nothing was written, and nothing claims it was
    }
  });

  test('after a failure the change is not dropped: the next change tries again and then commits', async () => {
    const h = harness();
    startSession(h.capture);
    h.forceNext({ status: 'storageFull' });
    h.addPhoto(1);
    await h.settle();
    expect(h.autosave.status().kind).toBe('storageFull');
    h.goToStep('location'); // a later change retries with the latest state
    await h.settle();
    expect(h.autosave.status()).toMatchObject({ kind: 'saved' });
    const loaded = await savedDraft(h);
    expect(loaded.status === 'found' && loaded.draft.photos).toHaveLength(1);
    // flush retries too
    const h2 = harness();
    startSession(h2.capture);
    h2.forceNext({ status: 'unavailable' });
    h2.addPhoto(1);
    await h2.settle();
    await h2.autosave.flush();
    expect(h2.autosave.status()).toMatchObject({ kind: 'saved' });
  });

  test('a write that rejects is reported as failed and does not break later saves', async () => {
    const h = harness();
    startSession(h.capture);
    const original = h.inner.draftStore.save;
    h.inner.draftStore.save = async () => {
      throw new Error('store exploded');
    };
    h.addPhoto(1);
    await h.settle();
    expect(h.autosave.status().kind).toBe('failed');
    h.inner.draftStore.save = original;
    h.goToStep('location');
    await h.settle();
    expect(h.autosave.status().kind).toBe('saved');
  });
});

describe('order: the row commits first, then files are released through the choke point', () => {
  test('a removed photo file is deleted only AFTER the save that drops its row has committed', async () => {
    const h = harness();
    startSession(h.capture);
    h.addPhoto(1);
    h.addPhoto(2);
    await h.settle();
    h.hold(true);
    h.capture.dispatch({ type: 'photoRemoved', photoId: photoIdOf(1), now: tick() });
    await h.settle();
    expect(h.fs.has(photoFileOf(1))).toBe(true); // the write is still in flight: the row still references the file
    h.hold(false);
    h.releaseOne();
    await h.settle();
    expect(h.fs.has(photoFileOf(1))).toBe(false);
    expect(h.fs.has(photoFileOf(2))).toBe(true);
    expect(h.fs.unlinked).toEqual([h.fs.pathOf(photoFileOf(1))]);
  });

  test('if the write that drops the row does NOT commit, no file is released', async () => {
    const h = harness();
    startSession(h.capture);
    h.addPhoto(1);
    h.addPhoto(2);
    await h.settle();
    h.forceNext({ status: 'storageFull' });
    h.capture.dispatch({ type: 'photoRemoved', photoId: photoIdOf(1), now: tick() });
    await h.settle();
    expect(h.fs.has(photoFileOf(1))).toBe(true);
    expect(h.fs.unlinked).toEqual([]);
    const loaded = await savedDraft(h);
    expect(loaded.status === 'found' && loaded.draft.photos.map(p => p.fileName)).toEqual([photoFileOf(1), photoFileOf(2)]);
  });

  test('saves reach the store in the order they were asked, each with the state of its moment', async () => {
    const h = harness({ holdSaves: true });
    startSession(h.capture);
    h.addPhoto(1);
    h.addPhoto(2);
    h.addPhoto(3);
    expect(h.calls).toEqual(['save:start:1', 'save:start:2', 'save:start:3']);
    h.hold(false);
    h.releaseOne();
    h.releaseOne();
    h.releaseOne();
    await h.settle();
    const loaded = await savedDraft(h);
    expect(loaded.status === 'found' && loaded.draft.photos).toHaveLength(3);
  });
});

describe('the end of a session: reset keeps the draft, only Discard removes it', () => {
  async function savedSession() {
    const h = harness();
    startSession(h.capture);
    h.addPhoto(1);
    h.addPhoto(2);
    await h.settle();
    h.calls.length = 0;
    return h;
  }

  test('reset (sign-out, teardown) saves the last state and NEVER discards the draft or deletes its files', async () => {
    const h = await savedSession();
    h.setNotes('typed before the reset'); // pending change
    h.capture.dispatch({ type: 'reset' });
    await h.settle();
    expect(h.calls).toEqual(['save:start:2']); // the final save, no discard
    expect(h.timers).toHaveLength(0);
    const loaded = await savedDraft(h);
    expect(loaded.status === 'found' && JSON.parse(loaded.draft.sessionJson).details.notes).toBe('typed before the reset');
    expect(h.fs.names()).toEqual([photoFileOf(1), photoFileOf(2)]);
    expect(h.fs.unlinked).toEqual([]);
  });

  test('Discard removes the draft first, and only then releases its files', async () => {
    const h = await savedSession();
    h.hold(true);
    h.capture.dispatch({ type: 'discard', now: tick() });
    await h.settle();
    expect(h.calls).toEqual(['discard:1111']);
    expect(h.fs.names()).toEqual([photoFileOf(1), photoFileOf(2)]); // the draft row still exists: nothing deleted yet
    h.hold(false);
    h.releaseOne();
    await h.settle();
    expect((await savedDraft(h)).status).toBe('notFound');
    expect(h.fs.names()).toEqual([]);
    expect(h.autosave.status()).toEqual({ kind: 'none' });
  });

  test('a Discard that cannot commit leaves the draft saved and deletes nothing, and says so', async () => {
    const h = await savedSession();
    h.inner.failNextWrite('storageFull');
    h.capture.dispatch({ type: 'discard', now: tick() });
    await h.settle();
    expect(h.autosave.status().kind).toBe('storageFull');
    expect((await savedDraft(h)).status).toBe('found');
    expect(h.fs.names()).toEqual([photoFileOf(1), photoFileOf(2)]);
  });

  test('Discard of a session that was never saved is harmless', async () => {
    const h = harness();
    startSession(h.capture);
    h.capture.dispatch({ type: 'discard', now: tick() });
    await h.settle();
    expect(h.calls).toEqual([]); // blank: nothing was ever saved, nothing to discard
  });
});

describe('restored sessions and Task flows', () => {
  test('adopt: a restored session is not written again unchanged, and a missing photo stays missing', async () => {
    const h = harness();
    startSession(h.capture);
    h.addPhoto(1);
    h.addPhoto(2);
    await h.settle();
    h.capture.dispatch({ type: 'reset' });
    await h.settle();
    h.calls.length = 0;
    const loaded = await savedDraft(h);
    expect(loaded.status).toBe('found');
    const restored = loaded.status === 'found' ? restoreDraft(loaded.draft, name => h.fs.uriOf(name)) : null;
    if (!restored || !restored.ok) throw new Error('restore failed');
    h.autosave.adopt(restored.session, [photoIdOf(2)]);
    h.capture.dispatch({ type: 'restore', session: restored.session });
    await h.settle();
    expect(h.calls).toEqual([]); // nothing changed, nothing written
    h.setNotes('after resume');
    h.runTimer();
    await h.settle();
    const after = await savedDraft(h);
    expect(after.status === 'found' && after.draft.photos.map(p => p.fileState)).toEqual(['present', 'missing']);
  });

  test('handedOff (outbox hand-off): the draft is never saved or discarded again, even by a pending change or the session ending', async () => {
    const h = harness();
    startSession(h.capture);
    h.addPhoto(1);
    await h.settle();
    const state = h.capture.getState();
    const id = state.kind === 'active' ? state.session.id : '';
    h.calls.length = 0;
    h.setNotes('typed just before the hand-off'); // a debounced save is now pending
    h.autosave.handedOff(id);
    h.runTimer();
    h.setNotes('typed after the hand-off');
    h.runTimer();
    h.capture.dispatch({ type: 'discard', now: tick() });
    await h.settle();
    expect(h.calls).toEqual([]); // no ghost save, no discard of rows that now belong to the outbox
    expect(h.autosave.status()).toEqual({ kind: 'none' });
  });

  test('Task photos and the Task flow never reach the draft store', async () => {
    const h = harness();
    startSession(h.capture); // an observation exists but is blank
    startTaskPhotos(10);
    const sessionId = taskPhotoTarget.activeSessionId();
    const taskFs = new FakeCameraFs();
    taskFs.stage('ph_t_1.jpg');
    taskPhotoTarget.deliver({ ...metaFor(taskFs, 1), id: 'task-photo-1', uri: taskFs.uriOf('ph_t_1.jpg') }, sessionId);
    await h.settle();
    expect(h.calls).toEqual([]);
    expect((await h.drafts.list()).status).toBe('loaded');
    const listed = await h.drafts.list();
    expect(listed.status === 'loaded' && listed.drafts).toEqual([]);
  });

  test('stop() unsubscribes: later changes are ignored', async () => {
    const h = harness();
    startSession(h.capture);
    h.autosave.stop();
    h.addPhoto(1);
    await h.settle();
    expect(h.calls).toEqual([]);
    expect(SESSION_ID).toBeTruthy();
  });
});
