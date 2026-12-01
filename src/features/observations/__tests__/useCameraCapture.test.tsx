import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type { CameraCaptureHandler, CameraCaptureHandlerDeps } from '../../../services/camera/cameraCaptureHandler';
import {
  activeCaptureSessionId,
  CaptureDeliveryError,
  deliverCapturedPhoto,
  stopSessionPhotoCleanupForTests,
} from '../camera/cameraCaptureSink';
import { discardCaptureSession, getCaptureState, resetCaptureSession, startCaptureSession } from '../capture/useCaptureSession';
import type { StagedPhotoMetadata } from '../../../services/camera/photoMetadata';
import { getPhotoMetadata, photoMetadataCount, resetPhotoMetadataStoreForTests } from '../../../services/camera/photoMetadataStore';
import { useCameraCapture } from '../camera/useCameraCapture';
import type { CameraCapture } from '../camera/useCameraCapture';
import type { AppStateSource } from '../camera/useCameraSession';

/**
 * C6.2: the capture handler lifecycle of one camera screen visit, with a FAKE handler so every case (StrictMode,
 * blur, background, repeated taps, late results) can be driven exactly. The real handler, pipeline and route are
 * covered by `__tests__/cameraRoute.test.tsx`.
 */
jest.setTimeout(30000);

const act = ReactTestRenderer.act;
type R = ReactTestRenderer.ReactTestRenderer;

interface FakeHandler extends CameraCaptureHandler {
  deps: CameraCaptureHandlerDeps;
  disposed: boolean;
  handleCapture: jest.Mock;
  cancel: jest.Mock;
  dispose: jest.Mock;
}

function makeFactory() {
  const created: FakeHandler[] = [];
  const createHandler = jest.fn((deps: CameraCaptureHandlerDeps): CameraCaptureHandler => {
    const handler: FakeHandler = {
      deps,
      disposed: false,
      capture: jest.fn(async () => ({ kind: 'noController' as const })),
      captureAndDeliver: jest.fn(async () => ({ kind: 'noController' as const })),
      handleCapture: jest.fn(async () => true),
      cancel: jest.fn(),
      dispose: jest.fn(() => {
        handler.disposed = true;
      }),
      isBusy: jest.fn(() => false),
    };
    created.push(handler);
    return handler;
  });
  return { created, createHandler };
}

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
  return { source, listeners, emit: (state: string) => listeners.forEach(listener => listener(state)) };
}

interface HarnessProps {
  factory: ReturnType<typeof makeFactory>['createHandler'];
  appState: AppStateSource;
  focused: boolean;
  onDelivered: () => void;
  out: { current: CameraCapture | null };
  renders?: { count: number };
  retakePhotoId?: string;
}

function Harness({ factory, appState, focused, onDelivered, out, renders, retakePhotoId }: HarnessProps) {
  const capture = useCameraCapture({ screenFocused: focused, onDelivered, createHandler: factory, appState, retakePhotoId });
  out.current = capture;
  if (renders) renders.count += 1;
  return null;
}

const mounted: R[] = [];
async function mount(props: HarnessProps, strict = false): Promise<R> {
  let renderer!: R;
  await act(async () => {
    renderer = ReactTestRenderer.create(strict ? <React.StrictMode><Harness {...props} /></React.StrictMode> : <Harness {...props} />);
  });
  mounted.push(renderer);
  return renderer;
}

async function rerender(renderer: R, props: HarnessProps, strict = false) {
  await act(async () => {
    renderer.update(strict ? <React.StrictMode><Harness {...props} /></React.StrictMode> : <Harness {...props} />);
  });
}

function setup(overrides: Partial<HarnessProps> = {}) {
  const factory = makeFactory();
  const appState = makeAppState();
  const out: HarnessProps['out'] = { current: null };
  const onDelivered = jest.fn();
  const props: HarnessProps = { factory: factory.createHandler, appState: appState.source, focused: true, onDelivered, out, ...overrides };
  return { factory, appState, out, onDelivered, props };
}

