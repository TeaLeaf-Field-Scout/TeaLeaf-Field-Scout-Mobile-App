import type { CameraPermissionPort } from '../cameraAdapterTypes';
import type { CameraCaptureHandler } from '../cameraCaptureHandler';
import type { CameraFs } from '../cameraFs';
import type { CapturePipelineResult } from '../capturePipeline';
import { createNativeCameraPort } from '../createNativeCameraPort';
import type { NativeCameraPortDeps } from '../createNativeCameraPort';
import type { LibraryPermissionStatus } from '../../../features/observations/camera/cameraPermission';
import type { RawCaptureOutcome } from '../captureControllerRegistry';
import type { StagedPhotoMetadata } from '../photoMetadata';

const ROOT = '/data/user/0/app/files';
const STAGING = `${ROOT}/photos/staging`;
const TEMP = '/data/user/0/app/cache/raw1.jpg';
const NOW = Date.UTC(2026, 10, 20, 12, 0, 0, 0);

const permissionPort = (status: LibraryPermissionStatus) => {
  const port: CameraPermissionPort = {
    getInfo: jest.fn(() => ({ status })),
    request: jest.fn(async () => ({ status })),
  };
  return port;
};
const withPermission = (status: LibraryPermissionStatus) => {
  const port = permissionPort(status);
  return { port, loadPermission: () => ({ ok: true as const, value: port }) };
};

function memoryFs(files: Record<string, number>) {
  const store = new Map<string, number>(Object.entries(files));
  const fs: CameraFs = {
    privateRoot: ROOT,
    exists: async path => store.has(path),
    size: async path => {
      const size = store.get(path);
      if (size === undefined) throw new Error('ENOENT');
      return size;
    },
    readBase64: async () => '/9j/',
    mkdir: async () => undefined,
    moveFile: async (from, to) => {
      const size = store.get(from);
      if (size === undefined) throw new Error('ENOENT');
      store.set(to, size);
      store.delete(from);
    },
    unlink: async path => {
      store.delete(path);
    },
  };
  return { fs, store };
}

const captured: RawCaptureOutcome = {
  kind: 'captured',
  file: { filePath: TEMP, width: 1440, height: 1920, orientation: 'right', isMirrored: false },
};

/** A real handler and pipeline over an in-memory file system. */
function realAdapter(outcome: RawCaptureOutcome | (() => Promise<RawCaptureOutcome>), status: LibraryPermissionStatus = 'authorized', extra: NativeCameraPortDeps = {}) {
  const { fs, store } = memoryFs({ [TEMP]: 5000 });
  const requestCapture = jest.fn(typeof outcome === 'function' ? outcome : async () => outcome);
  const permission = withPermission(status);
  const adapter = createNativeCameraPort({
    requestCapture,
    loadFs: () => ({ ok: true, value: fs }),
    newId: () => 'n1',
    now: () => NOW,
    discardPhoto: async uri => {
      store.delete(uri.replace('file://', ''));
      return true;
    },
    loadPermission: permission.loadPermission,
    ...extra,
  });
  return { adapter, store, requestCapture, permission: permission.port };
}

describe('checkAvailability', () => {
  test.each([
    ['authorized', 'ready'],
    ['not-determined', 'ready'],
    ['denied', 'permissionDenied'],
    ['restricted', 'permissionDenied'],
  ] as const)('permission %s -> %s', async (status, kind) => {
    const { adapter } = realAdapter(captured, status);
    await expect(adapter.port.checkAvailability()).resolves.toEqual({ kind });
  });

  test('NEVER shows the system prompt and captures nothing (even when the permission was not asked yet)', async () => {
    const { adapter, permission, requestCapture } = realAdapter(captured, 'not-determined');
    await adapter.port.checkAvailability();
    expect(permission.request).not.toHaveBeenCalled();
    expect(requestCapture).not.toHaveBeenCalled();
  });

  test('a library that cannot load is unavailable', async () => {
    const adapter = createNativeCameraPort({ loadPermission: () => ({ ok: false, error: 'no lib' }) });
    await expect(adapter.port.checkAvailability()).resolves.toEqual({ kind: 'unavailable' });
  });

  test('a permission API that throws is failed, never an exception', async () => {
    const adapter = createNativeCameraPort({
      loadPermission: () => ({
        ok: true,
        value: {
          getInfo: () => {
            throw new Error('boom');
          },
          request: async () => ({ status: 'authorized' as const }),
        },
      }),
    });
    await expect(adapter.port.checkAvailability()).resolves.toEqual({ kind: 'failed' });
  });
});

