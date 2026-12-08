/**
 * BUG-03: the start-up dry run runs once, reports through the log only, treats the observation session's photos as referenced,
 * never throws, and changes nothing. The entry file starts it without waiting.
 */
import type { StagedPhotoMetadata } from '../../../services/camera/photoMetadata';
import { resetPhotoMetadataStoreForTests } from '../../../services/camera/photoMetadataStore';
import type { StagingEntry } from '../../../services/camera/orphanStagingScan';
import { activeCaptureSessionId, deliverCapturedPhoto, stopSessionPhotoCleanupForTests } from '../camera/cameraCaptureSink';
import {
  describeStagingDryRun,
  getLastStagingDryRun,
  resetStartupStagingScanForTests,
  runStartupStagingDryRun,
} from '../camera/startupStagingScan';
import { resetCaptureSession, startCaptureSession } from '../capture/useCaptureSession';
import { discardRevisionPhotos, revisionPhotoTarget, startRevisionPhotos } from '../camera/revisionPhotos';
import { discardTaskPhotos, startTaskPhotos, taskPhotoTarget } from '../camera/taskPhotos';

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

const nameAt = (iso: string, tail: string) => `ph_${Date.parse(iso).toString(36)}_${tail}.jpg`;
const FILES: StagingEntry[] = [
  { name: nameAt('2026-11-21T02:54:31.915Z', 'aaaa1111'), size: 559_104, isFile: true },
  { name: nameAt('2026-11-21T16:20:00.000Z', 'bbbb2222'), size: 438_272, isFile: true },
];

const photo = (name: string): StagedPhotoMetadata => ({
  id: name.replace(/\.jpg$/, ''),
  uri: `file:///data/user/0/app/files/photos/staging/${name}`,
  width: 1440,
  height: 1920,
  sizeBytes: 100,
  mimeType: 'image/jpeg',
  capturedAt: '2026-11-21T16:20:00.000Z',
  orientation: null,
  isMirrored: null,
  flash: 'auto',
});

const lister = (entries: StagingEntry[] = FILES) => {
  const listStaging = jest.fn(async () => entries);
  return { listStaging, loadLister: () => ({ ok: true as const, value: { listStaging } }) };
};

beforeEach(() => {
  resetStartupStagingScanForTests();
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
});
afterEach(() => {
  stopSessionPhotoCleanupForTests();
  resetCaptureSession();
});

