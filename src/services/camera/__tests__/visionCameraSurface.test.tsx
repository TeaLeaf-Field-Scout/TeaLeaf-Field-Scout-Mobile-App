import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import VisionCameraSurface from '../VisionCameraSurface';
import type { CameraSurfaceProps } from '../cameraAdapterTypes';

// Auto-mocked by `__mocks__/react-native-vision-camera.js`: no native module, camera or device is involved.
const { __mock } = require('react-native-vision-camera');

function makeProps(overrides: Partial<CameraSurfaceProps> = {}): CameraSurfaceProps {
  return {
    active: true,
    zoom: 1,
    onStarted: jest.fn(),
    onStopped: jest.fn(),
    onError: jest.fn(),
    onDeviceListChanged: jest.fn(),
    onDeviceCapabilities: jest.fn(),
    registerCaptureController: jest.fn(),
    ...overrides,
  };
}

async function render(props: CameraSurfaceProps) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<VisionCameraSurface {...props} />);
  });
  return renderer;
}

/** The library reports that the preview started / stopped (inside act, because it changes the surface's state). */
async function startPreview() {
  await ReactTestRenderer.act(async () => {
    __mock.lastCamera().onStarted();
  });
}
async function stopPreview() {
  await ReactTestRenderer.act(async () => {
    __mock.lastCamera().onStopped();
  });
}

const lastController = (props: CameraSurfaceProps) => {
  const calls = (props.registerCaptureController as jest.Mock).mock.calls;
  return calls[calls.length - 1][0];
};

beforeEach(() => __mock.reset());

describe('with a back camera', () => {
  test('renders the native camera with the device, the photo output, activity and cover resize', async () => {
    const props = makeProps({ active: true });
    const renderer = await render(props);
    const camera = __mock.lastCamera();
    expect(camera.device).toBe(__mock.state.device);
    expect(camera.outputs).toEqual([__mock.state.photoOutput]);
    expect(camera.isActive).toBe(true);
    expect(camera.resizeMode).toBe('cover');
    expect(renderer.root.findAll(n => typeof n.type === 'string' && n.props.testID === 'vision-camera')).toHaveLength(1);
  });

  test('isActive follows the `active` prop', async () => {
    const props = makeProps({ active: false });
    await render(props);
    expect(__mock.lastCamera().isActive).toBe(false);
  });

  test('maps onStarted and onStopped, and turns an Error into its message', async () => {
    const props = makeProps();
    await render(props);
    const camera = __mock.lastCamera();
    await ReactTestRenderer.act(async () => {
      camera.onStarted();
      camera.onStopped();
    });
    camera.onError(new Error('SESSION_ERROR_SURFACE_NEEDS_RESET'));
    expect(props.onStarted).toHaveBeenCalledTimes(1);
    expect(props.onStopped).toHaveBeenCalledTimes(1);
    expect(props.onError).toHaveBeenCalledWith('SESSION_ERROR_SURFACE_NEEDS_RESET');
  });

  test('reports the device is known, and its capabilities', async () => {
    const props = makeProps();
    await render(props);
    expect(props.onDeviceListChanged).toHaveBeenLastCalledWith(true);
    expect(props.onDeviceCapabilities).toHaveBeenLastCalledWith({ hasFlash: true, minZoom: 1, maxZoom: 8 });
  });

  test('clamps the zoom to the device range (no 0.5x lens: 0.5 becomes 1)', async () => {
    await render(makeProps({ zoom: 0.5 }));
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(1);
    __mock.reset();
    __mock.setDevice({ ...__mock.state.device, minZoom: 0.5 });
    await render(makeProps({ zoom: 0.5 }));
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(0.5);
  });

  test('passes only what the library supports: HD and Blur never reach it', async () => {
    await render(makeProps());
    const camera = __mock.lastCamera();
    expect(Object.keys(camera)).not.toEqual(expect.arrayContaining(['hd']));
    expect('blur' in camera).toBe(false);
    expect('hd' in camera).toBe(false);
  });

  test('HD changes only the photo output target size, not what the Camera view receives', async () => {
    await render(makeProps({ hd: true }));
    expect(__mock.state.photoOutputOptions[0].targetResolution).toEqual({ width: 4000, height: 3000 });
    expect('hd' in __mock.lastCamera()).toBe(false);
  });

  const HD_DEVICE = (list: () => unknown) => ({ id: 'mock-back', position: 'back', hasFlash: true, minZoom: 1, maxZoom: 8, getSupportedResolutions: jest.fn(list) });
  const REAL_SIZES = [
    { width: 4080, height: 3072 }, { width: 4080, height: 2288 }, { width: 3264, height: 2448 },
    { width: 2560, height: 1440 }, { width: 1920, height: 1088 },
  ];

  test('BUG-01: HD On picks its target from the sizes the camera supports (16:9 -> 2560 x 1440, 4:3 -> 3264 x 2448)', async () => {
    const device = HD_DEVICE(() => REAL_SIZES);
    __mock.setDevice(device);
    await render(makeProps({ hd: true, aspect: '16:9' }));
    expect(device.getSupportedResolutions).toHaveBeenCalledWith('photo');
    expect(__mock.state.photoOutputOptions[0].targetResolution).toEqual({ width: 2560, height: 1440 });
    __mock.reset();
    __mock.setDevice(HD_DEVICE(() => REAL_SIZES));
    await render(makeProps({ hd: true, aspect: '4:3' }));
    expect(__mock.state.photoOutputOptions[0].targetResolution).toEqual({ width: 3264, height: 2448 });
  });

  test('BUG-01: HD Off never reads the supported sizes and keeps the old targets', async () => {
    const device = HD_DEVICE(() => REAL_SIZES);
    __mock.setDevice(device);
    await render(makeProps({ hd: false, aspect: '16:9' }));
    expect(device.getSupportedResolutions).not.toHaveBeenCalled();
    expect(__mock.state.photoOutputOptions[0].targetResolution).toEqual({ width: 2048, height: 1152 });
  });

  test('BUG-01: a device that throws or lists nothing leaves the computed HD target, and nothing crashes', async () => {
    __mock.setDevice(HD_DEVICE(() => {
      throw new Error('native failure');
    }));
    await render(makeProps({ hd: true, aspect: '16:9' }));
    expect(__mock.state.photoOutputOptions[0].targetResolution).toEqual({ width: 4000, height: 2250 });
    __mock.reset();
    __mock.setDevice(HD_DEVICE(() => []));
    await render(makeProps({ hd: true, aspect: '4:3' }));
    expect(__mock.state.photoOutputOptions[0].targetResolution).toEqual({ width: 4000, height: 3000 });
  });

  test('asks the photo output for the provisional JPEG defaults, or for a given config', async () => {
    await render(makeProps());
    expect(__mock.state.photoOutputOptions[0]).toEqual({ targetResolution: { width: 2048, height: 1536 }, containerFormat: 'jpeg', quality: 0.8 });
    __mock.reset();
    await render(makeProps({ photoConfig: { containerFormat: 'jpeg', quality: 0.5, targetResolution: { width: 1000, height: 750 } } }));
    expect(__mock.state.photoOutputOptions[0]).toEqual({ targetResolution: { width: 1000, height: 750 }, containerFormat: 'jpeg', quality: 0.5 });
  });
});