afterEach(async () => {
  await act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
  });
});

describe('handler creation', () => {
  test('one handler is created per mount, receives a sink function (bound to the capture\'s owning session), and onCapture exists', async () => {
    const s = setup();
    await mount(s.props);
    expect(s.factory.created).toHaveLength(1);
    expect(typeof s.factory.created[0].deps.onPhotoCaptured).toBe('function');
    expect(typeof s.out.current?.onCapture).toBe('function');
  });

  test('re-rendering does not create another handler and keeps onCapture stable', async () => {
    const s = setup();
    const renderer = await mount(s.props);
    const first = s.out.current?.onCapture;
    await rerender(renderer, { ...s.props, onDelivered: jest.fn() });
    await rerender(renderer, { ...s.props, onDelivered: jest.fn() });
    expect(s.factory.created).toHaveLength(1);
    expect(s.out.current?.onCapture).toBe(first);
  });

  test('React StrictMode (mount, unmount, mount again): two are built, the first is disposed, exactly ONE is live and it is the one used', async () => {
    const s = setup();
    await mount(s.props, true);
    const live = s.factory.created.filter(h => !h.disposed);
    expect(s.factory.created.length).toBeGreaterThanOrEqual(2);
    expect(live).toHaveLength(1);
    expect(s.factory.created.filter(h => h.disposed)).toHaveLength(s.factory.created.length - 1);
    await act(async () => {
      await s.out.current?.onCapture?.({ flash: 'auto' });
    });
    expect(live[0].handleCapture).toHaveBeenCalledTimes(1);
    for (const stale of s.factory.created.filter(h => h.disposed)) {
      expect(stale.handleCapture).not.toHaveBeenCalled();
    }
    expect(s.onDelivered).toHaveBeenCalledTimes(1);
  });

  test('unmounting disposes the live handler', async () => {
    const s = setup();
    const renderer = await mount(s.props);
    await act(async () => renderer.unmount());
    mounted.pop();
    expect(s.factory.created[0].dispose).toHaveBeenCalledTimes(1);
  });
});

describe('capture and delivery', () => {
  test('a delivered photo calls onDelivered ONCE and answers true', async () => {
    const s = setup();
    await mount(s.props);
    let result: boolean | undefined;
    await act(async () => {
      result = await s.out.current?.onCapture?.({ flash: 'on' });
    });
    expect(result).toBe(true);
    expect(s.factory.created[0].handleCapture).toHaveBeenCalledWith({ flash: 'on' });
    expect(s.onDelivered).toHaveBeenCalledTimes(1);
  });

  test('a failed capture answers false and does NOT call onDelivered', async () => {
    const s = setup();
    await mount(s.props);
    s.factory.created[0].handleCapture.mockResolvedValue(false);
    let result: boolean | undefined;
    await act(async () => {
      result = await s.out.current?.onCapture?.({ flash: 'off' });
    });
    expect(result).toBe(false);
    expect(s.onDelivered).not.toHaveBeenCalled();
  });

  test('a handler that rejects is turned into false: onCapture never rejects', async () => {
    const s = setup();
    await mount(s.props);
    s.factory.created[0].handleCapture.mockRejectedValue(new Error('bug'));
    let result: boolean | undefined;
    await act(async () => {
      result = await s.out.current?.onCapture?.({ flash: 'off' });
    });
    expect(result).toBe(false);
    expect(s.onDelivered).not.toHaveBeenCalled();
  });

  test('the LATEST onDelivered is the one called, even if it changed while the capture ran', async () => {
    const s = setup();
    const renderer = await mount(s.props);
    let release!: (value: boolean) => void;
    s.factory.created[0].handleCapture.mockReturnValue(new Promise<boolean>(resolve => { release = resolve; }));
    let pending!: Promise<boolean>;
    await act(async () => {
      pending = s.out.current!.onCapture!({ flash: 'off' });
    });
    const newer = jest.fn();
    await rerender(renderer, { ...s.props, onDelivered: newer });
    await act(async () => {
      release(true);
      await pending;
    });
    expect(newer).toHaveBeenCalledTimes(1);
    expect(s.onDelivered).not.toHaveBeenCalled();
  });
});

