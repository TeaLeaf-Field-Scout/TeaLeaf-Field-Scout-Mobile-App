/**
 * @format
 *
 * Step 3, Image Quality Check, phase 2: the check RUNNER against the real in-memory capture session. The port is a
 * test-local stand-in whose answers the test controls, so removal, replacement, a new session and cancellation can happen
 * while a check is "in flight".
 */
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../capture/useCaptureSession';
import { outcomeOfCheck, startPhotoChecks } from '../capture/photoCheckRunner';
import type { PhotoCheckPort, PhotoCheckResult, PhotoCheckSignal } from '../capture/ports';
import { passedReport, reportOf } from '../../../../test-utils/photoCheckFixtures';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const uriOf = (id: string) => `file:///photos/${id}.jpg`;
const completed = (outcome: Parameters<typeof reportOf>[0] = 'passed'): PhotoCheckResult => ({ kind: 'completed', report: reportOf(outcome) });
const flush = async () => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

function addPhotos(...ids: string[]) {
  ids.forEach((id, i) => dispatchCapture({ type: 'photoAdded', photo: { id, uri: uriOf(id) }, now: 10 + i }));
}
function session() {
  const state = getCaptureState();
  if (state.kind !== 'active') throw new Error('expected an active session');
  return state.session;
}
const checkOf = (id: string) => session().checks[id];
const outcomeFor = (id: string) => outcomeOfCheck(checkOf(id));

/** A port that records its calls and answers from a per-photo table (or a deferred the test resolves later). */
function recordingPort(answers: Record<string, PhotoCheckResult | Deferred<PhotoCheckResult>> = {}) {
  const calls: { id: string; uri: string; signal?: PhotoCheckSignal }[] = [];
  const port: PhotoCheckPort = {
    checkPhoto: (id, uri, signal) => {
      calls.push({ id, uri, signal });
      const answer = answers[id] ?? completed('passed');
      return 'promise' in answer ? answer.promise : Promise.resolve(answer);
    },
  };
  return { port, calls };
}

beforeEach(() => {
  resetCaptureSession();
  startCaptureSession();
});
afterAll(() => resetCaptureSession());

