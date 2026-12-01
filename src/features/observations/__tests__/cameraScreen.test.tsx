/**
 * @format
 * The camera screen (Camera module, phase C4), rendered with the real components and the Jest stand-in for
 * the native library (`__mocks__/react-native-vision-camera.js`). No camera, permission prompt or device is
 * involved: the permission API and the app state are TEST-LOCAL fakes.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../../../i18n';
import { createTestRenderer, hostElements } from '../../../../test-utils/render';
import { CameraScreen } from '../camera/CameraScreen';
import type { CameraScreenProps } from '../camera/CameraScreen';
import { CAMERA_DEVICE_WAIT_MS } from '../camera/cameraState';
import { CAMERA_START_WAIT_MS } from '../camera/useCameraSession';
import type { LibraryPermissionStatus } from '../camera/cameraPermission';
import { resetCaptureControllerForTests } from '../../../services/camera/captureControllerRegistry';
import { resetCameraNativeLoadersForTests } from '../../../services/camera/loadCameraNative';

// Heavy UI tests: allow for machine load (a timed-out test also corrupts React's act scope for the next ones).
jest.setTimeout(30000);

const { __mock } = require('react-native-vision-camera');
const act = ReactTestRenderer.act;
const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;

interface FakePort {
  status: LibraryPermissionStatus;
  requestResult: LibraryPermissionStatus;
  getInfo: jest.Mock<{ status: LibraryPermissionStatus }, []>;
  request: jest.Mock<Promise<{ status: LibraryPermissionStatus }>, []>;
}
function fakePort(status: LibraryPermissionStatus, requestResult: LibraryPermissionStatus = status): FakePort {
  const port: FakePort = {
    status,
    requestResult,
    getInfo: jest.fn(() => ({ status: port.status })),
    request: jest.fn(async () => {
      port.status = port.requestResult;
      return { status: port.status };
    }),
  };
  return port;
}
function fakeAppState(initial = 'active') {
  const listeners = new Set<(s: string) => void>();
  return {
    current: () => initial,
    subscribe: (l: (s: string) => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

interface Options extends Partial<Omit<CameraScreenProps, 'sessionOptions'>> {
  port?: FakePort | null;
  deviceWaitMs?: number;
  startWaitMs?: number;
}

async function renderScreen(options: Options = {}): Promise<Renderer> {
  const { port = fakePort('authorized'), deviceWaitMs, startWaitMs, ...props } = options;
  const r = await t.render(
    <CameraScreen
      mode="normal"
      photoCount={0}
      retaking={false}
      screenFocused
      onBack={jest.fn()}
      {...props}
      sessionOptions={{
        permissionPort: port as never,
        appState: fakeAppState(),
        ...(deviceWaitMs === undefined ? {} : { deviceWaitMs }),
        ...(startWaitMs === undefined ? {} : { startWaitMs }),
      }}
    />,
  );
  await flush();
  return r;
}

const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 4; i += 1) {
      await Promise.resolve();
    }
  });
};

const hasId = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const host = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0];
  if (!found) throw new Error(`no host element ${id}`);
  return found;
};
const isDisabled = (r: Renderer, id: string) => host(r, id).props.accessibilityState?.disabled === true;
const isSelected = (r: Renderer, id: string) => host(r, id).props.accessibilityState?.selected === true;
/** The accessibility label of a control: since C6.8 the camera controls are ICONS, so their words live here. */
const labelOf = (r: Renderer, id: string) => host(r, id).props.accessibilityLabel as string;
const texts = (r: Renderer) =>
  hostElements(r, 'Text')
    .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')))
    .join(' | ');

/** A press that respects `disabled`, like the real Pressable. */
async function press(r: Renderer, id: string) {
  const node = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
  if (!node) throw new Error(`nothing pressable with testID ${id}`);
  if (node.props.disabled) return;
  await act(async () => {
    await node.props.onPress();
  });
}