describe('repeated taps', () => {
  test('taps while a capture runs share ONE run: one native capture, one delivery, the same answer', async () => {
    const s = setup();
    await mount(s.props);
    let release!: (value: boolean) => void;
    s.factory.created[0].handleCapture.mockReturnValue(new Promise<boolean>(resolve => { release = resolve; }));
    let results: boolean[] = [];
    await act(async () => {
      const a = s.out.current!.onCapture!({ flash: 'off' });
      const b = s.out.current!.onCapture!({ flash: 'off' });
      const c = s.out.current!.onCapture!({ flash: 'off' });
      release(true);
      results = await Promise.all([a, b, c]);
    });
    expect(results).toEqual([true, true, true]);
    expect(s.factory.created[0].handleCapture).toHaveBeenCalledTimes(1);
    expect(s.onDelivered).toHaveBeenCalledTimes(1);
  });

  test('after a capture finishes the next tap starts a NEW capture (also after a failure)', async () => {
    const s = setup();
    await mount(s.props);
    s.factory.created[0].handleCapture.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await act(async () => {
      await s.out.current!.onCapture!({ flash: 'off' });
    });
    await act(async () => {
      await s.out.current!.onCapture!({ flash: 'off' });
    });
    expect(s.factory.created[0].handleCapture).toHaveBeenCalledTimes(2);
    expect(s.onDelivered).toHaveBeenCalledTimes(1);
  });
});

describe('cancellation: focus and app state', () => {
  test('a focused screen cancels nothing', async () => {
    const s = setup();
    await mount(s.props);
    expect(s.factory.created[0].cancel).not.toHaveBeenCalled();
  });

  test('losing focus cancels the running capture; the handler stays usable and is not disposed', async () => {
    const s = setup();
    const renderer = await mount(s.props);
    await rerender(renderer, { ...s.props, focused: false });
    expect(s.factory.created[0].cancel).toHaveBeenCalledTimes(1);
    expect(s.factory.created[0].dispose).not.toHaveBeenCalled();
    await rerender(renderer, { ...s.props, focused: true });
    await act(async () => {
      await s.out.current!.onCapture!({ flash: 'off' });
    });
    expect(s.factory.created[0].handleCapture).toHaveBeenCalledTimes(1);
  });

  test.each(['background', 'inactive'])('the app going to "%s" cancels; coming back to active does not', async next => {
    const s = setup();
    await mount(s.props);
    await act(async () => s.appState.emit(next));
    expect(s.factory.created[0].cancel).toHaveBeenCalledTimes(1);
    await act(async () => s.appState.emit('active'));
    expect(s.factory.created[0].cancel).toHaveBeenCalledTimes(1);
    expect(s.factory.created[0].dispose).not.toHaveBeenCalled();
  });

  test('the app-state subscription is removed on unmount (no cancel after the screen is gone)', async () => {
    const s = setup();
    const renderer = await mount(s.props);
    expect(s.appState.listeners.size).toBe(1);
    await act(async () => renderer.unmount());
    mounted.pop();
    expect(s.appState.listeners.size).toBe(0);
  });

  test('under StrictMode only the live handler listens to the app state', async () => {
    const s = setup();
    await mount(s.props, true);
    expect(s.appState.listeners.size).toBe(1);
    await act(async () => s.appState.emit('background'));
    expect(s.factory.created.filter(h => !h.disposed).every(h => h.cancel.mock.calls.length === 1)).toBe(true);
  });
});

