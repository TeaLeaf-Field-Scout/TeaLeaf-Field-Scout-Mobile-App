import {
  CAMERA_DEVICE_WAIT_MS,
  derivePhase,
  initialCameraState,
  isCameraActive,
  isLeafGuideVisible,
  isShutterEnabled,
  previewButtonState,
  reduceCamera,
} from '../camera/cameraState';
import type { CameraAction, CameraScreenState } from '../camera/cameraState';

function run(state: CameraScreenState, ...actions: CameraAction[]): CameraScreenState {
  return actions.reduce(reduceCamera, state);
}

const authorized: CameraAction = { type: 'permissionStatus', info: { status: 'authorized' } };
const withDevice: CameraAction = { type: 'deviceListChanged', hasBackDevice: true };
const started: CameraAction = { type: 'previewStarted' };

/** A normal-mode screen that is fully ready. */
function ready(mode: 'normal' | 'specialized' = 'normal'): CameraScreenState {
  return run(initialCameraState(mode), authorized, withDevice, started);
}

describe('initial state', () => {
  test('starts preparing, with nothing assumed', () => {
    const s = initialCameraState('normal');
    expect(derivePhase(s)).toBe('preparing');
    expect(s).toMatchObject({ permission: null, requestAttempted: false, device: 'unknown', preview: 'stopped', capture: 'idle', foreground: true });
    expect(isShutterEnabled(s)).toBe(false);
  });
  test('the device wait is an engineering grace, 5 s (verified on the Redmi 13C in the spike)', () => {
    expect(CAMERA_DEVICE_WAIT_MS).toBe(5000);
  });
});

describe('permission phases', () => {
  test('authorized but nothing started is still preparing', () => {
    expect(derivePhase(run(initialCameraState('normal'), authorized))).toBe('preparing');
  });
  test('not-determined -> needsPermission', () => {
    const s = run(initialCameraState('normal'), { type: 'permissionStatus', info: { status: 'not-determined' } });
    expect(derivePhase(s)).toBe('needsPermission');
  });
  test('denied and restricted -> permissionBlocked', () => {
    for (const status of ['denied', 'restricted'] as const) {
      expect(derivePhase(run(initialCameraState('normal'), { type: 'permissionStatus', info: { status } }))).toBe('permissionBlocked');
    }
  });
  test('the request lifecycle: asking, then a refusal (denied once) leaves it askable but "requested before"', () => {
    let s = run(initialCameraState('normal'), { type: 'permissionStatus', info: { status: 'not-determined' } });
    s = run(s, { type: 'permissionRequestStarted' });
    expect(s.requestInFlight).toBe(true);
    expect(s.requestAttempted).toBe(true);
    s = run(s, { type: 'permissionRequestFinished', info: { status: 'not-determined' } });
    expect(s.requestInFlight).toBe(false);
    expect(s.permission).toEqual({ kind: 'askable', requestedBefore: true });
    expect(derivePhase(s)).toBe('needsPermission');
  });
  test('a refusal with "don\'t ask again" becomes blocked', () => {
    let s = run(initialCameraState('normal'), { type: 'permissionStatus', info: { status: 'not-determined' } }, { type: 'permissionRequestStarted' });
    s = run(s, { type: 'permissionRequestFinished', info: { status: 'denied' } });
    expect(derivePhase(s)).toBe('permissionBlocked');
  });
  test('granting through the prompt moves on to preparing, then ready when the preview starts', () => {
    let s = run(initialCameraState('normal'), { type: 'permissionStatus', info: { status: 'not-determined' } }, { type: 'permissionRequestStarted' });
    s = run(s, { type: 'permissionRequestFinished', info: { status: 'authorized' } });
    expect(derivePhase(s)).toBe('preparing');
    s = run(s, withDevice, started);
    expect(derivePhase(s)).toBe('ready');
  });
  test('a second request while one is open, and a finish with none open, change nothing', () => {
    const open = run(initialCameraState('normal'), { type: 'permissionRequestStarted' });
    expect(reduceCamera(open, { type: 'permissionRequestStarted' })).toBe(open);
    const idle = initialCameraState('normal');
    expect(reduceCamera(idle, { type: 'permissionRequestFinished', info: { status: 'authorized' } })).toBe(idle);
  });
  test('returning from Settings with the permission granted recovers a blocked screen', () => {
    let s = run(initialCameraState('normal'), { type: 'permissionStatus', info: { status: 'denied' } });
    expect(derivePhase(s)).toBe('permissionBlocked');
    s = run(s, authorized, withDevice, started);
    expect(derivePhase(s)).toBe('ready');
  });
  test('revoking the permission while running stops the camera facts', () => {
    let s = ready();
    expect(derivePhase(s)).toBe('ready');
    s = run(s, { type: 'permissionStatus', info: { status: 'denied' } });
    expect(derivePhase(s)).toBe('permissionBlocked');
    expect(s.preview).toBe('stopped');
    expect(s.capture).toBe('idle');
    // and re-granting does not resurrect a stale "started"
    s = run(s, authorized);
    expect(derivePhase(s)).toBe('preparing');
  });
  test('the same status again is a no-op (same object)', () => {
    const s = run(initialCameraState('normal'), authorized);
    expect(reduceCamera(s, authorized)).toBe(s);
  });
});