/** Brings the preview up as the library would. */
async function startPreview() {
  await act(async () => {
    __mock.lastCamera().onStarted();
  });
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

describe('Preparing camera (decision D-C3)', () => {
  test('a dark camera area with a spinner and the text "Preparing camera...", controls disabled', async () => {
    const r = await renderScreen();
    expect(hasId(r, 'camera-screen')).toBe(true);
    expect(hasId(r, 'camera-preparing')).toBe(true);
    expect(texts(r)).toContain('Preparing camera...');
    expect(__mock.state.cameras.length).toBeGreaterThan(0); // the preview is mounted so the camera can come up
    for (const id of ['camera-hd', 'camera-blur', 'camera-leaf', 'camera-flash', 'camera-shutter', 'camera-zoom-1', 'camera-zoom-2']) {
      expect(isDisabled(r, id)).toBe(true);
    }
  });

  test('once the preview starts the overlay goes and the controls become usable', async () => {
    const r = await renderScreen();
    await startPreview();
    expect(hasId(r, 'camera-preparing')).toBe(false);
    for (const id of ['camera-hd', 'camera-blur', 'camera-leaf', 'camera-flash', 'camera-zoom-1']) {
      expect(isDisabled(r, id)).toBe(false);
    }
  });

  test('the Back button works at every moment, including while preparing', async () => {
    const onBack = jest.fn();
    const r = await renderScreen({ onBack });
    await press(r, 'camera-back');
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('camera permission (requested here, on first use)', () => {
  test('first time: the system prompt is requested once, on this screen, with no "access is off" screen', async () => {
    const port = fakePort('not-determined', 'authorized');
    const r = await renderScreen({ port });
    expect(port.request).toHaveBeenCalledTimes(1);
    expect(hasId(r, 'camera-access-off')).toBe(false);
    // granted: the preview comes up
    expect(__mock.state.cameras.length).toBeGreaterThan(0);
  });

  test('an already-granted permission is never requested again', async () => {
    const port = fakePort('authorized');
    await renderScreen({ port });
    expect(port.request).not.toHaveBeenCalled();
  });

  test('the preview is NOT mounted while the permission is missing', async () => {
    const port = fakePort('not-determined', 'not-determined');
    await renderScreen({ port });
    expect(__mock.state.cameras).toHaveLength(0);
  });

  test('a refusal that can be asked again shows "Camera access is off" with Allow camera and Open device settings', async () => {
    const port = fakePort('not-determined', 'not-determined');
    const r = await renderScreen({ port });
    expect(hasId(r, 'camera-access-off')).toBe(true);
    expect(texts(r)).toContain('Camera access is off');
    expect(texts(r)).toContain('Allow camera');
    expect(texts(r)).toContain('Open device settings');
    expect(texts(r)).toContain('TeaLeaf Field Scout needs the camera to capture leaf evidence. Photos are associated with this record.');
    // it does not loop: one automatic request only
    expect(port.request).toHaveBeenCalledTimes(1);
  });

  test('Allow camera asks again; granting it brings the camera up', async () => {
    const port = fakePort('not-determined', 'not-determined');
    const r = await renderScreen({ port });
    port.requestResult = 'authorized';
    await press(r, 'camera-allow');
    await flush();
    expect(port.request).toHaveBeenCalledTimes(2);
    expect(hasId(r, 'camera-access-off')).toBe(false);
    expect(hasId(r, 'camera-screen')).toBe(true);
  });

  test('"Don\'t ask again" (denied) offers only Open device settings, and it calls the handler', async () => {
    const onOpenSettings = jest.fn();
    const r = await renderScreen({ port: fakePort('denied'), onOpenSettings });
    expect(hasId(r, 'camera-access-off')).toBe(true);
    expect(hasId(r, 'camera-allow')).toBe(false);
    await press(r, 'camera-open-settings');
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(texts(r)).toContain('If you chose “Don’t ask again”, enable Camera for this app in device settings.');
  });

  test('"Save draft and exit" is drawn only when a handler exists (draft saving is pending)', async () => {
    const without = await renderScreen({ port: fakePort('denied') });
    expect(hasId(without, 'camera-save-draft')).toBe(false);
    const onSaveDraftAndExit = jest.fn();
    const withHandler = await renderScreen({ port: fakePort('denied'), onSaveDraftAndExit });
    await press(withHandler, 'camera-save-draft');
    expect(onSaveDraftAndExit).toHaveBeenCalledTimes(1);
  });

  test('Back (the App Bar control) leaves the access-off and the unavailable screens', async () => {
    const onBack = jest.fn();
    const off = await renderScreen({ port: fakePort('denied'), onBack });
    await press(off, 'app-bar-back');
    expect(onBack).toHaveBeenCalledTimes(1);
    const unavailable = await renderScreen({ port: null, onBack });
    await press(unavailable, 'app-bar-back');
    expect(onBack).toHaveBeenCalledTimes(2);
  });
});

describe('timeouts and errors (decision D-C3)', () => {
  test('no back camera within the wait: "Camera unavailable" with Try again', async () => {
    jest.useFakeTimers();
    __mock.setDevice(undefined);
    const r = await renderScreen({ deviceWaitMs: 1000 });
    expect(hasId(r, 'camera-preparing')).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(hasId(r, 'camera-unavailable')).toBe(true);
    expect(texts(r)).toContain('Camera unavailable');
    expect(texts(r)).toContain('The camera could not be started. It may be in use by another app.');
    expect(hasId(r, 'camera-try-again')).toBe(true);
  });

  test('a camera that never starts ends in "Camera unavailable" at the start wait, not before', async () => {
    jest.useFakeTimers();
    const r = await renderScreen({ startWaitMs: 2000 });
    await act(async () => {
      jest.advanceTimersByTime(1999);
    });
    expect(hasId(r, 'camera-preparing')).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(hasId(r, 'camera-unavailable')).toBe(true);
  });

  test('a preview error shows "Camera unavailable"; Try again brings the camera back', async () => {
    const r = await renderScreen();
    await startPreview();
    await act(async () => {
      __mock.lastCamera().onError(new Error('CAMERA_IN_USE'));
    });
    expect(hasId(r, 'camera-unavailable')).toBe(true);
    expect(__mock.state.cameras.length).toBeGreaterThan(0);
    await press(r, 'camera-try-again');
    expect(hasId(r, 'camera-screen')).toBe(true);
    expect(hasId(r, 'camera-preparing')).toBe(true);
    await startPreview();
    expect(hasId(r, 'camera-preparing')).toBe(false);
    expect(isDisabled(r, 'camera-hd')).toBe(false);
  });

  test('the real defaults are 5 s (device) and 10 s (start)', () => {
    expect(CAMERA_DEVICE_WAIT_MS).toBe(5000);
    expect(CAMERA_START_WAIT_MS).toBe(10000);
  });

  test('the native library is not part of this build: a clear message and NO Try again (it cannot help)', async () => {
    const r = await renderScreen({ port: null });
    expect(hasId(r, 'camera-unavailable')).toBe(true);
    expect(texts(r)).toContain('The camera is not available in this version of the app.');
    expect(hasId(r, 'camera-try-again')).toBe(false);
  });
});

describe('flash (decision D-C4)', () => {
  test('hidden when the device has no flash', async () => {
    __mock.setDevice({ ...__mock.state.device, hasFlash: false });
    const r = await renderScreen();
    await startPreview();
    expect(hasId(r, 'camera-flash')).toBe(false);
  });

  test('with a flash: Auto by default, one tap cycles Auto -> On -> Off -> Auto', async () => {
    const r = await renderScreen();
    await startPreview();
    expect(labelOf(r, 'camera-flash')).toBe('Flash Auto');
    await press(r, 'camera-flash');
    expect(labelOf(r, 'camera-flash')).toBe('Flash On');
    await press(r, 'camera-flash');
    expect(labelOf(r, 'camera-flash')).toBe('Flash Off');
    await press(r, 'camera-flash');
    expect(labelOf(r, 'camera-flash')).toBe('Flash Auto');
  });

  test('the flash control is disabled until the camera is ready', async () => {
    const r = await renderScreen();
    expect(hasId(r, 'camera-flash')).toBe(true);
    expect(isDisabled(r, 'camera-flash')).toBe(true);
  });
});

describe('HD, Blur and the leaf guide (decision D-C1)', () => {
  test('HD and Blur are Off by default and toggle as optional settings', async () => {
    const r = await renderScreen();
    await startPreview();
    expect(labelOf(r, 'camera-hd')).toBe('HD Off');
    expect(labelOf(r, 'camera-blur')).toBe('Blur Off');
    await press(r, 'camera-hd');
    expect(labelOf(r, 'camera-hd')).toBe('HD On');
    expect(isSelected(r, 'camera-hd')).toBe(true);
    await press(r, 'camera-blur');
    expect(labelOf(r, 'camera-blur')).toBe('Blur On');
    await press(r, 'camera-hd');
    expect(labelOf(r, 'camera-hd')).toBe('HD Off');
  });

  test('HD and Blur are NOT passed to the native camera library', async () => {
    const r = await renderScreen();
    await startPreview();
    await press(r, 'camera-hd');
    await press(r, 'camera-blur');
    const camera = __mock.lastCamera();
    expect('hd' in camera || 'blur' in camera).toBe(false);
    for (const options of __mock.state.photoOutputOptions) {
      expect('hd' in options || 'blur' in options).toBe(false);
    }
  });

  test('Normal capture: the leaf guide is off by default and can be turned on', async () => {
    const r = await renderScreen({ mode: 'normal' });
    await startPreview();
    expect(hasId(r, 'camera-leaf-guide')).toBe(false);
    expect(labelOf(r, 'camera-leaf')).toBe('Leaf guide Off');
    await press(r, 'camera-leaf');
    expect(hasId(r, 'camera-leaf-guide')).toBe(true);
    expect(texts(r)).toContain('Position the affected leaf inside the guide.');
    expect(labelOf(r, 'camera-leaf')).toBe('Leaf guide On');
  });

  test('Specialized capture: the leaf guide is on by default; the mode tag says so', async () => {
    const r = await renderScreen({ mode: 'specialized' });
    expect(hasId(r, 'camera-leaf-guide')).toBe(true);
    expect(texts(r)).toContain('Specialized capture');
    expect(labelOf(r, 'camera-leaf')).toBe('Leaf guide On');
  });

  test('Normal capture tag, 4:3 pill and retake tag', async () => {
    const r = await renderScreen({ retaking: true });
    expect(texts(r)).toContain('Normal capture');
    expect(labelOf(r, 'camera-aspect')).toBe('Aspect ratio 4:3');
    expect(texts(r)).toContain('Retaking one photo');
  });
});

describe('zoom (decision D-C5)', () => {
  test('all three levels are shown; a device with a 1x minimum has 0.5x DISABLED, not hidden', async () => {
    const r = await renderScreen(); // default mock device: minZoom 1
    await startPreview();
    expect(hasId(r, 'camera-zoom-0.5')).toBe(true);
    expect(isDisabled(r, 'camera-zoom-0.5')).toBe(true);
    expect(isDisabled(r, 'camera-zoom-1')).toBe(false);
    expect(isDisabled(r, 'camera-zoom-2')).toBe(false);
    expect(texts(r)).toContain('0.5×');
  });

  test('an ultra-wide device enables 0.5x', async () => {
    __mock.setDevice({ ...__mock.state.device, minZoom: 0.5 });
    const r = await renderScreen();
    await startPreview();
    expect(isDisabled(r, 'camera-zoom-0.5')).toBe(false);
  });

  test('1x is selected by default; choosing 2x selects it and reaches the native view; a disabled level does nothing', async () => {
    const r = await renderScreen();
    await startPreview();
    expect(isSelected(r, 'camera-zoom-1')).toBe(true);
    await press(r, 'camera-zoom-2');
    expect(isSelected(r, 'camera-zoom-2')).toBe(true);
    expect(isSelected(r, 'camera-zoom-1')).toBe(false);
    expect(__mock.lastCamera().zoom).toBe(2);
    await press(r, 'camera-zoom-0.5'); // disabled on this device
    expect(isSelected(r, 'camera-zoom-2')).toBe(true);
  });

  test('every level is disabled while the camera is preparing', async () => {
    const r = await renderScreen();
    for (const id of ['camera-zoom-0.5', 'camera-zoom-1', 'camera-zoom-2']) {
      expect(isDisabled(r, id)).toBe(true);
    }
  });

  test('a selected level the device cannot reach falls back to a reachable one', async () => {
    __mock.setDevice({ ...__mock.state.device, minZoom: 2, maxZoom: 2 });
    const r = await renderScreen();
    await startPreview();
    expect(isSelected(r, 'camera-zoom-2')).toBe(true);
    expect(isDisabled(r, 'camera-zoom-1')).toBe(true);
  });
});

describe('zoom lifecycle on the screen (C6.8 device finding: "Camera is not active" race)', () => {
  test('before the preview starts the library gets no zoom and the screen stays in "Preparing camera...", never "Camera unavailable"', async () => {
    const r = await renderScreen();
    expect(__mock.state.cameras.length).toBeGreaterThan(0);
    expect(__mock.state.cameras.every((camera: { zoom?: number }) => camera.zoom === undefined)).toBe(true);
    expect(hasId(r, 'camera-preparing')).toBe(true);
    expect(hasId(r, 'camera-unavailable')).toBe(false);
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(1);
    expect(hasId(r, 'camera-preparing')).toBe(false);
    expect(hasId(r, 'camera-unavailable')).toBe(false);
  });

  test('a genuine library error BEFORE the preview starts still shows "Camera unavailable"', async () => {
    const r = await renderScreen();
    await act(async () => {
      __mock.lastCamera().onError(new Error('CAMERA_IN_USE'));
    });
    expect(hasId(r, 'camera-unavailable')).toBe(true);
  });

  test('a chosen zoom survives a stop and start: it is withheld while stopped and applied again after the next start', async () => {
    const r = await renderScreen();
    await startPreview();
    await press(r, 'camera-zoom-2');
    expect(__mock.lastCamera().zoom).toBe(2);
    await act(async () => {
      __mock.lastCamera().onStopped();
    });
    expect(__mock.lastCamera().zoom).toBeUndefined();
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(2);
  });
});

describe('bottom band: counter, shutter, Preview', () => {
  test('the photos control announces 0, 1 and 3 photos, and shows the count as a badge with no translated words (C6.8)', async () => {
    const none = await renderScreen({ photoCount: 0 });
    expect(labelOf(none, 'camera-thumbnail')).toBe('Review photos (0)');
    expect(hasId(none, 'camera-photo-count')).toBe(false);
    const one = await renderScreen({ photoCount: 1, lastPhotoUri: 'file:///p1.jpg' });
    expect(labelOf(one, 'camera-thumbnail')).toBe('Review photos (1)');
    expect(texts(one)).toContain('1');
    const three = await renderScreen({ photoCount: 3, lastPhotoUri: 'file:///p3.jpg' });
    expect(labelOf(three, 'camera-thumbnail')).toBe('Review photos (3)');
    expect(texts(three)).toContain('3');
  });

  test('no maximum is imposed: 40 photos is just a count', async () => {
    const r = await renderScreen({ photoCount: 40, lastPhotoUri: 'file:///p40.jpg' });
    expect(labelOf(r, 'camera-thumbnail')).toBe('Review photos (40)');
    expect(texts(r)).toContain('40');
  });

  test('Preview is disabled with no photos, enabled with photos and a handler, hidden while retaking', async () => {
    const onPreview = jest.fn();
    const none = await renderScreen({ photoCount: 0, onPreview });
    expect(isDisabled(none, 'camera-preview-button')).toBe(true);
    const some = await renderScreen({ photoCount: 2, onPreview });
    expect(isDisabled(some, 'camera-preview-button')).toBe(false);
    await press(some, 'camera-preview-button');
    expect(onPreview).toHaveBeenCalledTimes(1);
    const retaking = await renderScreen({ photoCount: 2, onPreview, retaking: true });
    expect(hasId(retaking, 'camera-preview-button')).toBe(false);
    expect(hasId(retaking, 'camera-preview-button-hidden')).toBe(true);
  });

  test('Preview stays disabled without a handler, even with photos (the Preview screen is phase C6)', async () => {
    const r = await renderScreen({ photoCount: 2 });
    expect(isDisabled(r, 'camera-preview-button')).toBe(true);
  });
});

describe('shutter and capture state', () => {
  test('no capture handler (this phase): the shutter stays disabled even when the camera is ready, so no file can be made', async () => {
    const r = await renderScreen();
    await startPreview();
    expect(isDisabled(r, 'camera-shutter')).toBe(true);
    await press(r, 'camera-shutter');
    expect(__mock.state.photoOutput.capturePhotoToFile).not.toHaveBeenCalled();
  });

  test('with a handler, the shutter is disabled until ready, then enabled', async () => {
    const onCapture = jest.fn(async () => undefined);
    const r = await renderScreen({ onCapture });
    expect(isDisabled(r, 'camera-shutter')).toBe(true);
    await startPreview();
    expect(isDisabled(r, 'camera-shutter')).toBe(false);
  });

  test('a successful capture returns to ready; the request carries the flash setting', async () => {
    const onCapture = jest.fn(async () => undefined);
    const r = await renderScreen({ onCapture });
    await startPreview();
    await press(r, 'camera-flash'); // Auto -> On
    await press(r, 'camera-shutter');
    // The request also carries the selected aspect ratio (4:3 by default), used only to check the saved photo's shape (BUG-01).
    expect(onCapture).toHaveBeenCalledWith({ flash: 'on', aspect: '4:3' });
    expect(hasId(r, 'camera-screen')).toBe(true);
    expect(isDisabled(r, 'camera-shutter')).toBe(false);
  });

  test('the shutter and the controls are locked while a capture runs; a second tap is ignored', async () => {
    let finish!: () => void;
    const onCapture = jest.fn(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    );
    const r = await renderScreen({ onCapture });
    await startPreview();
    await press(r, 'camera-shutter'); // starts the capture (it stays pending)
    expect(isDisabled(r, 'camera-shutter')).toBe(true);
    expect(isDisabled(r, 'camera-hd')).toBe(true);
    await press(r, 'camera-shutter'); // locked: a second tap does nothing
    expect(onCapture).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish();
    });
    await flush();
    expect(isDisabled(r, 'camera-shutter')).toBe(false);
  });

  test('a capture that reports failure (or throws) shows "Photo couldn\'t be saved"; Retake photo returns to the camera', async () => {
    const failing = jest.fn(async () => false as const);
    const r = await renderScreen({ onCapture: failing });
    await startPreview();
    await press(r, 'camera-shutter');
    expect(hasId(r, 'camera-save-failed')).toBe(true);
    expect(texts(r)).toContain('Photo couldn’t be saved');
    expect(texts(r)).toContain('The photo was not stored on this device.');
    await press(r, 'camera-retake');
    expect(hasId(r, 'camera-screen')).toBe(true);

    const throwing = jest.fn(async () => {
      throw new Error('disk full');
    });
    const r2 = await renderScreen({ onCapture: throwing });
    await startPreview();
    await press(r2, 'camera-shutter');
    expect(hasId(r2, 'camera-save-failed')).toBe(true);
  });

  test('"Back to photos" on the save-failed screen calls the back handler', async () => {
    const onBack = jest.fn();
    const r = await renderScreen({ onCapture: async () => false, onBack });
    await startPreview();
    await press(r, 'camera-shutter');
    await press(r, 'camera-back-to-photos');
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('languages', () => {
  test.each([
    ['si', 'camera.preparing'],
    ['ta', 'camera.preparing'],
  ])('%s: the Preparing text is translated, not English', async (lang, key) => {
    await i18n.changeLanguage(lang);
    const r = await renderScreen();
    expect(texts(r)).toContain(i18n.getFixedT(lang)(key));
    expect(texts(r)).not.toContain('Preparing camera...');
  });

  test('the access-off screen is translated', async () => {
    await i18n.changeLanguage('ta');
    const r = await renderScreen({ port: fakePort('denied') });
    expect(texts(r)).toContain(i18n.getFixedT('ta')('camera.accessOff.title'));
    expect(texts(r)).not.toContain('Camera access is off');
  });
});

describe('isolation', () => {
  test('nothing in the app mounts a camera until the camera screen renders', () => {
    expect(__mock.state.cameras).toHaveLength(0);
  });
});
