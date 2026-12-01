import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { loadCameraPermissionPort } from '../../../services/camera/loadCameraNative';
import type { CameraPermissionPort, DeviceCapabilities } from '../../../services/camera/cameraAdapterTypes';
import {
  CAMERA_DEVICE_WAIT_MS,
  derivePhase,
  initialCameraState,
  isCameraActive,
  reduceCamera,
} from './cameraState';
import type { CameraAction, CameraPhase, CameraScreenState } from './cameraState';
import { shouldMountPreview } from './cameraScreenModel';
import { selectableZoomLevels } from './cameraSettings';
import type { CaptureMode, ZoomLevel } from './cameraSettings';

/**
 * Drives the camera screen state (Camera module, phase C3): it feeds the accepted C1 reducer
 * (`cameraState.ts`) with the facts the device reports, and hands back what the screen needs. It adds
 * no rule of its own: every decision about phases, permission meaning and the capture lock is in C1.
 *
 * Facts it supplies:
 * - the permission status: read on mount and again whenever the app returns to the foreground (so a
 *   worker coming back from the device Settings is noticed), and the result of `requestPermission`;
 * - the app's foreground state;
 * - the device-list WAIT: when the permission is granted and no back camera is known yet, a timer of
 *   `CAMERA_DEVICE_WAIT_MS` (5 s, the grace the Integration Spike proved) tells the reducer the wait
 *   expired, which is the only way a missing camera becomes "no device" (spike finding R1);
 * - the preview-START wait: when the camera is known (a back device is present) but the preview has not
 *   started, a timer of `CAMERA_START_WAIT_MS` reports a preview error, so "preparing" can never last
 *   forever (decision D-C3). It runs only while the screen is focused and the app is in the foreground, AND only while the
 *   preview is actually MOUNTED (C6.8 defect D2: while "Photo couldn't be saved" was showing the preview was not mounted, so it
 *   could never start, and this timer fired about 10 s after the worker came back from an interrupted capture and replaced the
 *   capture failure with "Camera unavailable" although no camera error had happened);
 * - the preview events and device capabilities, through the stable `previewHandlers` the screen passes
 *   to `CameraPreview`.
 *
 * NATIVE FAILURE. If the native camera library cannot be loaded, the screen is in the `error` phase,
 * the camera is never active and `canRetry` is false (a missing native module does not come back by
 * tapping Try again; the app must be rebuilt/restarted). This is handled here, outside the C1 reducer,
 * on purpose: C1 is unchanged.
 *
 * Everything that touches the device is injectable (`permissionPort`, `appState`), so it is testable
 * without the library.
 */

/**
 * How long a known camera may take to start its preview before the screen shows the error state
 * ("Camera unavailable" + Try again). Decision D-C3 asks for timeout handling. The Integration Spike saw
 * `onStarted` within about a second on the Redmi 13C, so 10 s is a generous ENGINEERING value, not a
 * business rule; it is injectable and has not been tuned on a device.
 */
export const CAMERA_START_WAIT_MS = 10000;

export interface AppStateSource {
  current(): string;
  subscribe(listener: (state: string) => void): () => void;
}

export const defaultAppStateSource: AppStateSource = {
  current: () => AppState.currentState ?? 'unknown',
  subscribe: listener => {
    const subscription = AppState.addEventListener('change', listener);
    return () => subscription.remove();
  },
};

export interface CameraSessionOptions {
  mode: CaptureMode;
  /** Whether the camera screen is focused (from the navigator). */
  screenFocused: boolean;
  /** Test seam. `undefined` loads the real library lazily; `null` simulates "the permission API is unavailable". */
  permissionPort?: CameraPermissionPort | null;
  appState?: AppStateSource;
  /** Test seam for the device wait; defaults to `CAMERA_DEVICE_WAIT_MS`. */
  deviceWaitMs?: number;
  /** Test seam for the preview-start wait; defaults to `CAMERA_START_WAIT_MS`. */
  startWaitMs?: number;
}

export interface CameraSession {
  state: CameraScreenState;
  /** The phase the screen shows (`error` when the native library failed to load). */
  phase: CameraPhase;
  /** Whether the native preview should run. Pass it to `CameraPreview`. */
  active: boolean;
  /** False when a retry cannot help (the native library is not available). */
  canRetry: boolean;
  /** Why the native library is unavailable, for logs. Null when it loaded. */
  nativeFailure: string | null;
  /** Shows the system permission prompt (a no-op while one is open or when the API is unavailable). */
  requestPermission: () => Promise<void>;
  retry: () => void;
  dispatch: (action: CameraAction) => void;
  /** What the active camera can do, or null until known / when there is none. */
  capabilities: DeviceCapabilities | null;
  /** The zoom levels the device can reach (all three until the capabilities are known). */
  zoomLevels: readonly ZoomLevel[];
  /** Stable handlers to pass to `CameraPreview`. */
  previewHandlers: {
    onStarted: () => void;
    onStopped: () => void;
    onError: (message: string) => void;
    onDeviceListChanged: (hasBackDevice: boolean) => void;
    onDeviceCapabilities: (capabilities: DeviceCapabilities | null) => void;
    onNativeUnavailable: (message: string) => void;
  };
}