describe('running the check over the photos', () => {
  test('checks every unchecked photo, one at a time and in the session order, and records each answer against its own id', async () => {
    addPhotos('a', 'b', 'c');
    const { port, calls } = recordingPort({ a: completed('passed'), b: completed('failed'), c: completed('needsImprovement') });
    const summary = await startPhotoChecks({ port }).done;
    expect(calls.map(c => c.id)).toEqual(['a', 'b', 'c']);
    expect(calls.map(c => c.uri)).toEqual([uriOf('a'), uriOf('b'), uriOf('c')]);
    expect(summary).toEqual({ recorded: 3, skipped: 0, cancelled: false });
    expect([outcomeFor('a'), outcomeFor('b'), outcomeFor('c')]).toEqual(['passed', 'failed', 'needsImprovement']);
  });

  test('never has two photos in flight at once', async () => {
    addPhotos('a', 'b');
    const first = deferred<PhotoCheckResult>();
    const second = deferred<PhotoCheckResult>();
    const { port, calls } = recordingPort({ a: first, b: second });
    const run = startPhotoChecks({ port });
    await flush();
    expect(calls.map(c => c.id)).toEqual(['a']);
    expect(checkOf('a')).toEqual({ kind: 'running' });
    expect(checkOf('b')).toBeUndefined();
    first.resolve(completed('passed'));
    await flush();
    expect(calls.map(c => c.id)).toEqual(['a', 'b']);
    second.resolve(completed('passed'));
    await run.done;
    expect([outcomeFor('a'), outcomeFor('b')]).toEqual(['passed', 'passed']);
  });

  test('handles many photos with no maximum', async () => {
    const ids = Array.from({ length: 25 }, (_, i) => `p${i}`);
    addPhotos(...ids);
    const { port, calls } = recordingPort();
    const summary = await startPhotoChecks({ port }).done;
    expect(calls).toHaveLength(25);
    expect(summary.recorded).toBe(25);
    expect(ids.every(id => outcomeFor(id) === 'passed')).toBe(true);
  });

  test('by default only photos with no check state are checked; explicit ids retry any photo', async () => {
    addPhotos('a', 'b');
    await startPhotoChecks({ port: recordingPort({ a: { kind: 'failed' }, b: completed('passed') }).port }).done;
    expect(outcomeFor('a')).toBe('unableToCheck');
    const again = recordingPort();
    expect((await startPhotoChecks({ port: again.port }).done).recorded).toBe(0);
    expect(again.calls).toHaveLength(0);
    const retry = recordingPort({ a: completed('needsImprovement') });
    await startPhotoChecks({ port: retry.port, photoIds: ['a'] }).done;
    expect(retry.calls.map(c => c.id)).toEqual(['a']);
    expect(outcomeFor('a')).toBe('needsImprovement');
    expect(outcomeFor('b')).toBe('passed');
  });

  test('explicit ids that do not exist, or repeat, are ignored', async () => {
    addPhotos('a');
    const { port, calls } = recordingPort();
    await startPhotoChecks({ port, photoIds: ['zzz', 'a', 'a'] }).done;
    expect(calls.map(c => c.id)).toEqual(['a']);
  });

  test('a photo that is already being checked is skipped, so one photo is never checked twice at once', async () => {
    addPhotos('a');
    const slow = deferred<PhotoCheckResult>();
    const first = recordingPort({ a: slow });
    const run1 = startPhotoChecks({ port: first.port });
    await flush();
    const second = recordingPort();
    const summary2 = await startPhotoChecks({ port: second.port, photoIds: ['a'] }).done;
    expect(second.calls).toHaveLength(0);
    expect(summary2.skipped).toBe(1);
    slow.resolve(completed('passed'));
    await run1.done;
    expect(outcomeFor('a')).toBe('passed');
  });

  test('with no active session nothing runs and nothing throws', async () => {
    resetCaptureSession();
    const { port, calls } = recordingPort();
    const summary = await startPhotoChecks({ port }).done;
    expect(calls).toHaveLength(0);
    expect(summary).toEqual({ recorded: 0, skipped: 0, cancelled: false });
  });

  test('uses the registered port when none is given (the default answers unavailable, which is unable to check)', async () => {
    addPhotos('a');
    await startPhotoChecks().done;
    expect(outcomeFor('a')).toBe('unableToCheck');
    expect(checkOf('a')).toEqual({ kind: 'unavailable' });
  });
});

describe('a failure is never a pass', () => {
  test.each([
    ['unavailable', { kind: 'unavailable' }],
    ['deviceUnavailable', { kind: 'deviceUnavailable' }],
    ['failed', { kind: 'failed' }],
  ] as const)('a %s answer is recorded and reads as unable to check', async (_name, answer) => {
    addPhotos('a');
    await startPhotoChecks({ port: recordingPort({ a: answer }).port }).done;
    expect(outcomeFor('a')).toBe('unableToCheck');
  });

  test('a port that rejects is recorded as failed, the run continues with the next photo, and the run never rejects', async () => {
    addPhotos('a', 'b');
    const port: PhotoCheckPort = {
      checkPhoto: async id => {
        if (id === 'a') throw new Error('native blew up');
        return completed('passed');
      },
    };
    const summary = await startPhotoChecks({ port }).done;
    expect(checkOf('a')).toEqual({ kind: 'failed' });
    expect(outcomeFor('b')).toBe('passed');
    expect(summary.recorded).toBe(2);
  });

  test('a port that throws synchronously is recorded as failed', async () => {
    addPhotos('a');
    const port: PhotoCheckPort = {
      checkPhoto: () => {
        throw new Error('sync');
      },
    };
    await startPhotoChecks({ port }).done;
    expect(checkOf('a')).toEqual({ kind: 'failed' });
  });

  test.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'completed'],
    ['an unknown kind', { kind: 'maybe' }],
    ['completed with no report', { kind: 'completed' }],
    ['completed with an opaque text report (the old shape)', { kind: 'completed', report: { outcomeLabel: 'Passed' } }],
    ['completed with an unknown outcome', { kind: 'completed', report: { ...passedReport(), outcome: 'great' } }],
    ['completed with no criteria', { kind: 'completed', report: { ...passedReport(), criteria: [] } }],
    ['completed with no thresholds version', { kind: 'completed', report: { ...passedReport(), thresholdsVersion: undefined } }],
  ])('%s is recorded as failed, never as a pass', async (_name, answer) => {
    addPhotos('a');
    await startPhotoChecks({ port: { checkPhoto: async () => answer as PhotoCheckResult } }).done;
    expect(checkOf('a')).toEqual({ kind: 'failed' });
    expect(outcomeFor('a')).toBe('unableToCheck');
  });

  test('an unable-to-check report from the adapter is kept as it is (not turned into anything better)', async () => {
    addPhotos('a');
    await startPhotoChecks({ port: recordingPort({ a: completed('unableToCheck') }).port }).done;
    expect(outcomeFor('a')).toBe('unableToCheck');
  });
});

