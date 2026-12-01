import type { CameraFs } from '../cameraFs';
import { discardStagedPhoto, MAX_NAME_ATTEMPTS, stagePhoto } from '../photoStaging';
import type { StagingDeps } from '../photoStaging';

const ROOT = '/data/user/0/app/files';
const STAGING = `${ROOT}/photos/staging`;
const TEMP = '/data/user/0/app/cache/temp1.jpg';

type Op = 'mkdir' | 'exists' | 'size' | 'moveFile' | 'unlink';

/** In-memory file system. `failOn` makes one operation throw; `moveLeavesPartial` copies then throws. */
function memoryFs(
  files: Record<string, number>,
  options: { failOn?: Op; failExistsFor?: string; moveLeavesPartial?: boolean; moveKeepsSource?: boolean; failUnlinkFor?: string } = {},
) {
  const store = new Map<string, number>(Object.entries(files));
  const dirs = new Set<string>();
  const log: string[] = [];
  const fs: CameraFs = {
    privateRoot: ROOT,
    exists: async path => {
      if (options.failOn === 'exists' || options.failExistsFor === path) throw new Error('io');
      return store.has(path) || dirs.has(path);
    },
    size: async path => {
      if (options.failOn === 'size') throw new Error('io');
      const size = store.get(path);
      if (size === undefined) throw new Error('ENOENT');
      return size;
    },
    readBase64: async () => '/9j/',
    mkdir: async path => {
      log.push(`mkdir ${path}`);
      if (options.failOn === 'mkdir') throw new Error('io');
      dirs.add(path);
    },
    moveFile: async (from, to) => {
      log.push(`move ${from} -> ${to}`);
      if (options.failOn === 'moveFile') {
        if (options.moveLeavesPartial) store.set(to, 1);
        throw new Error('io');
      }
      const size = store.get(from);
      if (size === undefined) throw new Error('ENOENT');
      store.set(to, size);
      if (!options.moveKeepsSource) store.delete(from);
    },
    unlink: async path => {
      log.push(`unlink ${path}`);
      if (options.failOn === 'unlink' || options.failUnlinkFor === path) throw new Error('io');
      store.delete(path);
    },
  };
  return { fs, store, dirs, log };
}

const clock = () => Date.UTC(2026, 10, 20, 9, 30, 0, 0);

function deps(fs: CameraFs, ids: string[]): StagingDeps {
  let index = 0;
  return { fs, now: clock, newId: () => ids[Math.min(index++, ids.length - 1)] };
}

const input = (overrides: { sizeBytes?: number } = {}) => ({
  source: { filePath: TEMP, width: 1440, height: 1920, orientation: 'right' as const, isMirrored: false },
  sizeBytes: overrides.sizeBytes ?? 200_000,
  flash: 'on' as const,
});

describe('stagePhoto: success', () => {
  test('creates photos/staging under the app-private root, moves the file there and answers a file:// URI', async () => {
    const { fs, store, log } = memoryFs({ [TEMP]: 200_000 });
    const result = await stagePhoto(deps(fs, ['photo_a1']), input());
    expect(log[0]).toBe(`mkdir ${STAGING}`);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.photo.uri).toBe(`file://${STAGING}/photo_a1.jpg`);
    expect(store.get(`${STAGING}/photo_a1.jpg`)).toBe(200_000);
    expect(store.has(TEMP)).toBe(false);
  });

  test('the metadata has the injected id and clock, the ACTUAL size and dimensions, orientation, mirroring and flash', async () => {
    const { fs } = memoryFs({ [TEMP]: 187_654 });
    const result = await stagePhoto(deps(fs, ['id-7']), input({ sizeBytes: 187_654 }));
    expect(result).toEqual({
      ok: true,
      photo: {
        id: 'id-7',
        uri: `file://${STAGING}/id-7.jpg`,
        width: 1440,
        height: 1920,
        sizeBytes: 187_654,
        mimeType: 'image/jpeg',
        capturedAt: '2026-11-20T09:30:00.000Z',
        orientation: 'right',
        isMirrored: false,
        flash: 'on',
      },
    });
  });

  test('the public result never contains the absolute temp or staging path (only the file:// URI has it)', async () => {
    const { fs } = memoryFs({ [TEMP]: 200_000 });
    const result = await stagePhoto(deps(fs, ['p1']), input());
    if (!result.ok) throw new Error('expected success');
    const { uri, ...rest } = result.photo;
    expect(uri.startsWith('file:///')).toBe(true);
    expect(JSON.stringify(rest)).not.toContain('/data/');
    expect(JSON.stringify(rest)).not.toContain('temp1');
  });

  test('a trailing slash on the private root does not double the separator', async () => {
    const { fs } = memoryFs({ [TEMP]: 5 });
    const result = await stagePhoto(deps({ ...fs, privateRoot: `${ROOT}/` }, ['p1']), input({ sizeBytes: 5 }));
    expect(result.ok && result.photo.uri).toBe(`file://${STAGING}/p1.jpg`);
  });

  test('a copy-style move that leaves the source behind still ends with the temp file removed', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 200_000 }, { moveKeepsSource: true });
    const result = await stagePhoto(deps(fs, ['p1']), input());
    expect(result.ok).toBe(true);
    expect(store.has(TEMP)).toBe(false);
  });
});