describe('zoom lifecycle (C6.8 device finding: the library applies zoom before the camera is open)', () => {
  test('NO zoom is passed to the library before the preview has started, whatever zoom is requested', async () => {
    await render(makeProps({ zoom: 2 }));
    expect(__mock.state.cameras.length).toBeGreaterThan(0);
    expect(__mock.state.cameras.every((camera: { zoom?: number }) => camera.zoom === undefined)).toBe(true);
  });

  test('after onStarted the clamped zoom is passed, and the owner is still told the preview started', async () => {
    const props = makeProps({ zoom: 2 });
    await render(props);
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(2);
    expect(props.onStarted).toHaveBeenCalledTimes(1);
  });

  test('1x (the default) is also passed only after the start', async () => {
    await render(makeProps({ zoom: 1 }));
    expect(__mock.lastCamera().zoom).toBeUndefined();
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(1);
  });

  test('a zoom change after the start reaches the library', async () => {
    const props = makeProps({ zoom: 1 });
    const renderer = await render(props);
    await startPreview();
    await ReactTestRenderer.act(async () => {
      renderer.update(<VisionCameraSurface {...props} zoom={2} />);
    });
    expect(__mock.lastCamera().zoom).toBe(2);
  });

  test('a stop withholds the zoom again and the next start re-applies it; the owner is told of both', async () => {
    const props = makeProps({ zoom: 2 });
    await render(props);
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(2);
    await stopPreview();
    expect(__mock.lastCamera().zoom).toBeUndefined();
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(2);
    expect(props.onStarted).toHaveBeenCalledTimes(2);
    expect(props.onStopped).toHaveBeenCalledTimes(1);
  });

  test('when the device disappears and comes back, the new native view gets no zoom until it has started', async () => {
    const props = makeProps({ zoom: 2 });
    const renderer = await render(props);
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(2);
    const device = __mock.state.device;
    __mock.setDevice(undefined);
    await ReactTestRenderer.act(async () => {
      renderer.update(<VisionCameraSurface {...props} />);
    });
    __mock.setDevice(device);
    await ReactTestRenderer.act(async () => {
      renderer.update(<VisionCameraSurface {...props} />);
    });
    expect(__mock.lastCamera().zoom).toBeUndefined();
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(2);
  });

  test('every library error reaches the owner unchanged, before and after the start: nothing is filtered', async () => {
    const props = makeProps();
    await render(props);
    __mock.lastCamera().onError(new Error('CAMERA_IN_USE'));
    await startPreview();
    __mock.lastCamera().onError(new Error('Camera is not active.'));
    expect(props.onError).toHaveBeenNthCalledWith(1, 'CAMERA_IN_USE');
    expect(props.onError).toHaveBeenNthCalledWith(2, 'Camera is not active.');
  });
});

