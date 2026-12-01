/**
 * @format
 *
 * Step 4 (Disease & Symptoms), phase 1: the `detailsChanged` reducer action and the `details` field of the capture session.
 * The reducer is pure, so these are plain unit tests. Step 3 (photos, checks, reviews) must never touch the entries.
 */
import { applyCaptureAction, captureReducer, initialCaptureState } from '../capture/captureReducer';
import type { CaptureAction } from '../capture/captureReducer';
import type { CaptureSession, CaptureState } from '../capture/session';
import { emptyDetails } from '../capture/stepDetails';
import type { DetailsDraft } from '../capture/stepDetails';
import { reportOf } from '../../../../test-utils/photoCheckFixtures';

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value as object).forEach(deepFreeze);
  }
  return value;
}

const start = (): CaptureAction => ({ type: 'start', sessionId: 's1', assignmentId: 'sample-inspection', now: 1 });
const run = (actions: CaptureAction[], from: CaptureState = initialCaptureState) => actions.reduce<CaptureState>((state, action) => captureReducer(state, action), from);
const session = (state: CaptureState): CaptureSession => {
  if (state.kind !== 'active') throw new Error('expected active');
  return state.session;
};
const change = (patch: unknown, now = 5): CaptureAction => ({ type: 'detailsChanged', patch: patch as never, now });
const photo = (id: string) => ({ id, uri: `file:///photos/${id}.jpg` });

describe('a new session', () => {
  test('starts with empty Step 4 entries', () => {
    expect(session(run([start()])).details).toEqual(emptyDetails());
  });

  test('every session gets its own entries, even after a discard and a new start', () => {
    const first = session(run([start(), change({ notes: 'first' })]));
    const second = session(run([start(), { type: 'discard', now: 9 }, { type: 'start', sessionId: 's2', now: 10 }]));
    expect(first.details.notes).toBe('first');
    expect(second.details).toEqual(emptyDetails());
  });
});

