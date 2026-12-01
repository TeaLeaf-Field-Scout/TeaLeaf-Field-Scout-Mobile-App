import { assessPhotoQuality } from '../../features/observations/camera/quality/photoQualityAnalyzer';
import type { FileFacts, RawPixels } from '../../features/observations/camera/quality/photoQualityAnalyzer';
import { DEFAULT_QUALITY_THRESHOLDS } from '../../features/observations/camera/quality/photoQualityTypes';
import type { PhotoQualityResult, QualityThresholds } from '../../features/observations/camera/quality/photoQualityTypes';
import type { FsLike } from './cameraFs';
import { loadCameraFs } from './loadCameraFs';
import type { NativeLoad } from './loadCameraNative';
import { loadPhotoPixelLoader } from './loadPhotoPixels';
import type { PhotoPixelLoader } from './loadPhotoPixels';
import { JPEG_SIGNATURE_BASE64 } from './photoValidation';
import { getPhotoMetadata } from './photoMetadataStore';

/**
 * The native PHOTO CHECK port (Camera module, Step 3, Image Quality Check, phase 2): the real implementation behind the
 * capture foundation's photo-check port. For one staged photo it gathers the file facts, loads a small copy of the pixels
 * and returns the analyzer's structured result.
 *
 * THE RULES THAT KEEP IT HONEST
 * - It never answers a pass it did not earn. Every failure becomes "unable to check": a missing image library answers
 *   `unavailable`; any unexpected failure answers `failed`; pixels that cannot be read, or facts that are not known,
 *   make the affected criteria `unableToCheck` inside a `completed` report, whose overall outcome can then never be
 *   `passed`.
 * - It never throws and never rejects.
 * - It READS only: it never writes, moves, edits or deletes a photo, and never asks for a permission.
 * - It does the file work through the same lazy file-system loader as the capture pipeline, and the pixel work through the
 *   lazy image loader, so nothing native loads until the first check.
 * - Cancellation: a native load cannot be aborted, so the adapter checks the `signal` between its steps and stops
 *   starting new work once it is cancelled (answering `failed`, which the caller drops). The caller also drops any answer
 *   that arrives after cancellation, so a cancelled check is never applied.
 *
 * The result types are declared here structurally (the architecture guards allow only listed files to reference the
 * capture foundation); the registration test makes the compiler check they match the foundation's.
 */
export type NativePhotoCheckResult =
  | { kind: 'completed'; report: PhotoQualityResult }
  | { kind: 'unavailable' }
  | { kind: 'deviceUnavailable' }
  | { kind: 'failed' };

export interface NativePhotoCheckSignal {
  readonly cancelled: boolean;
}

export interface NativePhotoCheckPort {
  checkPhoto(photoId: string, photoUri: string, signal?: NativePhotoCheckSignal): Promise<NativePhotoCheckResult>;
}

export interface PhotoCheckMetadata {
  width: number;
  height: number;
}

export interface NativePhotoCheckPortDeps {
  loadImage?: () => NativeLoad<PhotoPixelLoader>;
  loadFs?: () => NativeLoad<FsLike>;
  /** The capture metadata of a photo (its real dimensions), by photo id. */
  getMetadata?: (photoId: string) => PhotoCheckMetadata | undefined;
  thresholds?: QualityThresholds;
}

/** `file:///data/...` becomes `/data/...`; anything else is used as it is. */
export function toFilePath(uri: string): string {
  return uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
}

/**
 * The facts about the stored file: whether it exists and how big it is, whether it starts with the JPEG signature, and
 * the real dimensions from the capture metadata. A file that is not there reads as an empty one (size 0), which the
 * analyzer fails. When the file system itself cannot answer, the facts stay unknown (never "good").
 */
async function readFileFacts(fs: FsLike | null, filePath: string, meta: PhotoCheckMetadata | undefined): Promise<FileFacts> {
  const dimensions = { widthPx: meta?.width, heightPx: meta?.height };
  if (fs === null) {
    return dimensions;
  }
  try {
    if (!(await fs.exists(filePath))) {
      return { ...dimensions, sizeBytes: 0, hasJpegSignature: null };
    }
    const sizeBytes = await fs.size(filePath);
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      return { ...dimensions, sizeBytes: 0, hasJpegSignature: null };
    }
    const head = await fs.readBase64(filePath, 3, 0);
    return { ...dimensions, sizeBytes, hasJpegSignature: head === JPEG_SIGNATURE_BASE64 };
  } catch {
    return dimensions;
  }
}

export function createNativePhotoCheckPort(deps: NativePhotoCheckPortDeps = {}): NativePhotoCheckPort {
  const loadImage = deps.loadImage ?? loadPhotoPixelLoader;
  const loadFs = deps.loadFs ?? loadCameraFs;
  const getMetadata = deps.getMetadata ?? ((id: string) => getPhotoMetadata(id));
  const thresholds = deps.thresholds ?? DEFAULT_QUALITY_THRESHOLDS;

  return {
    async checkPhoto(photoId, photoUri, signal) {
      try {
        if (typeof photoId !== 'string' || photoId.length === 0 || typeof photoUri !== 'string' || photoUri.length === 0) {
          return { kind: 'failed' };
        }
        if (signal?.cancelled) {
          return { kind: 'failed' };
        }
        const image = loadImage();
        if (!image.ok) {
          // The image library cannot be used in this build: nothing was checked, and nothing is claimed.
          return { kind: 'unavailable' };
        }
        const filePath = toFilePath(photoUri);

        const fsLoad = loadFs();
        const file = await readFileFacts(fsLoad.ok ? fsLoad.value : null, filePath, getMetadata(photoId));
        if (signal?.cancelled) {
          return { kind: 'failed' };
        }

        let pixels: RawPixels | null = null;
        try {
          pixels = await image.value.loadPixels(filePath, thresholds.analysisMaxEdge);
        } catch {
          // A photo that cannot be decoded is reported through the criteria (unable to check), not as a crash.
          pixels = null;
        }
        if (signal?.cancelled) {
          return { kind: 'failed' };
        }

        return { kind: 'completed', report: assessPhotoQuality({ file, pixels, thresholds }) };
      } catch {
        return { kind: 'failed' };
      }
    },
  };
}