describe('capturePhoto: success', () => {
  test('answers { id, uri } only (a file:// URI, no absolute path, no metadata fields)', async () => {
    const { adapter } = realAdapter(captured);
    const result = await adapter.port.capturePhoto();
    expect(result).toEqual({ kind: 'captured', photo: { id: 'n1', uri: `file://${STAGING}/n1.jpg` } });
    expect(JSON.stringify(result)).not.toContain('raw1');
    if (result.kind === 'captured') expect(Object.keys(result.photo).sort()).toEqual(['id', 'uri']);
  });

  test('the full metadata goes to the onPhotoCaptured sink, once', async () => {
    const sink = jest.fn();
    const { adapter } = realAdapter(captured, 'authorized', { onPhotoCaptured: sink });
    await adapter.port.capturePhoto();
    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink.mock.calls[0][0]).toMatchObject({
      id: 'n1',
      uri: `file://${STAGING}/n1.jpg`,
      width: 1440,
      height: 1920,
      sizeBytes: 5000,
      mimeType: 'image/jpeg',
      capturedAt: '2026-11-20T12:00:00.000Z',
      orientation: 'right',
      isMirrored: false,
      flash: 'auto',
    });
  });

  test('requests the default flash (Auto) or the injected one', async () => {
    const a = realAdapter(captured);
    await a.adapter.port.capturePhoto();
    expect(a.requestCapture).toHaveBeenCalledWith({ flash: 'auto' });
    const b = realAdapter(captured, 'authorized', { getFlash: () => 'off' });
    await b.adapter.port.capturePhoto();
    expect(b.requestCapture).toHaveBeenCalledWith({ flash: 'off' });
  });

  test('works for a permission that was not asked yet (the capture itself decides)', async () => {
    const { adapter } = realAdapter(captured, 'not-determined');
    await expect(adapter.port.capturePhoto()).resolves.toMatchObject({ kind: 'captured' });
  });

  test('never asks for the permission', async () => {
    const { adapter, permission } = realAdapter(captured);
    await adapter.port.capturePhoto();
    expect(permission.request).not.toHaveBeenCalled();
  });
});

