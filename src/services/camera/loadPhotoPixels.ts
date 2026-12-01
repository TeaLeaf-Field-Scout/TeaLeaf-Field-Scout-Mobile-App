import { bytesPerPixel } from '../../features/observations/camera/quality/photoQualityAnalyzer';
import type { RawPixels } from '../../features/observations/camera/quality/photoQualityAnalyzer';
import type { NativeLoad } from './loadCameraNative';

/**
 * Lazy loader for photo PIXELS (Camera module, Step 3, Image Quality Check, phase 2). It wraps `react-native-nitro-image`,
 * which is already installed (VisionCamera needs it), so no dependency is added. The library is only `require`d here, on
 * first use, inside try/catch, so a build without it (or a native-load failure that can be caught) becomes "the check is
 * unavailable" on one screen, never a crash at start-up. Same pattern as `loadCameraNative.ts` and `loadCameraFs.ts`.
 * Never throws at load; the answer is cached for the life of the app.
 *
 * WHAT `loadPixels` DOES, one photo at a time
 * 1. loads the file as a native image (decoded once, at full size: the JPEG decoder cannot subsample here);
 * 2. downsizes it natively so its longest edge is at most `maxEdge` (the analyzer only needs a small copy, and a small
 *    copy keeps the JavaScript side cheap: a 1440 x 1920 photo becomes about 240 x 320);
 * 3. copies out the raw pixel buffer (CPU memory, never a GPU buffer) and reads the format and the row stride from it;
 * 4. releases the native images eagerly (`dispose`), even when a step failed, so a run over many photos does not pile
 *    up decoded bitmaps while it waits for the garbage collector.
 * It rejects on any failure; the adapter turns a rejection into "unable to check". It never edits, rotates or saves the
 * photo file.
 *
 * ORIENTATION. Sharpness and lighting do not depend on which way the picture faces, so no rotation is applied and the
 * EXIF flag is not needed here. (The stored photo's short edge, used for resolution, comes from the capture metadata.)
 */
export interface PhotoPixelLoader {
  loadPixels(filePath: string, maxEdge: number): Promise<RawPixels>;
}

/** The part of a native image object this module uses (keeps the module testable without the library). */
interface NativeImageLike {
  readonly width: number;
  readonly height: number;
  resizeAsync(width: number, height: number): Promise<NativeImageLike>;
  toRawPixelDataAsync(allowGpu?: boolean): Promise<{
    buffer: ArrayBuffer;
    width: number;
    height: number;
    pixelFormat: string;
  }>;
  dispose?: () => void;
}

export interface NativeImageLibrary {
  loadImage(source: { filePath: string }): Promise<NativeImageLike> | NativeImageLike;
}

let cached: NativeLoad<PhotoPixelLoader> | null = null;

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function release(image: NativeImageLike | null): void {
  try {
    image?.dispose?.();
  } catch {
    // Releasing early is only an optimisation: the garbage collector still frees it.
  }
}

/** The size the longest edge limit asks for, never below 1 pixel and never an enlargement. */
export function targetSize(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (!(longest > maxEdge) || !(maxEdge >= 1)) {
    return { width, height };
  }
  const factor = maxEdge / longest;
  return { width: Math.max(1, Math.round(width * factor)), height: Math.max(1, Math.round(height * factor)) };
}

/**
 * Wraps the library's raw pixel data for the analyzer. When the buffer is wider than `width * bytesPerPixel` (rows padded
 * by the platform), the real row length is passed as `rowStride`, so padding is never read as picture.
 */
export function toRawPixels(raw: { buffer: ArrayBuffer; width: number; height: number; pixelFormat: string }): RawPixels {
  const data = new Uint8Array(raw.buffer);
  const bytes = bytesPerPixel(raw.pixelFormat);
  let rowStride: number | undefined;
  if (bytes !== null && Number.isInteger(raw.height) && raw.height > 0 && data.length % raw.height === 0) {
    const stride = data.length / raw.height;
    if (stride > raw.width * bytes) {
      rowStride = stride;
    }
  }
  return { data, width: raw.width, height: raw.height, pixelFormat: raw.pixelFormat, rowStride };
}

/** Builds the loader over a library. Exported so the loading steps can be tested with a stand-in library. */
export function createPixelLoader(library: NativeImageLibrary): PhotoPixelLoader {
  return {
    async loadPixels(filePath, maxEdge) {
      let original: NativeImageLike | null = null;
      let working: NativeImageLike | null = null;
      try {
        original = await library.loadImage({ filePath });
        const size = targetSize(original.width, original.height, maxEdge);
        working = size.width === original.width && size.height === original.height ? original : await original.resizeAsync(size.width, size.height);
        // `false`: a CPU buffer, never a GPU hardware buffer.
        const raw = await working.toRawPixelDataAsync(false);
        // The decoded size of the FILE (not of the small copy): the genuine evidence of the photo's resolution.
        return { ...toRawPixels(raw), sourceWidth: original.width, sourceHeight: original.height };
      } finally {
        if (working !== original) {
          release(working);
        }
        release(original);
      }
    },
  };
}

export function loadPhotoPixelLoader(): NativeLoad<PhotoPixelLoader> {
  if (cached === null) {
    try {
      const library = require('react-native-nitro-image') as NativeImageLibrary;
      if (typeof library.loadImage !== 'function') {
        throw new Error('The image library does not provide loadImage');
      }
      cached = { ok: true, value: createPixelLoader(library) };
    } catch (error) {
      cached = { ok: false, error: describe(error) };
    }
  }
  return cached;
}

/** Tests only: forget the cached result so a test can load again with a different stand-in. */
export function resetPhotoPixelLoaderForTests(): void {
  cached = null;
}
