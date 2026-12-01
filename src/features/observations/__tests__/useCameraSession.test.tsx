import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { useCameraSession } from '../camera/useCameraSession';
import type { AppStateSource, CameraSession, CameraSessionOptions } from '../camera/useCameraSession';
import type { CameraPermissionPort } from '../../../services/camera/cameraAdapterTypes';
import type { LibraryPermissionStatus } from '../camera/cameraPermission';
import { CAMERA_DEVICE_WAIT_MS } from '../camera/cameraState';
import { CAMERA_START_WAIT_MS } from '../camera/useCameraSession';

/** A stand-in for the permission API. `status` is what the system reports right now. */
interface FakePort {
  status: LibraryPermissionStatus;
  requestResult: LibraryPermissionStatus;
  requestCalls: number;
  getInfo: jest.Mock<{ status: LibraryPermissionStatus }, []>;
  request: jest.Mock<Promise<{ status: LibraryPermissionStatus }>, []>;
}

function fakePort(status: LibraryPermissionStatus, requestResult: LibraryPermissionStatus = status): FakePort {
  const port: FakePort = {
    status,
    requestResult,
    requestCalls: 0,
    getInfo: jest.fn(() => ({ status: port.status })),
    request: jest.fn(async () => {
      port.requestCalls += 1;
      port.status = port.requestResult;
      return { status: port.status };
    }),
  };
  return port;
}

/** A stand-in for the app foreground state. */
function fakeAppState(initial = 'active') {
  const listeners = new Set<(s: string) => void>();
  const source = {
    value: initial,
    current: () => source.value,
    subscribe: (l: (s: string) => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    emit: (next: string) => {
      source.value = next;
      listeners.forEach(l => l(next));
    },
    listenerCount: () => listeners.size,
  };
  return source;
}

function mount(options: CameraSessionOptions) {
  const renders: CameraSession[] = [];
  function Harness() {
    renders.push(useCameraSession(options));
    return null;
  }
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(<Harness />);
  });
  return {
    latest: () => renders[renders.length - 1],
    renders,
    unmount: () => ReactTestRenderer.act(() => renderer.unmount()),
  };
}

const act = ReactTestRenderer.act;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

function opts(port: FakePort | null, appState = fakeAppState(), extra: Partial<CameraSessionOptions> = {}): CameraSessionOptions {
  return { mode: 'normal', screenFocused: true, permissionPort: port as unknown as CameraPermissionPort | null, appState: appState as AppStateSource, ...extra };
}

describe('permission and readiness', () => {
  test('a granted camera is preparing until a device is known and the preview starts, then ready and active', () => {
    const s = mount(opts(fakePort('authorized')));
    expect(s.latest().phase).toBe('preparing');
    expect(s.latest().active).toBe(true); // the native view may start: that is how the device list loads
    act(() => s.latest().previewHandlers.onDeviceListChanged(true));
    expect(s.latest().phase).toBe('preparing');
    act(() => s.latest().previewHandlers.onStarted());
    expect(s.latest().phase).toBe('ready');
  });

  test('not asked yet: needsPermission, and the camera is not active', () => {
    const s = mount(opts(fakePort('not-determined')));
    expect(s.latest().phase).toBe('needsPermission');
    expect(s.latest().active).toBe(false);
  });

  test('requestPermission shows the prompt once and moves on when granted', async () => {
    const port = fakePort('not-determined', 'authorized');
    const s = mount(opts(port));
    await act(async () => {
      await s.latest().requestPermission();
    });
    expect(port.request).toHaveBeenCalledTimes(1);
    expect(s.latest().state.requestAttempted).toBe(true);
    expect(s.latest().state.requestInFlight).toBe(false);
    expect(s.latest().phase).toBe('preparing');
    expect(s.latest().active).toBe(true);
  });

  test('a second press while the prompt is open does not open a second prompt', async () => {
    let finish!: () => void;
    const port = fakePort('not-determined', 'authorized');
    port.request.mockImplementation(
      () =>
        new Promise(resolve => {
          finish = () => {
            port.status = 'authorized';
            resolve({ status: 'authorized' });
          };
        }),
    );
    const s = mount(opts(port));
    let first!: Promise<void>;
    act(() => {
      first = s.latest().requestPermission();
    });
    expect(s.latest().state.requestInFlight).toBe(true);
    await act(async () => {
      await s.latest().requestPermission();
    });
    expect(port.request).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish();
      await first;
    });
    expect(s.latest().state.requestInFlight).toBe(false);
    expect(s.latest().phase).toBe('preparing');
  });

  test('a refusal that can be asked again leaves needsPermission, marked as requested before', async () => {
    const port = fakePort('not-determined', 'not-determined');
    const s = mount(opts(port));
    await act(async () => {
      await s.latest().requestPermission();
    });
    expect(s.latest().phase).toBe('needsPermission');
    expect(s.latest().state.permission).toEqual({ kind: 'askable', requestedBefore: true });
  });

  test('a refusal with "don\'t ask again" is blocked', async () => {
    const s = mount(opts(fakePort('not-determined', 'denied')));
    await act(async () => {
      await s.latest().requestPermission();
    });
    expect(s.latest().phase).toBe('permissionBlocked');
    expect(s.latest().active).toBe(false);
  });

  test('a prompt that throws is treated like a refusal: the status is re-read', async () => {
    const port = fakePort('not-determined');
    port.request.mockRejectedValue(new Error('prompt failed'));
    const s = mount(opts(port));
    await act(async () => {
      await s.latest().requestPermission();
    });
    expect(s.latest().state.requestInFlight).toBe(false);
    expect(s.latest().phase).toBe('needsPermission');
  });

  test('returning from the device Settings with the camera allowed recovers a blocked screen', () => {
    const port = fakePort('denied');
    const appState = fakeAppState();
    const s = mount(opts(port, appState));
    expect(s.latest().phase).toBe('permissionBlocked');
    act(() => appState.emit('background'));
    port.status = 'authorized'; // the worker allowed it in Settings
    act(() => appState.emit('active'));
    expect(s.latest().state.permission).toEqual({ kind: 'granted' });
    expect(s.latest().phase).toBe('preparing');
  });

  test('revoking the permission while the app was in the background stops a ready camera', () => {
    const port = fakePort('authorized');
    const appState = fakeAppState();
    const s = mount(opts(port, appState));
    act(() => {
      s.latest().previewHandlers.onDeviceListChanged(true);
      s.latest().previewHandlers.onStarted();
    });
    expect(s.latest().phase).toBe('ready');
    act(() => appState.emit('background'));
    port.status = 'denied';
    act(() => appState.emit('active'));
    expect(s.latest().phase).toBe('permissionBlocked');
    expect(s.latest().active).toBe(false);
  });
});

