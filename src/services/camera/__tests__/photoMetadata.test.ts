import { buildPhotoMetadata, PHOTO_MIME_TYPE } from '../photoMetadata';
import type { CapturedPhotoSource } from '../photoMetadata';

const SOURCE: CapturedPhotoSource = {
  filePath: '/data/user/0/app/cache/mrousavy123.jpg',
  width: 1440,
  height: 1920,
  orientation: 'right',
  isMirrored: false,
};

const build = (source: CapturedPhotoSource = SOURCE) =>
  buildPhotoMetadata({
    id: 'p1',
    uri: 'file:///data/user/0/app/files/photos/staging/p1.jpg',
    source,
    sizeBytes: 187_000,
    capturedAtMs: Date.UTC(2026, 10, 20, 9, 30, 15, 250),
    flash: 'auto',
  });

describe('buildPhotoMetadata', () => {
  test('records the id, URI, ACTUAL dimensions and size, MIME type, ISO time, orientation, mirroring and flash', () => {
    expect(build()).toEqual({
      id: 'p1',
      uri: 'file:///data/user/0/app/files/photos/staging/p1.jpg',
      width: 1440,
      height: 1920,
      sizeBytes: 187_000,
      mimeType: 'image/jpeg',
      capturedAt: '2026-11-20T09:30:15.250Z',
      orientation: 'right',
      isMirrored: false,
      flash: 'auto',
    });
    expect(PHOTO_MIME_TYPE).toBe('image/jpeg');
  });

  test('orientation and mirroring are null when the library did not report them (never guessed)', () => {
    const meta = build({ filePath: '/x.jpg', width: 10, height: 20 });
    expect(meta.orientation).toBeNull();
    expect(meta.isMirrored).toBeNull();
  });

  test('an unknown orientation value is recorded as null, a mirrored photo as true', () => {
    const meta = build({ ...SOURCE, orientation: 'sideways' as never, isMirrored: true });
    expect(meta.orientation).toBeNull();
    expect(meta.isMirrored).toBe(true);
  });

  test('carries NO absolute path, location, workspace, backend or observation field', () => {
    const meta = build();
    expect(Object.keys(meta).sort()).toEqual(
      ['capturedAt', 'flash', 'height', 'id', 'isMirrored', 'mimeType', 'orientation', 'sizeBytes', 'uri', 'width'].sort(),
    );
    expect(JSON.stringify(meta)).not.toContain('/cache/');
    expect(JSON.stringify(meta)).not.toContain('mrousavy123');
  });

  test('is deterministic: the same input gives equal output', () => {
    expect(build()).toEqual(build());
  });
});
