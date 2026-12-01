import { controlsEnabled, fallbackZoom, flashControlState, shouldMountPreview, showPreparing, shutterEnabled, viewForState, zoomOptions } from '../camera/cameraScreenModel';
import { selectableZoomLevels } from '../camera/cameraSettings';
import { derivePhase, initialCameraState, reduceCamera } from '../camera/cameraState';
import type { CameraAction, CameraPhase, CameraScreenState } from '../camera/cameraState';

function run(state: CameraScreenState, ...actions: CameraAction[]): CameraScreenState {
  return actions.reduce(reduceCamera, state);
}
const granted: CameraAction = { type: 'permissionStatus', info: { status: 'authorized' } };
const device: CameraAction = { type: 'deviceListChanged', hasBackDevice: true };
const started: CameraAction = { type: 'previewStarted' };
const base = () => initialCameraState('normal');

const view = (state: CameraScreenState) => viewForState(derivePhase(state), state);

describe('viewForState: which full view is shown', () => {
  test('before the permission is known, preparing and granted-but-not-started: the camera view', () => {
    expect(view(base())).toBe('camera');
    expect(view(run(base(), granted))).toBe('camera');
    expect(view(run(base(), granted, device))).toBe('camera');
  });

  test('ready and capturing stay on the camera view', () => {
    const ready = run(base(), granted, device, started);
    expect(view(ready)).toBe('camera');
    expect(view(run(ready, { type: 'captureStarted' }))).toBe('camera');
  });

  test('the FIRST ask keeps the camera view (the system prompt is shown over it); a refusal shows "Camera access is off"', () => {
    const first = run(base(), { type: 'permissionStatus', info: { status: 'not-determined' } });
    expect(derivePhase(first)).toBe('needsPermission');
    expect(view(first)).toBe('camera');
    const refused = run(first, { type: 'permissionRequestStarted' }, { type: 'permissionRequestFinished', info: { status: 'not-determined' } });
    expect(view(refused)).toBe('accessOff');
  });

  test('blocked (denied or restricted) is "Camera access is off"', () => {
    for (const status of ['denied', 'restricted'] as const) {
      expect(view(run(base(), { type: 'permissionStatus', info: { status } }))).toBe('accessOff');
    }
  });

  test('no device and a preview error are "Camera unavailable"', () => {
    expect(view(run(base(), granted, { type: 'deviceWaitExpired' }))).toBe('unavailable');
    expect(view(run(base(), granted, device, started, { type: 'previewError', message: 'x' }))).toBe('unavailable');
  });

  test('a failed capture is "Photo could not be saved", and dismissing it returns to the camera', () => {
    const failed = run(base(), granted, device, started, { type: 'captureStarted' }, { type: 'captureFailed' });
    expect(view(failed)).toBe('saveFailed');
    expect(view(run(failed, { type: 'captureFailureDismissed' }))).toBe('camera');
  });
});

describe('the native preview and the Preparing overlay', () => {
  const phaseOf = (s: CameraScreenState): CameraPhase => derivePhase(s);

  test('the preview is mounted only on the camera view with the permission granted', () => {
    const mounted = (s: CameraScreenState) => shouldMountPreview(phaseOf(s), s);
    expect(mounted(base())).toBe(false);
    expect(mounted(run(base(), { type: 'permissionStatus', info: { status: 'not-determined' } }))).toBe(false);
    expect(mounted(run(base(), { type: 'permissionStatus', info: { status: 'denied' } }))).toBe(false);
    expect(mounted(run(base(), granted))).toBe(true);
    expect(mounted(run(base(), granted, device, started))).toBe(true);
    expect(mounted(run(base(), granted, { type: 'deviceWaitExpired' }))).toBe(false); // unavailable view
    expect(mounted(run(base(), granted, device, started, { type: 'captureStarted' }, { type: 'captureFailed' }))).toBe(false);
  });

  test('"Preparing camera..." shows while preparing (and during the first permission ask), never once ready', () => {
    const preparing = (s: CameraScreenState) => showPreparing(phaseOf(s), s);
    expect(preparing(base())).toBe(true);
    expect(preparing(run(base(), granted))).toBe(true);
    expect(preparing(run(base(), { type: 'permissionStatus', info: { status: 'not-determined' } }))).toBe(true);
    expect(preparing(run(base(), granted, device, started))).toBe(false);
    expect(preparing(run(base(), { type: 'permissionStatus', info: { status: 'denied' } }))).toBe(false);
    expect(preparing(run(base(), granted, { type: 'deviceWaitExpired' }))).toBe(false);
  });
});

