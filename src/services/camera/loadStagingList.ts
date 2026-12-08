import type { StagingEntry } from './orphanStagingScan';
import type { NativeLoad } from './loadCameraNative';
import { currentPhotoWorkspace } from './photoFolder';
import { STAGING_DIRECTORY } from './photoStaging';

/**
 * The READ-ONLY listing of the photo staging folder, for the orphan dry run (BUG-03). Lazy like `loadCameraFs.ts`: the file
 * library is only `require`d on first use, inside try/catch, and the answer is cached. The only thing it hands out is a function that
 * LISTS the folder (names, sizes, file or not). It lists the legacy `photos/staging` folder (entries marked `legacy`) and, when a workspace is open, `photos/<workspace_id>`. It exposes no way to delete, move, rename or write.
 */
export interface StagingLister {
  listStaging: () => Promise<StagingEntry[]>;
}

let cached: NativeLoad<StagingLister> | null = null;

export function loadStagingLister(): NativeLoad<StagingLister> {
  if (cached === null) {
    try {
      const RNFS = require('@dr.pogodin/react-native-fs') as typeof import('@dr.pogodin/react-native-fs');
      const root = RNFS.DocumentDirectoryPath;
      if (typeof root !== 'string' || root.length === 0) {
        throw new Error('The app-private directory is not available');
      }
      const base = root.replace(/\/+$/, '');
      const list = async (folder: string, legacy: boolean): Promise<StagingEntry[]> => {
        if (!(await RNFS.exists(folder))) {
          return [];
        }
        return (await RNFS.readDir(folder)).map(item => ({
          name: item.name,
          size: Number(item.size),
          isFile: item.isFile(),
          ...(legacy ? { legacy: true } : {}),
        }));
      };
      cached = {
        ok: true,
        value: {
          listStaging: async () => {
            const workspace = currentPhotoWorkspace();
            const legacy = await list(`${base}/${STAGING_DIRECTORY}`, true);
            return workspace === null ? legacy : [...legacy, ...(await list(`${base}/photos/${workspace}`, false))];
          },
        },
      };
    } catch (error) {
      cached = { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
  return cached;
}

/** Tests only: forget the cached result so a test can load again with a different mock. */
export function resetStagingListerForTests(): void {
  cached = null;
}