describe('stagePhoto: names and existing files', () => {
  test('never overwrites an existing photo: a taken name is skipped and the next id is used', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 200_000, [`${STAGING}/dup.jpg`]: 42 });
    const result = await stagePhoto(deps(fs, ['dup', 'fresh']), input());
    expect(result.ok && result.photo.id).toBe('fresh');
    expect(store.get(`${STAGING}/dup.jpg`)).toBe(42);
    expect(store.get(`${STAGING}/fresh.jpg`)).toBe(200_000);
  });

  test('fails with nameCollision after the bounded attempts, leaves the existing files alone and removes the temp file', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 200_000, [`${STAGING}/dup.jpg`]: 42 });
    let calls = 0;
    const newId = () => {
      calls += 1;
      return 'dup';
    };
    const result = await stagePhoto({ fs, now: clock, newId }, input());
    expect(result).toEqual({ ok: false, reason: 'nameCollision', tempRemoved: true });
    expect(calls).toBe(MAX_NAME_ATTEMPTS);
    expect(store.get(`${STAGING}/dup.jpg`)).toBe(42);
    expect(store.has(TEMP)).toBe(false);
  });

  test.each(['', '../evil', 'a/b', 'a b', 'x.jpg', 'a'.repeat(65)])('rejects the unsafe id %j and cleans the temp file', async id => {
    const { fs, store, log } = memoryFs({ [TEMP]: 200_000 });
    const result = await stagePhoto(deps(fs, [id]), input());
    expect(result).toEqual({ ok: false, reason: 'invalidId', tempRemoved: true });
    expect(log.some(entry => entry.startsWith('move'))).toBe(false);
    expect(store.has(TEMP)).toBe(false);
  });

  test('two stagings in a row get different names and both files exist', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 10, '/c/t2.jpg': 20 });
    const d = deps(fs, ['one', 'two']);
    const a = await stagePhoto(d, { ...input({ sizeBytes: 10 }) });
    const b = await stagePhoto(d, { source: { filePath: '/c/t2.jpg', width: 2, height: 3 }, sizeBytes: 20, flash: 'off' });
    expect(a.ok && b.ok).toBe(true);
    expect(store.get(`${STAGING}/one.jpg`)).toBe(10);
    expect(store.get(`${STAGING}/two.jpg`)).toBe(20);
  });
});

