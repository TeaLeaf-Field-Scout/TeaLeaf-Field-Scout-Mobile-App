/**
 * @format
 *
 * Step 3, Image Quality Check, phase 2: the port CONTRACT and the session/reducer integration. A check result is
 * structured, belongs to exactly one photo and one picture, and disappears with that photo.
 */
import { applyCaptureAction, captureReducer, initialCaptureState } from '../capture/captureReducer';
import type { CaptureAction } from '../capture/captureReducer';
import { getCapturePorts, setCapturePorts, unavailableCapturePorts } from '../capture/ports';
import type { PhotoCheckPort, PhotoCheckResult, PhotoCheckSignal } from '../capture/ports';
import { outcomeOfCheck } from '../capture/photoCheckRunner';
import type { CaptureSession, CaptureState, PhotoCheckState } from '../capture/session';
import { QUALITY_CRITERIA, QUALITY_OUTCOMES } from '../camera/quality/photoQualityTypes';
import { passedReport, reportOf } from '../../../../test-utils/photoCheckFixtures';

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const photo = (id: string, uri = `file:///photos/${id}.jpg`) => ({ id, uri });
const start = (): CaptureAction => ({ type: 'start', sessionId: 's1', now: 1 });
const run = (actions: CaptureAction[], from: CaptureState = initialCaptureState) =>
  actions.reduce<CaptureState>((state, action) => captureReducer(state, action), from);
const active = (state: CaptureState): CaptureSession => {
  if (state.kind !== 'active') throw new Error('expected active');
  return state.session;
};
const withPhotos = (...ids: string[]) => run([start(), ...ids.map((id, i): CaptureAction => ({ type: 'photoAdded', photo: photo(id), now: 2 + i }))]);

afterEach(() => setCapturePorts(null));

