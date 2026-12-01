/**
 * @format
 * Defect D2 (C6.8): after a capture interrupted by backgrounding the screen first showed "Photo couldn't be saved" and, about 10 s
 * after the worker came back, changed to "Camera unavailable" although the camera had reported no error.
 *
 * ROOT CAUSE (verified in the source, then reproduced here): backgrounding set the preview state to "stopped"; the failed capture
 * then put the screen in its "Photo couldn't be saved" view, which does NOT mount the preview; the preview-start wait in
 * `useCameraSession` only checked permission, device, focus and foreground, so with no preview mounted it ran to its 10 s limit
 * and raised a preview error, and the error phase outranks the capture-failed phase.
 *
 * The camera screen is rendered with the real hook and components; the native library is the Jest stand-in.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../../../i18n';
import { createTestRenderer } from '../../../../test-utils/render';
import { CameraScreen } from '../camera/CameraScreen';
import { CAMERA_START_WAIT_MS } from '../camera/useCameraSession';
import { resetCaptureControllerForTests } from '../../../services/camera/captureControllerRegistry';
import { resetCameraNativeLoadersForTests } from '../../../services/camera/loadCameraNative';

jest.setTimeout(30000);

const { __mock } = require('react-native-vision-camera');
const act = ReactTestRenderer.act;
const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

function fakeAppState() {
  const listeners = new Set<(state: string) => void>();
  return {
    source: {
      current: () => 'active',
      subscribe: (listener: (state: string) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    emit: (state: string) => listeners.forEach(listener => listener(state)),
  };
}

const authorizedPort = () => ({ getInfo: () => ({ status: 'authorized' as const }), request: async () => ({ status: 'authorized' as const }) });

const hasId = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const pressable = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];

async function renderCamera(onCapture: (request: { flash: string }) => Promise<boolean>) {
  const appState = fakeAppState();
  const r = await t.render(
    <CameraScreen
      mode="specialized"
      photoCount={0}
      retaking={false}
      screenFocused
      onBack={jest.fn()}
      onCapture={onCapture as never}
      sessionOptions={{ permissionPort: authorizedPort() as never, appState: appState.source }}
    />,
  );
  await act(async () => {
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
  });
  return { r, appState };
}

const startPreview = () =>
  act(async () => {
    __mock.lastCamera().onStarted();
  });

/** The interrupted capture: shutter, then the app leaves and returns before the capture ends; the capture then fails. */
async function interruptedCapture() {
  let finishCapture!: (saved: boolean) => void;
  const onCapture = jest.fn(
    () =>
      new Promise<boolean>(resolve => {
        finishCapture = resolve;
      }),
  );
  const { r, appState } = await renderCamera(onCapture);
  await startPreview();
  await act(async () => {
    pressable(r, 'camera-shutter').props.onPress();
  });
  await act(async () => {
    appState.emit('background');
  });
  await act(async () => {
    finishCapture(false); // the native capture was aborted: the handler reports a failed capture
  });
  await act(async () => {
    appState.emit('active');
  });
  return { r, appState };
}

beforeEach(async () => {
  __mock.reset();
  resetCaptureControllerForTests();
  resetCameraNativeLoadersForTests();
  await i18n.changeLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  jest.useRealTimers();
});

describe('D2: the capture failure stays on screen after an interrupted capture', () => {
  test('"Photo couldn\'t be saved" is still showing a minute after the worker came back, and "Camera unavailable" never replaces it', async () => {
    jest.useFakeTimers();
    const { r } = await interruptedCapture();
    expect(hasId(r, 'camera-save-failed')).toBe(true);
    for (const seconds of [9, 11, 30, 60]) {
      await act(async () => {
        jest.advanceTimersByTime(seconds * 1000);
      });
      expect([seconds, hasId(r, 'camera-save-failed'), hasId(r, 'camera-unavailable')]).toEqual([seconds, true, false]);
    }
  });

  test('the failure screen offers Retake photo, which brings the camera back and lets the worker capture again', async () => {
    jest.useFakeTimers();
    const { r } = await interruptedCapture();
    await act(async () => {
      pressable(r, 'camera-retake').props.onPress();
    });
    expect(hasId(r, 'camera-screen')).toBe(true);
    expect(hasId(r, 'camera-save-failed')).toBe(false);
    await startPreview();
    expect(hasId(r, 'camera-preparing')).toBe(false); // the preview started: the shutter is ready
    expect(pressable(r, 'camera-shutter').props.accessibilityState.disabled).toBe(false);
  });

  test('the start wait is NOT lost: once the camera view is back, a preview that never starts still ends in "Camera unavailable"', async () => {
    jest.useFakeTimers();
    const { r } = await interruptedCapture();
    await act(async () => {
      pressable(r, 'camera-retake').props.onPress();
    });
    expect(hasId(r, 'camera-screen')).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(CAMERA_START_WAIT_MS - 1);
    });
    expect(hasId(r, 'camera-unavailable')).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(hasId(r, 'camera-unavailable')).toBe(true); // a REAL "never started" is still reported
  });

  test('a GENUINE camera error still takes the screen to "Camera unavailable" (the failure state does not hide real errors)', async () => {
    jest.useFakeTimers();
    const { r } = await interruptedCapture();
    await act(async () => {
      pressable(r, 'camera-retake').props.onPress();
    });
    await act(async () => {
      __mock.lastCamera().onError(new Error('CAMERA_IN_USE'));
    });
    expect(hasId(r, 'camera-unavailable')).toBe(true);
  });

  test('without any interruption a normal capture failure behaves the same: it stays, it is not replaced by a timeout', async () => {
    jest.useFakeTimers();
    const { r } = await renderCamera(async () => false);
    await startPreview();
    await act(async () => {
      pressable(r, 'camera-shutter').props.onPress();
    });
    expect(hasId(r, 'camera-save-failed')).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(60 * 1000);
    });
    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(hasId(r, 'camera-unavailable')).toBe(false);
  });

  test('the "Camera access is off" view is not replaced by a start timeout either (no preview is mounted there)', async () => {
    jest.useFakeTimers();
    __mock.setPermission('denied');
    const appState = fakeAppState();
    const r = await t.render(
      <CameraScreen
        mode="normal"
        photoCount={0}
        retaking={false}
        screenFocused
        onBack={jest.fn()}
        sessionOptions={{
          permissionPort: { getInfo: () => ({ status: 'denied' as const }), request: async () => ({ status: 'denied' as const }) } as never,
          appState: appState.source,
        }}
      />,
    );
    await act(async () => {
      jest.advanceTimersByTime(60 * 1000);
    });
    expect(hasId(r, 'camera-access-off')).toBe(true);
    expect(hasId(r, 'camera-unavailable')).toBe(false);
  });
});
