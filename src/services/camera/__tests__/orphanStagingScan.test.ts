/**
 * BUG-03: the orphan scan only FINDS and reports unreferenced staged photos. These tests also prove it cannot delete, move,
 * rename, write or modify anything: it is given a read-only lister and nothing else, and its sources contain no such call.
 */
import { DEFAULT_MIN_ORPHAN_AGE_MS, capturedAtFromName, scanOrphanedStagedPhotos } from '../orphanStagingScan';
import type { OrphanScanDeps, StagingEntry } from '../orphanStagingScan';

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

const NOW = Date.parse('2026-11-22T12:00:00.000Z');
const idle = () => ({ inFlight: false, epoch: 0 });
const nameAt = (iso: string, tail = 'abcd1234') => `ph_${Date.parse(iso).toString(36)}_${tail}.jpg`;
const file = (name: string, size = 400_000): StagingEntry => ({ name, size, isFile: true });

// Names and times like the 31 real files found on the phone (2026-11-21 02:54 to 2026-11-22 11:03).
const OLD = [
  file(nameAt('2026-11-21T02:54:31.915Z', 'aaaa1111'), 559_104),
  file(nameAt('2026-11-21T16:20:00.000Z', 'bbbb2222'), 438_272),
  file(nameAt('2026-11-22T11:03:09.460Z', 'cccc3333'), 437_000),
];

const deps = (over: Partial<OrphanScanDeps> = {}): OrphanScanDeps => ({
  listStaging: async () => OLD,
  activePhotoUris: () => [],
  activity: idle,
  now: () => NOW,
  ...over,
});

describe('what is reported', () => {
  test('with no session every staged photo is a candidate, oldest first, with its capture time and size', async () => {
    const result = await scanOrphanedStagedPhotos(deps());
    expect(result.kind).toBe('scanned');
    if (result.kind !== 'scanned') return;
    expect(result.total).toBe(3);
    expect(result.active).toBe(0);
    expect(result.orphans.map(o => o.capturedAt)).toEqual(['2026-11-21T02:54:31.915Z', '2026-11-21T16:20:00.000Z', '2026-11-22T11:03:09.460Z']);
    expect(result.orphans[0]).toEqual({ name: OLD[0].name, sizeBytes: 559_104, capturedAt: '2026-11-21T02:54:31.915Z' });
    expect(result.orphanBytes).toBe(559_104 + 438_272 + 437_000);
  });

  test('a photo the session references is active, not a candidate', async () => {
    const result = await scanOrphanedStagedPhotos(
      deps({ activePhotoUris: () => [`file:///data/user/0/app/files/photos/staging/${OLD[1].name}`] }),
    );
    if (result.kind !== 'scanned') throw new Error('not scanned');
    expect(result.active).toBe(1);
    expect(result.orphans.map(o => o.name)).toEqual([OLD[0].name, OLD[2].name]);
  });

  test('a photo younger than the minimum age is kept out of the candidates (tooNew)', async () => {
    const fresh = file(nameAt('2026-11-22T11:59:30.000Z'));
    const result = await scanOrphanedStagedPhotos(deps({ listStaging: async () => [...OLD, fresh] }));
    if (result.kind !== 'scanned') throw new Error('not scanned');
    expect(result.tooNew).toBe(1);
    expect(result.orphans.map(o => o.name)).not.toContain(fresh.name);
    expect(DEFAULT_MIN_ORPHAN_AGE_MS).toBe(60_000);
    const old = await scanOrphanedStagedPhotos(deps({ listStaging: async () => [fresh], minAgeMs: 10_000 }));
    if (old.kind !== 'scanned') throw new Error('not scanned');
    expect(old.orphans).toHaveLength(1);
  });

  test('anything that is not a staged photo file is ignored, never a candidate', async () => {
    const entries: StagingEntry[] = [
      ...OLD,
      { name: 'ph_dir.jpg', size: 0, isFile: false },
      file('.nomedia', 0),
      file('notes.txt'),
      file('photo.png'),
      file('../escape.jpg'),
      file('a b.jpg'),
    ];
    const result = await scanOrphanedStagedPhotos(deps({ listStaging: async () => entries }));
    if (result.kind !== 'scanned') throw new Error('not scanned');
    expect(result.ignored).toBe(6);
    expect(result.orphans).toHaveLength(3);
  });

  test('an empty or missing folder is a normal, empty result', async () => {
    const result = await scanOrphanedStagedPhotos(deps({ listStaging: async () => [] }));
    expect(result).toMatchObject({ kind: 'scanned', total: 0, active: 0, orphans: [], orphanBytes: 0 });
  });

  test('a name without a usable time is still reported, with capturedAt null (and is not treated as too new)', async () => {
    const result = await scanOrphanedStagedPhotos(deps({ listStaging: async () => [file('ph_zzzzzzzzzzzzzz_x.jpg'), file('custom-name.jpg')] }));
    if (result.kind !== 'scanned') throw new Error('not scanned');
    expect(result.orphans.map(o => o.capturedAt)).toEqual([null, null]);
  });
});