// ---- the port contract -----------------------------------------------------------------------------------------------
describe('the photo check port contract', () => {
  test('the default port answers unavailable, with or without a signal, and never claims a result', async () => {
    const port = unavailableCapturePorts.photoCheck;
    await expect(port.checkPhoto('a', 'ref')).resolves.toEqual({ kind: 'unavailable' });
    await expect(port.checkPhoto('a', 'ref', { cancelled: false })).resolves.toEqual({ kind: 'unavailable' });
    expect(getCapturePorts().photoCheck).toBe(port);
  });

  test('a completed answer carries the STRUCTURED report: overall outcome, one result per criterion, measurements, thresholds', async () => {
    const answer: PhotoCheckResult = { kind: 'completed', report: reportOf('needsImprovement') };
    const port: PhotoCheckPort = { checkPhoto: async () => answer };
    setCapturePorts({ photoCheck: port });
    const result = await getCapturePorts().photoCheck.checkPhoto('a', 'ref');
    if (result.kind !== 'completed') throw new Error('expected completed');
    expect(QUALITY_OUTCOMES).toContain(result.report.outcome);
    expect(result.report.criteria.map(c => c.criterion)).toEqual([...QUALITY_CRITERIA]);
    expect(result.report.criteria[0]).toEqual(expect.objectContaining({ outcome: 'needsImprovement', reason: 'soft' }));
    expect(result.report.measurements).toEqual(expect.objectContaining({ laplacianVariance: expect.any(Number), shortEdge: 1440 }));
    expect(result.report.thresholdsVersion).toBe('provisional-1');
  });

  test('the port receives the signal the caller passes', async () => {
    const seen: (PhotoCheckSignal | undefined)[] = [];
    setCapturePorts({
      photoCheck: {
        checkPhoto: async (_id, _uri, signal) => {
          seen.push(signal);
          return { kind: 'failed' };
        },
      },
    });
    const signal = { cancelled: false };
    await getCapturePorts().photoCheck.checkPhoto('a', 'ref', signal);
    expect(seen).toEqual([signal]);
  });

  test('registering the photo check port leaves the location and camera ports alone', () => {
    const before = getCapturePorts();
    setCapturePorts({ photoCheck: { checkPhoto: async () => ({ kind: 'failed' }) } });
    expect(getCapturePorts().location).toBe(before.location);
    expect(getCapturePorts().camera).toBe(before.camera);
  });

  test('the port stays a photo check only: it names no checklist, task or diagnosis, and no display-text report any more', () => {
    const text = code(fs.readFileSync(path.join(__dirname, '..', 'capture', 'ports.ts'), 'utf8'));
    expect(text).not.toMatch(/checklist|task|diagnos(e|is)\(|disease|outcomeLabel/i);
  });
});

// ---- outcomeOfCheck --------------------------------------------------------------------------------------------------
describe('outcomeOfCheck', () => {
  test.each(QUALITY_OUTCOMES)('a completed report with outcome %s is that outcome', outcome => {
    expect(outcomeOfCheck({ kind: 'completed', report: reportOf(outcome) })).toBe(outcome);
  });

  test('no state is notChecked, running is running', () => {
    expect(outcomeOfCheck(undefined)).toBe('notChecked');
    expect(outcomeOfCheck({ kind: 'running' })).toBe('running');
  });

  test.each(['unavailable', 'deviceUnavailable', 'failed'] as const)('%s is unableToCheck and never a pass', kind => {
    expect(outcomeOfCheck({ kind } as PhotoCheckState)).toBe('unableToCheck');
  });
});

// ---- the reducer -----------------------------------------------------------------------------------------------------
describe('photoCheckChanged with the photo reference', () => {
  test('is applied when the reference is the photo\'s current one', () => {
    const state = run([{ type: 'photoCheckChanged', photoId: 'a', photoUri: photo('a').uri, check: { kind: 'completed', report: passedReport() }, now: 9 }], withPhotos('a'));
    expect(active(state).checks.a).toEqual({ kind: 'completed', report: passedReport() });
  });

  test('is REJECTED as stale when the picture was replaced (even when the retake reused the photo id)', () => {
    const replaced = run([{ type: 'photoReplaced', photoId: 'a', photo: photo('a', 'file:///photos/a-retake.jpg'), now: 5 }], withPhotos('a'));
    const result = applyCaptureAction(replaced, { type: 'photoCheckChanged', photoId: 'a', photoUri: photo('a').uri, check: { kind: 'completed', report: passedReport() }, now: 6 });
    expect(result.accepted).toBe(false);
    expect(result.accepted === false && result.reason).toBe('stalePhoto');
    expect(result.state).toBe(replaced);
    expect(active(replaced).checks.a).toBeUndefined();
  });

  test('without a reference it behaves as before (stored as given)', () => {
    const state = run([{ type: 'photoCheckChanged', photoId: 'a', check: { kind: 'failed' }, now: 9 }], withPhotos('a'));
    expect(active(state).checks.a).toEqual({ kind: 'failed' });
  });

  test('an unknown photo is still rejected as unknownPhoto', () => {
    const result = applyCaptureAction(withPhotos('a'), { type: 'photoCheckChanged', photoId: 'zzz', photoUri: 'x', check: { kind: 'running' }, now: 9 });
    expect(result.accepted === false && result.reason).toBe('unknownPhoto');
  });
});

describe('photoCheckCleared', () => {
  test('removes only that photo\'s check state', () => {
    const state = run(
      [
        { type: 'photoCheckChanged', photoId: 'a', check: { kind: 'running' }, now: 9 },
        { type: 'photoCheckChanged', photoId: 'b', check: { kind: 'completed', report: passedReport() }, now: 9 },
        { type: 'photoCheckCleared', photoId: 'a', now: 10 },
      ],
      withPhotos('a', 'b'),
    );
    expect(active(state).checks.a).toBeUndefined();
    expect(active(state).checks.b).toEqual({ kind: 'completed', report: passedReport() });
    expect(active(state).photos.items.map(p => p.id)).toEqual(['a', 'b']);
  });

  test('is rejected for an unknown photo and for a photo with no check state, leaving the state untouched', () => {
    const state = withPhotos('a');
    const unknown = applyCaptureAction(state, { type: 'photoCheckCleared', photoId: 'zzz', now: 3 });
    expect(unknown.accepted === false && unknown.reason).toBe('unknownPhoto');
    const none = applyCaptureAction(state, { type: 'photoCheckCleared', photoId: 'a', now: 3 });
    expect(none.accepted === false && none.reason).toBe('noPhotoCheck');
    expect(none.state).toBe(state);
  });

  test('is rejected without an active session', () => {
    const result = applyCaptureAction(initialCaptureState, { type: 'photoCheckCleared', photoId: 'a', now: 1 });
    expect(result.accepted).toBe(false);
  });
});

describe('results stay with the right photo', () => {
  const checked = () =>
    run(
      [
        { type: 'photoCheckChanged', photoId: 'a', photoUri: photo('a').uri, check: { kind: 'completed', report: reportOf('passed') }, now: 9 },
        { type: 'photoCheckChanged', photoId: 'b', photoUri: photo('b').uri, check: { kind: 'completed', report: reportOf('failed') }, now: 9 },
        { type: 'photoCheckChanged', photoId: 'c', photoUri: photo('c').uri, check: { kind: 'completed', report: reportOf('needsImprovement') }, now: 9 },
      ],
      withPhotos('a', 'b', 'c'),
    );

  test('each photo keeps its own outcome', () => {
    const { checks } = active(checked());
    expect(outcomeOfCheck(checks.a)).toBe('passed');
    expect(outcomeOfCheck(checks.b)).toBe('failed');
    expect(outcomeOfCheck(checks.c)).toBe('needsImprovement');
  });

  test('removing a photo removes only its result', () => {
    const state = captureReducer(checked(), { type: 'photoRemoved', photoId: 'b', now: 20 });
    const { checks } = active(state);
    expect(Object.keys(checks).sort()).toEqual(['a', 'c']);
    expect(outcomeOfCheck(checks.a)).toBe('passed');
    expect(outcomeOfCheck(checks.c)).toBe('needsImprovement');
  });

  test('replacing a photo (a retake) removes only its result: the new picture has not been checked', () => {
    const state = captureReducer(checked(), { type: 'photoReplaced', photoId: 'c', photo: photo('c', 'file:///photos/c2.jpg'), now: 20 });
    const { checks, photos } = active(state);
    expect(Object.keys(checks).sort()).toEqual(['a', 'b']);
    expect(photos.items.map(p => p.id)).toEqual(['a', 'b', 'c']);
    expect(outcomeOfCheck(checks.c)).toBe('notChecked');
  });

  test('a retake that gets a NEW id also leaves no result behind for the old id', () => {
    const state = captureReducer(checked(), { type: 'photoReplaced', photoId: 'b', photo: photo('b9'), now: 20 });
    expect(Object.keys(active(state).checks).sort()).toEqual(['a', 'c']);
  });

  test('discarding the session leaves no results at all', () => {
    const state = captureReducer(checked(), { type: 'discard', now: 30 });
    expect(state.kind).toBe('discarded');
    expect(JSON.stringify(state)).not.toMatch(/outcome|criteria/);
  });

  test('a check never changes the photo list or the step', () => {
    const before = active(withPhotos('a', 'b'));
    const after = active(captureReducer(withPhotos('a', 'b'), { type: 'photoCheckChanged', photoId: 'a', photoUri: photo('a').uri, check: { kind: 'running' }, now: 9 }));
    expect(after.photos).toEqual(before.photos);
    expect(after.step).toBe(before.step);
  });
});