describe('detailsChanged', () => {
  test('applies a patch to the session and records the time of the change', () => {
    const result = applyCaptureAction(run([start()]), change({ suspectedIssue: 'GRAY_BLIGHT', severity: 'MODERATE' }, 42));
    expect(result.accepted).toBe(true);
    expect(session(result.state).details).toEqual({ ...emptyDetails(), suspectedIssue: 'GRAY_BLIGHT', severity: 'MODERATE' });
    expect(session(result.state).updatedAt).toBe(42);
  });

  test('changes accumulate: each patch keeps what the earlier ones set', () => {
    const state = run([start(), change({ suspectedIssue: 'OTHER' }), change({ suspectedIssueOther: 'unknown mark' }), change({ severity: 'HIGH' }), change({ symptoms: ['A', 'B'] }), change({ affectedAreaInput: '007' }), change({ notes: 'two\nlines' })]);
    expect(session(state).details).toEqual({
      ...emptyDetails(),
      suspectedIssue: 'OTHER',
      suspectedIssueOther: 'unknown mark',
      severity: 'HIGH',
      symptoms: ['A', 'B'],
      affectedAreaInput: '007',
      notes: 'two\nlines',
    });
  });

  test('stores the affected area exactly as typed: an invalid or empty text is kept, an empty one is never turned into 0', () => {
    for (const typed of ['12.5', 'abc', '-1', '', '007']) {
      expect(session(run([start(), change({ affectedAreaInput: typed })])).details.affectedAreaInput).toBe(typed);
    }
    expect(session(run([start()])).details.affectedAreaInput).toBe('');
  });

  test.each([
    ['an unknown issue code', { suspectedIssue: 'PEST_DAMAGE' }],
    ['a translated label instead of a code', { suspectedIssue: 'Gray Blight' }],
    ['an unknown severity', { severity: 'CRITICAL' }],
    ['a symptom that is not a code', { symptoms: ['Yellow leaves'] }],
    ['a repeated symptom', { symptoms: ['A', 'A'] }],
    ['a description over 120 characters', { suspectedIssueOther: 'x'.repeat(121) }],
    ['notes over 500 characters', { notes: 'n'.repeat(501) }],
    ['an area text that is too long', { affectedAreaInput: '1'.repeat(13) }],
    ['a field that does not exist', { treatment: 'spray' }],
    ['a patch that is not an object', 'notes'],
    ['a null patch', null],
  ])('is REJECTED for %s, and nothing changes', (_name, patch) => {
    const before = run([start(), change({ suspectedIssue: 'BLACK_BLIGHT', notes: 'keep me' })]);
    const result = applyCaptureAction(before, change(patch));
    expect(result.accepted).toBe(false);
    expect(result.accepted === false && result.reason).toBe('invalidDetails');
    expect(result.state).toBe(before); // the SAME object: not even updatedAt moved
  });

  test('is all or nothing: a patch with one bad value applies none of its good ones', () => {
    const before = run([start()]);
    const result = applyCaptureAction(before, change({ suspectedIssue: 'GRAY_BLIGHT', severity: 'CRITICAL', notes: 'good' }));
    expect(result.accepted).toBe(false);
    expect(session(result.state).details).toEqual(emptyDetails());
  });

  test('a patch that changes nothing is accepted and leaves the state untouched, updatedAt included', () => {
    const before = run([start(), change({ severity: 'LOW' }, 7)]);
    for (const patch of [{}, { severity: 'LOW' }, { notes: '' }, { symptoms: [] }]) {
      const result = applyCaptureAction(before, change(patch, 99));
      expect(result.accepted).toBe(true);
      expect(result.state).toBe(before);
    }
    expect(session(before).updatedAt).toBe(7);
  });

  test('is rejected without an active session (idle or discarded), leaving the state as it was', () => {
    const idle = applyCaptureAction(initialCaptureState, change({ notes: 'x' }));
    expect(idle.accepted).toBe(false);
    expect(idle.state).toBe(initialCaptureState);
    const discarded = run([start(), { type: 'discard', now: 3 }]);
    const afterDiscard = applyCaptureAction(discarded, change({ notes: 'x' }));
    expect(afterDiscard.accepted).toBe(false);
    expect(afterDiscard.state).toBe(discarded);
  });

  test('works on deeply frozen state (the reducer never mutates)', () => {
    const state = deepFreeze(run([start(), change({ symptoms: ['A'] })]));
    const next = captureReducer(state, change({ symptoms: ['A', 'B'], severity: 'HIGH' }));
    expect(session(next).details.symptoms).toEqual(['A', 'B']);
    expect(session(state).details.symptoms).toEqual(['A']);
  });

  test('the previous entries object is not shared with the new one (a change returns new objects)', () => {
    const before = run([start(), change({ symptoms: ['A'] })]);
    const after = captureReducer(before, change({ notes: 'n' }));
    expect(session(after).details).not.toBe(session(before).details);
    expect(session(before).details.notes).toBe('');
  });
});

describe('the entries survive moving between steps (Back and Next)', () => {
  const entered = (): CaptureState =>
    run([
      start(),
      { type: 'goToStep', step: 'location', now: 2 },
      { type: 'goToStep', step: 'photos', now: 3 },
      { type: 'goToStep', step: 'details', now: 4 },
      change({ suspectedIssue: 'SPIDER_MITE_ATTACK', severity: 'LOW', symptoms: ['A'], leafSurface: 'UNDERSIDE', spreadPattern: 'CLUSTERED', lesionColour: 'OTHER', lesionColourOther: 'silvery', affectedAreaInput: '30', notes: 'near the stream' }, 5),
    ]);
  const expected = (): DetailsDraft => session(entered()).details;

  test('Back to the Photos step and forward again leaves every entry as it was', () => {
    const roundTrip = run([{ type: 'goToStep', step: 'photos', now: 6 }, { type: 'goToStep', step: 'details', now: 7 }], entered());
    expect(session(roundTrip).details).toEqual(expected());
  });

  test('Next to Validation and Back keeps them, and so do Review and Back', () => {
    const forward = run([{ type: 'goToStep', step: 'validation', now: 6 }, { type: 'goToStep', step: 'review', now: 7 }], entered());
    expect(session(forward).details).toEqual(expected());
    const back = run([{ type: 'goToStep', step: 'validation', now: 8 }, { type: 'goToStep', step: 'details', now: 9 }], forward);
    expect(session(back).details).toEqual(expected());
  });

  test('a step change itself never edits the entries (the object is the same reference)', () => {
    const before = entered();
    const after = captureReducer(before, { type: 'goToStep', step: 'validation', now: 6 });
    expect(session(after).details).toBe(session(before).details);
  });

  test('discarding removes them with the rest of the session', () => {
    const discarded = captureReducer(entered(), { type: 'discard', now: 9 });
    expect(discarded.kind).toBe('discarded');
    expect(JSON.stringify(discarded)).not.toMatch(/SPIDER_MITE_ATTACK|near the stream|silvery/);
  });
});

