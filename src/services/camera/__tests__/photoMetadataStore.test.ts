import type { StagedPhotoMetadata } from '../photoMetadata';
import {
  getPhotoMetadata,
  hasPhotoMetadata,
  photoMetadataCount,
  removePhotoMetadata,
  resetPhotoMetadataStoreForTests,
  setPhotoMetadata,
} from '../photoMetadataStore';

const meta = (id: string, overrides: Partial<StagedPhotoMetadata> = {}): StagedPhotoMetadata => ({
  id,
  uri: `file:///data/user/0/app/files/photos/staging/${id}.jpg`,
  width: 1440,
  height: 1920,
  sizeBytes: 187_000,
  mimeType: 'image/jpeg',
  capturedAt: '2026-11-20T12:00:00.000Z',
  orientation: 'right',
  isMirrored: false,
  flash: 'auto',
  ...overrides,
});

beforeEach(() => resetPhotoMetadataStoreForTests());

describe('photo metadata store', () => {
  test('stores the C5 metadata under its id and returns exactly what was stored', () => {
    expect(setPhotoMetadata(meta('p1'))).toBe(true);
    expect(getPhotoMetadata('p1')).toEqual(meta('p1'));
    expect(hasPhotoMetadata('p1')).toBe(true);
    expect(photoMetadataCount()).toBe(1);
  });

  test('retrieval of an unknown id is undefined, never a throw', () => {
    expect(getPhotoMetadata('nope')).toBeUndefined();
    expect(hasPhotoMetadata('nope')).toBe(false);
  });

  test('keeps several photos apart by id', () => {
    setPhotoMetadata(meta('a', { width: 1 }));
    setPhotoMetadata(meta('b', { width: 2 }));
    expect(getPhotoMetadata('a')?.width).toBe(1);
    expect(getPhotoMetadata('b')?.width).toBe(2);
    expect(photoMetadataCount()).toBe(2);
  });

  test('never overwrites: a second set with the same id is refused and the first facts stay', () => {
    setPhotoMetadata(meta('p1', { width: 1440 }));
    expect(setPhotoMetadata(meta('p1', { width: 9999 }))).toBe(false);
    expect(getPhotoMetadata('p1')?.width).toBe(1440);
    expect(photoMetadataCount()).toBe(1);
  });

  test('refuses an empty id', () => {
    expect(setPhotoMetadata(meta(''))).toBe(false);
    expect(photoMetadataCount()).toBe(0);
  });

  test('removal removes only that photo and says whether something was removed', () => {
    setPhotoMetadata(meta('a'));
    setPhotoMetadata(meta('b'));
    expect(removePhotoMetadata('a')).toBe(true);
    expect(getPhotoMetadata('a')).toBeUndefined();
    expect(getPhotoMetadata('b')).toBeDefined();
    expect(removePhotoMetadata('a')).toBe(false);
  });

  test('a removed id can be stored again', () => {
    setPhotoMetadata(meta('a'));
    removePhotoMetadata('a');
    expect(setPhotoMetadata(meta('a', { width: 7 }))).toBe(true);
    expect(getPhotoMetadata('a')?.width).toBe(7);
  });

  test('what was passed in cannot change the stored value (copied in)', () => {
    const original = meta('p1');
    setPhotoMetadata(original);
    original.width = 1;
    expect(getPhotoMetadata('p1')?.width).toBe(1440);
  });

  test('what comes out cannot change the stored value (frozen copy out)', () => {
    setPhotoMetadata(meta('p1'));
    const out = getPhotoMetadata('p1') as StagedPhotoMetadata;
    expect(Object.isFrozen(out)).toBe(true);
    // Whether a write to a frozen object throws depends on strict mode; either way it must not change the store.
    try {
      out.width = 1;
    } catch {
      // strict mode: a TypeError, which is fine
    }
    expect(out.width).toBe(1440);
    expect(getPhotoMetadata('p1')?.width).toBe(1440);
  });

  test('holds only the approved metadata fields: no absolute path, location or foreign ids', () => {
    setPhotoMetadata(meta('p1'));
    expect(Object.keys(getPhotoMetadata('p1') as object).sort()).toEqual(
      ['capturedAt', 'flash', 'height', 'id', 'isMirrored', 'mimeType', 'orientation', 'sizeBytes', 'uri', 'width'].sort(),
    );
  });

  test('reset clears everything', () => {
    setPhotoMetadata(meta('a'));
    resetPhotoMetadataStoreForTests();
    expect(photoMetadataCount()).toBe(0);
  });
});
