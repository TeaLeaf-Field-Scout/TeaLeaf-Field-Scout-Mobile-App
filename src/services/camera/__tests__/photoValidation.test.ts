import type { FsLike } from '../cameraFs';
import { JPEG_SIGNATURE_BASE64, validatePhotoFile } from '../photoValidation';

interface FakeFile {
  size: number;
  head: string;
}

/** A fake file system holding named files; counts calls so tests can prove validation only READS. */
function fakeFs(files: Record<string, FakeFile>, failOn?: 'exists' | 'size' | 'read') {
  const calls = { unlink: 0, moveFile: 0, mkdir: 0, readArgs: [] as Array<[string, number, number]> };
  const fs: FsLike = {
    exists: async path => {
      if (failOn === 'exists') throw new Error('disk error');
      return path in files;
    },
    size: async path => {
      if (failOn === 'size') throw new Error('disk error');
      return files[path].size;
    },
    readBase64: async (path, length, position) => {
      if (failOn === 'read') throw new Error('disk error');
      calls.readArgs.push([path, length, position]);
      return files[path].head;
    },
    mkdir: async () => {
      calls.mkdir += 1;
    },
    moveFile: async () => {
      calls.moveFile += 1;
    },
    unlink: async () => {
      calls.unlink += 1;
    },
  };
  return { fs, calls };
}

const GOOD: FakeFile = { size: 200_000, head: JPEG_SIGNATURE_BASE64 };
const file = (width = 1440, height = 1920) => ({ filePath: '/cache/a.jpg', width, height });

describe('validatePhotoFile', () => {
  test('accepts a non-empty JPEG with positive dimensions and reports its size', async () => {
    const { fs, calls } = fakeFs({ '/cache/a.jpg': GOOD });
    await expect(validatePhotoFile(fs, file())).resolves.toEqual({ ok: true, sizeBytes: 200_000 });
    // It reads exactly the 3 signature bytes from the start of the file.
    expect(calls.readArgs).toEqual([['/cache/a.jpg', 3, 0]]);
  });

  test('rejects a missing file', async () => {
    const { fs } = fakeFs({});
    await expect(validatePhotoFile(fs, file())).resolves.toEqual({ ok: false, reason: 'missing' });
  });

  test('rejects an empty file', async () => {
    const { fs } = fakeFs({ '/cache/a.jpg': { size: 0, head: '' } });
    await expect(validatePhotoFile(fs, file())).resolves.toEqual({ ok: false, reason: 'empty' });
  });

  test('rejects a file whose size is not a usable number', async () => {
    const { fs } = fakeFs({ '/cache/a.jpg': { size: Number.NaN, head: JPEG_SIGNATURE_BASE64 } });
    await expect(validatePhotoFile(fs, file())).resolves.toEqual({ ok: false, reason: 'empty' });
  });

  test('rejects a file that is not a JPEG (PNG, text, a short read)', async () => {
    for (const head of ['iVBO', 'AAAA', '/9j', '']) {
      const { fs } = fakeFs({ '/cache/a.jpg': { size: 10, head } });
      await expect(validatePhotoFile(fs, file())).resolves.toEqual({ ok: false, reason: 'notJpeg' });
    }
  });

  test('rejects zero, negative, fractional, non-finite or non-numeric dimensions without touching the file system', async () => {
    const { fs, calls } = fakeFs({ '/cache/a.jpg': GOOD });
    const bad: Array<[number, number]> = [
      [0, 1920],
      [1440, 0],
      [-1, 5],
      [1440.5, 1920],
      [Number.NaN, 1920],
      [Number.POSITIVE_INFINITY, 1920],
    ];
    for (const [w, h] of bad) {
      await expect(validatePhotoFile(fs, file(w, h))).resolves.toEqual({ ok: false, reason: 'badDimensions' });
    }
    await expect(
      validatePhotoFile(fs, { filePath: '/cache/a.jpg', width: '1440' as unknown as number, height: 1920 }),
    ).resolves.toEqual({ ok: false, reason: 'badDimensions' });
    expect(calls.readArgs).toEqual([]);
  });

  test('rejects an empty path', async () => {
    const { fs } = fakeFs({});
    await expect(validatePhotoFile(fs, { filePath: '', width: 10, height: 10 })).resolves.toEqual({
      ok: false,
      reason: 'badDimensions',
    });
  });

  test.each(['exists', 'size', 'read'] as const)('a file-system failure in %s becomes "unreadable", never a throw', async step => {
    const { fs } = fakeFs({ '/cache/a.jpg': GOOD }, step);
    await expect(validatePhotoFile(fs, file())).resolves.toEqual({ ok: false, reason: 'unreadable' });
  });

  test('only reads: it never deletes, moves or creates anything, even for a rejected file', async () => {
    const { fs, calls } = fakeFs({ '/cache/a.jpg': { size: 10, head: 'iVBO' } });
    await validatePhotoFile(fs, file());
    expect(calls.unlink + calls.moveFile + calls.mkdir).toBe(0);
  });
});