describe('capturePhoto: mapping to the existing port contract', () => {
  test.each(['denied', 'restricted'] as const)('permission %s -> permissionDenied without touching the camera', async status => {
    const { adapter, requestCapture } = realAdapter(captured, status);
    await expect(adapter.port.capturePhoto()).resolves.toEqual({ kind: 'permissionDenied' });
    expect(requestCapture).not.toHaveBeenCalled();
  });

  test('a library that cannot load -> unavailable', async () => {
    const adapter = createNativeCameraPort({ loadPermission: () => ({ ok: false, error: 'x' }) });
    await expect(adapter.port.capturePhoto()).resolves.toEqual({ kind: 'unavailable' });
  });

  test('noController -> unavailable (NOT deviceUnavailable)', async () => {
    const { adapter } = realAdapter({ kind: 'noController' });
    await expect(adapter.port.capturePhoto()).resolves.toEqual({ kind: 'unavailable' });
  });

  test.each([
    ['busy', { kind: 'busy' }],
    ['native failure', { kind: 'failed', message: '/data/user/0/app/cache/secret.jpg' }],
  ] as Array<[string, RawCaptureOutcome]>)('%s -> failed (no message leaks)', async (_name, outcome) => {
    const { adapter } = realAdapter(outcome);
    const result = await adapter.port.capturePhoto();
    expect(result).toEqual({ kind: 'failed' });
  });

  test('an invalid or unstorable photo -> failed, and nothing is left behind', async () => {
    const { adapter, store } = realAdapter({ kind: 'captured', file: { filePath: TEMP, width: 0, height: 10 } });
    await expect(adapter.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    expect(store.size).toBe(0);
  });

  test('a sink that fails -> failed, and the staged photo is removed', async () => {
    const { adapter, store } = realAdapter(captured, 'authorized', {
      onPhotoCaptured: () => {
        throw new Error('sink');
      },
    });
    await expect(adapter.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    expect(store.size).toBe(0);
  });

  test.each(['busy', 'cancelled', 'captureFailed'] as const)('a pipeline result of %s -> failed', async kind => {
    const handler = stubHandler({ kind } as CapturePipelineResult);
    const adapter = createNativeCameraPort({ handler, loadPermission: withPermission('authorized').loadPermission });
    await expect(adapter.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
  });

  test('an injected handler that throws or an injected flash provider that throws -> failed, never an exception', async () => {
    const throwing = stubHandler(null);
    throwing.captureAndDeliver = async () => {
      throw new Error('bug');
    };
    const a = createNativeCameraPort({ handler: throwing, loadPermission: withPermission('authorized').loadPermission });
    await expect(a.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    const b = createNativeCameraPort({
      handler: stubHandler({ kind: 'noController' }),
      loadPermission: withPermission('authorized').loadPermission,
      getFlash: () => {
        throw new Error('flash');
      },
    });
    await expect(b.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
  });
});

describe('delegation, cancellation and disposal', () => {
  test('capture is delegated to the injected handler (no pipeline or staging here)', async () => {
    const photo = { id: 'z', uri: 'file:///x/z.jpg' } as StagedPhotoMetadata;
    const handler = stubHandler({ kind: 'captured', photo });
    const adapter = createNativeCameraPort({ handler, loadPermission: withPermission('authorized').loadPermission });
    await expect(adapter.port.capturePhoto()).resolves.toEqual({ kind: 'captured', photo: { id: 'z', uri: 'file:///x/z.jpg' } });
    expect(handler.captureAndDeliver).toHaveBeenCalledWith({ flash: 'auto' });
  });

  test('cancel, isBusy and dispose pass through to the handler', () => {
    const handler = stubHandler({ kind: 'noController' });
    (handler.isBusy as jest.Mock).mockReturnValue(true);
    const adapter = createNativeCameraPort({ handler });
    adapter.cancel();
    expect(handler.cancel).toHaveBeenCalledTimes(1);
    expect(adapter.isBusy()).toBe(true);
    adapter.dispose();
    expect(handler.dispose).toHaveBeenCalledTimes(1);
  });

  test('cancel during a capture: the late file is removed and the port answers failed', async () => {
    let release!: (value: RawCaptureOutcome) => void;
    const gate = new Promise<RawCaptureOutcome>(resolve => {
      release = resolve;
    });
    const sink = jest.fn();
    const { adapter, store } = realAdapter(() => gate, 'authorized', { onPhotoCaptured: sink });
    const run = adapter.port.capturePhoto();
    await Promise.resolve();
    adapter.cancel();
    release(captured);
    await expect(run).resolves.toEqual({ kind: 'failed' });
    expect(store.size).toBe(0);
    expect(sink).not.toHaveBeenCalled();
  });

  test('after dispose the port answers failed and starts no capture', async () => {
    const { adapter, requestCapture } = realAdapter(captured);
    adapter.dispose();
    await expect(adapter.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    expect(requestCapture).not.toHaveBeenCalled();
  });

  test('a duplicate capture while one runs answers failed and starts one native capture only', async () => {
    let release!: (value: RawCaptureOutcome) => void;
    const gate = new Promise<RawCaptureOutcome>(resolve => {
      release = resolve;
    });
    const { adapter, requestCapture } = realAdapter(() => gate);
    const first = adapter.port.capturePhoto();
    await Promise.resolve();
    await expect(adapter.port.capturePhoto()).resolves.toEqual({ kind: 'failed' });
    release(captured);
    await expect(first).resolves.toMatchObject({ kind: 'captured' });
    expect(requestCapture).toHaveBeenCalledTimes(1);
  });
});

function stubHandler(result: CapturePipelineResult | null): CameraCaptureHandler {
  return {
    capture: jest.fn(async () => result as CapturePipelineResult),
    captureAndDeliver: jest.fn(async () => result as CapturePipelineResult),
    handleCapture: jest.fn(async () => result?.kind === 'captured'),
    cancel: jest.fn(),
    isBusy: jest.fn(() => false),
    dispose: jest.fn(),
  };
}