describe('capture controller', () => {
  test('is registered while mounted and removed on unmount', async () => {
    const props = makeProps();
    const renderer = await render(props);
    expect(lastController(props)).toEqual({ capture: expect.any(Function) });
    await ReactTestRenderer.act(async () => renderer.unmount());
    expect(lastController(props)).toBeNull();
  });

  test('captures to a file and returns only the raw path, size, orientation and mirroring (null when not reported)', async () => {
    __mock.state.photoOutput.capturePhotoToFile.mockResolvedValue({ filePath: '/cache/p.jpg', width: 1440, height: 1920, extra: 'ignored' });
    const props = makeProps();
    await render(props);
    await expect(lastController(props).capture({ flash: 'auto' })).resolves.toEqual({
      filePath: '/cache/p.jpg',
      width: 1440,
      height: 1920,
      orientation: null,
      isMirrored: null,
    });
    expect(__mock.state.photoOutput.capturePhotoToFile).toHaveBeenCalledWith({ flashMode: 'auto' }, {});
  });

  test('records the orientation and mirroring the library reported, without touching the file or passing a location', async () => {
    const props = makeProps();
    await render(props);
    for (const [orientation, isMirrored] of [['up', false], ['right', false], ['down', true], ['left', true]] as const) {
      __mock.state.photoOutput.capturePhotoToFile.mockResolvedValue({ filePath: '/cache/p.jpg', width: 3, height: 4, orientation, isMirrored });
      await expect(lastController(props).capture({ flash: 'off' })).resolves.toMatchObject({ orientation, isMirrored });
    }
    // Only the flash mode is passed to the library: no location, no other option.
    for (const call of __mock.state.photoOutput.capturePhotoToFile.mock.calls) {
      expect(Object.keys(call[0])).toEqual(['flashMode']);
    }
  });

  test('an unknown orientation or a non-boolean mirroring becomes null (never guessed)', async () => {
    __mock.state.photoOutput.capturePhotoToFile.mockResolvedValue({ filePath: '/cache/p.jpg', width: 3, height: 4, orientation: 'sideways', isMirrored: 'yes' });
    const props = makeProps();
    await render(props);
    await expect(lastController(props).capture({ flash: 'off' })).resolves.toMatchObject({ orientation: null, isMirrored: null });
  });

  test('flash on reaches the library only if the device has a flash; otherwise it is off', async () => {
    __mock.state.photoOutput.capturePhotoToFile.mockResolvedValue({ filePath: 'x', width: 1, height: 1 });
    const withFlash = makeProps();
    await render(withFlash);
    await lastController(withFlash).capture({ flash: 'on' });
    expect(__mock.state.photoOutput.capturePhotoToFile).toHaveBeenLastCalledWith({ flashMode: 'on' }, {});
    await lastController(withFlash).capture({ flash: 'off' });
    expect(__mock.state.photoOutput.capturePhotoToFile).toHaveBeenLastCalledWith({ flashMode: 'off' }, {});

    __mock.setDevice({ ...__mock.state.device, hasFlash: false });
    const withoutFlash = makeProps();
    await render(withoutFlash);
    await lastController(withoutFlash).capture({ flash: 'on' });
    expect(__mock.state.photoOutput.capturePhotoToFile).toHaveBeenLastCalledWith({ flashMode: 'off' }, {});
  });

  test('a library failure rejects (the registry turns it into a failed result)', async () => {
    __mock.state.photoOutput.capturePhotoToFile.mockRejectedValue(new Error('no'));
    const props = makeProps();
    await render(props);
    await expect(lastController(props).capture({ flash: 'auto' })).rejects.toThrow('no');
  });
});

describe('device list not loaded yet (spike finding R1)', () => {
  test('renders nothing, reports "not known", registers no controller and reports no capabilities', async () => {
    __mock.setDevice(undefined);
    const props = makeProps();
    const renderer = await render(props);
    expect(renderer.toJSON()).toBeNull();
    expect(__mock.state.cameras).toHaveLength(0);
    expect(props.onDeviceListChanged).toHaveBeenLastCalledWith(false);
    expect(props.onDeviceCapabilities).toHaveBeenLastCalledWith(null);
    expect(lastController(props)).toBeNull();
  });

  test('when the device appears it renders the camera and reports it', async () => {
    __mock.setDevice(undefined);
    const props = makeProps();
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<VisionCameraSurface {...props} />);
    });
    expect(renderer.toJSON()).toBeNull();
    __mock.setDevice({ id: 'late', position: 'back', hasFlash: false, minZoom: 1, maxZoom: 4 });
    await ReactTestRenderer.act(async () => renderer.update(<VisionCameraSurface {...props} />));
    expect(renderer.root.findAll(n => typeof n.type === 'string' && n.props.testID === 'vision-camera')).toHaveLength(1);
    expect(props.onDeviceListChanged).toHaveBeenLastCalledWith(true);
    expect(props.onDeviceCapabilities).toHaveBeenLastCalledWith({ hasFlash: false, minZoom: 1, maxZoom: 4 });
    expect(lastController(props)).not.toBeNull();
  });
});
