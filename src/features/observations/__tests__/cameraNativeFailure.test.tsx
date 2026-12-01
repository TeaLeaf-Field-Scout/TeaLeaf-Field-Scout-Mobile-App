/**
 * The native camera library cannot be loaded (a build without it, a module that fails to initialise):
 * the preview and the permission loader must answer "unavailable" instead of throwing, so one screen can
 * say "camera unavailable" and the rest of the app is unaffected (Camera module, phase C3).
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { CameraPreview } from '../camera/CameraPreview';
import { defaultCameraSettings } from '../camera/cameraSettings';
import { loadCameraPermissionPort, loadCameraSurface, resetCameraNativeLoadersForTests } from '../../../services/camera/loadCameraNative';

jest.mock('react-native-vision-camera', () => {
  throw new Error('native module VisionCamera could not be created');
});

beforeEach(() => resetCameraNativeLoadersForTests());

describe('loaders', () => {
  test('the surface loader answers ok:false with the reason and never throws', () => {
    const loaded = loadCameraSurface();
    expect(loaded.ok).toBe(false);
    expect(loaded.ok === false && loaded.error).toMatch(/could not be created/);
  });

  test('the permission loader answers ok:false too', () => {
    const loaded = loadCameraPermissionPort();
    expect(loaded.ok).toBe(false);
    expect(loaded.ok === false && loaded.error).toMatch(/could not be created/);
  });

  test('the answer is cached: a second call returns the same result without retrying', () => {
    expect(loadCameraSurface()).toBe(loadCameraSurface());
    expect(loadCameraPermissionPort()).toBe(loadCameraPermissionPort());
  });
});

describe('CameraPreview when the library is missing', () => {
  test('renders an empty box, does not throw, and tells the owner once', async () => {
    const onNativeUnavailable = jest.fn();
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <CameraPreview
          active
          settings={defaultCameraSettings('normal')}
          onStarted={jest.fn()}
          onStopped={jest.fn()}
          onError={jest.fn()}
          onDeviceListChanged={jest.fn()}
          onNativeUnavailable={onNativeUnavailable}
        />,
      );
    });
    expect(renderer.root.findAllByProps({ testID: 'camera-preview' }).length).toBeGreaterThan(0);
    expect(renderer.root.findAllByProps({ testID: 'vision-camera' })).toHaveLength(0);
    expect(onNativeUnavailable).toHaveBeenCalledTimes(1);
    expect(onNativeUnavailable.mock.calls[0][0]).toMatch(/could not be created/);
  });
});
