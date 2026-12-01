/**
 * @format
 *
 * Batch 7: the submission queue (versions, idempotency keys, queue states) and the Task completion rules. Pure; synthetic data.
 */
import {
  createMemorySubmissionStore,
  getSubmissionStore,
  randomUuid,
  setSubmissionStore,
  unavailableSubmissionStore,
} from '../src/services/sync/submissionStore';
import type { SubmissionRequest } from '../src/services/sync/submissionStore';
import {
  completionBlock,
  completionPayload,
  completionProblems,
  hasProblems,
  notesRule,
  photoCap,
  photoRule,
} from '../src/features/tasks/completion/completionRules';
import { SAMPLE_RECORDS } from '../src/features/tasks/mock/sampleTasks';
import type { Task, TaskRequirements } from '../src/features/tasks/types';

const task = (id: string): Task => SAMPLE_RECORDS.tasks.find(item => item.id === `sample-task-${id}`)!;

const store = () => {
  let ids = 0;
  return createMemorySubmissionStore({ newId: () => `id-${(ids += 1)}`, now: () => 1000 });
};
const request = (value: string, previousVersion?: number): SubmissionRequest<{ value: string }> => ({
  kind: 'taskCompletion',
  subjectId: 'sample-subject',
  title: 'Sample',
  payload: { value },
  ...(previousVersion === undefined ? null : { previous: { version: previousVersion, payload: { value: 'received' } } }),
});

describe('versions and idempotency', () => {
  test('a first submission is version 1, queued, with its own key', () => {
    const queue = store();
    const result = queue.enqueue(request('a'));
    expect(result).toMatchObject({ kind: 'queued', revision: { version: 1, status: 'queued', idempotencyKey: expect.any(String) } });
    expect(queue.list()).toHaveLength(1);
  });

  test('asking again with the same content returns the same revision and key; different content is a conflict', () => {
    const queue = store();
    const first = queue.enqueue(request('a'));
    const again = queue.enqueue(request('a'));
    expect(again.kind).toBe('alreadyQueued');
    expect(again.kind === 'alreadyQueued' && first.kind === 'queued' && again.revision.idempotencyKey).toBe(
      first.kind === 'queued' && first.revision.idempotencyKey,
    );
    const before = queue.list();
    expect(queue.enqueue(request('b')).kind).toBe('conflict');
    expect(queue.list()).toBe(before);
  });

  test('a correction is version + 1 of the SAME submission, keeps the received revision and gets a new key', () => {
    const queue = store();
    const result = queue.enqueue(request('fixed', 1));
    expect(result.kind).toBe('queued');
    const [only] = queue.list();
    expect(queue.list()).toHaveLength(1);
    expect(only.revisions.map(r => [r.version, r.status])).toEqual([
      [1, 'uploaded'],
      [2, 'queued'],
    ]);
    expect(only.revisions[0].payload).toEqual({ value: 'received' });
    expect(only.revisions[0].idempotencyKey).toBeUndefined();
    expect(only.revisions[1].payload).toEqual({ value: 'fixed' });
    // Sent, then corrected again: version 3 on top, nothing earlier changed.
    const key = only.revisions[1].idempotencyKey!;
    queue.setStatus(key, 'uploading');
    queue.setStatus(key, 'uploaded');
    const earlier = queue.list()[0].revisions;
    const third = queue.enqueue(request('fixed again', 2));
    expect(third.kind).toBe('queued');
    const after = queue.list()[0];
    expect(after.localId).toBe(only.localId);
    expect(after.revisions.map(r => r.version)).toEqual([1, 2, 3]);
    expect(after.revisions.slice(0, 2)).toEqual(earlier);
    expect(after.revisions[2].idempotencyKey).not.toBe(key);
  });

  test('a correction that does not follow the latest version is refused', () => {
    const queue = store();
    queue.enqueue(request('fixed', 1));
    expect(queue.enqueue(request('other', 3)).kind).toBe('conflict');
    expect(queue.enqueue(request('first again')).kind).toBe('conflict');
    expect(queue.list()[0].revisions).toHaveLength(2);
  });

  test('a stored revision cannot be changed, by the caller or through the returned objects', () => {
    const queue = store();
    const mine = { value: 'a', list: [1] };
    queue.enqueue({ kind: 'observation', subjectId: 's', title: 't', payload: mine });
    mine.value = 'changed';
    mine.list.push(2);
    const stored = queue.list()[0].revisions[0];
    expect(stored.payload).toEqual({ value: 'a', list: [1] });
    // Frozen all the way down (a write throws in strict code and is ignored otherwise).
    expect([stored, stored.payload, (stored.payload as { list: number[] }).list, queue.list()[0], queue.list()[0].revisions].every(Object.isFrozen)).toBe(true);
  });
});

