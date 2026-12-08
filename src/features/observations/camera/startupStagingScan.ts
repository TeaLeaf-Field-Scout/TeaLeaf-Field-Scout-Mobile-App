import { captureActivity } from '../../../services/camera/captureControllerRegistry';
import { loadStagingLister } from '../../../services/camera/loadStagingList';
import type { StagingLister } from '../../../services/camera/loadStagingList';
import { scanOrphanedStagedPhotos } from '../../../services/camera/orphanStagingScan';
import type { OrphanScanDeps, OrphanScanResult } from '../../../services/camera/orphanStagingScan';
import type { NativeLoad } from '../../../services/camera/loadCameraNative';
import { getPhotoStore } from '../../../services/drafts/draftStoreHolder';
import { isPersistenceEnabled } from '../../../services/drafts/persistenceFlag';
import { getCaptureState } from '../capture/useCaptureSession';
import { getRevisionPhotoState } from './revisionPhotos';
import { getTaskPhotoState } from './taskPhotos';

/**
 * The start-up orphan DRY RUN (BUG-03). Once per app start it lists the photo staging folder, works out which staged photos
 * nothing references, and REPORTS them in the log. It deletes, moves, renames and modifies nothing, and it changes no app
 * behaviour: no screen reads the result, and no cleanup follows. Any deletion mechanism needs its own approval.
 *
 * "Referenced" means referenced by the observation session in memory. After a cold start there is no session, so every staged
 * photo found is reported as a candidate, which is exactly the point (they are leftovers of earlier runs). A capture in progress
 * is protected by the scanner (it refuses to report while one runs or starts).
 *
 * It never throws and never blocks start-up: it is started without waiting and ignores any failure.
 */
export interface StartupScanDeps {
  loadLister?: () => NativeLoad<StagingLister>;
  scan?: (deps: OrphanScanDeps) => Promise<OrphanScanResult>;
  log?: (message: string) => void;
  /** Default: the photo rows of the saved drafts when persistence is on; omitted (no rows can exist) when it is off. */
  referencedNames?: () => Promise<ReadonlySet<string> | null>;
}

/** The file names the saved drafts reference, or null when the database cannot answer. */
async function referencedByRows(): Promise<ReadonlySet<string> | null> {
  const answer = await getPhotoStore().referencedFiles();
  return answer.status === 'ok' ? new Set(answer.value) : null;
}

let started = false;
let last: OrphanScanResult | null = null;

/** The result of the dry run of this app start, or null before it finished (or if it could not run). */
export function getLastStagingDryRun(): OrphanScanResult | null {
  return last;
}

/** Tests only. */
export function resetStartupStagingScanForTests(): void {
  started = false;
  last = null;
}

const KB = (bytes: number) => `${Math.round(bytes / 1024)} KB`;

/** The log lines of a result. The first line is the summary; the others list the candidates (at most 100). */
export function describeStagingDryRun(result: OrphanScanResult): string[] {
  const tag = '[staging-dry-run]';
  if (result.kind === 'skipped') {
    return [`${tag} skipped (${result.reason}). Nothing was changed.`];
  }
  if (result.kind === 'unavailable') {
    return [`${tag} could not read the staging folder (${result.reason}). Nothing was changed.`];
  }
  const lines = [
    `${tag} files=${result.total} active=${result.active} orphanCandidates=${result.orphans.length} (${KB(result.orphanBytes)}) legacyStaging=${result.orphans.filter(o => o.legacy).length} tooNew=${result.tooNew} ignored=${result.ignored}. Nothing was deleted or changed.`,
  ];
  for (const orphan of result.orphans.slice(0, 100)) {
    lines.push(`${tag} candidate ${orphan.name} ${KB(orphan.sizeBytes)} taken=${orphan.capturedAt ?? 'unknown'}${orphan.legacy ? ' folder=legacy-staging' : ''}`);
  }
  if (result.orphans.length > 100) {
    lines.push(`${tag} … and ${result.orphans.length - 100} more`);
  }
  return lines;
}

/** Starts the dry run once per app start and returns at once. Never throws. */
export function runStartupStagingDryRun(deps: StartupScanDeps = {}): Promise<OrphanScanResult | null> {
  if (started) {
    return Promise.resolve(null);
  }
  started = true;
  const log = deps.log ?? ((message: string) => console.log(message));
  return Promise.resolve()
    .then(async () => {
      const loaded = (deps.loadLister ?? loadStagingLister)();
      if (!loaded.ok) {
        return null;
      }
      const result = await (deps.scan ?? scanOrphanedStagedPhotos)({
        listStaging: loaded.value.listStaging,
        ...(deps.referencedNames || isPersistenceEnabled() ? { referencedNames: deps.referencedNames ?? referencedByRows } : {}),
        // Photos of the sessions open in memory are never candidates: the observation, the Task completion and the revision. The Task and
        // revision photos have a file but no database row, so only the open session tells them from an orphan.
        activePhotoUris: () =>
          [getCaptureState(), getTaskPhotoState(), getRevisionPhotoState()].flatMap(state =>
            state.kind === 'active' ? state.session.photos.items.map(item => item.uri) : [],
          ),
        activity: captureActivity,
      });
      last = result;
      describeStagingDryRun(result).forEach(line => log(line));
      return result;
    })
    .catch(() => null);
}