describe('the start-up dry run', () => {
  test('with no session it reports every staged photo as a candidate and says nothing was changed', async () => {
    const log = jest.fn();
    const l = lister();
    const result = await runStartupStagingDryRun({ loadLister: l.loadLister, log });
    expect(result).toMatchObject({ kind: 'scanned', total: 2, active: 0 });
    const lines = log.mock.calls.map(c => c[0] as string);
    expect(lines[0]).toContain('[staging-dry-run] files=2 active=0 orphanCandidates=2');
    expect(lines[0]).toContain('Nothing was deleted or changed.');
    expect(lines.slice(1)).toHaveLength(2);
    expect(lines[1]).toContain(FILES[0].name);
    expect(lines[1]).toContain('taken=2026-11-21T02:54:31.915Z');
    expect(getLastStagingDryRun()).toBe(result);
  });

  test('photos of the Task completion and of a revision in progress (a file but no database row) are never candidates either', async () => {
    startTaskPhotos(10);
    taskPhotoTarget.deliver(photo(FILES[0].name), taskPhotoTarget.activeSessionId());
    startRevisionPhotos();
    revisionPhotoTarget.deliver(photo(FILES[1].name), revisionPhotoTarget.activeSessionId());
    const log = jest.fn();
    const result = await runStartupStagingDryRun({ loadLister: lister().loadLister, log });
    if (result?.kind !== 'scanned') throw new Error('not scanned');
    expect(result.active).toBe(2);
    expect(result.orphans).toEqual([]); // report only: nothing was listed for deletion either
    discardTaskPhotos();
    discardRevisionPhotos();
  });

  test('a photo the observation session references is active, not a candidate (the active capture is protected)', async () => {
    startCaptureSession();
    deliverCapturedPhoto(photo(FILES[1].name), activeCaptureSessionId());
    const log = jest.fn();
    const result = await runStartupStagingDryRun({ loadLister: lister().loadLister, log });
    if (result?.kind !== 'scanned') throw new Error('not scanned');
    expect(result.active).toBe(1);
    expect(result.orphans.map(o => o.name)).toEqual([FILES[0].name]);
  });

  test('it runs once per app start: a second call does nothing and does not list the folder again', async () => {
    const l = lister();
    await runStartupStagingDryRun({ loadLister: l.loadLister, log: jest.fn() });
    const again = await runStartupStagingDryRun({ loadLister: l.loadLister, log: jest.fn() });
    expect(again).toBeNull();
    expect(l.listStaging).toHaveBeenCalledTimes(1);
  });

  test('it never throws: an unloadable file library, a failing listing or a failing scan just report nothing', async () => {
    const log = jest.fn();
    await expect(runStartupStagingDryRun({ loadLister: () => ({ ok: false, error: 'no fs' }), log })).resolves.toBeNull();
    resetStartupStagingScanForTests();
    await expect(
      runStartupStagingDryRun({ loadLister: lister().loadLister, scan: () => Promise.reject(new Error('scan failed')), log }),
    ).resolves.toBeNull();
    resetStartupStagingScanForTests();
    const failing = { ok: true as const, value: { listStaging: () => Promise.reject(new Error('io')) } };
    const result = await runStartupStagingDryRun({ loadLister: () => failing, log });
    expect(result).toEqual({ kind: 'unavailable', reason: 'listFailed' });
    expect(log.mock.calls[0][0]).toContain('could not read the staging folder');
  });

  test('the report is capped at 100 candidate lines and says how many more', () => {
    const orphans = Array.from({ length: 105 }, (_v, i) => ({ name: `ph_x${i}.jpg`, sizeBytes: 1024, capturedAt: null }));
    const lines = describeStagingDryRun({ kind: 'scanned', total: 105, active: 0, tooNew: 0, ignored: 0, orphans, orphanBytes: 105 * 1024 });
    expect(lines).toHaveLength(1 + 100 + 1);
    expect(lines[lines.length - 1]).toContain('and 5 more');
  });

  test('skipped and unavailable results are described as "nothing was changed"', () => {
    expect(describeStagingDryRun({ kind: 'skipped', reason: 'captureInFlight' })[0]).toContain('Nothing was changed');
    expect(describeStagingDryRun({ kind: 'unavailable', reason: 'listFailed' })[0]).toContain('Nothing was changed');
  });
});

describe('the entry file', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'index.js'), 'utf8');

  test('starts the dry run exactly once in a release build (the else branch), after the camera registrations and before the app is registered, without awaiting it', () => {
    expect(index.match(/runStartupStagingDryRun\(\);/g)).toHaveLength(1);
    expect(index).not.toMatch(/await\s+runStartupStagingDryRun|\.then\(.*runStartupStagingDryRun/);
    expect(index.indexOf('runStartupStagingDryRun();')).toBeGreaterThan(index.indexOf('registerNativePhotoCheckPort(setCapturePorts);'));
    expect(index.indexOf('runStartupStagingDryRun();')).toBeLessThan(index.indexOf('AppRegistry.registerComponent'));
    expect(index).toMatch(/\} else \{[^}]*runStartupStagingDryRun\(\);\s*\}/);
  });

  test('in a debug build the workspace unlock starts it (once per process), after the draft stores are registered (DB-2 step 7 and 8)', () => {
    const installer = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'dev', 'db', 'installPersistence.ts'), 'utf8');
    expect(installer.indexOf('setDraftStores({')).toBeGreaterThan(-1);
    expect(installer.indexOf('runStartupStagingDryRun().catch')).toBeGreaterThan(installer.indexOf('setDraftStores({'));
    expect(installer).not.toMatch(/await\s+runStartupStagingDryRun/);
  });

  test('the entry still does not mention deletion or the file library', () => {
    expect(index).not.toMatch(/unlink|react-native-fs|loadCameraFs|photoCleanup|discardStagedPhoto/);
  });
});
