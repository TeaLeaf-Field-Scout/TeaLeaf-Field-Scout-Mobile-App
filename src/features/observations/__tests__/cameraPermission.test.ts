import { deriveCameraPermission, isCameraAccessOff, permissionActions } from '../camera/cameraPermission';
import type { LibraryPermissionInfo } from '../camera/cameraPermission';
import {
  ASPECT_RATIO,
  FLASH_MODES,
  ZOOM_LEVELS,
  defaultCameraSettings,
  isZoomLevel,
  nextFlashMode,
  selectableZoomLevels,
} from '../camera/cameraSettings';

describe('deriveCameraPermission (VisionCamera 5 status semantics)', () => {
  test('authorized is granted, whatever else is known', () => {
    expect(deriveCameraPermission({ status: 'authorized' }, false)).toEqual({ kind: 'granted' });
    expect(deriveCameraPermission({ status: 'authorized' }, true)).toEqual({ kind: 'granted' });
  });

  test('not-determined can still be asked, and remembers whether this screen already asked', () => {
    expect(deriveCameraPermission({ status: 'not-determined' }, false)).toEqual({ kind: 'askable', requestedBefore: false });
    // Android "denied once": the status is still not-determined after a refusal.
    expect(deriveCameraPermission({ status: 'not-determined' }, true)).toEqual({ kind: 'askable', requestedBefore: true });
  });

  test('denied is blocked: only the device Settings can change it', () => {
    expect(deriveCameraPermission({ status: 'denied' }, false)).toEqual({ kind: 'blocked', reason: 'denied' });
    expect(deriveCameraPermission({ status: 'denied' }, true)).toEqual({ kind: 'blocked', reason: 'denied' });
  });

  test('restricted is blocked and keeps its own reason', () => {
    expect(deriveCameraPermission({ status: 'restricted' }, false)).toEqual({ kind: 'blocked', reason: 'restricted' });
  });

  test('an unknown, missing or malformed status is never treated as granted', () => {
    const bad: unknown[] = [null, undefined, {}, { status: 'granted' }, { status: 42 }, { status: '' }, { status: 'AUTHORIZED' }];
    for (const info of bad) {
      const result = deriveCameraPermission(info as LibraryPermissionInfo, false);
      expect(result.kind).toBe('askable');
    }
  });
});

describe('permissionActions (Figma "Camera access is off")', () => {
  test('a granted camera needs no permission actions', () => {
    expect(permissionActions({ kind: 'granted' })).toEqual({ allowCamera: false, openSettings: false, saveDraftAndExit: false });
  });
  test('askable: Allow camera, Open device settings and Save draft and exit are all offered', () => {
    expect(permissionActions({ kind: 'askable', requestedBefore: true })).toEqual({
      allowCamera: true,
      openSettings: true,
      saveDraftAndExit: true,
    });
  });
  test('blocked: Allow camera is not offered (it cannot work); Settings and exit are', () => {
    expect(permissionActions({ kind: 'blocked', reason: 'denied' })).toEqual({
      allowCamera: false,
      openSettings: true,
      saveDraftAndExit: true,
    });
    expect(permissionActions({ kind: 'blocked', reason: 'restricted' }).allowCamera).toBe(false);
  });
});

describe('isCameraAccessOff', () => {
  test('first-time ask is not "access is off"; a refusal and a block are', () => {
    expect(isCameraAccessOff({ kind: 'granted' })).toBe(false);
    expect(isCameraAccessOff({ kind: 'askable', requestedBefore: false })).toBe(false);
    expect(isCameraAccessOff({ kind: 'askable', requestedBefore: true })).toBe(true);
    expect(isCameraAccessOff({ kind: 'blocked', reason: 'denied' })).toBe(true);
    expect(isCameraAccessOff({ kind: 'blocked', reason: 'restricted' })).toBe(true);
  });
});

describe('camera settings (verified against the Figma)', () => {
  test('Normal capture: Flash Auto, 4:3, HD off, Blur off, Leaf guide OFF, zoom 1x', () => {
    expect(defaultCameraSettings('normal')).toEqual({ flash: 'auto', aspect: '4:3', hd: false, blur: false, leafGuide: false, zoom: 1 });
  });
  test('Specialized capture differs only by the leaf guide being ON', () => {
    const normal = defaultCameraSettings('normal');
    const specialized = defaultCameraSettings('specialized');
    expect(specialized).toEqual({ ...normal, leafGuide: true });
  });
  test('blur is disabled by default in every mode', () => {
    expect(defaultCameraSettings('normal').blur).toBe(false);
    expect(defaultCameraSettings('specialized').blur).toBe(false);
  });
  test('the options: flash Off/Auto/On (decision D-C4), one aspect ratio, three zoom levels', () => {
    expect(FLASH_MODES).toEqual(['off', 'auto', 'on']);
    expect(ASPECT_RATIO).toBe('4:3');
    expect(ZOOM_LEVELS).toEqual([0.5, 1, 2]);
  });
  test('flash cycles auto -> on -> off -> auto, and every mode is reachable', () => {
    expect(nextFlashMode('auto')).toBe('on');
    expect(nextFlashMode('on')).toBe('off');
    expect(nextFlashMode('off')).toBe('auto');
    const seen = new Set<string>();
    let mode: (typeof FLASH_MODES)[number] = 'auto';
    for (let i = 0; i < 3; i += 1) {
      seen.add(mode);
      mode = nextFlashMode(mode);
    }
    expect([...seen].sort()).toEqual([...FLASH_MODES].sort());
    expect(mode).toBe('auto');
  });
  test('isZoomLevel accepts exactly the three levels', () => {
    expect([0.5, 1, 2].every(isZoomLevel)).toBe(true);
    for (const bad of [0, 1.5, 3, -1, NaN, '1', null, undefined]) {
      expect(isZoomLevel(bad)).toBe(false);
    }
  });
  test('defaults are fresh objects (no shared mutable state between sessions)', () => {
    expect(defaultCameraSettings('normal')).not.toBe(defaultCameraSettings('normal'));
  });
});

describe('selectableZoomLevels (device range filter)', () => {
  test('unknown range keeps all levels', () => {
    expect(selectableZoomLevels(null)).toEqual([0.5, 1, 2]);
  });
  test('a device whose minimum is 1x cannot offer 0.5x', () => {
    expect(selectableZoomLevels({ minZoom: 1, maxZoom: 8 })).toEqual([1, 2]);
  });
  test('an ultra-wide device offers all three', () => {
    expect(selectableZoomLevels({ minZoom: 0.5, maxZoom: 10 })).toEqual([0.5, 1, 2]);
  });
  test('range limits are inclusive; a narrow range can leave one level', () => {
    expect(selectableZoomLevels({ minZoom: 1, maxZoom: 1 })).toEqual([1]);
    expect(selectableZoomLevels({ minZoom: 2, maxZoom: 2 })).toEqual([2]);
  });
  test('a malformed range never removes a control', () => {
    expect(selectableZoomLevels({ minZoom: NaN, maxZoom: 4 })).toEqual([0.5, 1, 2]);
    expect(selectableZoomLevels({ minZoom: 3, maxZoom: 1 })).toEqual([0.5, 1, 2]);
    expect(selectableZoomLevels({ minZoom: 1, maxZoom: Infinity })).toEqual([0.5, 1, 2]);
  });
});
