/**
 * @format
 *
 * F3.1: the in-memory capture session model and reducer. The reducer is pure, so
 * these are plain unit tests, plus one probe that it works with React's
 * `useReducer` (no new dependency, no global store).
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { applyCaptureAction, captureReducer, initialCaptureState } from '../capture/captureReducer';
import type { CaptureAction, CaptureRejection } from '../capture/captureReducer';
import { CAPTURE_STEPS } from '../capture/session';
import type { CaptureState, CaptureSession } from '../capture/session';
import type { CapturedPhoto, LocationEvidence } from '../capture/ports';
import { passedReport } from '../../../../test-utils/photoCheckFixtures';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const read = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', 'capture', ...parts), 'utf8');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/** Freezes a value and everything inside it, so any mutation by the reducer throws. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value as object).forEach(deepFreeze);
  }
  return value;
}

const T0 = 1000;
const photo = (id: string, uri = `ref-${id}`): CapturedPhoto => ({ id, uri });
const EVIDENCE: LocationEvidence = { latitude: 1.5, longitude: 2.5, accuracyMeters: 12, obtainedAt: 500, source: 'device' };

const start = (now = T0): CaptureAction => ({ type: 'start', sessionId: 'session-1', now });
const run = (actions: CaptureAction[], from: CaptureState = initialCaptureState) =>
  actions.reduce<CaptureState>((state, action) => captureReducer(state, action), from);
const active = (state: CaptureState): CaptureSession => {
  if (state.kind !== 'active') throw new Error(`expected active, got ${state.kind}`);
  return state.session;
};

describe('the initial state and starting a session', () => {
  test('the initial state is idle: no session', () => {
    expect(initialCaptureState).toEqual({ kind: 'idle' });
  });

  test('start creates an active session at step "start" with every capability not initialised and no photos', () => {
    const session = active(captureReducer(initialCaptureState, start()));
    expect(session).toEqual({
      id: 'session-1',
      step: 'start',
      createdAt: T0,
      updatedAt: T0,
      location: { kind: 'notInitialized' },
      locationEvidence: null,
      photos: { camera: { kind: 'notInitialized' }, items: [] },
      checks: {},
      reviews: {},
      details: {
        suspectedIssue: null,
        suspectedIssueOther: '',
        severity: null,
        symptoms: [],
        leafSurface: null,
        spreadPattern: null,
        lesionColour: null,
        lesionColourOther: '',
        affectedAreaInput: '',
        notes: '',
      },
    });
  });

  test('the session id is supplied, not generated: two starts with the same input give equal states', () => {
    expect(captureReducer(initialCaptureState, start())).toEqual(captureReducer(initialCaptureState, start()));
  });

  test('a second start while a session is active is rejected, and the session is not replaced', () => {
    const state = captureReducer(initialCaptureState, start());
    const result = applyCaptureAction(state, { type: 'start', sessionId: 'other', now: 2000 });
    expect(result).toEqual({ accepted: false, reason: 'sessionAlreadyActive', state });
    expect(result.state).toBe(state);
  });

  test('a session can be started again after a discard or a reset', () => {
    const discarded = run([start(), { type: 'discard', now: 5 }]);
    expect(active(captureReducer(discarded, { type: 'start', sessionId: 'session-2', now: 9 })).id).toBe('session-2');
    expect(active(captureReducer({ kind: 'idle' }, { type: 'start', sessionId: 'session-3', now: 9 })).id).toBe('session-3');
  });
});

describe('step transitions', () => {
  test('moves one step forward and one step back along the approved journey', () => {
    let state = captureReducer(initialCaptureState, start());
    for (const step of CAPTURE_STEPS.slice(1)) {
      state = captureReducer(state, { type: 'goToStep', step, now: T0 + 1 });
      expect(active(state).step).toBe(step);
    }
    // And back, one step at a time (Review -> Validation -> Disease & Symptoms).
    state = captureReducer(state, { type: 'goToStep', step: 'validation', now: T0 + 2 });
    expect(active(state).step).toBe('validation');
    state = captureReducer(state, { type: 'goToStep', step: 'details', now: T0 + 3 });
    expect(active(state).step).toBe('details');
  });

  test('the journey has exactly six steps, with Validation between Disease & Symptoms (details) and Review', () => {
    expect([...CAPTURE_STEPS]).toEqual(['start', 'location', 'photos', 'details', 'validation', 'review']);
    expect(CAPTURE_STEPS).toHaveLength(6);
    expect(CAPTURE_STEPS.indexOf('validation')).toBe(CAPTURE_STEPS.indexOf('details') + 1);
    expect(CAPTURE_STEPS.indexOf('review')).toBe(CAPTURE_STEPS.indexOf('validation') + 1);
  });

  test('details -> validation, validation -> review and review -> validation are each one accepted neighbouring step', () => {
    const atDetails = run([
      start(),
      ...['location', 'photos', 'details'].map<CaptureAction>(step => ({ type: 'goToStep', step: step as never, now: 1 })),
    ]);
    expect(active(atDetails).step).toBe('details');
    const atValidation = captureReducer(atDetails, { type: 'goToStep', step: 'validation', now: 2 });
    expect(active(atValidation).step).toBe('validation');
    const atReview = captureReducer(atValidation, { type: 'goToStep', step: 'review', now: 3 });
    expect(active(atReview).step).toBe('review');
    const backToValidation = captureReducer(atReview, { type: 'goToStep', step: 'validation', now: 4 });
    expect(active(backToValidation).step).toBe('validation');
  });

  test.each([
    ['details', 'review'],
    ['review', 'details'],
    ['photos', 'validation'],
    ['validation', 'photos'],
  ] as const)('skipping Validation or jumping across it (%s to %s) is rejected as "stepNotAdjacent"', (from, to) => {
    let state = captureReducer(initialCaptureState, start());
    for (const step of CAPTURE_STEPS.slice(1, CAPTURE_STEPS.indexOf(from) + 1)) {
      state = captureReducer(state, { type: 'goToStep', step, now: T0 });
    }
    const result = applyCaptureAction(state, { type: 'goToStep', step: to, now: T0 + 5 });
    expect(result).toMatchObject({ accepted: false, reason: 'stepNotAdjacent' });
    expect(result.state).toBe(state);
  });

  test.each([
    ['start', 'photos'],
    ['start', 'review'],
    ['location', 'review'],
    ['review', 'location'],
    ['review', 'start'],
    ['validation', 'start'],
  ] as const)('skipping from %s to %s is rejected as "stepNotAdjacent"', (from, to) => {
    let state = captureReducer(initialCaptureState, start());
    // Walk to `from` one step at a time.
    for (const step of CAPTURE_STEPS.slice(1, CAPTURE_STEPS.indexOf(from) + 1)) {
      state = captureReducer(state, { type: 'goToStep', step, now: T0 });
    }
    const result = applyCaptureAction(state, { type: 'goToStep', step: to, now: T0 + 5 });
    expect(result.accepted).toBe(false);
    expect(result.accepted === false && result.reason).toBe('stepNotAdjacent');
    expect(result.state).toBe(state);
  });

  test('moving to the current step is rejected as "sameStep"', () => {
    const state = captureReducer(initialCaptureState, start());
    const result = applyCaptureAction(state, { type: 'goToStep', step: 'start', now: 5 });
    expect(result).toMatchObject({ accepted: false, reason: 'sameStep' });
  });

  test('an unknown step value is rejected as "unknownStep"', () => {
    const state = captureReducer(initialCaptureState, start());
    const result = applyCaptureAction(state, { type: 'goToStep', step: 'nowhere' as never, now: 5 });
    expect(result).toMatchObject({ accepted: false, reason: 'unknownStep' });
    expect(result.state).toBe(state);
  });

  test('a step change updates updatedAt and keeps createdAt', () => {
    const state = run([start(), { type: 'goToStep', step: 'location', now: 7777 }]);
    expect(active(state).createdAt).toBe(T0);
    expect(active(state).updatedAt).toBe(7777);
  });
});

describe('capability state updates', () => {
  test('every location answer becomes exactly its own attempt state (see the location tests below for evidence)', () => {
    const answers = [
      { kind: 'permissionDenied' },
      { kind: 'unavailable' },
      { kind: 'gpsDisabled' },
      { kind: 'noFix' },
      { kind: 'deviceUnavailable' },
      { kind: 'failed' },
    ] as const;
    for (const result of answers) {
      const state = run([start(), { type: 'locationAttemptStarted', attemptId: 'a1', now: T0 + 1 }, { type: 'locationAttemptResolved', attemptId: 'a1', result, now: T0 + 2 }]);
      expect(active(state).location).toEqual({ kind: result.kind });
    }
  });

  test('camera states are stored exactly as given', () => {
    let state = captureReducer(initialCaptureState, start());
    for (const camera of [{ kind: 'checking' }, { kind: 'ready' }, { kind: 'permissionDenied' }, { kind: 'unavailable' }, { kind: 'deviceUnavailable' }, { kind: 'failed' }] as const) {
      state = captureReducer(state, { type: 'cameraChanged', camera, now: T0 + 1 });
      expect(active(state).photos.camera).toEqual(camera);
    }
  });

  test('a location retry or a camera problem never removes a photo or a check', () => {
    const before = run([
      start(),
      { type: 'photoAdded', photo: photo('a'), now: 1 },
      { type: 'photoCheckChanged', photoId: 'a', check: { kind: 'completed', report: passedReport() }, now: 2 },
    ]);
    const after = run(
      [
        { type: 'locationAttemptStarted', attemptId: 'a1', now: 3 },
        { type: 'locationAttemptResolved', attemptId: 'a1', result: { kind: 'failed' }, now: 4 },
        { type: 'cameraChanged', camera: { kind: 'deviceUnavailable' }, now: 5 },
      ],
      before,
    );
    expect(active(after).photos.items).toEqual(active(before).photos.items);
    expect(active(after).checks).toEqual(active(before).checks);
  });

  test('the capability states are independent: changing one leaves the others', () => {
    const state = run([
      start(),
      { type: 'locationAttemptStarted', attemptId: 'a1', now: 1 },
      { type: 'locationAttemptResolved', attemptId: 'a1', result: { kind: 'located', evidence: EVIDENCE }, now: 1 },
      { type: 'cameraChanged', camera: { kind: 'ready' }, now: 2 },
    ]);
    expect(active(state).location).toEqual({ kind: 'located' });
    expect(active(state).locationEvidence).toEqual(EVIDENCE);
    expect(active(state).photos.camera).toEqual({ kind: 'ready' });
    expect(active(state).step).toBe('start');
  });
});

describe('photos and checks', () => {
  test('an empty photo list is a valid state, distinct from an unavailable camera', () => {
    const state = run([start(), { type: 'cameraChanged', camera: { kind: 'ready' }, now: 1 }]);
    expect(active(state).photos).toEqual({ camera: { kind: 'ready' }, items: [] });
    expect(active(captureReducer(initialCaptureState, start())).photos.camera).not.toEqual({ kind: 'unavailable' });
  });

  test('photos are added in order with no limit imposed', () => {
    const ids = Array.from({ length: 12 }, (_u, i) => `p${i}`);
    const state = run([start(), ...ids.map<CaptureAction>(id => ({ type: 'photoAdded', photo: photo(id), now: 1 }))]);
    expect(active(state).photos.items.map(p => p.id)).toEqual(ids);
  });

  test('a duplicate photo id is rejected', () => {
    const state = run([start(), { type: 'photoAdded', photo: photo('a'), now: 1 }]);
    const result = applyCaptureAction(state, { type: 'photoAdded', photo: photo('a', 'other-uri'), now: 2 });
    expect(result).toMatchObject({ accepted: false, reason: 'duplicatePhotoId' });
    expect(result.state).toBe(state);
  });

  test('removing a photo removes only that photo and its check', () => {
    const state = run([
      start(),
      { type: 'photoAdded', photo: photo('a'), now: 1 },
      { type: 'photoAdded', photo: photo('b'), now: 1 },
      { type: 'photoCheckChanged', photoId: 'a', check: { kind: 'running' }, now: 2 },
      { type: 'photoCheckChanged', photoId: 'b', check: { kind: 'running' }, now: 2 },
      { type: 'photoRemoved', photoId: 'a', now: 3 },
    ]);
    expect(active(state).photos.items.map(p => p.id)).toEqual(['b']);
    expect(Object.keys(active(state).checks)).toEqual(['b']);
  });

  test('removing the last photo leaves a valid empty list', () => {
    const state = run([start(), { type: 'photoAdded', photo: photo('a'), now: 1 }, { type: 'photoRemoved', photoId: 'a', now: 2 }]);
    expect(active(state).photos.items).toEqual([]);
  });

  test('a retake replaces one photo in place, keeps the others, and drops only that photo\'s old check', () => {
    const state = run([
      start(),
      { type: 'photoAdded', photo: photo('a'), now: 1 },
      { type: 'photoAdded', photo: photo('b'), now: 1 },
      { type: 'photoCheckChanged', photoId: 'a', check: { kind: 'failed' }, now: 2 },
      { type: 'photoCheckChanged', photoId: 'b', check: { kind: 'failed' }, now: 2 },
      { type: 'photoReplaced', photoId: 'a', photo: photo('a2'), now: 3 },
    ]);
    expect(active(state).photos.items.map(p => p.id)).toEqual(['a2', 'b']);
    expect(Object.keys(active(state).checks)).toEqual(['b']);
  });

  test('a retake may keep the same id, but not take another photo\'s id', () => {
    const state = run([start(), { type: 'photoAdded', photo: photo('a'), now: 1 }, { type: 'photoAdded', photo: photo('b'), now: 1 }]);
    expect(applyCaptureAction(state, { type: 'photoReplaced', photoId: 'a', photo: photo('a', 'new-uri'), now: 2 }).accepted).toBe(true);
    expect(applyCaptureAction(state, { type: 'photoReplaced', photoId: 'a', photo: photo('b'), now: 2 })).toMatchObject({ accepted: false, reason: 'duplicatePhotoId' });
  });

  test.each(['photoRemoved', 'photoReplaced', 'photoCheckChanged'] as const)('%s for an unknown photo is rejected', type => {
    const state = captureReducer(initialCaptureState, start());
    const action: CaptureAction =
      type === 'photoRemoved'
        ? { type, photoId: 'ghost', now: 2 }
        : type === 'photoReplaced'
          ? { type, photoId: 'ghost', photo: photo('x'), now: 2 }
          : { type, photoId: 'ghost', check: { kind: 'running' }, now: 2 };
    const result = applyCaptureAction(state, action);
    expect(result).toMatchObject({ accepted: false, reason: 'unknownPhoto' });
    expect(result.state).toBe(state);
  });

  test('check states are stored as given, and the report text is never interpreted', () => {
    const report = passedReport();
    let state = run([start(), { type: 'photoAdded', photo: photo('a'), now: 1 }]);
    for (const check of [{ kind: 'running' }, { kind: 'completed', report }, { kind: 'unavailable' }, { kind: 'deviceUnavailable' }, { kind: 'failed' }] as const) {
      state = captureReducer(state, { type: 'photoCheckChanged', photoId: 'a', check, now: 2 });
      expect(active(state).checks.a).toEqual(check);
    }
  });
});

describe('discard and reset', () => {
  test('discard keeps only the id and the time: nothing of the session survives', () => {
    const state = run([start(), { type: 'photoAdded', photo: photo('a'), now: 1 }, { type: 'discard', now: 99 }]);
    expect(state).toEqual({ kind: 'discarded', sessionId: 'session-1', discardedAt: 99 });
    expect(JSON.stringify(state)).not.toMatch(/ref-a/);
  });

  test('discard with no active session is rejected', () => {
    for (const from of [initialCaptureState, { kind: 'discarded', sessionId: 's', discardedAt: 1 } as CaptureState]) {
      expect(applyCaptureAction(from, { type: 'discard', now: 5 })).toMatchObject({ accepted: false, reason: 'noActiveSession' });
    }
  });

  test('reset returns to idle from every state, and is always accepted', () => {
    for (const from of [initialCaptureState, captureReducer(initialCaptureState, start()), { kind: 'discarded', sessionId: 's', discardedAt: 1 } as CaptureState]) {
      expect(applyCaptureAction(from, { type: 'reset' })).toEqual({ accepted: true, state: { kind: 'idle' } });
    }
  });

  test.each([
    { type: 'goToStep', step: 'location', now: 1 },
    { type: 'locationAttemptStarted', attemptId: 'a1', now: 1 },
    { type: 'locationAttemptResolved', attemptId: 'a1', result: { kind: 'failed' }, now: 1 },
    { type: 'manualLocationSelected', latitude: 1, longitude: 1, now: 1 },
    { type: 'cameraChanged', camera: { kind: 'ready' }, now: 1 },
    { type: 'photoAdded', photo: photo('a'), now: 1 },
    { type: 'photoRemoved', photoId: 'a', now: 1 },
    { type: 'photoCheckChanged', photoId: 'a', check: { kind: 'running' }, now: 1 },
  ] as CaptureAction[])('"%s" changes nothing without an active session', action => {
    for (const from of [initialCaptureState, { kind: 'discarded', sessionId: 's', discardedAt: 1 } as CaptureState]) {
      const result = applyCaptureAction(from, action);
      expect(result).toMatchObject({ accepted: false, reason: 'noActiveSession' as CaptureRejection });
      expect(result.state).toBe(from);
    }
  });
});

describe('determinism and immutability', () => {
  const script = (): CaptureAction[] => [
    start(),
    { type: 'goToStep', step: 'location', now: 2 },
    { type: 'locationAttemptStarted', attemptId: 'a1', now: 3 },
    { type: 'locationAttemptResolved', attemptId: 'a1', result: { kind: 'located', evidence: EVIDENCE }, now: 3 },
    { type: 'manualLocationSelected', latitude: 7, longitude: 8, now: 3 },
    { type: 'goToStep', step: 'photos', now: 4 },
    { type: 'cameraChanged', camera: { kind: 'ready' }, now: 5 },
    { type: 'photoAdded', photo: photo('a'), now: 6 },
    { type: 'photoAdded', photo: photo('b'), now: 7 },
    { type: 'photoCheckChanged', photoId: 'a', check: { kind: 'completed', report: passedReport() }, now: 8 },
    { type: 'photoReplaced', photoId: 'b', photo: photo('b2'), now: 9 },
    { type: 'photoRemoved', photoId: 'a', now: 10 },
  ];

  test('the same actions always give the same state', () => {
    expect(run(script())).toEqual(run(script()));
  });

  test('no action mutates its input: frozen states and actions never throw, and the old state is unchanged', () => {
    let state: CaptureState = deepFreeze(initialCaptureState);
    for (const action of script()) {
      const frozenAction = deepFreeze(action);
      const before = JSON.stringify(state);
      const next = deepFreeze(captureReducer(state, frozenAction));
      expect(JSON.stringify(state)).toBe(before);
      state = next;
    }
    expect(active(state).photos.items.map(p => p.id)).toEqual(['b2']);
  });

  test('an accepted change returns new objects, so an earlier snapshot is never altered', () => {
    const first = run([start(), { type: 'photoAdded', photo: photo('a'), now: 1 }]);
    const snapshot = JSON.stringify(first);
    const second = captureReducer(first, { type: 'photoAdded', photo: photo('b'), now: 2 });
    expect(second).not.toBe(first);
    expect(active(second).photos.items).not.toBe(active(first).photos.items);
    expect(JSON.stringify(first)).toBe(snapshot);
  });

  test('a rejected action returns the very same state object, including updatedAt', () => {
    const state = run([start(), { type: 'goToStep', step: 'location', now: 42 }]);
    const result = applyCaptureAction(state, { type: 'goToStep', step: 'review', now: 9999 });
    expect(result.accepted).toBe(false);
    expect(result.state).toBe(state);
    expect(active(result.state).updatedAt).toBe(42);
  });

  test('the reducer works with React useReducer, with no store or new dependency', async () => {
    let dispatch!: React.Dispatch<CaptureAction>;
    let latest!: CaptureState;
    function Probe() {
      const [state, d] = React.useReducer(captureReducer, initialCaptureState);
      dispatch = d;
      latest = state;
      return null;
    }
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<Probe />);
    });
    await ReactTestRenderer.act(async () => {
      dispatch(start());
      dispatch({ type: 'goToStep', step: 'location', now: 2 });
    });
    expect(active(latest).step).toBe('location');
    await ReactTestRenderer.act(async () => {
      renderer.unmount();
    });
  });
});

describe('scope rules', () => {
  const files = ['captureReducer.ts', 'session.ts', 'ports.ts'];

  test('pure TypeScript: only relative imports, no React, device, storage, network, navigation or store code', () => {
    for (const file of files) {
      const text = code(read(file));
      const imports = (text.match(/^import[\s\S]*?from\s+'([^']+)'/gm) ?? []).map(line => /from\s+'([^']+)'/.exec(line)![1]);
      for (const source of imports) expect(source).toMatch(/^\.\.?\//);
      expect(text).not.toMatch(
        /\breact\b|react-native|AsyncStorage|MMKV|SecureStore|Keychain|sqlite|SqlCipher|fetch\(|XMLHttpRequest|axios|@react-navigation|navigat|zustand|useAppStore|useAuthStore|PermissionsAndroid|Geolocation|vision-camera/i,
      );
    }
  });

  test('the reducer reads no clock, generates no id and uses no randomness', () => {
    expect(code(read('captureReducer.ts'))).not.toMatch(/Date\.now|new Date|Math\.random|crypto|uuid|setTimeout|setInterval|Promise|async|await/);
  });

  test('no invented thresholds, timeouts, photo limits, catalogues, validation or status vocabulary', () => {
    for (const file of files) {
      const text = code(read(file));
      expect(text).not.toMatch(/timeoutMs|TIMEOUT_MS|THRESHOLD|MAX_PHOTOS|MIN_PHOTOS|maxPhotos|minPhotos|catalogue|severity|disease|isValid(?!LocationEvidence)|validate(?!LocationEvidence)\w*\(|validationRule|schema|\bdto\b/i);
      expect(text).not.toMatch(/'(draft|pending|synced|failed to sync|uploading|submitted|approved|rejected|queued|passed|good|needs improvement)'/i);
    }
  });

  test('no checklist concept, and no observation id or idempotency key is defined', () => {
    for (const file of files) {
      const text = code(read(file));
      expect(text).not.toMatch(/checklist/i);
      expect(text).not.toMatch(/observationId|idempotency|serverId|backendId/i);
    }
  });
});
