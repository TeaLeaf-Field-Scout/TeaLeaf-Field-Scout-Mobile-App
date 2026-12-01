/**
 * Camera control settings (Camera module, phase C1). PURE: no native import.
 *
 * Mirrors the approved Figma camera screen (file CzC68HQOWdqcmgtZYcF4UF, section "Unified Camera"),
 * and ONLY what it shows:
 * - Flash: the frames show `Flash Auto` and `Flash On`. Decision D-C4 (2026-11-20) adds `Off`: the three
 *   options are Off, Auto and On, shown ONLY when the device has a flash (the screen hides the control
 *   otherwise, and a device without a flash always shoots with it off). Default: Auto, as in the Figma.
 * - Aspect ratio: the Figma shows one chip, `4:3`, which is the DEFAULT. The control is a real button (C6.8): each tap switches
 *   to the next ratio the camera library offers for photos, 4:3 then 16:9 (`CommonResolutions` has exactly these two).
 * - HD and Blur: the Figma shows `HD Off/On` and `Blur Off`. They are plain on/off SETTINGS here; nothing in this file
 *   says what they do. HD is applied by the camera adapter as a larger photo target size (`cameraMapping.ts`, provisional
 *   until decision D-C1); Blur is guidance only.
 * - Leaf guide: the frames show `Leaf Off/On`. Its default depends on the capture mode:
 *   OFF in Normal capture, ON in Specialized capture (Figma annotation).
 * - Zoom: three levels, 0.5x, 1x, 2x, with 1x selected by default.
 *
 * Whether a device can actually do 0.5x or 2x depends on its camera hardware. This file only
 * filters the three levels by the range the device reports (`selectableZoomLevels`). Decision D-C5
 * (2026-11-20): the screen lists all three levels and DISABLES the ones the device cannot reach; it
 * never hides them.
 */

export type CaptureMode = 'normal' | 'specialized';

export const FLASH_MODES = ['off', 'auto', 'on'] as const;
export type FlashMode = (typeof FLASH_MODES)[number];

export const ZOOM_LEVELS = [0.5, 1, 2] as const;
export type ZoomLevel = (typeof ZOOM_LEVELS)[number];

/** The photo shapes the camera can be asked for, in the order one tap cycles through them. */
export const ASPECT_RATIOS = ['4:3', '16:9'] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

/** The default ratio (the Figma one). */
export const ASPECT_RATIO = '4:3' as const;

export function isAspectRatio(value: unknown): value is AspectRatio {
  return typeof value === 'string' && (ASPECT_RATIOS as readonly string[]).includes(value);
}

/** One tap on the aspect control: 4:3 -> 16:9 -> 4:3. An unknown value goes back to the default. */
export function nextAspectRatio(current: AspectRatio): AspectRatio {
  const at = ASPECT_RATIOS.indexOf(current);
  return at === -1 ? ASPECT_RATIO : ASPECT_RATIOS[(at + 1) % ASPECT_RATIOS.length];
}

export interface CameraSettings {
  flash: FlashMode;
  aspect: AspectRatio;
  /** UI setting only; behaviour pending (D-C1). */
  hd: boolean;
  /** UI setting only; behaviour pending (D-C1). Off by default. */
  blur: boolean;
  leafGuide: boolean;
  zoom: ZoomLevel;
}

/** The settings a camera screen starts with, for a capture mode. */
export function defaultCameraSettings(mode: CaptureMode): CameraSettings {
  return {
    flash: 'auto',
    aspect: ASPECT_RATIO,
    hd: false,
    blur: false,
    leafGuide: mode === 'specialized',
    zoom: 1,
  };
}

/** One tap on the flash control: Auto -> On -> Off -> Auto. */
export function nextFlashMode(current: FlashMode): FlashMode {
  switch (current) {
    case 'auto':
      return 'on';
    case 'on':
      return 'off';
    default:
      return 'auto';
  }
}

export function isZoomLevel(value: unknown): value is ZoomLevel {
  return typeof value === 'number' && (ZOOM_LEVELS as readonly number[]).includes(value);
}

/**
 * The Figma zoom levels the device's reported range can reach. `range` is the device's min and max
 * zoom factor when known; `null` (not known yet) keeps all three, because nothing is assumed about
 * the hardware. A level equal to a range limit is allowed. Invalid ranges (NaN, min > max) keep all
 * levels too: a bad report must not take a control away silently.
 */
export function selectableZoomLevels(range: { minZoom: number; maxZoom: number } | null): readonly ZoomLevel[] {
  if (range === null || !Number.isFinite(range.minZoom) || !Number.isFinite(range.maxZoom) || range.minZoom > range.maxZoom) {
    return ZOOM_LEVELS;
  }
  return ZOOM_LEVELS.filter(level => level >= range.minZoom && level <= range.maxZoom);
}