describe('the device-list wait (spike finding R1)', () => {
  test('a missing camera is NOT an error before the wait expires, and becomes noDevice exactly at it', () => {
    const s = mount(opts(fakePort('authorized')));
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS - 1);
    });
    expect(s.latest().phase).toBe('preparing');
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(s.latest().phase).toBe('noDevice');
    expect(s.latest().active).toBe(false);
  });

  test('the wait defaults to the 5 s proven in the spike', () => {
    expect(CAMERA_DEVICE_WAIT_MS).toBe(5000);
  });

  test('a device that appears in time cancels the wait', () => {
    const s = mount(opts(fakePort('authorized')));
    act(() => {
      jest.advanceTimersByTime(3000);
      s.latest().previewHandlers.onDeviceListChanged(true);
    });
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS * 1.5); // well past the device wait, short of the start wait
    });
    expect(s.latest().state.device).toBe('present');
    expect(s.latest().phase).toBe('preparing');
  });

  test('a device that appears after noDevice recovers the screen', () => {
    const s = mount(opts(fakePort('authorized')));
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS);
    });
    expect(s.latest().phase).toBe('noDevice');
    act(() => {
      s.latest().previewHandlers.onDeviceListChanged(true);
      s.latest().previewHandlers.onStarted();
    });
    expect(s.latest().phase).toBe('ready');
  });

  test('retry after noDevice starts a fresh wait', () => {
    const s = mount(opts(fakePort('authorized')));
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS);
    });
    expect(s.latest().phase).toBe('noDevice');
    act(() => s.latest().retry());
    expect(s.latest().phase).toBe('preparing');
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS - 1);
    });
    expect(s.latest().phase).toBe('preparing');
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(s.latest().phase).toBe('noDevice');
  });

  test('no wait runs without the permission', () => {
    const s = mount(opts(fakePort('not-determined')));
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS * 3);
    });
    expect(s.latest().phase).toBe('needsPermission');
    expect(s.latest().state.device).toBe('unknown');
  });

  test('the wait pauses while the app is in the background and restarts on return', () => {
    const appState = fakeAppState();
    const s = mount(opts(fakePort('authorized'), appState));
    act(() => {
      jest.advanceTimersByTime(3000);
      appState.emit('background');
    });
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS * 2);
    });
    expect(s.latest().phase).toBe('preparing'); // no camera error while backgrounded
    act(() => appState.emit('active'));
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS - 1);
    });
    expect(s.latest().phase).toBe('preparing');
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(s.latest().phase).toBe('noDevice');
  });

  test('a custom wait can be injected', () => {
    const s = mount(opts(fakePort('authorized'), fakeAppState(), { deviceWaitMs: 100 }));
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(s.latest().phase).toBe('noDevice');
  });

  test('unmounting clears the timer (no state update after unmount)', () => {
    const s = mount(opts(fakePort('authorized')));
    s.unmount();
    expect(() =>
      act(() => {
        jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS * 2);
      }),
    ).not.toThrow();
  });
});

