/**
 * Checks BEFORE the upload (mobile P0 slice 4), so an error the backend would answer for good is found with no network call.
 * READ-ONLY on the file: it only asks `exists`, `size`, the first three bytes and the SHA-256. It never deletes, moves or writes.
 * Results carry fixed values only (no path, no message).
 *
 * The limits mirror the backend's provisional upload rules (`upload.config.ts`): JPEG only (start `FF D8 FF`), at most 15 MiB, and the
 * size and SHA-256 equal to what the create request declared.
 */
import type { CameraFs } from '../camera/cameraFs';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
/** `FF D8 FF` as the three-byte base64 read gives it. */
const JPEG_SIGNATURE_BASE64 = '/9j/';

export type PrecheckFailure =
  | 'file_missing'
  | 'photo_unreadable'
  | 'not_jpeg'
  | 'size_mismatch'
  | 'too_large'
  | 'hash_unavailable'
  | 'hash_changed';

export type PrecheckResult = { ok: true } | { ok: false; reason: PrecheckFailure };

export async function precheckUpload(
  fs: Pick<CameraFs, 'exists' | 'size' | 'readBase64' | 'sha256'>,
  path: string,
  declared: { sizeBytes: number; sha256: string },
): Promise<PrecheckResult> {
  try {
    if (!(await fs.exists(path))) return { ok: false, reason: 'file_missing' };
    const size = await fs.size(path);
    if (!Number.isFinite(size) || size <= 0) return { ok: false, reason: 'size_mismatch' };
    if (size > MAX_UPLOAD_BYTES) return { ok: false, reason: 'too_large' };
    if (size !== declared.sizeBytes) return { ok: false, reason: 'size_mismatch' };
    if ((await fs.readBase64(path, 3, 0)) !== JPEG_SIGNATURE_BASE64) return { ok: false, reason: 'not_jpeg' };
  } catch {
    return { ok: false, reason: 'photo_unreadable' };
  }
  if (typeof fs.sha256 !== 'function') return { ok: false, reason: 'hash_unavailable' };
  let sha256: string;
  try {
    sha256 = String(await fs.sha256(path)).toLowerCase();
  } catch {
    return { ok: false, reason: 'hash_unavailable' };
  }
  if (!/^[0-9a-f]{64}$/.test(sha256)) return { ok: false, reason: 'hash_unavailable' };
  return sha256 === declared.sha256 ? { ok: true } : { ok: false, reason: 'hash_changed' };
}