describe('session ownership of a capture (C6.5.1)', () => {
  const meta = (id: string): StagedPhotoMetadata => ({
    id,
    uri: `file:///data/user/0/app/files/photos/staging/${id}.jpg`,
    width: 10,
    height: 20,
    sizeBytes: 30,
    mimeType: 'image/jpeg',
    capturedAt: '2026-11-20T12:00:00.000Z',
    orientation: null,
    isMirrored: null,
    flash: 'auto',
  });
  const photos = () => {
    const state = getCaptureState();
    return state.kind === 'active' ? state.session.photos.items : [];
  };
  const reset = () => {
    resetCaptureSession();
    resetPhotoMetadataStoreForTests();
  };
  beforeEach(reset);
  afterEach(reset);

  /** Makes the fake handler "deliver" `id` through the sink function the hook gave it, after running `between`. */
  function deliverOnCapture(s: ReturnType<typeof setup>, id: string, between: () => void = () => undefined) {
    const fake = s.factory.created[s.factory.created.length - 1];
    const errors: CaptureDeliveryError[] = [];
    fake.handleCapture.mockImplementation(async () => {
      between();
      try {
        await fake.deps.onPhotoCaptured?.(meta(id));
        return true;
      } catch (error) {
        errors.push(error as CaptureDeliveryError);
        return false;
      }
    });
    return errors;
  }

  test('the same session at delivery: the photo is delivered, and onDelivered is called once', async () => {
    startCaptureSession();
    const s = setup();
    await mount(s.props);
    deliverOnCapture(s, 'p1');
    let result: boolean | undefined;
    await act(async () => {
      result = await s.out.current?.onCapture?.({ flash: 'off' });
    });
    expect(result).toBe(true);
    expect(photos().map(p => p.id)).toEqual(['p1']);
    expect(getPhotoMetadata('p1')).toBeDefined();
    expect(s.onDelivered).toHaveBeenCalledTimes(1);
  });

  test('the session is REPLACED between the start and the delivery: the sink refuses (sessionChanged), the new session is untouched, no navigation', async () => {
    startCaptureSession(); // A
    const s = setup();
    await mount(s.props);
    const errors = deliverOnCapture(s, 'late', () => {
      discardCaptureSession();
      startCaptureSession(); // B
    });
    let result: boolean | undefined;
    await act(async () => {
      result = await s.out.current?.onCapture?.({ flash: 'off' });
    });
    const sessionB = getCaptureState();

    expect(result).toBe(false);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(CaptureDeliveryError);
    expect(errors[0].reason).toBe('sessionChanged');
    expect(photos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0);
    expect(getCaptureState()).toBe(sessionB);
    expect(s.onDelivered).not.toHaveBeenCalled();
  });

  test('a capture that started with NO session is refused even if a session starts before delivery', async () => {
    const s = setup();
    await mount(s.props);
    const errors = deliverOnCapture(s, 'late', () => {
      startCaptureSession(); // a session appears while the capture runs
    });
    let result: boolean | undefined;
    await act(async () => {
      result = await s.out.current?.onCapture?.({ flash: 'off' });
    });
    expect(result).toBe(false);
    expect(errors[0]?.reason).toBe('sessionChanged');
    expect(photos()).toHaveLength(0);
    expect(photoMetadataCount()).toBe(0);
  });

  test('repeated taps share the run AND its owner: a tap after the session was replaced does not take over the capture', async () => {
    startCaptureSession(); // A
    const s = setup();
    await mount(s.props);
    const fake = s.factory.created[s.factory.created.length - 1];
    let release!: () => void;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    const errors: CaptureDeliveryError[] = [];
    fake.handleCapture.mockImplementation(async () => {
      await gate;
      try {
        await fake.deps.onPhotoCaptured?.(meta('late'));
        return true;
      } catch (error) {
        errors.push(error as CaptureDeliveryError);
        return false;
      }
    });
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    await act(async () => {
      first = s.out.current!.onCapture!({ flash: 'off' });
      discardCaptureSession();
      startCaptureSession(); // B, then another tap
      second = s.out.current!.onCapture!({ flash: 'off' });
    });
    expect(fake.handleCapture).toHaveBeenCalledTimes(1); // the second tap joined the first run
    await act(async () => {
      release();
      await Promise.all([first, second]);
    });
    expect(errors[0]?.reason).toBe('sessionChanged'); // still owned by A, not by the session of the later tap
    expect(photos()).toHaveLength(0);
  });

  test('the NEXT capture records the new session as its owner and is delivered there', async () => {
    startCaptureSession(); // A
    const s = setup();
    await mount(s.props);
    deliverOnCapture(s, 'late', () => {
      discardCaptureSession();
      startCaptureSession(); // B replaces A during the first capture
    });
    await act(async () => {
      await s.out.current!.onCapture!({ flash: 'off' });
    });
    expect(photos()).toHaveLength(0);

    deliverOnCapture(s, 'fresh'); // a second capture, started while B is active
    let result: boolean | undefined;
    await act(async () => {
      result = await s.out.current!.onCapture!({ flash: 'off' });
    });
    expect(result).toBe(true);
    expect(photos().map(p => p.id)).toEqual(['fresh']);
    expect(getPhotoMetadata('fresh')).toBeDefined();
    expect(photoMetadataCount()).toBe(1);
  });
});

