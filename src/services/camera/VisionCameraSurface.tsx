import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Camera, useCameraDevice, usePhotoOutput } from 'react-native-vision-camera';
import { PHOTO_OUTPUT_DEFAULTS } from './cameraAdapterTypes';
import type { CameraSurfaceProps, DeviceCapabilities } from './cameraAdapterTypes';
import { clampZoom, mapFlashForDevice, photoTargetFor } from './cameraMapping';
import { toPhotoOrientation } from './photoMetadata';

/**
 * The NATIVE-BOUND camera surface (Camera module, phase C3): the ONLY file in the app that imports
 * `react-native-vision-camera`. Nothing else may import the library; it is reached through
 * `loadCameraNative.ts`, which loads this file lazily so a native-load failure cannot break an
 * unrelated screen. It is only ever rendered by `CameraPreview`, which only the camera screen mounts.
 *
 * What it does, and nothing more:
 * - finds the BACK camera and reports whether one is known. `useCameraDevice` returns `undefined` for a
 *   moment after mount while VisionCamera loads its device list (Integration Spike Phase F, finding R1),
 *   so an absent device is reported as "not known yet"; deciding "there is no camera" is the caller's wait,
 *   not this component's;
 * - renders the preview and maps the library's `onStarted / onStopped / onError` to plain callbacks;
 * - clamps the requested zoom to what the device reports (a device without a 0.5x lens cannot go there), and passes it
 *   to the library only AFTER the preview has started (see "zoom lifecycle" below);
 * - registers a capture controller (`capturePhotoToFile`) while mounted and removes it on unmount. The
 *   controller returns the library's RAW file result (path, size, and the orientation/mirroring it
 *   reported, null when not reported): validation, storage and metadata are phase C5.
 *
 * HD only raises the photo output's target size (`photoTargetFor`, from the sizes the camera supports); Blur is guidance and
 * is not passed to the library. Flash is applied per capture, and only if the device has a flash.
 *
 * NOT verified on a device yet (no device test was approved for C3): the preview staying inside its box
 * (R2), the real device list timing (R1), zoom on the Redmi 13C.
 */
/**
 * The photo sizes the camera lists as supported (`device.getSupportedResolutions('photo')`). It never throws: a device or
 * library that cannot list them answers an empty list, and the caller keeps the computed target.
 */
function supportedPhotoSizes(device: { getSupportedResolutions?: (type: 'photo') => ReadonlyArray<{ width: number; height: number }> }) {
  try {
    return typeof device.getSupportedResolutions === 'function' ? Array.from(device.getSupportedResolutions('photo')) : [];
  } catch {
    return [];
  }
}

export default function VisionCameraSurface({
  active,
  zoom,
  aspect = '4:3',
  hd = false,
  photoConfig = PHOTO_OUTPUT_DEFAULTS,
  onStarted,
  onStopped,
  onError,
  onDeviceListChanged,
  onDeviceCapabilities,
  registerCaptureController,
}: CameraSurfaceProps) {
  const device = useCameraDevice('back');
  // HD On picks its target from the sizes this camera really supports (BUG-01). Read only while HD is on; a device that cannot
  // list them (or a read that throws) leaves the computed target in use.
  const hdSizes = useMemo(() => (hd && device ? supportedPhotoSizes(device) : []), [hd, device]);
  const photoOutput = usePhotoOutput({
    // The photo's shape follows the selected aspect ratio (C6.8); 4:3 with HD off is exactly the previous target.
    targetResolution: photoTargetFor(aspect, photoConfig.targetResolution, hd, hdSizes),
    containerFormat: photoConfig.containerFormat,
    quality: photoConfig.quality,
  });

  // ZOOM LIFECYCLE (C6.8 device findings, Redmi 13C, 2026-11-21). The library applies the `zoom` prop with
  // `controller.setZoom(...)` as soon as its controller exists, which is BEFORE the camera has opened. CameraX then
  // cancels the call ("Camera is not active"), the library reports that through `onError`, and the screen turned it into
  // "Camera unavailable". So NO zoom is passed until the preview has started. Until then the library keeps its own
  // default, 1x, which is also the app's default; the zoom controls are disabled until the preview is ready. A stop (for
  // example backgrounding) withholds the zoom again, and the next start re-applies it. Real library errors are NOT
  // filtered: they all reach `onError`.
  //
  // The same race happens on a RECONFIGURATION (aspect ratio change): a new photo output makes the library unbind and
  // rebind the session and create a NEW controller, and the native session does not report a stop for the camera it
  // replaced. A plain `started` flag would therefore still be true, the new controller would get `zoom` at once, and
  // the cancelled call would again end in "Camera unavailable". So "started" is remembered FOR ONE PHOTO OUTPUT: when the
  // output changes the surface is no longer started, derived in the same render, until the rebound camera reports
  // `onStarted` for the new output; then the zoom is re-applied. No timer is involved.
  // One token per photo output CHANGE (a new token even if an earlier output object comes back): "started" is true only
  // while the token that was current at `onStarted` is still current.
  const outputToken = useMemo(() => ({}), [photoOutput]); // eslint-disable-line react-hooks/exhaustive-deps
  const outputTokenRef = useRef(outputToken);
  outputTokenRef.current = outputToken;
  const [startedToken, setStartedToken] = useState<object | null>(null);
  const started = startedToken === outputToken;
  const handleStarted = useCallback(() => {
    setStartedToken(outputTokenRef.current);
    onStarted();
  }, [onStarted]);
  const handleStopped = useCallback(() => {
    setStartedToken(null);
    onStopped();
  }, [onStopped]);

  // Report the device list state (a missing device is "not known yet", not an error).
  const hasDevice = device !== undefined;
  useEffect(() => {
    onDeviceListChanged(hasDevice);
  }, [hasDevice, onDeviceListChanged]);

  // The native view is removed with the device; a camera that appears later is a NEW view that has not started.
  useEffect(() => {
    if (!hasDevice) {
      setStartedToken(null);
    }
  }, [hasDevice]);

  const capabilities: DeviceCapabilities | null = useMemo(
    () => (device ? { hasFlash: device.hasFlash, minZoom: device.minZoom, maxZoom: device.maxZoom } : null),
    [device],
  );
  useEffect(() => {
    onDeviceCapabilities?.(capabilities);
  }, [capabilities, onDeviceCapabilities]);

  // The capture controller exists only while a device and its photo output exist.
  useEffect(() => {
    if (!device) {
      registerCaptureController(null);
      return undefined;
    }
    registerCaptureController({
      capture: async request => {
        const file = await photoOutput.capturePhotoToFile({ flashMode: mapFlashForDevice(request.flash, device.hasFlash) }, {});
        // Orientation and mirroring are RECORDED as reported (null when not a usable value); the image is never touched.
        return {
          filePath: file.filePath,
          width: file.width,
          height: file.height,
          orientation: toPhotoOrientation(file.orientation),
          isMirrored: typeof file.isMirrored === 'boolean' ? file.isMirrored : null,
        };
      },
    });
    return () => registerCaptureController(null);
  }, [device, photoOutput, registerCaptureController]);

  if (!device) {
    return null;
  }

  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device={device}
      outputs={[photoOutput]}
      isActive={active}
      zoom={started ? clampZoom(zoom, capabilities) : undefined}
      resizeMode="cover"
      onStarted={handleStarted}
      onStopped={handleStopped}
      onError={error => onError(error.message)}
    />
  );
}