describe('removal, replacement and a new session while a check is running', () => {
  test('removing the photo during its check drops the answer and leaves the others alone', async () => {
    addPhotos('a', 'b');
    const slow = deferred<PhotoCheckResult>();
    const { port, calls } = recordingPort({ a: slow });
    const run = startPhotoChecks({ port });
    await flush();
    dispatchCapture({ type: 'photoRemoved', photoId: 'a', now: 20 });
    slow.resolve(completed('passed'));
    const summary = await run.done;
    expect(session().photos.items.map(p => p.id)).toEqual(['b']);
    expect(session().checks.a).toBeUndefined();
    expect(outcomeFor('b')).toBe('passed');
    expect(calls.map(c => c.id)).toEqual(['a', 'b']);
    expect(summary.skipped).toBe(1);
  });

  test('replacing the photo during its check (same id, new picture) drops the old answer: the new picture is not checked', async () => {
    addPhotos('a');
    const slow = deferred<PhotoCheckResult>();
    const run = startPhotoChecks({ port: recordingPort({ a: slow }).port });
    await flush();
    dispatchCapture({ type: 'photoReplaced', photoId: 'a', photo: { id: 'a', uri: uriOf('a-retake') }, now: 20 });
    slow.resolve(completed('failed'));
    await run.done;
    expect(session().photos.items[0].uri).toBe(uriOf('a-retake'));
    expect(checkOf('a')).toBeUndefined();
    expect(outcomeFor('a')).toBe('notChecked');
  });

  test('replacing the photo with a NEW id during its check also leaves no stray result', async () => {
    addPhotos('a');
    const slow = deferred<PhotoCheckResult>();
    const run = startPhotoChecks({ port: recordingPort({ a: slow }).port });
    await flush();
    dispatchCapture({ type: 'photoReplaced', photoId: 'a', photo: { id: 'a2', uri: uriOf('a2') }, now: 20 });
    slow.resolve(completed('passed'));
    await run.done;
    expect(session().checks).toEqual({});
  });

  test('the retaken picture can then be checked on its own', async () => {
    addPhotos('a');
    dispatchCapture({ type: 'photoReplaced', photoId: 'a', photo: { id: 'a', uri: uriOf('a-retake') }, now: 20 });
    const { port, calls } = recordingPort({ a: completed('needsImprovement') });
    await startPhotoChecks({ port }).done;
    expect(calls[0].uri).toBe(uriOf('a-retake'));
    expect(outcomeFor('a')).toBe('needsImprovement');
  });

  test('a photo replaced BEFORE its turn is checked at its new reference, not the one the run started with', async () => {
    addPhotos('a', 'b');
    const slow = deferred<PhotoCheckResult>();
    const { port, calls } = recordingPort({ a: slow });
    const run = startPhotoChecks({ port });
    await flush();
    dispatchCapture({ type: 'photoReplaced', photoId: 'b', photo: { id: 'b', uri: uriOf('b-retake') }, now: 20 });
    slow.resolve(completed('passed'));
    await run.done;
    // The run took its targets at the start, so 'b' (now another picture) is skipped rather than checked under a stale reference.
    expect(calls.map(c => c.uri)).toEqual([uriOf('a')]);
    expect(checkOf('b')).toBeUndefined();
  });

  test('discarding the session during a check: the answer reaches nobody and the next session starts clean', async () => {
    addPhotos('a');
    const slow = deferred<PhotoCheckResult>();
    const run = startPhotoChecks({ port: recordingPort({ a: slow }).port });
    await flush();
    dispatchCapture({ type: 'discard', now: 30 });
    slow.resolve(completed('passed'));
    await run.done;
    startCaptureSession();
    addPhotos('a');
    expect(session().checks).toEqual({});
  });

  test('a NEW session with a photo of the same id never receives the old answer', async () => {
    addPhotos('a');
    const slow = deferred<PhotoCheckResult>();
    const run = startPhotoChecks({ port: recordingPort({ a: slow }).port });
    await flush();
    resetCaptureSession();
    startCaptureSession();
    addPhotos('a');
    slow.resolve(completed('passed'));
    await run.done;
    expect(checkOf('a')).toBeUndefined();
  });
});