describe('retake and discard cleanup in the camera hook (C6.6)', () => {
  const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;
  const STAGING = '/data/user/0/mock/files/photos/staging';
  const meta = (id: string): StagedPhotoMetadata => ({
    id,
    uri: `file://${STAGING}/${id}.jpg`,
    width: 10,
    height: 20,
    sizeBytes: 30,
    mimeType: 'image/jpeg',
    capturedAt: '2026-11-20T12:00:00.000Z',
    orientation: null,
    isMirrored: null,
    flash: 'auto',
  });
  const ids = () => {
    const state = getCaptureState();
    return state.kind === 'active' ? state.session.photos.items.map(p => p.id) : [];
  };
  const reset = () => {
    stopSessionPhotoCleanupForTests();
    resetCaptureSession();
    resetPhotoMetadataStoreForTests();
  };
  beforeEach(() => {
    reset();
    for (const value of Object.values(RNFS)) {
      if (typeof value === 'function') value.mockClear();
    }
  });
  afterEach(reset);

  /** Seeds a session with the given photos (session entry + metadata, through the sink). */
  function seedSession(photoIds: string[]) {
    startCaptureSession();
    const owner = activeCaptureSessionId();
    for (const id of photoIds) deliverCapturedPhoto(meta(id), owner);
  }

  /** The fake handler "delivers" `newId` through the sink function the hook gave it; collects any error. */
  function deliverOnCapture(s: ReturnType<typeof setup>, newId: string, between: () => void = () => undefined) {
    const fake = s.factory.created[s.factory.created.length - 1];
    const errors: CaptureDeliveryError[] = [];
    fake.handleCapture.mockImplementation(async () => {
      between();
      try {
        await fake.deps.onPhotoCaptured?.(meta(newId));
        return true;
      } catch (error) {
        errors.push(error as CaptureDeliveryError);
        return false;
      }
    });
    return errors;
  }

  test('with retakePhotoId a capture REPLACES that photo in place (same count, same position) and removes the original\'s metadata', async () => {
    seedSession(['a', 'orig', 'c']);
    const s = setup();
    await mount({ ...s.props, retakePhotoId: 'orig' });
    deliverOnCapture(s, 'fresh');
    let result: boolean | undefined;
    await act(async () => {
      result = await s.out.current?.onCapture?.({ flash: 'off' });
    });
    expect(result).toBe(true);
    expect(ids()).toEqual(['a', 'fresh', 'c']);
    expect(getPhotoMetadata('fresh')).toBeDefined();
    expect(getPhotoMetadata('orig')).toBeUndefined();
    expect(s.onDelivered).toHaveBeenCalledTimes(1);
  });

  test('without retakePhotoId a capture ADDS a photo (the normal path is unchanged)', async () => {
    seedSession(['a']);
    const s = setup();
    await mount(s.props);
    deliverOnCapture(s, 'second');
    await act(async () => {
      await s.out.current?.onCapture?.({ flash: 'off' });
    });
    expect(ids()).toEqual(['a', 'second']);
  });

  test('the retake target is recorded when the capture STARTS: changing the prop mid-capture does not redirect it', async () => {
    seedSession(['one', 'two']);
    const s = setup();
    const renderer = await mount({ ...s.props, retakePhotoId: 'one' });
    const fake = s.factory.created[s.factory.created.length - 1];
    let release!: () => void;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    fake.handleCapture.mockImplementation(async () => {
      await gate;
      await fake.deps.onPhotoCaptured?.(meta('fresh'));
      return true;
    });
    let pending!: Promise<boolean>;
    await act(async () => {
      pending = s.out.current!.onCapture!({ flash: 'off' });
    });
    await rerender(renderer, { ...s.props, retakePhotoId: 'two' }); // the route param "changes" while the capture runs
    await act(async () => {
      release();
      await pending;
    });
    expect(ids()).toEqual(['fresh', 'two']); // 'one' was replaced, not 'two'
  });

  test('a retake whose ORIGINAL is gone is refused (photoMissing): nothing changes and the capture reports failure', async () => {
    seedSession(['a']);
    const s = setup();
    await mount({ ...s.props, retakePhotoId: 'ghost' });
    const errors = deliverOnCapture(s, 'fresh');
    let result: boolean | undefined;
    await act(async () => {
      result = await s.out.current?.onCapture?.({ flash: 'off' });
    });
    expect(result).toBe(false);
    expect(errors[0]?.reason).toBe('photoMissing');
    expect(ids()).toEqual(['a']);
    expect(getPhotoMetadata('fresh')).toBeUndefined();
    expect(s.onDelivered).not.toHaveBeenCalled();
  });

  test('a retake in a REPLACED session is refused (sessionChanged) and the new session is untouched (C6.5.1 still applies)', async () => {
    seedSession(['orig']);
    const s = setup();
    await mount({ ...s.props, retakePhotoId: 'orig' });
    const errors = deliverOnCapture(s, 'fresh', () => {
      discardCaptureSession();
      startCaptureSession(); // B
    });
    await act(async () => {
      await s.out.current?.onCapture?.({ flash: 'off' });
    });
    expect(errors[0]?.reason).toBe('sessionChanged');
    expect(ids()).toEqual([]);
    expect(getPhotoMetadata('fresh')).toBeUndefined();
  });

  test('opening the camera starts the discard cleanup: a photo of the session is deleted when the session is discarded', async () => {
    seedSession(['gone']); // the watcher did not exist yet when this photo was added
    const s = setup();
    await mount(s.props); // starting the camera starts the watcher (its first snapshot already holds the photo)
    discardCaptureSession();
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    expect(getPhotoMetadata('gone')).toBeUndefined();
    expect(RNFS.unlink).toHaveBeenCalledWith(`${STAGING}/gone.jpg`);
  });

  test('mounting the camera twice (and under StrictMode) still cleans each photo once', async () => {
    seedSession(['once']);
    const first = setup();
    await mount(first.props, true);
    const second = setup();
    await mount(second.props);
    discardCaptureSession();
    await act(async () => {
      for (let i = 0; i < 6; i += 1) await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
    const unlinks = (RNFS.unlink as jest.Mock).mock.calls.filter(([p]) => p === `${STAGING}/once.jpg`);
    expect(unlinks).toHaveLength(1);
  });
});
