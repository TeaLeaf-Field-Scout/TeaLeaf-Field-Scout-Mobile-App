import type { AspectRatio, FlashMode } from '../../features/observations/camera/cameraSettings';

/**
 * Pure mappings between the app's settings and the library's values (Camera module, phase C3).
 */

/** The library's per-capture flash mode. */
export type LibraryFlashMode = 'off' | 'on' | 'auto';

/**
 * The library THROWS when `flashMode: 'on'` is requested on a device without a flash. A device with no
 * flash can only shoot with the flash off, so any request becomes 'off' there. (Decision D-C4,
 * 2026-11-20: the camera screen shows the flash control only when the device has a flash, so the worker
 * is never offered a flash setting the phone cannot use.)
 */
export function mapFlashForDevice(requested: FlashMode, hasFlash: boolean): LibraryFlashMode {
  if (!hasFlash || requested === 'off') {
    return 'off';
  }
  return requested === 'on' ? 'on' : 'auto';
}

/**
 * The photo output's target size for an aspect ratio (C6.8). The library treats `targetResolution` as a TARGET and, when it
 * cannot be met exactly, gives its ASPECT RATIO priority over its pixel count, so the ratio of this size is what decides the
 * shape of the photo. The LONG edge of the base size is kept and the short edge follows the ratio: 4:3 returns the base
 * unchanged (2048 x 1536 by default), 16:9 returns 2048 x 1152. With `hd` the long edge becomes `HD_LONG_EDGE`. The orientation (landscape or portrait) of the base is kept.
 */
export function photoTargetResolutionFor(
  aspect: AspectRatio,
  base: { width: number; height: number },
  hd = false,
): { width: number; height: number } {
  if (aspect === '4:3' && !hd) {
    return { width: base.width, height: base.height };
  }
  // HD asks for a larger long edge (never smaller than the base); the short edge follows the ratio.
  const long = hd ? Math.max(HD_LONG_EDGE, base.width, base.height) : Math.max(base.width, base.height);
  const short = Math.round(aspect === '4:3' ? (long * 3) / 4 : (long * 9) / 16);
  return base.width >= base.height ? { width: long, height: short } : { width: short, height: long };
}

/**
 * The long edge HD asks for, in pixels (4000 x 3000 at 4:3, about 12 MP). PROVISIONAL: the real HD resolution is decision
 * D-C1 and is not settled, and it was not tested on a device. It is a TARGET: the library picks the closest size the camera
 * supports, so the real size is what the captured file reports (`width` and `height`), never this number.
 */
export const HD_LONG_EDGE = 4000;

/**
 * The largest HD photo, in pixels, that HD asks for when the device's real supported sizes are known (8 MP). PROVISIONAL, like
 * `HD_LONG_EDGE`: on the Redmi 13C the camera library never offered anything above 3264 x 2448 (7.99 MP) with its default
 * capture-rate preference, so asking for a size above that only makes the library fall back to a different aspect ratio
 * (BUG-01: HD + 16:9 gave a 4:3 photo). It is a ceiling for the TARGET, not a promise about the photo.
 */
export const HD_MAX_PIXELS = 8_000_000;

/** The library's own aspect tolerance: a size within 2% of a ratio counts as that ratio. */
const ASPECT_TOLERANCE = 0.02;
const ASPECT_VALUE: Record<AspectRatio, number> = { '4:3': 4 / 3, '16:9': 16 / 9 };

type PixelSize = { width: number; height: number };

/** Whether a size (either orientation) has the selected aspect ratio, within 2%. A malformed size never matches. */
export function photoMatchesAspect(aspect: AspectRatio, size: PixelSize): boolean {
  const { width, height } = size;
  if (!(width > 0 && height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) {
    return false;
  }
  const ratio = Math.max(width, height) / Math.min(width, height);
  return Math.abs(ratio - ASPECT_VALUE[aspect]) / ASPECT_VALUE[aspect] < ASPECT_TOLERANCE;
}

/**
 * The HD target chosen from the sizes the camera really supports for photos: the LARGEST supported size that has the selected
 * aspect ratio and is at most `HD_MAX_PIXELS`. An exact supported size scores a zero penalty in the library's ranking, so it is
 * not displaced by a size of another ratio. The orientation of the base size is kept. It never goes below what HD Off asks for
 * (HD must not be lower than the normal photo). Answers `null` when no supported size qualifies, and the caller keeps the
 * computed target.
 */
export function hdTargetFromSupported(
  aspect: AspectRatio,
  supported: ReadonlyArray<PixelSize>,
  base: PixelSize,
): PixelSize | null {
  let best: PixelSize | null = null;
  for (const size of supported) {
    if (!photoMatchesAspect(aspect, size)) {
      continue;
    }
    const pixels = size.width * size.height;
    if (pixels > HD_MAX_PIXELS || (best !== null && pixels <= best.width * best.height)) {
      continue;
    }
    best = size;
  }
  if (best === null) {
    return null;
  }
  const normal = photoTargetResolutionFor(aspect, base, false);
  if (best.width * best.height < normal.width * normal.height) {
    return null;
  }
  const long = Math.max(best.width, best.height);
  const short = Math.min(best.width, best.height);
  return base.width >= base.height ? { width: long, height: short } : { width: short, height: long };
}

/**
 * The photo output's target for a selection. HD Off is exactly the old behaviour. HD On uses the device's supported sizes when
 * they are known (`hdTargetFromSupported`), and the computed HD target otherwise (the sizes could not be read).
 */
export function photoTargetFor(
  aspect: AspectRatio,
  base: PixelSize,
  hd: boolean,
  supported: ReadonlyArray<PixelSize> = [],
): PixelSize {
  if (hd) {
    const exact = hdTargetFromSupported(aspect, supported, base);
    if (exact !== null) {
      return exact;
    }
  }
  return photoTargetResolutionFor(aspect, base, hd);
}

export interface ZoomRange {
  minZoom: number;
  maxZoom: number;
}

/**
 * Keeps a requested zoom inside the range the device reports (a device whose minimum is 1x cannot go
 * to 0.5x). An unknown or malformed range leaves the request as it is: nothing is assumed about the
 * hardware.
 */
export function clampZoom(requested: number, range: ZoomRange | null): number {
  if (range === null || !Number.isFinite(range.minZoom) || !Number.isFinite(range.maxZoom) || range.minZoom > range.maxZoom) {
    return requested;
  }
  return Math.min(Math.max(requested, range.minZoom), range.maxZoom);
}