describe('queue states', () => {
  test('only the allowed moves happen', () => {
    const queue = store();
    const result = queue.enqueue(request('a'));
    const key = result.kind === 'queued' ? result.revision.idempotencyKey! : '';
    expect(queue.setStatus(key, 'uploaded')).toBe(false);
    expect(queue.setStatus(key, 'uploading')).toBe(true);
    expect(queue.setStatus(key, 'failed')).toBe(true);
    expect(queue.setStatus(key, 'uploaded')).toBe(false);
    expect(queue.setStatus(key, 'queued')).toBe(true);
    expect(queue.setStatus(key, 'uploading')).toBe(true);
    expect(queue.setStatus(key, 'uploaded')).toBe(true);
    expect(queue.setStatus(key, 'queued')).toBe(false);
    expect(queue.setStatus('unknown', 'queued')).toBe(false);
  });

  test('revisions are taken in order, one at a time; a failed one blocks only its own submission', () => {
    const queue = store();
    queue.enqueue(request('a'));
    queue.enqueue({ ...request('b'), subjectId: 'second' });
    const first = queue.claimNext()!;
    expect(first.submission.subjectId).toBe('sample-subject');
    expect(first.revision.status).toBe('uploading');
    queue.setStatus(first.revision.idempotencyKey!, 'failed');
    expect(queue.claimNext()!.submission.subjectId).toBe('second');
    expect(queue.claimNext()).toBeNull();
    queue.setStatus(first.revision.idempotencyKey!, 'queued');
    expect(queue.claimNext()!.revision.idempotencyKey).toBe(first.revision.idempotencyKey);
  });

  test('listeners hear changes only, and clear forgets everything', () => {
    const queue = store();
    const heard = jest.fn();
    const stop = queue.subscribe(heard);
    queue.enqueue(request('a'));
    queue.enqueue(request('a'));
    queue.setStatus('unknown', 'failed');
    expect(heard).toHaveBeenCalledTimes(1);
    queue.clear();
    expect(queue.list()).toEqual([]);
    stop();
    queue.enqueue(request('a'));
    expect(heard).toHaveBeenCalledTimes(2);
  });
});