describe('stagePhoto: failures and cleanup', () => {
  test('a directory that cannot be prepared is storageUnavailable, no move is tried, the temp file is removed', async () => {
    const { fs, store, log } = memoryFs({ [TEMP]: 200_000 }, { failOn: 'mkdir' });
    const result = await stagePhoto(deps(fs, ['p1']), input());
    expect(result).toEqual({ ok: false, reason: 'storageUnavailable', tempRemoved: true });
    expect(log.some(entry => entry.startsWith('move'))).toBe(false);
    expect(store.has(TEMP)).toBe(false);
  });

  test('a failed move is moveFailed (never reported as staged) and the temp file is removed', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 200_000 }, { failOn: 'moveFile' });
    const result = await stagePhoto(deps(fs, ['p1']), input());
    expect(result).toEqual({ ok: false, reason: 'moveFailed', tempRemoved: true });
    expect(store.size).toBe(0);
  });

  test('a move that failed half way removes the partial destination it created, and nothing else', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 200_000, [`${STAGING}/other.jpg`]: 9 }, { failOn: 'moveFile', moveLeavesPartial: true });
    const result = await stagePhoto(deps(fs, ['p1']), input());
    expect(result).toMatchObject({ ok: false, reason: 'moveFailed' });
    expect(store.has(`${STAGING}/p1.jpg`)).toBe(false);
    expect(store.get(`${STAGING}/other.jpg`)).toBe(9);
  });

  test('a destination with the wrong size after the move is verifyFailed: it is removed, never reported staged', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 100 });
    const result = await stagePhoto(deps(fs, ['p1']), input({ sizeBytes: 200_000 }));
    expect(result).toEqual({ ok: false, reason: 'verifyFailed', tempRemoved: true });
    expect(store.has(`${STAGING}/p1.jpg`)).toBe(false);
  });

  test('a missing source file fails as moveFailed without touching other files', async () => {
    const { fs, store } = memoryFs({ [`${STAGING}/keep.jpg`]: 7 });
    const result = await stagePhoto(deps(fs, ['p1']), input());
    expect(result).toMatchObject({ ok: false, reason: 'moveFailed', tempRemoved: true });
    expect(store.get(`${STAGING}/keep.jpg`)).toBe(7);
  });

  test('when the temp file cannot be deleted the failure says so (tempRemoved false)', async () => {
    const { fs } = memoryFs({ [TEMP]: 200_000 }, { failOn: 'moveFile', failUnlinkFor: TEMP });
    const result = await stagePhoto(deps(fs, ['p1']), input());
    expect(result).toEqual({ ok: false, reason: 'moveFailed', tempRemoved: false });
  });

  test('a file system whose exists() throws never makes stagePhoto throw', async () => {
    const { fs } = memoryFs({ [TEMP]: 200_000 }, { failOn: 'exists' });
    const result = await stagePhoto(deps(fs, ['p1']), input());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.tempRemoved).toBe(false);
  });

  test('a failing clock or id generator fails closed instead of throwing, and cleans the temp file', async () => {
    const { fs, store } = memoryFs({ [TEMP]: 200_000 });
    const result = await stagePhoto(
      { fs, newId: () => 'p1', now: () => { throw new Error('clock'); } },
      input(),
    );
    expect(result.ok).toBe(false);
    expect(store.has(TEMP)).toBe(false);
    const result2 = await stagePhoto({ fs, newId: () => { throw new Error('ids'); }, now: clock }, input());
    expect(result2.ok).toBe(false);
  });
});

describe('discardStagedPhoto', () => {
  test('removes a staged photo by its file:// URI', async () => {
    const { fs, store } = memoryFs({ [`${STAGING}/p1.jpg`]: 5 });
    await expect(discardStagedPhoto(fs, `file://${STAGING}/p1.jpg`)).resolves.toBe(true);
    expect(store.size).toBe(0);
  });

  test('an already-missing file counts as gone', async () => {
    const { fs } = memoryFs({});
    await expect(discardStagedPhoto(fs, `file://${STAGING}/gone.jpg`)).resolves.toBe(true);
  });

  test.each([
    `file://${ROOT}/other/p1.jpg`,
    `file://${STAGING}/../secret.jpg`,
    `file://${STAGING}/sub/p1.jpg`,
    `file://${STAGING}/p1.png`,
    `${STAGING}/p1.jpg`,
    '',
  ])('refuses to delete anything outside photos/staging: %j', async uri => {
    const { fs, store, log } = memoryFs({ [`${ROOT}/other/p1.jpg`]: 1, [`${ROOT}/secret.jpg`]: 1 });
    await expect(discardStagedPhoto(fs, uri)).resolves.toBe(false);
    expect(log.filter(entry => entry.startsWith('unlink'))).toEqual([]);
    expect(store.size).toBe(2);
  });

  test('a file system failure answers false, never throws', async () => {
    const { fs } = memoryFs({ [`${STAGING}/p1.jpg`]: 5 }, { failOn: 'unlink' });
    await expect(discardStagedPhoto(fs, `file://${STAGING}/p1.jpg`)).resolves.toBe(false);
  });
});