describe('the preview-start wait (decision D-C3: handle timeouts)', () => {
  const withDevice = (port = fakePort('authorized'), appState = fakeAppState(), extra: Partial<CameraSessionOptions> = {}) => {
    const s = mount(opts(port, appState, extra));
    act(() => s.latest().previewHandlers.onDeviceListChanged(true));
    return s;
  };

  test('is a generous 10 s engineering value', () => {
    expect(CAMERA_START_WAIT_MS).toBe(10000);
  });

  test('a known camera that never starts becomes the error phase at the wait, not before', () => {
    const s = withDevice();
    act(() => {
      jest.advanceTimersByTime(CAMERA_START_WAIT_MS - 1);
    });
    expect(s.latest().phase).toBe('preparing');
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(s.latest().phase).toBe('error');
    expect(s.latest().state.previewError).toMatch(/did not start in time/);
    expect(s.latest().active).toBe(false);
    expect(s.latest().canRetry).toBe(true);
  });

  test('a preview that starts in time cancels it', () => {
    const s = withDevice();
    act(() => {
      jest.advanceTimersByTime(4000);
      s.latest().previewHandlers.onStarted();
    });
    act(() => {
      jest.advanceTimersByTime(CAMERA_START_WAIT_MS * 3);
    });
    expect(s.latest().phase).toBe('ready');
  });

  test('does not run without a known camera (the device wait covers that case), without permission, or unfocused', () => {
    const noDevice = mount(opts(fakePort('authorized')));
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS);
    });
    expect(noDevice.latest().phase).toBe('noDevice'); // not 'error'
    const noPermission = mount(opts(fakePort('not-determined')));
    act(() => {
      jest.advanceTimersByTime(CAMERA_START_WAIT_MS * 2);
    });
    expect(noPermission.latest().phase).toBe('needsPermission');
    const unfocused = mount(opts(fakePort('authorized'), fakeAppState(), { screenFocused: false }));
    act(() => unfocused.latest().previewHandlers.onDeviceListChanged(true));
    act(() => {
      jest.advanceTimersByTime(CAMERA_START_WAIT_MS * 2);
    });
    expect(unfocused.latest().phase).toBe('preparing');
  });

  test('pauses in the background and starts a fresh wait on return', () => {
    const appState = fakeAppState();
    const s = withDevice(fakePort('authorized'), appState);
    act(() => {
      jest.advanceTimersByTime(8000);
      appState.emit('background');
    });
    act(() => {
      jest.advanceTimersByTime(CAMERA_START_WAIT_MS * 2);
    });
    expect(s.latest().phase).toBe('preparing');
    act(() => appState.emit('active'));
    act(() => {
      jest.advanceTimersByTime(CAMERA_START_WAIT_MS - 1);
    });
    expect(s.latest().phase).toBe('preparing');
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(s.latest().phase).toBe('error');
  });

  test('Try again after a start timeout recovers; the camera is NOT then declared missing (regression)', () => {
    const s = withDevice();
    act(() => {
      jest.advanceTimersByTime(CAMERA_START_WAIT_MS);
    });
    expect(s.latest().phase).toBe('error');
    act(() => s.latest().retry());
    expect(s.latest().phase).toBe('preparing');
    expect(s.latest().active).toBe(true);
    act(() => s.latest().previewHandlers.onStarted());
    expect(s.latest().phase).toBe('ready');
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS * 3); // the old device wait must not fire "no device"
    });
    expect(s.latest().phase).toBe('ready');
  });

  test('a custom wait can be injected', () => {
    const s = withDevice(fakePort('authorized'), fakeAppState(), { startWaitMs: 50 });
    act(() => {
      jest.advanceTimersByTime(50);
    });
    expect(s.latest().phase).toBe('error');
  });
});

