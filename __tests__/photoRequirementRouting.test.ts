export {};
declare const __dirname: string;
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare function require(id: 'fs'): { readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[]; readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string; relative(from: string, to: string): string };
const nodeFs = require('fs');
const nodePath = require('path');

/**
 * DB-2: the photo minimum and maximum are read in ONE place, `photoRequirementFor()` in `photoPolicy.ts`. A supervisor-set
 * count would plug in there with no migration, so no other file may read the constants directly.
 */
const files: { file: string; text: string }[] = [];
const walk = (folder: string) => {
  for (const entry of nodeFs.readdirSync(folder, { withFileTypes: true })) {
    const full = nodePath.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full);
    } else if (/\.tsx?$/.test(entry.name)) {
      files.push({ file: nodePath.relative(nodePath.join(__dirname, '..'), full).split('\\').join('/'), text: nodeFs.readFileSync(full, 'utf8') });
    }
  }
};
walk(nodePath.join(__dirname, '..', 'src'));
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('the photo count is read through photoRequirementFor only', () => {
  test('no file but photoPolicy.ts mentions the min or max constants', () => {
    const readers = files.filter(f => /OBSERVATION_(MIN|MAX)_PHOTOS/.test(code(f.text))).map(f => f.file);
    expect(readers).toEqual(['src/app/config/photoPolicy.ts']);
  });

  test('the call sites that used to read the constants now ask photoRequirementFor', () => {
    const users = files.filter(f => /photoRequirementFor\(/.test(code(f.text))).map(f => f.file).sort();
    expect(users).toEqual([
      'src/app/config/photoPolicy.ts',
      // Review Requests (Batch 8): the whole-set photo check, the room left for new photos, and the new-photo cap of a revision.
      'src/features/corrections/components/RevisionPhotosSection.tsx',
      'src/features/corrections/correctionRules.ts',
      'src/features/corrections/reviseDraft.ts',
      'src/features/observations/camera/CameraRoute.tsx',
      'src/features/observations/camera/CapturedPhotosRoute.tsx',
      'src/features/observations/camera/cameraCaptureSink.ts',
      'src/features/observations/camera/revisionPhotos.ts',
      'src/features/observations/screens/CaptureStepScreens.tsx',
      'src/features/observations/screens/details/detailsReviewText.ts',
      'src/features/tasks/assignmentRules.ts',
    ]);
  });

  test('no draft or photo row stores a minimum or maximum (the rule is read when needed)', () => {
    const storage = files.filter(f => /^src\/services\/(drafts|storage\/schema)\//.test(f.file) || /draftSessionCodec/.test(f.file));
    for (const { file, text } of storage) {
      expect({ file, hit: /min_photo|max_photo|minPhotos|maxPhotos|OBSERVATION_(MIN|MAX)/.test(code(text)) }).toEqual({ file, hit: false });
    }
  });
});
