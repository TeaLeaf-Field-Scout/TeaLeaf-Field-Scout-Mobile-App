import type { NativeLoad } from './loadCameraNative';

/**
 * The cache-folder file system used by the empty-temp-file sweep (`captureTempCleanup.ts`). Lazy like `loadCameraFs.ts`: RNFS is
 * only `require`d on first use, inside try/catch, and the answer is cached. It lists ONE folder (the app cache, not recursive)
 * and deletes a path it is given; it has no other power.
 */
export interface TempDirEntry {
  name: string;
  path: string;
  size: number;
  isFile: boolean;
}

export interface CaptureTempFs {
  /** The app cache folder (RNFS `CachesDirectoryPath`). */
  readonly cacheRoot: string;
  listDir(path: string): Promise<TempDirEntry[]>;
  unlink(path: string): Promise<void>;
}

let cached: NativeLoad<CaptureTempFs> | null = null;

export function loadCaptureTempFs(): NativeLoad<CaptureTempFs> {
  if (cached === null) {
    try {
      const RNFS = require('@dr.pogodin/react-native-fs') as typeof import('@dr.pogodin/react-native-fs');
      const cacheRoot = RNFS.CachesDirectoryPath;
      if (typeof cacheRoot !== 'string' || cacheRoot.length === 0) {
        throw new Error('The app cache directory is not available');
      }
      cached = {
        ok: true,
        value: {
          cacheRoot,
          listDir: async path =>
            (await RNFS.readDir(path)).map(item => ({
              name: item.name,
              path: item.path,
              size: Number(item.size),
              isFile: item.isFile(),
            })),
          unlink: path => RNFS.unlink(path),
        },
      };
    } catch (error) {
      cached = { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
  return cached;
}

/** Tests only: forget the cached result. */
export function resetCaptureTempFsLoaderForTests(): void {
  cached = null;
}