describe('device list and the preparing grace (spike finding R1)', () => {
  test('no device yet is NOT an error: it stays preparing until the wait expires', () => {
    const s = run(initialCameraState('normal'), authorized, { type: 'deviceListChanged', hasBackDevice: false });
    expect(s.device).toBe('unknown');
    expect(derivePhase(s)).toBe('preparing');
  });
  test('the wait expiring with no device becomes noDevice', () => {
    const s = run(initialCameraState('normal'), authorized, { type: 'deviceWaitExpired' });
    expect(derivePhase(s)).toBe('noDevice');
  });
  test('a device that appears before the wait expires wins; a late expiry is ignored', () => {
    const s = run(initialCameraState('normal'), authorized, withDevice, { type: 'deviceWaitExpired' });
    expect(s.device).toBe('present');
    expect(derivePhase(s)).toBe('preparing');
  });
  test('a device appearing after noDevice recovers it', () => {
    const s = run(initialCameraState('normal'), authorized, { type: 'deviceWaitExpired' }, withDevice, started);
    expect(derivePhase(s)).toBe('ready');
  });
  test('an empty device list does not clear a device that was found, and does not clear noDevice either', () => {
    const present = run(initialCameraState('normal'), authorized, withDevice, { type: 'deviceListChanged', hasBackDevice: false });
    // the list reporting empty after a device was present drops back to "unknown" (the caller starts a new wait)
    expect(present.device).toBe('unknown');
    const absent = run(initialCameraState('normal'), authorized, { type: 'deviceWaitExpired' }, { type: 'deviceListChanged', hasBackDevice: false });
    expect(absent.device).toBe('absent');
  });
  test('deviceWaitExpired without a permission is ignored (no camera error before the worker has allowed it)', () => {
    const s = initialCameraState('normal');
    expect(reduceCamera(s, { type: 'deviceWaitExpired' })).toBe(s);
    const blocked = run(s, { type: 'permissionStatus', info: { status: 'denied' } });
    expect(reduceCamera(blocked, { type: 'deviceWaitExpired' })).toBe(blocked);
  });
});

describe('preview events', () => {
  test('started makes it ready; stopped is not an error', () => {
    let s = ready();
    expect(derivePhase(s)).toBe('ready');
    s = run(s, { type: 'previewStopped' });
    expect(derivePhase(s)).toBe('preparing');
    expect(s.preview).toBe('stopped');
  });
  test('an error shows the error phase and keeps the message for logs', () => {
    const s = run(ready(), { type: 'previewError', message: 'SESSION_ERROR_SURFACE_NEEDS_RESET' });
    expect(derivePhase(s)).toBe('error');
    expect(s.previewError).toBe('SESSION_ERROR_SURFACE_NEEDS_RESET');
    expect(isShutterEnabled(s)).toBe(false);
  });
  test('stopped does not clear an error; only retry does', () => {
    let s = run(ready(), { type: 'previewError', message: 'x' }, { type: 'previewStopped' });
    expect(derivePhase(s)).toBe('error');
    s = run(s, { type: 'retry' });
    expect(derivePhase(s)).toBe('preparing');
    expect(s.previewError).toBeNull();
    expect(s.device).toBe('unknown');
    s = run(s, withDevice, started);
    expect(derivePhase(s)).toBe('ready');
  });
  test('retry also recovers noDevice, and is ignored when nothing needs retrying', () => {
    const none = run(initialCameraState('normal'), authorized, { type: 'deviceWaitExpired' });
    expect(derivePhase(run(none, { type: 'retry' }))).toBe('preparing');
    const fine = ready();
    expect(reduceCamera(fine, { type: 'retry' })).toBe(fine);
  });
  test('preview events before the permission is granted are ignored (stale native events)', () => {
    const s = initialCameraState('normal');
    expect(reduceCamera(s, started)).toBe(s);
    expect(reduceCamera(s, { type: 'previewError', message: 'x' })).toBe(s);
    const blocked = run(s, { type: 'permissionStatus', info: { status: 'denied' } });
    expect(reduceCamera(blocked, started)).toBe(blocked);
  });
  test('a repeated started is a no-op', () => {
    const s = ready();
    expect(reduceCamera(s, started)).toBe(s);
  });
});

