import type { CameraFs } from './cameraFs';
import type { NativeLoad } from './loadCameraNative';

/**
 * Lazy loader for the file system (Camera module, phase C5.1). RNFS is only `require`d here, on first
 * use, inside try/catch, so a build without it (or a native-load failure that can be caught) surfaces as
 * "Photo couldn't be saved" on the capture, never as a crash at start-up. Same pattern as
 * `loadCameraNative.ts`. Never throws; the answer is cached for the life of the app.
 */
let cached: NativeLoad<CameraFs> | null = null;

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function loadCameraFs(): NativeLoad<CameraFs> {
  if (cached === null) {
    try {
      const RNFS = require('@dr.pogodin/react-native-fs') as typeof import('@dr.pogodin/react-native-fs');
      const privateRoot = RNFS.DocumentDirectoryPath;
      if (typeof privateRoot !== 'string' || privateRoot.length === 0) {
        throw new Error('The app-private directory is not available');
      }
      cached = {
        ok: true,
        value: {
          privateRoot,
          exists: path => RNFS.exists(path),
          size: async path => Number((await RNFS.stat(path)).size),
          readBase64: async (path, length, position) =>
            (await RNFS.read(path, length, position, 'base64')) as string,
          mkdir: path => RNFS.mkdir(path),
          moveFile: (from, to) => RNFS.moveFile(from, to),
          unlink: path => RNFS.unlink(path),
          sha256: path => RNFS.hash(path, 'sha256'),
        },
      };
    } catch (error) {
      cached = { ok: false, error: describe(error) };
    }
  }
  return cached;
}

/** Tests only: forget the cached result so a test can load again with a different mock. */
export function resetCameraFsLoaderForTests(): void {
  cached = null;
}