describe('Step 3 never changes the entries, and Step 4 never changes Step 3', () => {
  const withEntries = () => run([start(), change({ suspectedIssue: 'ALGAL_LEAF_SPOT', severity: 'MODERATE', symptoms: ['A'], notes: 'n' })]);

  test('adding, replacing and removing photos leaves the entries untouched', () => {
    const before = withEntries();
    const reference = session(before).details;
    let state = captureReducer(before, { type: 'photoAdded', photo: photo('a'), now: 10 });
    state = captureReducer(state, { type: 'photoAdded', photo: photo('b'), now: 11 });
    state = captureReducer(state, { type: 'photoReplaced', photoId: 'a', photo: { id: 'a', uri: 'file:///photos/a2.jpg' }, now: 12 });
    state = captureReducer(state, { type: 'photoRemoved', photoId: 'b', now: 13 });
    expect(session(state).details).toBe(reference);
  });

  test('photo checks and review decisions leave the entries untouched', () => {
    let state = captureReducer(withEntries(), { type: 'photoAdded', photo: photo('a'), now: 10 });
    const reference = session(state).details;
    state = captureReducer(state, { type: 'photoCheckChanged', photoId: 'a', photoUri: photo('a').uri, check: { kind: 'completed', report: reportOf('passed') }, now: 11 });
    state = captureReducer(state, { type: 'photoReviewed', photoId: 'a', photoUri: photo('a').uri, kind: 'used', now: 12 });
    expect(session(state).details).toBe(reference);
  });

  test('location actions leave the entries untouched', () => {
    let state = withEntries();
    const reference = session(state).details;
    state = captureReducer(state, { type: 'manualLocationSelected', latitude: 7.2, longitude: 80.6, now: 20 });
    expect(session(state).details).toBe(reference);
  });

  test('Step 4 changes leave the photos, checks, reviews, location and step exactly as they were', () => {
    let before = run([start(), { type: 'goToStep', step: 'location', now: 2 }, { type: 'goToStep', step: 'photos', now: 3 }]);
    before = captureReducer(before, { type: 'photoAdded', photo: photo('a'), now: 4 });
    before = captureReducer(before, { type: 'photoCheckChanged', photoId: 'a', photoUri: photo('a').uri, check: { kind: 'completed', report: reportOf('failed') }, now: 5 });
    before = captureReducer(before, { type: 'photoReviewed', photoId: 'a', photoUri: photo('a').uri, kind: 'overridden', now: 6 });
    const after = captureReducer(before, change({ suspectedIssue: 'GRAY_BLIGHT', notes: 'x' }, 7));
    const b = session(before);
    const a = session(after);
    expect(a.photos).toBe(b.photos);
    expect(a.checks).toBe(b.checks);
    expect(a.reviews).toBe(b.reviews);
    expect(a.location).toBe(b.location);
    expect(a.locationEvidence).toBe(b.locationEvidence);
    expect(a.step).toBe(b.step);
    expect(a.id).toBe(b.id);
  });
});

describe('scope', () => {
  const read = (file: string) => code(fs.readFileSync(path.join(__dirname, '..', 'capture', file), 'utf8'));

  test('the reducer and the session type name no catalogue, severity or disease vocabulary (it lives in stepDetails.ts)', () => {
    for (const file of ['captureReducer.ts', 'session.ts']) {
      expect(read(file)).not.toMatch(/catalogue|severity|disease|GRAY_BLIGHT|BLISTER|MODERATE/i);
    }
  });

  test('no persistence, draft saving or storage is introduced', () => {
    for (const file of ['captureReducer.ts', 'session.ts', 'stepDetails.ts']) {
      expect(read(file)).not.toMatch(/AsyncStorage|MMKV|SecureStore|Keychain|sqlite|SqlCipher|saveDraft|persist|fetch\(/i);
    }
  });
});