describe('capturedAtFromName', () => {
  test('decodes the base36 time, and refuses implausible ones', () => {
    expect(capturedAtFromName(nameAt('2026-11-22T11:03:09.460Z'), NOW)).toBe(Date.parse('2026-11-22T11:03:09.460Z'));
    expect(capturedAtFromName('ph_1_x.jpg', NOW)).toBeNull(); // 1970
    expect(capturedAtFromName(nameAt('2030-01-01T00:00:00.000Z'), NOW)).toBeNull(); // the future
    expect(capturedAtFromName('other.jpg', NOW)).toBeNull();
  });
});

describe('a capture in progress is protected', () => {
  test('a capture running before the scan: skipped, and the folder is not even listed', async () => {
    const listStaging = jest.fn(async () => OLD);
    const result = await scanOrphanedStagedPhotos(deps({ listStaging, activity: () => ({ inFlight: true, epoch: 3 }) }));
    expect(result).toEqual({ kind: 'skipped', reason: 'captureInFlight' });
    expect(listStaging).not.toHaveBeenCalled();
  });

  test('a capture that starts while the folder is listed: skipped (its file may not be known to the session yet)', async () => {
    let epoch = 0;
    const result = await scanOrphanedStagedPhotos(
      deps({
        listStaging: async () => {
          epoch += 1;
          return OLD;
        },
        activity: () => ({ inFlight: false, epoch }),
      }),
    );
    expect(result).toEqual({ kind: 'skipped', reason: 'captureStarted' });
  });

  test('a capture that is running when the listing returns: skipped', async () => {
    let calls = 0;
    const result = await scanOrphanedStagedPhotos(deps({ activity: () => ({ inFlight: ++calls > 1, epoch: 0 }) }));
    expect(result).toEqual({ kind: 'skipped', reason: 'captureStarted' });
  });
});

describe('failures never throw', () => {
  test('a listing that rejects or throws is "unavailable"', async () => {
    expect(await scanOrphanedStagedPhotos(deps({ listStaging: () => Promise.reject(new Error('io')) }))).toEqual({ kind: 'unavailable', reason: 'listFailed' });
    expect(
      await scanOrphanedStagedPhotos(
        deps({
          listStaging: () => {
            throw new Error('sync');
          },
        }),
      ),
    ).toEqual({ kind: 'unavailable', reason: 'listFailed' });
  });

  test('a failing activity reader or session reader does not throw either', async () => {
    const boom = () => {
      throw new Error('x');
    };
    await expect(scanOrphanedStagedPhotos(deps({ activity: boom }))).resolves.toEqual({ kind: 'unavailable', reason: 'listFailed' });
    await expect(scanOrphanedStagedPhotos(deps({ activePhotoUris: boom }))).resolves.toEqual({ kind: 'unavailable', reason: 'listFailed' });
  });
});

describe('it cannot delete or modify anything', () => {
  test('mutating file-system functions placed next to the listing are never called, and the listing is not modified', async () => {
    const mutators = { unlink: jest.fn(), moveFile: jest.fn(), rename: jest.fn(), writeFile: jest.fn(), copyFile: jest.fn(), mkdir: jest.fn(), unlinkAll: jest.fn() };
    const entries = OLD.map(e => ({ ...e }));
    const before = JSON.stringify(entries);
    await scanOrphanedStagedPhotos({ ...deps({ listStaging: async () => entries }), ...mutators } as unknown as OrphanScanDeps);
    for (const fn of Object.values(mutators)) {
      expect(fn).not.toHaveBeenCalled();
    }
    expect(JSON.stringify(entries)).toBe(before);
  });

  test('the sources of the dry run contain no deletion, move, rename, write or copy call and import no deleting module', () => {
    const root = path.join(__dirname, '..', '..', '..');
    const files = [
      path.join(root, 'services', 'camera', 'orphanStagingScan.ts'),
      path.join(root, 'services', 'camera', 'loadStagingList.ts'),
      path.join(root, 'features', 'observations', 'camera', 'startupStagingScan.ts'),
    ];
    const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    for (const f of files) {
      const code = strip(fs.readFileSync(f, 'utf8'));
      expect([f, /\b(unlink|moveFile|rename|writeFile|appendFile|copyFile|mkdir|touch|truncate|removeFile|discardStagedPhoto|photoCleanup|cleanupSessionPhotos|removePhotoMetadata)\b/.test(code)]).toEqual([f, false]);
    }
    // the lister reads only: exists + readDir
    const lister = strip(fs.readFileSync(files[1], 'utf8'));
    expect(lister).toMatch(/RNFS\.exists/);
    expect(lister).toMatch(/RNFS\.readDir/);
    expect(lister.match(/RNFS\.\w+/g)?.sort()).toEqual(['RNFS.DocumentDirectoryPath', 'RNFS.exists', 'RNFS.readDir']);
  });
});
