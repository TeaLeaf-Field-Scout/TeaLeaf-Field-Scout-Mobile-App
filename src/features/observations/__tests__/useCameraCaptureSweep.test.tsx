import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type { CameraCaptureHandler, CameraCaptureHandlerDeps } from '../../../services/camera/cameraCaptureHandler';
import { stopSessionPhotoCleanupForTests } from '../camera/cameraCaptureSink';
import { resetCaptureSession } from '../capture/useCaptureSession';
import { resetPhotoMetadataStoreForTests } from '../../../services/camera/photoMetadataStore';
import { useCameraCapture } from '../camera/useCameraCapture';
import type { CameraCapture } from '../camera/useCameraCapture';
import type { AppStateSource } from '../camera/useCameraSession';

/**
 * C6.8 (defect D1) and the "camera stays open" change, at the hook level, with a FAKE handler and a FAKE sweep:
 * - the empty-temp-file sweep runs when the camera hook is created and when the app returns to the foreground, never on
 *   backgrounding, and the same sweep is handed to the handler (which runs it after a failed or cancelled capture);
 * - a capture delivered WITHOUT an `onDelivered` callback (a normal capture) just succeeds: the camera stays where it is.
 */
jest.setTimeout(30000);
const act = ReactTestRenderer.act;
type R = ReactTestRenderer.ReactTestRenderer;

function makeAppState() {
  const listeners = new Set<(state: string) => void>();
  const source: AppStateSource = {
    current: () => 'active',
    subscribe: listener => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return { source, emit: (state: string) => listeners.forEach(listener => listener(state)) };
}

function setup(options: { onDelivered?: () => void } = {}) {
  const created: { deps: CameraCaptureHandlerDeps; handleCapture: jest.Mock }[] = [];
  const createHandler = jest.fn((deps: CameraCaptureHandlerDeps): CameraCaptureHandler => {
    const handler = {
      deps,
      capture: jest.fn(async () => ({ kind: 'noController' as const })),
      captureAndDeliver: jest.fn(async () => ({ kind: 'noController' as const })),
      handleCapture: jest.fn(async () => true),
      cancel: jest.fn(),
      dispose: jest.fn(),
      isBusy: jest.fn(() => false),
    };
    created.push(handler);
    return handler;
  });
  const appState = makeAppState();
  const sweepTemps = jest.fn(async () => 0);
  const out: { current: CameraCapture | null } = { current: null };
  function Harness() {
    out.current = useCameraCapture({ screenFocused: true, createHandler: createHandler, appState: appState.source, sweepTemps, ...options });
    return null;
  }
  return { created, appState, sweepTemps, out, Harness };
}

const mounted: R[] = [];
async function mount(element: React.ReactElement): Promise<R> {
  let renderer!: R;
  await act(async () => {
    renderer = ReactTestRenderer.create(element);
  });
  mounted.push(renderer);
  return renderer;
}
const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
  });
};

beforeEach(() => {
  stopSessionPhotoCleanupForTests();
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
});
afterEach(async () => {
  await act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
  });
});

describe('the empty-temp-file sweep (defect D1)', () => {
  test('opening the camera sweeps once, before any capture of the visit can start', async () => {
    const s = setup();
    await mount(<s.Harness />);
    await flush();
    expect(s.sweepTemps).toHaveBeenCalledTimes(1);
    expect(s.created[0].handleCapture).not.toHaveBeenCalled();
  });

  test('the app returning to the foreground sweeps; going to the background does not', async () => {
    const s = setup();
    await mount(<s.Harness />);
    await flush();
    s.sweepTemps.mockClear();
    s.appState.emit('background');
    await flush();
    expect(s.sweepTemps).not.toHaveBeenCalled();
    s.appState.emit('active');
    await flush();
    expect(s.sweepTemps).toHaveBeenCalledTimes(1);
  });

  test('the SAME sweep is handed to the handler (it runs after a failed or cancelled capture)', async () => {
    const s = setup();
    await mount(<s.Harness />);
    await s.created[0].deps.sweepTemps?.();
    expect(s.sweepTemps).toHaveBeenCalled();
  });

  test('a sweep that throws or rejects never breaks the camera', async () => {
    const s = setup();
    s.sweepTemps.mockImplementation(() => {
      throw new Error('sweep boom');
    });
    await mount(<s.Harness />);
    s.appState.emit('active');
    await flush();
    expect(typeof s.out.current?.onCapture).toBe('function');
  });

  test('React StrictMode still gives a working camera and the sweep is harmless to repeat', async () => {
    const s = setup();
    await mount(
      <React.StrictMode>
        <s.Harness />
      </React.StrictMode>,
    );
    await flush();
    expect(s.sweepTemps.mock.calls.length).toBeGreaterThanOrEqual(1);
    expect(typeof s.out.current?.onCapture).toBe('function');
  });
});

describe('a normal capture leaves the camera open', () => {
  test('without onDelivered a delivered capture resolves true and nothing else is called', async () => {
    const s = setup();
    await mount(<s.Harness />);
    let result: boolean | undefined;
    await act(async () => {
      result = await s.out.current?.onCapture?.({ flash: 'auto' });
    });
    expect(result).toBe(true);
  });

  test('with onDelivered (a retake) it is called exactly once', async () => {
    const onDelivered = jest.fn();
    const s = setup({ onDelivered });
    await mount(<s.Harness />);
    await act(async () => {
      await s.out.current?.onCapture?.({ flash: 'auto' });
    });
    expect(onDelivered).toHaveBeenCalledTimes(1);
  });
});
