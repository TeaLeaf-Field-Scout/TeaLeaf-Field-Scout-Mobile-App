import { scanOrphanedStagedPhotos } from '../../../services/camera/orphanStagingScan';
import type { StagingEntry } from '../../../services/camera/orphanStagingScan';
import { FakeCameraFs } from '../../../../test-utils/fakeCameraFs';

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
const nodeFs = require('fs');
const nodePath = require('path');

/**
 * Batch 8: the new photos of a revision are IN MEMORY only (like a Task's), so after an app restart nothing references their files.
 * The start-up orphan scan is a DRY RUN: it reports them as candidates and can delete nothing. Nothing in this feature adds a
 * deletion mechanism for them; a worker's explicit Remove goes through the one choke point, and sign-out cleans the files it
 * knows about. Documented in docs/LOCAL_DB_DESIGN.md (3.12, Batch 8 line).
 */
const NOW = 1_900_000_000_000;
const stagedName = (minutesAgo: number, suffix: string) => `ph_${(NOW - minutesAgo * 60_000).toString(36)}_${suffix}.jpg`;

describe('revision photo files left over from an earlier run', () => {
  test('the start-up dry run reports them as candidates and changes nothing', async () => {
    const fs = new FakeCameraFs();
    const name = stagedName(30, 'rev1');
    fs.stage(name);
    const entries: StagingEntry[] = fs.names().map(file => ({ name: file, size: 1000, isFile: true }));
    const result = await scanOrphanedStagedPhotos({ listStaging: async () => entries, activePhotoUris: () => [], activity: () => ({ inFlight: false, epoch: 0 }), now: () => NOW });
    expect(result.kind).toBe('scanned');
    if (result.kind !== 'scanned') throw new Error('expected a scan');
    expect(result.orphans.map(orphan => orphan.name)).toEqual([name]);
    // Nothing was deleted, moved or renamed: the scanner is given a listing function only.
    expect(fs.names()).toEqual([name]);
  });

  test('a photo taken a moment ago is never a candidate', async () => {
    const fs = new FakeCameraFs();
    fs.stage(stagedName(0, 'rev2'));
    const result = await scanOrphanedStagedPhotos({
      listStaging: async () => fs.names().map(file => ({ name: file, size: 1000, isFile: true })),
      activePhotoUris: () => [],
      activity: () => ({ inFlight: false, epoch: 0 }),
      now: () => NOW,
    });
    expect(result.kind === 'scanned' && result.orphans).toEqual([]);
  });

  test('source: the scan does not know the revision code; the start-up dry run reads only the open revision photo set (never reported as an orphan) and deletes nothing; this feature adds no delete of its own', () => {
    const base = nodePath.join(__dirname, '..', '..', '..');
    const read = (file: string) => nodeFs.readFileSync(nodePath.join(base, ...file.split('/')), 'utf8');
    expect(read('services/camera/orphanStagingScan.ts')).not.toMatch(/features\/corrections|revisionPhotos|reviseDraft/);
    // DB-2 follow-up (security review): photos of the open revision session have a file and no row, so the start-up report must not list them.
    // It may import exactly that read-only getter, and nothing of the revision feature.
    const startup = read('features/observations/camera/startupStagingScan.ts');
    expect(startup).not.toMatch(/features\/corrections|reviseDraft|removeRevisionPhoto|discardRevision|releaseRevision/);
    expect(startup.match(/revisionPhotos/g)).toHaveLength(1);
    expect(startup).toMatch(/import \{ getRevisionPhotoState \} from '\.\/revisionPhotos';/);
    expect(startup.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')).not.toMatch(/\bunlink\b|deleteStagedPhotoFile|releaseRemovedFiles|discardStagedPhoto/);
    for (const file of ['features/corrections/reviseDraft.ts', 'features/corrections/submitCorrection.ts', 'features/corrections/revisionSession.ts', 'features/observations/camera/revisionPhotos.ts']) {
      const code = nodeFs.readFileSync(nodePath.join(base, ...file.split('/')), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
      expect({ file, hit: /\bunlink\b|deleteStagedPhotoFile|releaseRemovedFiles|discardStagedPhoto/.test(code) }).toEqual({ file, hit: false });
    }
  });
});
