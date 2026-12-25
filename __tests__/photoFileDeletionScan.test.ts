// Minimal local typings for Node built-ins (`@types/node` is not a dependency).
declare const __dirname: string;
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string; relative(from: string, to: string): string };
const fs = require('fs');
const path = require('path');

/**
 * DB-2 rule R1, enforced by reading the source: a photo file is deleted in ONE place. Any new `unlink` or any new caller of
 * the low-level staged-photo delete fails this test until it is justified here.
 */
const files: { file: string; code: string }[] = [];
const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const walk = (folder: string) => {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full);
    } else if (/\.tsx?$/.test(entry.name)) {
      files.push({ file: path.relative(path.join(__dirname, '..'), full).split('\\').join('/'), code: strip(fs.readFileSync(full, 'utf8')) });
    }
  }
};
walk(path.join(__dirname, '..', 'src'));

/** Every file in src that mentions `unlink`, and why it is allowed to. */
export const UNLINK_ALLOWLIST: Record<string, string> = {
  'src/services/camera/cameraFs.ts': 'declares the `unlink` method of the file-system interface (a type; nothing is called)',
  'src/services/camera/loadCameraFs.ts': 'binds the interface method to RNFS: the one primitive every staged-photo delete finally runs on',
  'src/services/camera/loadCaptureTempFs.ts': 'declares and binds `unlink` for the CACHE folder only (capture temp files); it cannot reach the photo folder',
  'src/services/camera/captureTempCleanup.ts': 'deletes only EMPTY `VisionCamera_*.jpg` temp files in the cache folder; the photo folder is never listed',
  'src/services/camera/capturePipeline.ts': 'removeTemp: deletes the temporary file the capture library wrote into the cache before it was staged; not a photo file',
  'src/services/camera/photoStaging.ts': 'removeFile, the low-level delete behind discardStagedPhoto and discardStagedPhotoByName, and the rollback of the file stagePhoto itself just created',
};

/** Files allowed to CALL the low-level staged-photo deletes (definitions are in photoStaging.ts). */
export const LOW_LEVEL_CALLERS: Record<string, string> = {
  'src/services/camera/photoFiles.ts': 'the choke point: deleteStagedPhotoFile and releaseRemovedFiles, the only callers, both draft-aware',
};

/** Files allowed to call the draft-aware choke point. */
export const CHOKE_CALLERS: Record<string, string> = {
  'src/services/camera/photoCleanup.ts': 'remove, retake, session end and sign-out cleanup (cleanupPhotoArtifacts)',
  'src/services/camera/cameraCaptureHandler.ts': 'removes the staged file of a replacement photo whose delivery failed',
  'src/services/camera/capturePipeline.ts': 'removes the staged file of a capture that was cancelled after staging',
  'src/features/observations/capture/draftAutosave.ts': 'releases the files of removed photos through releaseRemovedFiles, only AFTER the row change committed (DB-2 step 6)',
  'src/features/outbox/outboxPhotos.ts': 'release: after an outbox entry is done (a confirmed finalized receipt) its photo ROW is deleted first, and only after that commit the file is released through releaseRemovedFiles (outbox O4)',
  'src/features/observations/capture/discardSavedDraft.ts': 'the explicit, confirmed Discard draft: the draft row goes first (one transaction), and only after that commit are its files released through releaseRemovedFiles (DB-2 step 9)',
};

const having = (pattern: RegExp) => files.filter(f => pattern.test(f.code)).map(f => f.file).sort();

describe('where a photo file can be deleted (DB-2, rule R1)', () => {
  test('the scan reads the source (it is not vacuous)', () => {
    expect(files.length).toBeGreaterThan(150);
    expect(having(/\bunlink\b/).length).toBeGreaterThan(3);
  });

  test('`unlink` appears only in the allowlisted files', () => {
    expect(having(/\bunlink\b/)).toEqual(Object.keys(UNLINK_ALLOWLIST).sort());
  });

  test('only photoStaging.ts defines the low-level staged-photo deletes, and only photoFiles.ts calls them', () => {
    expect(having(/\bexport (async )?function (discardStagedPhoto|discardStagedPhotoByName)\b/)).toEqual(['src/services/camera/photoStaging.ts']);
    const callers = having(/\b(discardStagedPhoto|discardStagedPhotoByName)\(/).filter(file => file !== 'src/services/camera/photoStaging.ts');
    expect(callers).toEqual(Object.keys(LOW_LEVEL_CALLERS).sort());
  });

  test('only the allowlisted files call the draft-aware choke point', () => {
    const callers = having(/\b(deleteStagedPhotoFile|releaseRemovedFiles)\(/).filter(file => file !== 'src/services/camera/photoFiles.ts');
    expect(callers).toEqual(Object.keys(CHOKE_CALLERS).sort());
  });

  test('capturePipeline.ts and the capture handler no longer call the low-level delete directly', () => {
    for (const file of ['src/services/camera/capturePipeline.ts', 'src/services/camera/cameraCaptureHandler.ts', 'src/services/camera/photoCleanup.ts']) {
      const code = files.find(f => f.file === file)?.code ?? '';
      expect(code).not.toMatch(/\b(discardStagedPhoto|discardStagedPhotoByName)\b/);
    }
  });

  test('no allowlist entry is stale: every listed file really mentions what it is allowed for', () => {
    for (const file of Object.keys(UNLINK_ALLOWLIST)) expect(files.find(f => f.file === file)?.code).toMatch(/\bunlink\b/);
    for (const file of Object.keys(LOW_LEVEL_CALLERS)) expect(files.find(f => f.file === file)?.code).toMatch(/discardStagedPhoto/);
    for (const file of Object.keys(CHOKE_CALLERS)) expect(files.find(f => f.file === file)?.code).toMatch(/(deleteStagedPhotoFile|releaseRemovedFiles)\(/);
  });

  test('no other file-system delete verb is used anywhere in src', () => {
    expect(having(/\b(rmSync|unlinkSync|rimraf|rmdir|deleteAsync|removeDirectory)\b/)).toEqual([]);
  });
});