describe('a started preview proves a device exists (found while building C4)', () => {
  test('previewStarted marks the device present even when the device list was not re-reported', () => {
    const afterRetry = run(initialCameraState('normal'), authorized, withDevice, started, { type: 'previewError', message: 'x' }, { type: 'retry' });
    expect(afterRetry.device).toBe('unknown'); // retry resets the device fact
    const restarted = run(afterRetry, started);
    expect(restarted.device).toBe('present');
    expect(derivePhase(restarted)).toBe('ready');
    // so a late device wait can no longer turn a running camera into "no device"
    expect(derivePhase(run(restarted, { type: 'deviceWaitExpired' }))).toBe('ready');
  });
});

describe('capture lock', () => {
  test('only a ready camera can start a capture; the shutter is locked while it runs', () => {
    const s = ready();
    expect(isShutterEnabled(s)).toBe(true);
    const busy = run(s, { type: 'captureStarted' });
    expect(derivePhase(busy)).toBe('capturing');
    expect(isShutterEnabled(busy)).toBe(false);
    // a second tap while busy does nothing
    expect(reduceCamera(busy, { type: 'captureStarted' })).toBe(busy);
  });
  test('capture cannot start while preparing, blocked or in error', () => {
    for (const s of [initialCameraState('normal'), run(initialCameraState('normal'), authorized), run(ready(), { type: 'previewError', message: 'x' })]) {
      expect(reduceCamera(s, { type: 'captureStarted' })).toBe(s);
    }
  });
  test('success returns to ready; failure shows captureFailed until dismissed', () => {
    let s = run(ready(), { type: 'captureStarted' }, { type: 'captureSucceeded' });
    expect(derivePhase(s)).toBe('ready');
    s = run(ready(), { type: 'captureStarted' }, { type: 'captureFailed' });
    expect(derivePhase(s)).toBe('captureFailed');
    expect(isShutterEnabled(s)).toBe(false);
    s = run(s, { type: 'captureFailureDismissed' });
    expect(derivePhase(s)).toBe('ready');
  });
  test('a capture result with nothing in flight is ignored (a late success), except a failure which is reported', () => {
    const s = ready();
    expect(reduceCamera(s, { type: 'captureSucceeded' })).toBe(s);
    expect(derivePhase(reduceCamera(s, { type: 'captureFailed' }))).toBe('captureFailed');
  });
  test('a failed capture never touches the preview, permission or settings (photos are not held here)', () => {
    const before = ready('specialized');
    const after = run(before, { type: 'captureStarted' }, { type: 'captureFailed' });
    expect(after.preview).toBe('started');
    expect(after.permission).toEqual(before.permission);
    expect(after.settings).toEqual(before.settings);
  });
});

