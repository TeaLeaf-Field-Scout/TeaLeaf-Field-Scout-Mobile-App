import type { FsLike } from './cameraFs';
import type { RawCapturedFile } from './cameraAdapterTypes';

/**
 * Photo validation (Camera module, phase C5.1). Decides whether a file the native library produced is a
 * usable photograph BEFORE anything is stored. It only READS: it never deletes or moves the file (the
 * pipeline owns cleanup), never throws, and reads no location or other metadata.
 *
 * Checks, in this order:
 * 1. the reported dimensions are positive whole numbers;
 * 2. the file exists;
 * 3. the file is not empty;
 * 4. the file starts with the JPEG signature FF D8 FF (read as 3 bytes, base64 `/9j/`).
 *
 * The signature check is the one proven in the Integration Spike (Phase F). It does not prove the whole
 * file decodes; it rejects empty, truncated-at-start and non-JPEG output.
 */
export const JPEG_SIGNATURE_BASE64 = '/9j/';

export type PhotoRejection =
  | 'badDimensions' // width or height is not a positive whole number
  | 'missing' // no file at the path
  | 'empty' // zero bytes
  | 'notJpeg' // does not start with the JPEG signature
  | 'unreadable'; // the file system failed while checking

export type PhotoValidation = { ok: true; sizeBytes: number } | { ok: false; reason: PhotoRejection };

const isPositiveInteger = (value: unknown): boolean =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

export async function validatePhotoFile(fs: FsLike, file: RawCapturedFile): Promise<PhotoValidation> {
  if (
    typeof file.filePath !== 'string' ||
    file.filePath.length === 0 ||
    !isPositiveInteger(file.width) ||
    !isPositiveInteger(file.height)
  ) {
    return { ok: false, reason: 'badDimensions' };
  }
  try {
    if (!(await fs.exists(file.filePath))) {
      return { ok: false, reason: 'missing' };
    }
    const sizeBytes = await fs.size(file.filePath);
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      return { ok: false, reason: 'empty' };
    }
    const head = await fs.readBase64(file.filePath, 3, 0);
    if (head !== JPEG_SIGNATURE_BASE64) {
      return { ok: false, reason: 'notJpeg' };
    }
    return { ok: true, sizeBytes };
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
}
