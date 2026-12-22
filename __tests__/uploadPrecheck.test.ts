/** @format */
import { MAX_UPLOAD_BYTES, precheckUpload } from '../src/services/api/uploadPrecheck';

const HASH = 'ab'.repeat(32);
const declared = { sizeBytes: 2048, sha256: HASH };
const fsWith = (over: Record<string, unknown> = {}) =>
  ({
    exists: jest.fn(async () => true),
    size: jest.fn(async () => 2048),
    readBase64: jest.fn(async () => '/9j/'),
    sha256: jest.fn(async () => HASH),
    // These must NEVER be called by a pre-check:
    unlink: jest.fn(),
    moveFile: jest.fn(),
    mkdir: jest.fn(),
    ...over,
  }) as never;

describe('precheckUpload (no network, read only)', () => {
  it('passes a JPEG of the declared size and hash', async () => {
    const fs = fsWith();
    expect(await precheckUpload(fs, '/p/a.jpg', declared)).toEqual({ ok: true });
  });
  it.each([
    ['a missing file', { exists: jest.fn(async () => false) }, 'file_missing'],
    ['an empty file', { size: jest.fn(async () => 0) }, 'size_mismatch'],
    ['a size different from the manifest', { size: jest.fn(async () => 2049) }, 'size_mismatch'],
    ['a file over 15 MiB', { size: jest.fn(async () => MAX_UPLOAD_BYTES + 1) }, 'too_large'],
    ['a non-JPEG signature', { readBase64: jest.fn(async () => 'iVBO') }, 'not_jpeg'],
    ['an unreadable file', { size: jest.fn(async () => { throw new Error('/secret/path'); }) }, 'photo_unreadable'],
    ['a missing hash function', { sha256: undefined }, 'hash_unavailable'],
    ['a failing hash', { sha256: jest.fn(async () => { throw new Error('x'); }) }, 'hash_unavailable'],
    ['a malformed hash', { sha256: jest.fn(async () => 'zz') }, 'hash_unavailable'],
    ['a changed file (hash differs)', { sha256: jest.fn(async () => 'cd'.repeat(32)) }, 'hash_changed'],
  ])('refuses %s as %s', async (_l, over, reason) => {
    const result = await precheckUpload(fsWith(over), '/p/a.jpg', declared);
    expect(result).toEqual({ ok: false, reason });
    expect(JSON.stringify(result)).not.toContain('secret');
  });
  it('allows exactly 15 MiB when the manifest says so', async () => {
    const fs = fsWith({ size: jest.fn(async () => MAX_UPLOAD_BYTES) });
    expect(await precheckUpload(fs, '/p/a.jpg', { sizeBytes: MAX_UPLOAD_BYTES, sha256: HASH })).toEqual({ ok: true });
  });
  it('never deletes, moves or writes', async () => {
    for (const over of [{}, { exists: jest.fn(async () => false) }, { readBase64: jest.fn(async () => 'iVBO') }]) {
      const fs = fsWith(over) as unknown as { unlink: jest.Mock; moveFile: jest.Mock; mkdir: jest.Mock };
      await precheckUpload(fs as never, '/p/a.jpg', declared);
      expect(fs.unlink).not.toHaveBeenCalled();
      expect(fs.moveFile).not.toHaveBeenCalled();
      expect(fs.mkdir).not.toHaveBeenCalled();
    }
  });
});
