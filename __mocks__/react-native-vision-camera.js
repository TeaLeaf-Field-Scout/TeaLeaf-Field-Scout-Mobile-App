/**
 * Jest stand-in for react-native-vision-camera (Camera module, phase C3), in the same style as the
 * MapLibre stand-in next to it. The real package creates native Nitro modules at import time and ships
 * no Jest mock. Nothing here touches a camera, a device or a native module: the components render plain
 * views and record the props they were given, so tests can read them and fire `onStarted` / `onError`.
 *
 * Tests steer it through `__mock`:
 *   setDevice(device | undefined)   what `useCameraDevice('back')` returns (undefined = list not loaded yet)
 *   setPermission(status)           what `VisionCamera.cameraPermissionStatus` reports
 *   setRequestResult(status)        the status after `VisionCamera.requestCameraPermission()` resolves
 *   state.photoOutput.capturePhotoToFile   a jest.fn the tests configure
 *   reset()                         back to the defaults
 */
const React = require('react');
const { View } = require('react-native');

const DEFAULT_DEVICE = { id: 'mock-back', position: 'back', hasFlash: true, minZoom: 1, maxZoom: 8 };

const state = {
  cameras: [],
  photoOutputOptions: [],
  device: DEFAULT_DEVICE,
  permissionStatus: 'authorized',
  requestResult: 'authorized',
  requests: 0,
  photoOutput: { capturePhotoToFile: jest.fn() },
  // Real-library behaviour, opt-in (`strictZoom`): a controller exists as soon as the session is configured with an output,
  // the camera is OPEN only after `open()`, and `setZoom` on a camera that is not open fails with "Camera is not active"
  // through `onError`. Configuring a NEW output unbinds the old camera WITHOUT reporting a stop (like the native session).
  strict: false,
  opened: null,
  configured: [],
  zoomErrors: 0,
  outputsByKey: new Map(),
};

function Camera(props) {
  state.cameras.push(props);
  const output = props.outputs && props.outputs[0];
  const { zoom } = props;
  const onErrorRef = React.useRef(props.onError);
  onErrorRef.current = props.onError;
  React.useEffect(() => {
    if (!state.strict || !output) return;
    if (state.configured[state.configured.length - 1] !== output) {
      state.configured.push(output);
      state.opened = null; // unbindAll(): the previous camera is gone, the new one is not open yet
    }
  }, [output]);
  React.useEffect(() => {
    if (!state.strict || !output || zoom == null) return;
    if (state.opened !== output) {
      state.zoomErrors += 1;
      onErrorRef.current(new Error('Camera is not active'));
    }
  }, [output, zoom]);
  return React.createElement(View, { testID: 'vision-camera' });
}

function useCameraDevice() {
  return state.device;
}

function usePhotoOutput(options) {
  state.photoOutputOptions.push(options);
  // Like the real hook: the SAME output while the options are the same, a NEW output when they change.
  const key = JSON.stringify(options);
  return React.useMemo(() => {
    if (!state.outputsByKey.has(key)) {
      state.outputsByKey.set(key, state.outputsByKey.size === 0 ? state.photoOutput : Object.create(state.photoOutput));
    }
    return state.outputsByKey.get(key);
  }, [key]);
}

const VisionCamera = {
  get cameraPermissionStatus() {
    return state.permissionStatus;
  },
  requestCameraPermission: jest.fn(async () => {
    state.requests += 1;
    state.permissionStatus = state.requestResult;
    return state.permissionStatus === 'authorized';
  }),
};

module.exports = {
  Camera,
  useCameraDevice,
  usePhotoOutput,
  VisionCamera,
  __mock: {
    state,
    lastCamera: () => state.cameras[state.cameras.length - 1],
    strictZoom: on => {
      state.strict = on;
    },
    /** The camera opens (strict mode): the current output is open, then the library reports onStarted. */
    open: () => {
      const cam = state.cameras[state.cameras.length - 1];
      state.opened = cam.outputs[0];
      cam.onStarted();
    },
    setDevice: device => {
      state.device = device;
    },
    setPermission: status => {
      state.permissionStatus = status;
    },
    setRequestResult: status => {
      state.requestResult = status;
    },
    reset: () => {
      state.cameras.length = 0;
      state.strict = false;
      state.opened = null;
      state.configured.length = 0;
      state.zoomErrors = 0;
      state.outputsByKey.clear();
      state.photoOutputOptions.length = 0;
      state.device = DEFAULT_DEVICE;
      state.permissionStatus = 'authorized';
      state.requestResult = 'authorized';
      state.requests = 0;
      state.photoOutput.capturePhotoToFile.mockReset();
      VisionCamera.requestCameraPermission.mockClear();
    },
  },
};
