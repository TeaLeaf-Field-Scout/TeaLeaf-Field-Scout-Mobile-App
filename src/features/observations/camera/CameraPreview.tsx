import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { colors } from '../../../theme';
import { setCaptureController } from '../../../services/camera/captureControllerRegistry';
import { loadCameraSurface } from '../../../services/camera/loadCameraNative';
import type { CameraSurfaceProps } from '../../../services/camera/cameraAdapterTypes';
import type { CameraSettings } from './cameraSettings';

/**
 * The camera preview (Camera module, phase C3): a clipped box around the native surface.
 *
 * - THE OVERFLOW FIX (spike finding R2). In the Integration Spike the native preview drew outside its
 *   170 dp box and covered the controls above it. The box here sets `overflow: 'hidden'` so whatever the
 *   native view draws is clipped to the box the parent gives it. `collapsable={false}` keeps the box a real
 *   native view (so the clipping always applies). This is verified by unit test for the STYLE only; the
 *   behaviour on a real device is NOT yet verified (no device test was approved for C3).
 * - The native library is loaded lazily (`loadCameraSurface`). If it cannot be loaded the box stays empty
 *   and the owner is told once through `onNativeUnavailable`; nothing throws.
 * - It mounts the camera only while rendered: only the camera screen renders it, so no unrelated screen
 *   initialises the camera.
 * - It draws no controls, text or guide: those are the camera screen (phase C4). The parent sizes it
 *   (`style`) and passes STABLE callbacks (use the handlers returned by `useCameraSession`).
 */
export interface CameraPreviewProps {
  /** Whether the camera should run (from `useCameraSession().active`). */
  active: boolean;
  /** The current settings; only the zoom reaches the native view (flash is applied per capture). */
  settings: CameraSettings;
  onStarted: CameraSurfaceProps['onStarted'];
  onStopped: CameraSurfaceProps['onStopped'];
  onError: CameraSurfaceProps['onError'];
  onDeviceListChanged: CameraSurfaceProps['onDeviceListChanged'];
  onDeviceCapabilities?: CameraSurfaceProps['onDeviceCapabilities'];
  /** Called once if the native camera library cannot be loaded. */
  onNativeUnavailable: (message: string) => void;
  /** Where the capture controller is registered. Defaults to the app-wide registry; tests may replace it. */
  registerCaptureController?: CameraSurfaceProps['registerCaptureController'];
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function CameraPreview({
  active,
  settings,
  onStarted,
  onStopped,
  onError,
  onDeviceListChanged,
  onDeviceCapabilities,
  onNativeUnavailable,
  registerCaptureController = setCaptureController,
  style,
  testID = 'camera-preview',
}: CameraPreviewProps) {
  const loaded = useMemo(() => loadCameraSurface(), []);

  useEffect(() => {
    if (!loaded.ok) {
      onNativeUnavailable(loaded.error);
    }
  }, [loaded, onNativeUnavailable]);

  const Surface = loaded.ok ? loaded.value : null;
  return (
    <View testID={testID} style={[styles.box, style]} collapsable={false}>
      {Surface ? (
        <Surface
          active={active}
          zoom={settings.zoom}
          aspect={settings.aspect}
          hd={settings.hd}
          onStarted={onStarted}
          onStopped={onStopped}
          onError={onError}
          onDeviceListChanged={onDeviceListChanged}
          onDeviceCapabilities={onDeviceCapabilities}
          registerCaptureController={registerCaptureController}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flex: 1,
    overflow: 'hidden',
    // The dark backdrop the viewfinder sits on (Figma: a dark green camera surface). A theme token, never a raw hex.
    backgroundColor: colors.background.inverse,
  },
});