describe('controls and shutter (decision D-C3: disabled until ready)', () => {
  test('controls work only when ready', () => {
    const phases: CameraPhase[] = ['preparing', 'needsPermission', 'permissionBlocked', 'noDevice', 'capturing', 'captureFailed', 'error'];
    for (const p of phases) {
      expect(controlsEnabled(p)).toBe(false);
    }
    expect(controlsEnabled('ready')).toBe(true);
  });

  test('the shutter also needs a capture handler (capture itself is phase C5)', () => {
    expect(shutterEnabled('ready', true)).toBe(true);
    expect(shutterEnabled('ready', false)).toBe(false);
    expect(shutterEnabled('preparing', true)).toBe(false);
    expect(shutterEnabled('capturing', true)).toBe(false);
  });
});

describe('flash control (decision D-C4)', () => {
  test('hidden when the device has no flash hardware, whatever the phase', () => {
    expect(flashControlState({ hasFlash: false, minZoom: 1, maxZoom: 8 }, 'ready')).toEqual({ visible: false, enabled: false });
    expect(flashControlState({ hasFlash: false, minZoom: 1, maxZoom: 8 }, 'preparing')).toEqual({ visible: false, enabled: false });
  });
  test('shown and enabled when the device has a flash and the camera is ready', () => {
    expect(flashControlState({ hasFlash: true, minZoom: 1, maxZoom: 8 }, 'ready')).toEqual({ visible: true, enabled: true });
  });
  test('shown but disabled while the camera is not ready', () => {
    expect(flashControlState({ hasFlash: true, minZoom: 1, maxZoom: 8 }, 'preparing')).toEqual({ visible: true, enabled: false });
    expect(flashControlState({ hasFlash: true, minZoom: 1, maxZoom: 8 }, 'capturing')).toEqual({ visible: true, enabled: false });
  });
  test('capabilities not known yet: drawn disabled so the row does not jump', () => {
    expect(flashControlState(null, 'ready')).toEqual({ visible: true, enabled: false });
    expect(flashControlState(null, 'preparing')).toEqual({ visible: true, enabled: false });
  });
});

describe('zoom options (decision D-C5: disable, never hide)', () => {
  test('all three levels are always listed', () => {
    for (const reachable of [selectableZoomLevels({ minZoom: 1, maxZoom: 8 }), selectableZoomLevels(null), selectableZoomLevels({ minZoom: 2, maxZoom: 2 })]) {
      expect(zoomOptions(1, reachable, true).map(o => o.level)).toEqual([0.5, 1, 2]);
    }
  });

  test('a device with a 1x minimum disables 0.5x only', () => {
    const options = zoomOptions(1, selectableZoomLevels({ minZoom: 1, maxZoom: 8 }), true);
    expect(options.map(o => [o.level, o.enabled])).toEqual([
      [0.5, false],
      [1, true],
      [2, true],
    ]);
  });

  test('an ultra-wide device enables all three', () => {
    expect(zoomOptions(1, selectableZoomLevels({ minZoom: 0.5, maxZoom: 10 }), true).every(o => o.enabled)).toBe(true);
  });

  test('every level is disabled while the camera is not ready', () => {
    expect(zoomOptions(1, selectableZoomLevels(null), false).every(o => !o.enabled)).toBe(true);
  });

  test('exactly the selected level is marked selected', () => {
    expect(zoomOptions(2, selectableZoomLevels(null), true).map(o => o.selected)).toEqual([false, false, true]);
  });
});

describe('fallbackZoom', () => {
  test('keeps a reachable selection', () => {
    expect(fallbackZoom(2, [1, 2])).toBe(2);
    expect(fallbackZoom(1, [0.5, 1, 2])).toBe(1);
  });
  test('falls back to 1x when the selection is not reachable and 1x is', () => {
    expect(fallbackZoom(0.5, [1, 2])).toBe(1);
  });
  test('without 1x, takes the closest reachable level', () => {
    expect(fallbackZoom(1, [2])).toBe(2);
    expect(fallbackZoom(1, [0.5])).toBe(0.5);
    expect(fallbackZoom(2, [0.5])).toBe(0.5);
  });
  test('nothing reachable leaves the selection alone', () => {
    expect(fallbackZoom(1, [])).toBe(1);
  });
});
