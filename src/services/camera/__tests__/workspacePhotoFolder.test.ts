/**
 * DB-2 step 7 (ruling D2-1): new photos go to photos/<workspace_id>/; photos/staging is the legacy folder, where files stay
 * and are only reported. Photo rows keep the file NAME only.
 */
import { FakeCameraFs } from '../../../../test-utils/fakeCameraFs';
import { currentPhotoWorkspace, LEGACY_PHOTO_DIRECTORY, photoDirectoryName, setPhotoWorkspace } from '../photoFolder';
import { scanOrphanedStagedPhotos } from '../orphanStagingScan';
import type { StagingEntry } from '../orphanStagingScan';
import { discardStagedPhoto, stagedNameFromUri, stagePhoto } from '../photoStaging';

const WORKSPACE = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const OTHER = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';
const TEMP = '/data/user/0/synthetic.app/cache/temp1.jpg';

afterEach(() => setPhotoWorkspace(null));

describe('the photo folder', () => {
  test('is the legacy staging folder until a workspace is open', () => {
    expect(currentPhotoWorkspace()).toBeNull();
    expect(photoDirectoryName()).toBe('photos/staging');
    expect(LEGACY_PHOTO_DIRECTORY).toBe('photos/staging');
  });

  test('is photos/<workspace_id> for a workspace id, and back to staging when it is cleared', () => {
    setPhotoWorkspace(WORKSPACE);
    expect(photoDirectoryName()).toBe(`photos/${WORKSPACE}`);
    setPhotoWorkspace(null);
    expect(photoDirectoryName()).toBe('photos/staging');
  });

  test.each(['', 'staging', '../x', `${WORKSPACE}/..`, WORKSPACE.toUpperCase(), 'a/b', WORKSPACE + '0'])('refuses %j: the legacy folder stays selected', bad => {
    setPhotoWorkspace(bad);
    expect(photoDirectoryName()).toBe('photos/staging');
  });
});

describe('staging into the workspace folder', () => {
  const input = { source: { filePath: TEMP, width: 1440, height: 1920, orientation: 'right' as const, isMirrored: false }, sizeBytes: 200_000, flash: 'on' as const };

  test('a new photo is written to photos/<workspace_id>/ and its uri says so', async () => {
    setPhotoWorkspace(WORKSPACE);
    const fs = new FakeCameraFs();
    fs.files.set(TEMP, 200_000);
    const result = await stagePhoto({ fs, now: () => 1, newId: () => 'ph_new_1' }, input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.photo.uri).toBe(`file://${fs.privateRoot}/photos/${WORKSPACE}/ph_new_1.jpg`);
    }
    expect(fs.files.has(`${fs.privateRoot}/photos/${WORKSPACE}/ph_new_1.jpg`)).toBe(true);
    expect(fs.files.has(`${fs.privateRoot}/photos/staging/ph_new_1.jpg`)).toBe(false);
  });

  test('without a workspace (release, locked) a new photo still goes to photos/staging', async () => {
    const fs = new FakeCameraFs();
    fs.files.set(TEMP, 200_000);
    const result = await stagePhoto({ fs, now: () => 1, newId: () => 'ph_new_2' }, input);
    expect(result.ok && result.photo.uri).toBe(`file://${fs.privateRoot}/photos/staging/ph_new_2.jpg`);
  });

  test('a legacy staging file is never deleted while a workspace is open: it is not a photo of the workspace folder', async () => {
    const fs = new FakeCameraFs();
    fs.files.set(`${fs.privateRoot}/photos/staging/ph_old_1.jpg`, 10);
    setPhotoWorkspace(WORKSPACE);
    const legacyUri = `file://${fs.privateRoot}/photos/staging/ph_old_1.jpg`;
    expect(stagedNameFromUri(fs, legacyUri)).toBeNull();
    await expect(discardStagedPhoto(fs, legacyUri)).resolves.toBe(false);
    expect(fs.files.has(`${fs.privateRoot}/photos/staging/ph_old_1.jpg`)).toBe(true);
  });

  test("another workspace's folder is never deleted from", async () => {
    const fs = new FakeCameraFs();
    fs.files.set(`${fs.privateRoot}/photos/${OTHER}/ph_x.jpg`, 10);
    setPhotoWorkspace(WORKSPACE);
    const uri = `file://${fs.privateRoot}/photos/${OTHER}/ph_x.jpg`;
    expect(stagedNameFromUri(fs, uri)).toBeNull();
    await expect(discardStagedPhoto(fs, uri)).resolves.toBe(false);
    expect(fs.files.size).toBe(1);
  });
});

describe('the orphan dry run with photo rows and the legacy folder', () => {
  const file = (name: string, legacy = false): StagingEntry => ({ name, size: 100, isFile: true, ...(legacy ? { legacy: true } : {}) });
  const old = (tail: string) => `ph_${Date.parse('2026-11-21T10:00:00Z').toString(36)}_${tail}.jpg`;
  const base = { activePhotoUris: () => [] as string[], activity: () => ({ inFlight: false, epoch: 0 }), now: () => Date.parse('2026-12-03T10:00:00Z') };

  test('a file a saved draft references is not a candidate; the others are, and legacy ones are marked', async () => {
    const result = await scanOrphanedStagedPhotos({
      ...base,
      listStaging: async () => [file(old('draft1')), file(old('orphan1')), file(old('legacy1'), true)],
      referencedNames: async () => new Set([old('draft1')]),
    });
    expect(result.kind).toBe('scanned');
    if (result.kind === 'scanned') {
      expect(result.active).toBe(1);
      expect(result.orphans.map(o => o.name).sort()).toEqual([old('legacy1'), old('orphan1')].sort());
      expect(result.orphans.find(o => o.name === old('legacy1'))?.legacy).toBe(true);
      expect(result.orphans.find(o => o.name === old('orphan1'))?.legacy).toBeUndefined();
    }
  });

  test('when the database cannot answer the scan is skipped: it could not tell a draft file from an orphan', async () => {
    const result = await scanOrphanedStagedPhotos({ ...base, listStaging: async () => [file(old('a'))], referencedNames: async () => null });
    expect(result).toEqual({ kind: 'skipped', reason: 'databaseUnavailable' });
  });

  test('with no rows source (persistence off) nothing is referenced and the old behaviour holds', async () => {
    const result = await scanOrphanedStagedPhotos({ ...base, listStaging: async () => [file(old('a'))] });
    expect(result.kind === 'scanned' && result.orphans).toHaveLength(1);
  });
});