describe('availability', () => {
  const globals = globalThis as unknown as { __DEV__: boolean };
  afterEach(() => {
    globals.__DEV__ = true;
    setSubmissionStore(null);
  });

  test('a debug build gets the memory store', () => {
    setSubmissionStore(null);
    expect(getSubmissionStore().available).toBe(true);
  });

  test('a release build gets "unavailable": nothing is accepted', () => {
    globals.__DEV__ = false;
    setSubmissionStore(null);
    expect(getSubmissionStore()).toBe(unavailableSubmissionStore);
    expect(getSubmissionStore().enqueue(request('a'))).toEqual({ kind: 'unavailable' });
    expect(getSubmissionStore().list()).toEqual([]);
    expect(getSubmissionStore().claimNext()).toBeNull();
  });

  test('keys are version 4 UUIDs from the secure source', () => {
    expect(randomUuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(randomUuid(bytes => bytes.fill(255))).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    expect(randomUuid()).not.toBe(randomUuid());
  });
});

describe('Task completion rules', () => {
  const needs = (over: Partial<TaskRequirements>): TaskRequirements => ({ inputs: [], photosMode: 'Optional', notesMode: 'Optional', ...over });

  test('photo modes; Required with no number asks for one; the minimum counts only when Required', () => {
    expect(photoRule(needs({ photosMode: 'required', minimumPhotos: 3 }))).toEqual({ kind: 'required', minimum: 3 });
    expect(photoRule(needs({ photosMode: 'Required' }))).toEqual({ kind: 'required', minimum: 1 });
    expect(photoRule(needs({ photosMode: 'Optional', minimumPhotos: 3 }))).toEqual({ kind: 'optional' });
    expect(photoRule(needs({ photosMode: 'Not required' }))).toEqual({ kind: 'none' });
    expect(photoRule(needs({ photosMode: 'Sometimes' }))).toEqual({ kind: 'unknown', raw: 'Sometimes' });
    expect(notesRule(needs({ notesMode: 'Voice' }))).toBe('unknown');
  });

  test('the cap is 10, or the minimum when it is higher', () => {
    expect(photoCap(needs({ photosMode: 'Required', minimumPhotos: 3 }))).toBe(10);
    expect(photoCap(needs({ photosMode: 'Required', minimumPhotos: 14 }))).toBe(14);
    expect(photoCap(needs({ photosMode: 'Optional', minimumPhotos: 14 }))).toBe(10);
    expect(photoCap(undefined)).toBe(10);
  });

  test('missing requirements, a missing Division or an unknown mode block the form', () => {
    expect(completionBlock(task('b'))).toBeNull();
    expect(completionBlock({ ...task('b'), requirements: undefined })).toBe('noRequirements');
    expect(completionBlock({ ...task('b'), division: ' ' })).toBe('noDivision');
    expect(completionBlock({ ...task('b'), requirements: needs({ photosMode: 'x' }) })).toBe('unknownPhotos');
    expect(completionBlock({ ...task('b'), requirements: needs({ notesMode: 'x' }) })).toBe('unknownNotes');
  });

  test('required inputs, the photo minimum and required notes are all checked; blank text is empty', () => {
    const rules = task('b').requirements!;
    const empty = completionProblems(rules, { answers: { 'sample-input-1': '   ' }, notes: '', photoCount: 2 });
    expect(empty).toEqual({ inputs: ['sample-input-1', 'sample-input-2'], photosMissing: 3, notes: false });
    expect(hasProblems(empty)).toBe(true);
    const full = completionProblems(rules, { answers: { 'sample-input-1': '4', 'sample-input-2': '2' }, notes: '', photoCount: 5 });
    expect(hasProblems(full)).toBe(false);
    expect(completionProblems(task('d').requirements!, { answers: {}, notes: ' ', photoCount: 0 })).toEqual({ inputs: [], photosMissing: 0, notes: true });
  });

  test('the payload carries the assignment, the Division as its only location, filled answers and photos in order', () => {
    const payload = completionPayload(task('b'), task('b').requirements!, {
      answers: { 'sample-input-1': '4', 'sample-input-3': ' ', unknown: 'x' },
      notes: '',
      photoIds: ['p1', 'p2'],
    });
    expect(payload).toEqual({
      assignmentId: 'sample-task-b',
      division: 'Sample division 1',
      answers: [{ inputId: 'sample-input-1', value: '4' }],
      photoIds: ['p1', 'p2'],
    });
    expect(JSON.stringify(payload)).not.toMatch(/latitude|longitude|accuracy|location_source/);
    const noPhotos = completionPayload(task('c'), task('c').requirements!, { answers: {}, notes: 'note', photoIds: ['p1'] });
    expect(noPhotos.photoIds).toEqual([]);
    expect(noPhotos.notes).toBe('note');
  });
});