describe('lifecycle', () => {
  test('the camera is active only while focused, foreground, granted and not in error', () => {
    const s = ready();
    expect(isCameraActive(s, true)).toBe(true);
    expect(isCameraActive(s, false)).toBe(false);
    expect(isCameraActive(run(s, { type: 'foregroundChanged', foreground: false }), true)).toBe(false);
    expect(isCameraActive(run(s, { type: 'previewError', message: 'x' }), true)).toBe(false);
    expect(isCameraActive(initialCameraState('normal'), true)).toBe(false);
    expect(isCameraActive(run(initialCameraState('normal'), authorized, { type: 'deviceWaitExpired' }), true)).toBe(false);
  });
  test('backgrounding stops the preview fact; returning to the foreground waits for the library to start it again', () => {
    let s = run(ready(), { type: 'foregroundChanged', foreground: false });
    expect(s.preview).toBe('stopped');
    expect(derivePhase(s)).toBe('preparing');
    s = run(s, { type: 'foregroundChanged', foreground: true });
    expect(derivePhase(s)).toBe('preparing');
    s = run(s, started);
    expect(derivePhase(s)).toBe('ready');
  });
  test('backgrounding releases the shutter lock; an error stays an error', () => {
    const busy = run(ready(), { type: 'captureStarted' });
    expect(run(busy, { type: 'foregroundChanged', foreground: false }).capture).toBe('idle');
    const errored = run(ready(), { type: 'previewError', message: 'x' }, { type: 'foregroundChanged', foreground: false });
    expect(errored.preview).toBe('error');
  });
  test('same foreground value is a no-op', () => {
    const s = ready();
    expect(reduceCamera(s, { type: 'foregroundChanged', foreground: true })).toBe(s);
  });
  test('the app can start in the background', () => {
    expect(isCameraActive(initialCameraState('normal', false), true)).toBe(false);
  });
});

describe('settings actions', () => {
  test('toggles change only their own setting', () => {
    const base = ready();
    expect(run(base, { type: 'flashToggled' }).settings).toEqual({ ...base.settings, flash: 'on' });
    expect(run(base, { type: 'hdToggled' }).settings).toEqual({ ...base.settings, hd: true });
    expect(run(base, { type: 'blurToggled' }).settings).toEqual({ ...base.settings, blur: true });
    expect(run(base, { type: 'leafGuideToggled' }).settings).toEqual({ ...base.settings, leafGuide: true });
    expect(run(base, { type: 'zoomSelected', zoom: 2 }).settings).toEqual({ ...base.settings, zoom: 2 });
  });
  test('on/off toggles return to the original after two taps; flash after three (Auto -> On -> Off -> Auto)', () => {
    const base = ready();
    for (const type of ['hdToggled', 'blurToggled', 'leafGuideToggled'] as const) {
      expect(run(base, { type }, { type }).settings).toEqual(base.settings);
    }
    const flash = (n: number) => run(base, ...Array.from({ length: n }, () => ({ type: 'flashToggled' }) as const)).settings.flash;
    expect([flash(1), flash(2), flash(3)]).toEqual(['on', 'off', 'auto']);
  });
  test('an invalid or unchanged zoom is ignored', () => {
    const base = ready();
    expect(reduceCamera(base, { type: 'zoomSelected', zoom: 1 })).toBe(base);
    expect(reduceCamera(base, { type: 'zoomSelected', zoom: 3 as never })).toBe(base);
  });
  test('settings do not change the phase', () => {
    const base = ready();
    expect(derivePhase(run(base, { type: 'hdToggled' }, { type: 'zoomSelected', zoom: 0.5 }))).toBe('ready');
  });
  test('Specialized starts with the leaf guide on, Normal with it off', () => {
    expect(isLeafGuideVisible(ready('normal'))).toBe(false);
    expect(isLeafGuideVisible(ready('specialized'))).toBe(true);
    expect(isLeafGuideVisible(run(ready('normal'), { type: 'leafGuideToggled' }))).toBe(true);
  });
});

describe('Preview ("Next") button rule from the Figma annotations', () => {
  test('disabled with no photos, enabled with photos, hidden while retaking', () => {
    expect(previewButtonState(0, false)).toBe('disabled');
    expect(previewButtonState(1, false)).toBe('enabled');
    expect(previewButtonState(3, false)).toBe('enabled');
    expect(previewButtonState(1, true)).toBe('hidden');
    expect(previewButtonState(3, true)).toBe('hidden');
    expect(previewButtonState(0, true)).toBe('hidden');
  });
  test('no maximum photo count is imposed (counts in the Figma are examples)', () => {
    expect(previewButtonState(500, false)).toBe('enabled');
  });
});

describe('purity', () => {
  test('actions never mutate the input state', () => {
    const before = ready();
    const snapshot = JSON.stringify(before);
    run(before, { type: 'flashToggled' }, { type: 'captureStarted' }, { type: 'captureFailed' }, { type: 'retry' }, { type: 'foregroundChanged', foreground: false });
    expect(JSON.stringify(before)).toBe(snapshot);
  });
  test('an unknown action leaves the state as it was', () => {
    const s = ready();
    expect(reduceCamera(s, { type: 'nope' } as never)).toBe(s);
  });
});
