import type { FlashMode } from '../../features/observations/camera/cameraSettings';

/**
 * Metadata of a staged photo (Camera module, phase C5.2). MODULE-LOCAL: it is deliberately NOT part of
 * the shared `CapturedPhoto` (decision D-C2 stays open), and it never carries an absolute filesystem
 * path, a location, a workspace id, a backend id or an observation id. It is a plain, serializable value.
 *
 * Orientation and mirroring are RECORDED as the capture library reported them, never applied: nothing
 * in the camera module rotates or flips a photo (the orientation risk is for device testing).
 */
export type PhotoOrientation = 'up' | 'right' | 'down' | 'left';

export const PHOTO_MIME_TYPE = 'image/jpeg' as const;

const ORIENTATIONS: readonly PhotoOrientation[] = ['up', 'right', 'down', 'left'];

/** The orientation the library reported, or null for anything else (absent or unknown): never guessed. */
export function toPhotoOrientation(value: unknown): PhotoOrientation | null {
  return ORIENTATIONS.includes(value as PhotoOrientation) ? (value as PhotoOrientation) : null;
}

/** What the native capture reported about a photo. Orientation and mirroring are null/absent when not reported. */
export interface CapturedPhotoSource {
  /** Filesystem path of the temporary file (internal; never copied into the metadata). */
  filePath: string;
  width: number;
  height: number;
  orientation?: PhotoOrientation | null;
  isMirrored?: boolean | null;
}

export interface StagedPhotoMetadata {
  id: string;
  /** `file://` URI of the staged file. */
  uri: string;
  /** The ACTUAL dimensions of the captured file, not the requested target. */
  width: number;
  height: number;
  /** The ACTUAL size on disk, in bytes. */
  sizeBytes: number;
  mimeType: typeof PHOTO_MIME_TYPE;
  /** When the photo was taken, ISO 8601 UTC, from the injected clock. */
  capturedAt: string;
  /** As reported by the library; null when it did not report one. */
  orientation: PhotoOrientation | null;
  /** As reported by the library; null when it did not report it. */
  isMirrored: boolean | null;
  /** The flash mode the capture REQUESTED (not whether the flash fired). */
  flash: FlashMode;
}

export interface BuildMetadataInput {
  id: string;
  uri: string;
  source: CapturedPhotoSource;
  sizeBytes: number;
  capturedAtMs: number;
  flash: FlashMode;
}

/** Pure: builds the metadata value. Copies only the listed facts, so nothing else can leak into it. */
export function buildPhotoMetadata(input: BuildMetadataInput): StagedPhotoMetadata {
  const { source } = input;
  return {
    id: input.id,
    uri: input.uri,
    width: source.width,
    height: source.height,
    sizeBytes: input.sizeBytes,
    mimeType: PHOTO_MIME_TYPE,
    capturedAt: new Date(input.capturedAtMs).toISOString(),
    orientation: toPhotoOrientation(source.orientation),
    isMirrored: typeof source.isMirrored === 'boolean' ? source.isMirrored : null,
    flash: input.flash,
  };
}
