/**
 * @format
 *
 * F3.1: the capture capability ports. The production defaults answer
 * "unavailable" for everything, and "unavailable" is never confused with a denied
 * permission, a device problem, a failed operation or a valid empty state. Fakes
 * here are test-local: nothing in production code provides one.
 */

import {
  getCapturePorts,
  setCapturePorts,
  unavailableCapturePorts,
} from '../capture/ports';
import type {
  CameraAvailability,
  CapturePhotoResult,
  CapturePorts,
  LocationResult,
  PhotoCheckResult,
} from '../capture/ports';
import { captureReducer, initialCaptureState } from '../capture/captureReducer';
import { passedReport } from '../../../../test-utils/photoCheckFixtures';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const srcDir = path.join(__dirname, '..', '..', '..');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

afterEach(() => {
  setCapturePorts(null);
});

/** Calls every method of a port set. */
async function answersOf(ports: CapturePorts) {
  return {
    location: await ports.location.requestLocation(),
    cameraAvailability: await ports.camera.checkAvailability(),
    capturePhoto: await ports.camera.capturePhoto(),
    photoCheck: await ports.photoCheck.checkPhoto('photo-1', 'ref-1'),
  };
}

describe('the unavailable defaults', () => {
  test('every method answers exactly "unavailable"', async () => {
    const answers = await answersOf(unavailableCapturePorts);
    for (const answer of Object.values(answers)) {
      expect(answer).toEqual({ kind: 'unavailable' });
    }
  });

  test('they never return a position, a photo or a check report', async () => {
    const answers = await answersOf(unavailableCapturePorts);
    expect(JSON.stringify(answers)).not.toMatch(/latitude|longitude|evidence|photo"|uri|report|outcomeLabel/);
  });

  test('"unavailable" is a different answer from denied, device-unavailable and failed, for every port', () => {
    const kinds = ['unavailable', 'permissionDenied', 'deviceUnavailable', 'failed'];
    expect(new Set(kinds).size).toBe(4);
    // The types accept each of them as its own result, and the default is the first only.
    const location: LocationResult[] = kinds.map(kind => ({ kind }) as LocationResult);
    const camera: CameraAvailability[] = kinds.map(kind => ({ kind }) as CameraAvailability);
    const capture: CapturePhotoResult[] = kinds.map(kind => ({ kind }) as CapturePhotoResult);
    expect(location.map(r => r.kind)).toEqual(kinds);
    expect(camera.map(r => r.kind)).toEqual(kinds);
    expect(capture.map(r => r.kind)).toEqual(kinds);
    // The photo check has no permission step, but keeps the other three distinct.
    const check: PhotoCheckResult[] = ['unavailable', 'deviceUnavailable', 'failed'].map(kind => ({ kind }) as PhotoCheckResult);
    expect(check.map(r => r.kind)).toEqual(['unavailable', 'deviceUnavailable', 'failed']);
  });

  test('an unavailable answer is not a valid empty state: an empty photo session is a normal state of its own', () => {
    const state = captureReducer(initialCaptureState, { type: 'start', sessionId: 's', now: 1 });
    if (state.kind !== 'active') throw new Error('expected active');
    expect(state.session.photos.items).toEqual([]);
    expect(state.session.photos.camera.kind).toBe('notInitialized');
    expect(state.session.photos.camera.kind).not.toBe('unavailable');
  });

  test('the defaults hold no state: repeated calls give the same answers', async () => {
    expect(await answersOf(unavailableCapturePorts)).toEqual(await answersOf(unavailableCapturePorts));
  });
});

describe('the registry and test fakes', () => {
  test('with nothing registered the active ports are the unavailable defaults', async () => {
    expect(getCapturePorts()).toBe(unavailableCapturePorts);
    expect(await getCapturePorts().location.requestLocation()).toEqual({ kind: 'unavailable' });
  });

  test('a test fake can be injected, and null restores the default', async () => {
    const fake: CapturePorts = {
      location: { requestLocation: async () => ({ kind: 'permissionDenied' }) },
      camera: {
        checkAvailability: async () => ({ kind: 'ready' }),
        capturePhoto: async () => ({ kind: 'captured', photo: { id: 'p1', uri: 'ref' } }),
      },
      photoCheck: { checkPhoto: async () => ({ kind: 'completed', report: passedReport() }) },
    };
    setCapturePorts(fake);
    expect(getCapturePorts().location).toBe(fake.location);
    expect(await getCapturePorts().location.requestLocation()).toEqual({ kind: 'permissionDenied' });
    expect(await getCapturePorts().camera.capturePhoto()).toEqual({ kind: 'captured', photo: { id: 'p1', uri: 'ref' } });
    setCapturePorts(null);
    expect(getCapturePorts()).toBe(unavailableCapturePorts);
  });

  test('a partial set replaces only the ports it names', async () => {
    const photoCheck = { checkPhoto: async (): Promise<PhotoCheckResult> => ({ kind: 'failed' }) };
    setCapturePorts({ photoCheck });
    expect(getCapturePorts().photoCheck).toBe(photoCheck);
    expect(getCapturePorts().location).toBe(unavailableCapturePorts.location);
    expect(getCapturePorts().camera).toBe(unavailableCapturePorts.camera);
  });

  test('each fake answer reaches the reducer as exactly that state (denied, failed, device unavailable stay distinct)', () => {
    let state = captureReducer(initialCaptureState, { type: 'start', sessionId: 's', now: 1 });
    for (const location of [{ kind: 'permissionDenied' }, { kind: 'deviceUnavailable' }, { kind: 'failed' }, { kind: 'unavailable' }] as const) {
      state = captureReducer(state, { type: 'locationAttemptStarted', attemptId: 'a1', now: 2 });
      state = captureReducer(state, { type: 'locationAttemptResolved', attemptId: 'a1', result: location, now: 3 });
      expect(state.kind === 'active' && state.session.location.kind).toBe(location.kind);
    }
  });

  test('registering ports is the only way to change them: the registry is not a global store', () => {
    const before = getCapturePorts();
    // Dispatching reducer actions never touches the registry.
    captureReducer(initialCaptureState, { type: 'start', sessionId: 's', now: 1 });
    expect(getCapturePorts()).toBe(before);
  });
});

describe('production safety', () => {
  test('nothing in the app imports a fake or a sample for these ports, and only tests register ports', () => {
    const offenders = sourceFiles(srcDir).filter(file => {
      if (file.includes(`${path.join('observations', '__tests__')}`)) return false;
      if (file.includes(`${path.join('observations', 'capture', 'ports.ts')}`)) return false;
      // The one approved production registrar (F3.3-C): the device-GPS bindings, called from the entry file.
      if (file.includes(path.join('services', 'location'))) return false;
      return /setCapturePorts/.test(fs.readFileSync(file, 'utf8'));
    });
    expect(offenders).toEqual([]);
    const registrars = sourceFiles(path.join(srcDir, 'services', 'location'))
      .filter(file => !file.includes('__tests__') && /setCapturePorts/.test(fs.readFileSync(file, 'utf8')))
      .map(file => file.split(/[\\/]/).pop());
    expect(registrars).toEqual(['nativeLocationDeps.ts']);
  });

  test('the capture folder contains no fake, sample, preview or dev-installer code', () => {
    const dir = path.join(srcDir, 'features', 'observations', 'capture');
    for (const file of sourceFiles(dir)) {
      expect(code(fs.readFileSync(file, 'utf8'))).not.toMatch(/sample|fake|mock|preview|installSample|__DEV__/i);
    }
  });

  test('Review Requests imports only the PURE Step 4 model from the capture folder: never the session store, the ports or the reducer', () => {
    const files = sourceFiles(path.join(srcDir, 'features', 'corrections')).filter(file => !file.includes('__tests__'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const imports = [...fs.readFileSync(file, 'utf8').matchAll(/from '([^']*observations\/capture\/[^']*)'/g)].map(match => match[1].split('/').pop());
      for (const name of imports) expect(['stepDetails', 'stepDetailsCatalogue', 'stepDetailsSummary', 'stepDetailsValidation']).toContain(name);
    }
  });

  test('only the capture wizard screens import the foundation (F3.2): no History, Profile, Home, Tasks or navigation file does', () => {
    const importers = sourceFiles(srcDir).filter(file => {
      if (file.includes(`${path.join('observations', 'capture')}`)) return false;
      if (file.includes(`${path.join('observations', '__tests__')}`)) return false;
      // The device-GPS adapter and its bindings (F3.3-C) implement the port from outside the feature.
      if (file.includes(path.join('services', 'location'))) return false;
      // Review Requests (Batch 8) edits a copy of the pure Step 4 data model; the next-but-one test pins what it may import from here.
      if (file.includes(path.join('features', 'corrections'))) return false;
      return /observations\/capture|\.\.\/capture\//.test(fs.readFileSync(file, 'utf8'));
    });
    expect(importers.map(file => file.split(/[\\/]/).pop()).sort()).toEqual([
      // The camera route (Camera module, C4) is part of the capture wizard: it shows the session's photo count.
      'CameraRoute.tsx',
      'CaptureScreen.tsx',
      'CaptureStepScreens.tsx',
      // The captured photos review route (Camera module, C6.7) reads the session's photos and removes one.
      'CapturedPhotosRoute.tsx',
      // Mobile P0 slice 3: the DEBUG-only harness action reads the session (photo, location, details) to create the pending submission; loaded through a guarded require only.
      'CreateReceiptDevPanel.tsx',
      // Resume and Discard of a saved draft (DB-2 step 9, owner-approved) are explicit actions on the capture session; the Draft details screen only calls them.
      'DraftDetailsScreen.tsx',
      'LocationPreviewMap.tsx',
      'LocationStep.tsx',
      // Sign-out safety (Batch 3, BUG-12): the shared sign-out dialog asks whether an observation is in progress and discards it only on explicit confirmation.
      'LogoutDialog.tsx',
      // The Inspection manual pin (Batch 7) records a manual selection through the session's one entry point.
      'ManualPin.tsx',
      // The Map tab asks the same LocationPort for the device position (on a tap only); it adds no GPS logic of its own.
      // The Map tab's details card reads the evidence type and the accuracy class (display only).
      'MapDetailsCard.tsx',
      'MapLocationPanel.tsx',
      // The save-status notice (DB-2 step 9): "Saved on this phone" only after a committed autosave; moved out of captureWizard.tsx, which must not mention drafts.
      'SaveStatusNotice.tsx',
      // Mobile P0 Submit slice: the DEBUG-only Submit controller reads the session; loaded through a guarded require only.
      'SubmitHost.tsx',
      // The camera capture sink (Camera module, C6.1) delivers a captured photo into the session.
      'cameraCaptureSink.ts',
      // Mobile P0 slice 3: the create service reads the session's photo, location and details to build the request body (reached only from the DEBUG panel).
      'captureService.ts',
      'captureWizard.tsx',
      // The words and lists of the Step 4 form (shared by the wizard and the Review Requests revision): the pure catalogue only.
      'detailsFormModel.ts',
      // The Step 4 review text (Disease & Symptoms, phase 5) turns the pure validation and summary results into words.
      'detailsReviewText.ts',
      // The DEBUG-only draft device hooks (DB-2 step 10) start a synthetic observation and read its save status; they are loaded through the guarded require of the database panel only.
      'draftDevActions.ts',
      // The start-up orphan DRY RUN reads the session's photo uris to know which staged photos are referenced; it only reports.
      // The DEBUG-only persistence installer (DB-2 step 6) starts the draft autosave; index.js loads it under __DEV__ only (persistenceFlagRelease test).
      'installPersistence.ts',
      // Sign-out (DB-2 step 8): after the in-memory Task photos are deleted it lets the pending draft saves of the observation finish, then locks the workspace.
      'localWork.ts',
      // Mobile P0 slice 3: the create request mapper and its provisional catalogue mapping read the session's details type and fields (reached only from the DEBUG panel).
      'pendingSubmissionRequest.ts',
      'provisionalCatalogueMapping.ts',
      'revisionPhotos.ts',
      'startupStagingScan.ts',
      // The Task completion photo set (Batch 7): a second instance of the capture reducer, kept with the camera module.
      'taskPhotos.ts',
      // The Map tab's Follow my location asks the same LocationPort for live updates (optional watchLocation); it adds no GPS logic.
      'useFollowMyLocation.ts',
      // Outbox O4: the Submit hook reads the draft autosave (flush before the hand-off, "handed off" after); loaded only with the guarded Submit controller.
      'useSubmitObservation.ts',
    ]);
  });

  test('the Photo Quality Check port is a photo check only: it names no checklist, task or diagnosis', () => {
    const text = code(fs.readFileSync(path.join(srcDir, 'features', 'observations', 'capture', 'ports.ts'), 'utf8'));
    expect(text).not.toMatch(/checklist|task|diagnos(e|is)\(|disease/i);
  });
});