describe('cancellation', () => {
  test('cancel stops the run before the next photo, clears the running state of the photo in flight, and drops its late answer', async () => {
    addPhotos('a', 'b');
    const slow = deferred<PhotoCheckResult>();
    const { port, calls } = recordingPort({ a: slow });
    const run = startPhotoChecks({ port });
    await flush();
    expect(checkOf('a')).toEqual({ kind: 'running' });
    run.cancel();
    expect(checkOf('a')).toBeUndefined();
    slow.resolve(completed('passed'));
    const summary = await run.done;
    expect(calls.map(c => c.id)).toEqual(['a']);
    expect(session().checks).toEqual({});
    expect(summary).toEqual({ recorded: 0, skipped: 0, cancelled: true });
  });

  test('the adapter is told through the signal', async () => {
    addPhotos('a');
    const slow = deferred<PhotoCheckResult>();
    const { port, calls } = recordingPort({ a: slow });
    const run = startPhotoChecks({ port });
    await flush();
    expect(calls[0].signal?.cancelled).toBe(false);
    run.cancel();
    expect(calls[0].signal?.cancelled).toBe(true);
    slow.resolve({ kind: 'failed' });
    await run.done;
  });

  test('cancelling before anything started checks nothing', async () => {
    addPhotos('a');
    const { port, calls } = recordingPort();
    const run = startPhotoChecks({ port });
    run.cancel();
    const summary = await run.done;
    expect(calls).toHaveLength(0);
    expect(summary.cancelled).toBe(true);
    expect(session().checks).toEqual({});
  });

  test('photos already checked keep their results when a later cancel happens', async () => {
    addPhotos('a', 'b');
    const slow = deferred<PhotoCheckResult>();
    const run = startPhotoChecks({ port: recordingPort({ a: completed('passed'), b: slow }).port });
    await flush();
    run.cancel();
    slow.resolve(completed('passed'));
    await run.done;
    expect(outcomeFor('a')).toBe('passed');
    expect(checkOf('b')).toBeUndefined();
  });

  test('cancel is safe twice, after the run finished, and with no session', async () => {
    addPhotos('a');
    const run = startPhotoChecks({ port: recordingPort().port });
    await run.done;
    expect(() => {
      run.cancel();
      run.cancel();
    }).not.toThrow();
    expect(outcomeFor('a')).toBe('passed');
    resetCaptureSession();
    const none = startPhotoChecks({ port: recordingPort().port });
    expect(() => none.cancel()).not.toThrow();
    await none.done;
  });

  test('a cancelled run can be followed by a new run that checks the photo normally (retry)', async () => {
    addPhotos('a');
    const slow = deferred<PhotoCheckResult>();
    const first = startPhotoChecks({ port: recordingPort({ a: slow }).port });
    await flush();
    first.cancel();
    await startPhotoChecks({ port: recordingPort({ a: completed('passed') }).port }).done;
    expect(outcomeFor('a')).toBe('passed');
    slow.resolve(completed('failed'));
    await first.done;
    expect(outcomeFor('a')).toBe('passed');
  });
});

describe('the runner changes nothing but check states', () => {
  test('the photo list, the step and the location are untouched by a full run', async () => {
    addPhotos('a', 'b');
    const before = session();
    await startPhotoChecks({ port: recordingPort({ a: completed('failed'), b: { kind: 'failed' } }).port }).done;
    const after = session();
    expect(after.photos).toEqual(before.photos);
    expect(after.step).toBe(before.step);
    expect(after.location).toEqual(before.location);
    expect(after.locationEvidence).toEqual(before.locationEvidence);
  });

  test('uses the injected clock for the reducer timestamps', async () => {
    addPhotos('a');
    await startPhotoChecks({ port: recordingPort().port, now: () => 424242 }).done;
    expect(session().updatedAt).toBe(424242);
  });
});
