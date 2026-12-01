import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { colors } from '../../../theme';
import { CameraPreview } from '../camera/CameraPreview';
import type { CameraPreviewProps } from '../camera/CameraPreview';
import { defaultCameraSettings } from '../camera/cameraSettings';
import { hasCaptureController, requestRawCapture, resetCaptureControllerForTests } from '../../../services/camera/captureControllerRegistry';
import { resetCameraNativeLoadersForTests } from '../../../services/camera/loadCameraNative';

// The library is replaced by `__mocks__/react-native-vision-camera.js`.
const { __mock } = require('react-native-vision-camera');

function makeProps(overrides: Partial<CameraPreviewProps> = {}): CameraPreviewProps {
  return {
    active: true,
    settings: defaultCameraSettings('normal'),
    onStarted: jest.fn(),
    onStopped: jest.fn(),
    onError: jest.fn(),
    onDeviceListChanged: jest.fn(),
    onDeviceCapabilities: jest.fn(),
    onNativeUnavailable: jest.fn(),
    ...overrides,
  };
}

async function render(props: CameraPreviewProps) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<CameraPreview {...props} />);
  });
  return renderer;
}

beforeEach(() => {
  __mock.reset();
  resetCaptureControllerForTests();
  resetCameraNativeLoadersForTests();
});

describe('the clipped box (spike finding R2: the preview drew outside its box)', () => {
  test('the container clips its children: overflow hidden, and it stays a real native view', async () => {
    const renderer = await render(makeProps());
    const box = renderer.root.findByProps({ testID: 'camera-preview' });
    const style = StyleSheet.flatten(box.props.style);
    expect(style.overflow).toBe('hidden');
    expect(box.props.collapsable).toBe(false);
    expect(style.backgroundColor).toBe(colors.background.inverse);
  });

  test('the parent can size it (style is merged, and overflow stays hidden)', async () => {
    const renderer = await render(makeProps({ style: { height: 320, width: 240 } }));
    const style = StyleSheet.flatten(renderer.root.findByProps({ testID: 'camera-preview' }).props.style);
    expect(style).toMatchObject({ height: 320, width: 240, overflow: 'hidden' });
  });

  test('a custom testID is honoured', async () => {
    const renderer = await render(makeProps({ testID: 'my-preview' }));
    expect(renderer.root.findAllByProps({ testID: 'my-preview' }).length).toBeGreaterThan(0);
  });
});

describe('the native camera inside the box', () => {
  test('renders the camera with the active flag, and the zoom from the settings once the preview has started', async () => {
    await render(makeProps({ active: true, settings: { ...defaultCameraSettings('normal'), zoom: 2 } }));
    expect(__mock.lastCamera().zoom).toBeUndefined(); // withheld until the preview starts (C6.8)
    await ReactTestRenderer.act(async () => {
      __mock.lastCamera().onStarted();
    });
    const camera = __mock.lastCamera();
    expect(camera.isActive).toBe(true);
    expect(camera.zoom).toBe(2);
  });

  test('an inactive preview keeps the camera mounted but not running', async () => {
    await render(makeProps({ active: false }));
    expect(__mock.lastCamera().isActive).toBe(false);
  });

  test('forwards the preview events to the callbacks', async () => {
    const props = makeProps();
    await render(props);
    const camera = __mock.lastCamera();
    await ReactTestRenderer.act(async () => {
      camera.onStarted();
      camera.onStopped();
    });
    camera.onError(new Error('x'));
    expect(props.onStarted).toHaveBeenCalledTimes(1);
    expect(props.onStopped).toHaveBeenCalledTimes(1);
    expect(props.onError).toHaveBeenCalledWith('x');
    expect(props.onNativeUnavailable).not.toHaveBeenCalled();
  });

  test('no back camera yet: the box is empty but present, and the owner hears the device list is empty', async () => {
    __mock.setDevice(undefined);
    const props = makeProps();
    const renderer = await render(props);
    expect(renderer.root.findAllByProps({ testID: 'vision-camera' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ testID: 'camera-preview' }).length).toBeGreaterThan(0);
    expect(props.onDeviceListChanged).toHaveBeenLastCalledWith(false);
  });
});

describe('capture controller registration', () => {
  test('registers in the app-wide registry while mounted and clears it on unmount', async () => {
    __mock.state.photoOutput.capturePhotoToFile.mockResolvedValue({ filePath: '/cache/a.jpg', width: 1440, height: 1920 });
    const renderer = await render(makeProps());
    expect(hasCaptureController()).toBe(true);
    await expect(requestRawCapture({ flash: 'auto' })).resolves.toEqual({
      kind: 'captured',
      file: { filePath: '/cache/a.jpg', width: 1440, height: 1920, orientation: null, isMirrored: null },
    });
    await ReactTestRenderer.act(async () => renderer.unmount());
    expect(hasCaptureController()).toBe(false);
    await expect(requestRawCapture({ flash: 'auto' })).resolves.toEqual({ kind: 'noController' });
  });

  test('a replacement registrar can be supplied (tests, other owners)', async () => {
    const register = jest.fn();
    await render(makeProps({ registerCaptureController: register }));
    expect(register).toHaveBeenCalledWith({ capture: expect.any(Function) });
    expect(hasCaptureController()).toBe(false);
  });
});

describe('isolation', () => {
  test('nothing mounts the camera until a CameraPreview is rendered', () => {
    // Importing the feature must not create any camera (no render happened in this test).
    expect(__mock.state.cameras).toHaveLength(0);
    expect(hasCaptureController()).toBe(false);
  });
});