export function useCameraSession(options: CameraSessionOptions): CameraSession {
  const { mode, screenFocused, deviceWaitMs = CAMERA_DEVICE_WAIT_MS, startWaitMs = CAMERA_START_WAIT_MS } = options;
  const appState = options.appState ?? defaultAppStateSource;

  const portResult = useMemo(() => {
    if (options.permissionPort === undefined) {
      return loadCameraPermissionPort();
    }
    return options.permissionPort === null
      ? ({ ok: false, error: 'the camera permission API is unavailable' } as const)
      : ({ ok: true, value: options.permissionPort } as const);
  }, [options.permissionPort]);

  const [state, dispatch] = useReducer(reduceCamera, undefined, () => initialCameraState(mode, appState.current() === 'active'));
  const [previewFailure, setPreviewFailure] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<DeviceCapabilities | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;

  const nativeFailure = portResult.ok ? previewFailure : portResult.error;

  const readPermission = useCallback(() => {
    if (portResult.ok) {
      dispatch({ type: 'permissionStatus', info: portResult.value.getInfo() });
    }
  }, [portResult]);

  // Initial permission status.
  useEffect(() => {
    readPermission();
  }, [readPermission]);

  // Foreground changes; coming back also re-reads the permission (the worker may have used the device Settings).
  useEffect(
    () =>
      appState.subscribe(next => {
        const foreground = next === 'active';
        dispatch({ type: 'foregroundChanged', foreground });
        if (foreground) {
          readPermission();
        }
      }),
    [appState, readPermission],
  );

  // The device-list wait: only while the permission is granted, no back camera is known yet, and the app is in the foreground.
  const permissionGranted = state.permission?.kind === 'granted';
  useEffect(() => {
    if (!permissionGranted || state.device !== 'unknown' || !state.foreground || nativeFailure !== null) {
      return undefined;
    }
    const timer = setTimeout(() => dispatch({ type: 'deviceWaitExpired' }), deviceWaitMs);
    return () => clearTimeout(timer);
  }, [permissionGranted, state.device, state.foreground, nativeFailure, deviceWaitMs]);

  // The preview-start wait: a camera is known but its preview has not started.
  // The preview exists only in the camera view (not in the "Photo couldn't be saved", "Camera access is off" or "Camera
  // unavailable" views): a preview that is not mounted cannot start, so waiting for it is meaningless there.
  const previewMounted = shouldMountPreview(derivePhase(state), state);
  const previewWaiting =
    permissionGranted &&
    state.device === 'present' &&
    state.preview === 'stopped' &&
    state.foreground &&
    screenFocused &&
    previewMounted &&
    nativeFailure === null;
  useEffect(() => {
    if (!previewWaiting) {
      return undefined;
    }
    const timer = setTimeout(() => dispatch({ type: 'previewError', message: 'The camera did not start in time' }), startWaitMs);
    return () => clearTimeout(timer);
  }, [previewWaiting, startWaitMs]);

  const requestPermission = useCallback(async () => {
    if (!portResult.ok || stateRef.current.requestInFlight) {
      return;
    }
    const port = portResult.value;
    dispatch({ type: 'permissionRequestStarted' });
    let info;
    try {
      info = await port.request();
    } catch {
      // A prompt that failed is treated like a refusal: re-read what the system says now.
      info = port.getInfo();
    }
    dispatch({ type: 'permissionRequestFinished', info });
  }, [portResult]);

  const retry = useCallback(() => dispatch({ type: 'retry' }), []);

  const previewHandlers = useMemo(
    () => ({
      onStarted: () => dispatch({ type: 'previewStarted' }),
      onStopped: () => dispatch({ type: 'previewStopped' }),
      onError: (message: string) => dispatch({ type: 'previewError', message }),
      onDeviceListChanged: (hasBackDevice: boolean) => dispatch({ type: 'deviceListChanged', hasBackDevice }),
      onDeviceCapabilities: (next: DeviceCapabilities | null) => setCapabilities(next),
      onNativeUnavailable: (message: string) => setPreviewFailure(message),
    }),
    [],
  );

  const range = capabilities ? { minZoom: capabilities.minZoom, maxZoom: capabilities.maxZoom } : null;
  const minZoom = range?.minZoom;
  const maxZoom = range?.maxZoom;
  const zoomLevels = useMemo(
    () => selectableZoomLevels(minZoom === undefined || maxZoom === undefined ? null : { minZoom, maxZoom }),
    [minZoom, maxZoom],
  );

  const phase: CameraPhase = nativeFailure !== null ? 'error' : derivePhase(state);
  const active = nativeFailure === null && isCameraActive(state, screenFocused);

  return {
    state,
    phase,
    active,
    canRetry: nativeFailure === null,
    nativeFailure,
    requestPermission,
    retry,
    dispatch,
    capabilities,
    zoomLevels,
    previewHandlers,
  };
}