describe('lifecycle', () => {
  test('active needs the screen to be focused', () => {
    const s = mount(opts(fakePort('authorized'), fakeAppState(), { screenFocused: false }));
    expect(s.latest().active).toBe(false);
    const focused = mount(opts(fakePort('authorized')));
    expect(focused.latest().active).toBe(true);
  });

  test('backgrounding stops the preview; returning waits for the library to start it again', () => {
    const appState = fakeAppState();
    const s = mount(opts(fakePort('authorized'), appState));
    act(() => {
      s.latest().previewHandlers.onDeviceListChanged(true);
      s.latest().previewHandlers.onStarted();
    });
    expect(s.latest().phase).toBe('ready');
    act(() => appState.emit('background'));
    expect(s.latest().active).toBe(false);
    expect(s.latest().phase).toBe('preparing');
    act(() => appState.emit('active'));
    expect(s.latest().active).toBe(true);
    expect(s.latest().phase).toBe('preparing');
    act(() => s.latest().previewHandlers.onStarted());
    expect(s.latest().phase).toBe('ready');
  });

  test('the app starting in the background is not active', () => {
    const s = mount(opts(fakePort('authorized'), fakeAppState('background')));
    expect(s.latest().active).toBe(false);
  });

  test('a preview error shows the error phase and stops the camera; retry recovers', () => {
    const s = mount(opts(fakePort('authorized')));
    act(() => {
      s.latest().previewHandlers.onDeviceListChanged(true);
      s.latest().previewHandlers.onStarted();
      s.latest().previewHandlers.onError('SESSION_ERROR_SURFACE_NEEDS_RESET');
    });
    expect(s.latest().phase).toBe('error');
    expect(s.latest().active).toBe(false);
    expect(s.latest().canRetry).toBe(true);
    act(() => s.latest().retry());
    expect(s.latest().phase).toBe('preparing');
    expect(s.latest().active).toBe(true);
  });

  test('unmounting removes the app-state listener', () => {
    const appState = fakeAppState();
    const s = mount(opts(fakePort('authorized'), appState));
    expect(appState.listenerCount()).toBe(1);
    s.unmount();
    expect(appState.listenerCount()).toBe(0);
  });
});

describe('native failure (the library cannot be used)', () => {
  test('no permission API: error phase, never active, no retry, and requestPermission is a no-op', async () => {
    const s = mount(opts(null));
    expect(s.latest().phase).toBe('error');
    expect(s.latest().active).toBe(false);
    expect(s.latest().canRetry).toBe(false);
    expect(s.latest().nativeFailure).toMatch(/unavailable/);
    await act(async () => {
      await s.latest().requestPermission();
    });
    expect(s.latest().phase).toBe('error');
  });

  test('the preview reporting that it could not load puts the screen in the error phase without a retry', () => {
    const s = mount(opts(fakePort('authorized')));
    act(() => s.latest().previewHandlers.onNativeUnavailable('native module missing'));
    expect(s.latest().phase).toBe('error');
    expect(s.latest().active).toBe(false);
    expect(s.latest().canRetry).toBe(false);
    expect(s.latest().nativeFailure).toBe('native module missing');
    act(() => {
      jest.advanceTimersByTime(CAMERA_DEVICE_WAIT_MS * 2);
    });
    expect(s.latest().phase).toBe('error');
  });
});

describe('device capabilities', () => {
  test('all three zoom levels until the capabilities are known', () => {
    const s = mount(opts(fakePort('authorized')));
    expect(s.latest().capabilities).toBeNull();
    expect(s.latest().zoomLevels).toEqual([0.5, 1, 2]);
  });

  test('a device whose minimum zoom is 1 loses 0.5x; no device restores all three', () => {
    const s = mount(opts(fakePort('authorized')));
    act(() => s.latest().previewHandlers.onDeviceCapabilities({ hasFlash: false, minZoom: 1, maxZoom: 8 }));
    expect(s.latest().capabilities).toEqual({ hasFlash: false, minZoom: 1, maxZoom: 8 });
    expect(s.latest().zoomLevels).toEqual([1, 2]);
    act(() => s.latest().previewHandlers.onDeviceCapabilities(null));
    expect(s.latest().zoomLevels).toEqual([0.5, 1, 2]);
  });
});

describe('stability and settings', () => {
  test('the preview handlers keep their identity across renders (the surface effects depend on them)', () => {
    const s = mount(opts(fakePort('authorized')));
    const first = s.latest().previewHandlers;
    act(() => s.latest().previewHandlers.onDeviceListChanged(true));
    act(() => s.latest().previewHandlers.onStarted());
    expect(s.latest().previewHandlers).toBe(first);
  });

  test('settings go through dispatch and the Normal/Specialized leaf-guide default is kept', () => {
    const normal = mount(opts(fakePort('authorized')));
    expect(normal.latest().state.settings.leafGuide).toBe(false);
    act(() => normal.latest().dispatch({ type: 'leafGuideToggled' }));
    expect(normal.latest().state.settings.leafGuide).toBe(true);
    const specialized = mount({ ...opts(fakePort('authorized')), mode: 'specialized' });
    expect(specialized.latest().state.settings.leafGuide).toBe(true);
  });

  test('the capture lock from C1 works through the session', () => {
    const s = mount(opts(fakePort('authorized')));
    act(() => {
      s.latest().previewHandlers.onDeviceListChanged(true);
      s.latest().previewHandlers.onStarted();
    });
    act(() => s.latest().dispatch({ type: 'captureStarted' }));
    expect(s.latest().phase).toBe('capturing');
    act(() => s.latest().dispatch({ type: 'captureSucceeded' }));
    expect(s.latest().phase).toBe('ready');
  });
});
