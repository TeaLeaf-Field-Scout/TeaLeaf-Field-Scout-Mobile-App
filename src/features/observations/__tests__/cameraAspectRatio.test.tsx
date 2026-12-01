/**
 * @format
 * Aspect ratio control (C6.8 test-app fix). Root cause of "tapping does nothing": the control was built as a STATIC indicator (a plain
 * View with a label and no touch handler), and the settings model knew only one ratio, so nothing could be selected or applied.
 * It is now a real button that cycles the ratios the camera library offers for photos (4:3, then 16:9), shows the selected one,
 * and passes it to the native photo output, whose target ratio the library prioritises.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { createTestRenderer } from '../../../../test-utils/render';
import { CameraScreen } from '../camera/CameraScreen';
import { CameraTopBar } from '../camera/CameraControls';
import type { CameraTopBarProps } from '../camera/CameraControls';
import { ASPECT_RATIO, ASPECT_RATIOS, defaultCameraSettings, isAspectRatio, nextAspectRatio } from '../camera/cameraSettings';
import { initialCameraState, reduceCamera } from '../camera/cameraState';
import { HD_LONG_EDGE, photoTargetResolutionFor } from '../../../services/camera/cameraMapping';
import { PHOTO_OUTPUT_DEFAULTS } from '../../../services/camera/cameraAdapterTypes';
import { resetCaptureControllerForTests } from '../../../services/camera/captureControllerRegistry';
import { resetCameraNativeLoadersForTests } from '../../../services/camera/loadCameraNative';

jest.setTimeout(30000);
const { __mock } = require('react-native-vision-camera');
const act = ReactTestRenderer.act;
const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;
const LOCALES = { en, si, ta } as const;

const setLang = (lang: string) =>
  act(async () => {
    await i18n.changeLanguage(lang);
  });
const host = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0];
  if (!found) throw new Error(`no host element ${id}`);
  return found;
};
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const touch = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const longTouch = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onLongPress === 'function')[0];
const label = (r: Renderer, id: string) => host(r, id).props.accessibilityLabel as string;
const textsIn = (node: ReactTestRenderer.ReactTestInstance): string[] =>
  node.findAll(n => (n.type as unknown) === 'Text').map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
const fill = (text: string, values: Record<string, string>) => text.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => values[key]);

beforeEach(async () => {
  __mock.reset();
  resetCaptureControllerForTests();
  resetCameraNativeLoadersForTests();
  await setLang('en');
});
afterEach(async () => {
  await t.unmountAll();
});

// ---- settings and state --------------------------------------------------------------------------------------------------
describe('the aspect ratio setting', () => {
  test('the camera offers 4:3 (the Figma default) and 16:9, in that order', () => {
    expect([...ASPECT_RATIOS]).toEqual(['4:3', '16:9']);
    expect(ASPECT_RATIO).toBe('4:3');
    expect(defaultCameraSettings('normal').aspect).toBe('4:3');
    expect(defaultCameraSettings('specialized').aspect).toBe('4:3');
  });

  test('one tap cycles 4:3 -> 16:9 -> 4:3, and an unknown value goes back to the default', () => {
    expect(nextAspectRatio('4:3')).toBe('16:9');
    expect(nextAspectRatio('16:9')).toBe('4:3');
    expect(nextAspectRatio('1:1' as never)).toBe('4:3');
    expect(isAspectRatio('16:9')).toBe(true);
    expect(isAspectRatio('1:1')).toBe(false);
    expect(isAspectRatio(undefined)).toBe(false);
  });

  test('the screen state cycles the ratio on "aspectToggled" and changes nothing else', () => {
    const start = initialCameraState('normal');
    const second = reduceCamera(start, { type: 'aspectToggled' });
    expect(second.settings.aspect).toBe('16:9');
    expect({ ...second.settings, aspect: '4:3' }).toEqual(start.settings);
    const third = reduceCamera(second, { type: 'aspectToggled' });
    expect(third.settings.aspect).toBe('4:3');
    expect(third.settings).toEqual(start.settings);
    // the facts about the camera (permission, preview, capture) are not touched
    expect({ ...second, settings: start.settings }).toEqual(start);
  });

  test('the other toggles do not change the ratio, and the ratio does not change them', () => {
    let state = reduceCamera(initialCameraState('normal'), { type: 'aspectToggled' });
    for (const type of ['flashToggled', 'hdToggled', 'blurToggled', 'leafGuideToggled'] as const) {
      state = reduceCamera(state, { type });
      expect([type, state.settings.aspect]).toEqual([type, '16:9']);
    }
    const before = state.settings;
    state = reduceCamera(state, { type: 'aspectToggled' });
    expect({ ...state.settings, aspect: before.aspect }).toEqual(before);
  });
});

// ---- the library mapping ---------------------------------------------------------------------------------------------------
describe('the photo output target for a ratio', () => {
  test('4:3 is exactly the previous target (nothing changes for the default)', () => {
    expect(photoTargetResolutionFor('4:3', PHOTO_OUTPUT_DEFAULTS.targetResolution)).toEqual(PHOTO_OUTPUT_DEFAULTS.targetResolution);
    expect(PHOTO_OUTPUT_DEFAULTS.targetResolution).toEqual({ width: 2048, height: 1536 });
  });

  test('16:9 keeps the long edge and follows the ratio (2048 x 1152), in either orientation', () => {
    const landscape = photoTargetResolutionFor('16:9', { width: 2048, height: 1536 });
    expect(landscape).toEqual({ width: 2048, height: 1152 });
    expect(landscape.width / landscape.height).toBeCloseTo(16 / 9, 2);
    const portrait = photoTargetResolutionFor('16:9', { width: 1536, height: 2048 });
    expect(portrait).toEqual({ width: 1152, height: 2048 });
  });

  test('the ratio of the target is what the library prioritises: 4:3 and 16:9 differ', () => {
    const a = photoTargetResolutionFor('4:3', PHOTO_OUTPUT_DEFAULTS.targetResolution);
    const b = photoTargetResolutionFor('16:9', PHOTO_OUTPUT_DEFAULTS.targetResolution);
    expect(a.width / a.height).toBeCloseTo(4 / 3, 2);
    expect(b.width / b.height).toBeCloseTo(16 / 9, 2);
  });
});

describe('the photo output target with HD', () => {
  test('HD raises the long edge to HD_LONG_EDGE and the short edge follows the ratio, in either orientation', () => {
    expect(photoTargetResolutionFor('4:3', { width: 2048, height: 1536 }, true)).toEqual({ width: HD_LONG_EDGE, height: 3000 });
    expect(photoTargetResolutionFor('16:9', { width: 2048, height: 1536 }, true)).toEqual({ width: HD_LONG_EDGE, height: 2250 });
    expect(photoTargetResolutionFor('4:3', { width: 1536, height: 2048 }, true)).toEqual({ width: 3000, height: HD_LONG_EDGE });
  });

  test('HD never asks for less than the base, and HD off is exactly the previous behaviour', () => {
    expect(photoTargetResolutionFor('4:3', { width: 6000, height: 4500 }, true)).toEqual({ width: 6000, height: 4500 });
    expect(photoTargetResolutionFor('16:9', { width: 2048, height: 1536 }, false)).toEqual({ width: 2048, height: 1152 });
  });
});

// ---- the control -----------------------------------------------------------------------------------------------------------
function topBar(overrides: Partial<CameraTopBarProps> = {}): React.ReactElement {
  return (
    <CameraTopBar
      modeLabel="Mode"
      retaking={false}
      settings={defaultCameraSettings('normal')}
      flash={{ visible: true, enabled: true }}
      controlsOn
      insetTop={0}
      onBack={jest.fn()}
      onFlash={jest.fn()}
      onAspect={jest.fn()}
      onHd={jest.fn()}
      onBlur={jest.fn()}
      onLeafGuide={jest.fn()}
      {...overrides}
    />
  );
}

describe('the aspect ratio button', () => {
  test('it is a real button: it receives a press and calls its handler', async () => {
    const onAspect = jest.fn();
    const r = await t.render(topBar({ onAspect }));
    expect(host(r, 'camera-aspect').props.accessibilityRole).toBe('button');
    expect(host(r, 'camera-aspect').props.accessibilityState.disabled).toBe(false);
    await act(async () => {
      touch(r, 'camera-aspect').props.onPress();
    });
    expect(onAspect).toHaveBeenCalledTimes(1);
  });

  test('it shows the SELECTED ratio under the icon, and the label and hint carry it', async () => {
    for (const ratio of ASPECT_RATIOS) {
      const r = await t.render(topBar({ settings: { ...defaultCameraSettings('normal'), aspect: ratio } }));
      expect(textsIn(host(r, 'camera-aspect'))).toEqual([ratio]);
      expect(label(r, 'camera-aspect')).toBe(`Aspect ratio ${ratio}`);
      expect(host(r, 'camera-aspect').props.accessibilityHint).toBe('Changes the shape of the photo');
    }
  });

  test('it is disabled (dimmed and announced) until the camera is ready, and a disabled press does nothing', async () => {
    const onAspect = jest.fn();
    const r = await t.render(topBar({ controlsOn: false, onAspect }));
    expect(host(r, 'camera-aspect').props.accessibilityState.disabled).toBe(true);
    expect(touch(r, 'camera-aspect').props.disabled).toBe(true);
  });

  test('a long press shows the label as a short message, like the other icon controls', async () => {
    const r = await t.render(topBar());
    expect(longTouch(r, 'camera-aspect')).toBeDefined();
  });

  test.each(['en', 'si', 'ta'] as const)('%s: label with the ratio, hint, and the caption digits stay the same', async lang => {
    await setLang(lang);
    const camera = LOCALES[lang].camera;
    for (const ratio of ASPECT_RATIOS) {
      const r = await t.render(topBar({ settings: { ...defaultCameraSettings('normal'), aspect: ratio } }));
      expect(label(r, 'camera-aspect')).toBe(fill(camera.aspectLabelValue, { ratio }));
      expect(host(r, 'camera-aspect').props.accessibilityHint).toBe(camera.aspectHint);
      expect(textsIn(host(r, 'camera-aspect'))).toEqual([ratio]);
    }
  });

  test('the Sinhala and Tamil texts are in their own scripts, and the new keys have matching placeholders', () => {
    expect(LOCALES.si.camera.aspectLabelValue).toMatch(/[඀-෿]/);
    expect(LOCALES.si.camera.aspectHint).toMatch(/[඀-෿]/);
    expect(LOCALES.ta.camera.aspectLabelValue).toMatch(/[஀-௿]/);
    expect(LOCALES.ta.camera.aspectHint).toMatch(/[஀-௿]/);
    for (const lang of ['en', 'si', 'ta'] as const) {
      expect(LOCALES[lang].camera.aspectLabelValue.match(/\{\{\s*\w+\s*\}\}/g)).toEqual(['{{ratio}}']);
    }
  });

  test('its layout is unchanged: same 44 dp circle, same border and position in the row as before, in all three languages', async () => {
    const seen: string[] = [];
    for (const lang of ['en', 'si', 'ta']) {
      await setLang(lang);
      const r = await t.render(topBar());
      const s = StyleSheet.flatten(host(r, 'camera-aspect').props.style) as Record<string, unknown>;
      expect([s.width, s.height]).toEqual([44, 44]);
      seen.push(JSON.stringify(s));
    }
    expect(new Set(seen).size).toBe(1);
  });
});

// ---- the screen: selection, label update, native output ---------------------------------------------------------------
const authorizedPort = () => ({ getInfo: () => ({ status: 'authorized' as const }), request: async () => ({ status: 'authorized' as const }) });
const appState = { current: () => 'active', subscribe: () => () => undefined };

async function renderCamera(): Promise<Renderer> {
  const r = await t.render(
    <CameraScreen
      mode="normal"
      photoCount={0}
      retaking={false}
      screenFocused
      onBack={jest.fn()}
      sessionOptions={{ permissionPort: authorizedPort() as never, appState }}
    />,
  );
  await act(async () => {
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
  });
  return r;
}
const startPreview = () =>
  act(async () => {
    __mock.lastCamera().onStarted();
  });
const press = async (r: Renderer, id: string) => {
  const node = touch(r, id);
  if (node.props.disabled) return;
  await act(async () => {
    node.props.onPress();
  });
};
const lastTarget = () => __mock.state.photoOutputOptions[__mock.state.photoOutputOptions.length - 1].targetResolution;

describe('the aspect ratio on the camera screen', () => {
  test('before the camera is ready the control is disabled and a tap changes nothing', async () => {
    const r = await renderCamera();
    expect(host(r, 'camera-aspect').props.accessibilityState.disabled).toBe(true);
    await press(r, 'camera-aspect');
    expect(textsIn(host(r, 'camera-aspect'))).toEqual(['4:3']);
  });

  test('once ready, tapping selects 16:9 and the displayed ratio, label and hint update; tapping again returns to 4:3', async () => {
    const r = await renderCamera();
    await startPreview();
    expect(host(r, 'camera-aspect').props.accessibilityState.disabled).toBe(false);
    expect(textsIn(host(r, 'camera-aspect'))).toEqual(['4:3']);
    expect(label(r, 'camera-aspect')).toBe('Aspect ratio 4:3');

    await press(r, 'camera-aspect');
    expect(textsIn(host(r, 'camera-aspect'))).toEqual(['16:9']);
    expect(label(r, 'camera-aspect')).toBe('Aspect ratio 16:9');

    await press(r, 'camera-aspect');
    expect(textsIn(host(r, 'camera-aspect'))).toEqual(['4:3']);
    expect(label(r, 'camera-aspect')).toBe('Aspect ratio 4:3');
  });

  test('the selected ratio reaches the NATIVE PHOTO OUTPUT: 4:3 by default, 16:9 after a tap, back to 4:3 after another', async () => {
    const r = await renderCamera();
    await startPreview();
    expect(lastTarget()).toEqual({ width: 2048, height: 1536 }); // the default target, unchanged
    await press(r, 'camera-aspect');
    expect(lastTarget()).toEqual({ width: 2048, height: 1152 });
    expect(__mock.lastCamera().outputs).toHaveLength(1); // the camera is given the (new) photo output
    await press(r, 'camera-aspect');
    expect(lastTarget()).toEqual({ width: 2048, height: 1536 });
  });

  test('changing the ratio does not stop the camera or break the preview: the preview stays mounted and active, and zoom is re-applied after it restarts', async () => {
    const r = await renderCamera();
    await startPreview();
    await press(r, 'camera-zoom-2');
    await press(r, 'camera-aspect');
    expect(has(r, 'camera-screen')).toBe(true);
    expect(has(r, 'camera-unavailable')).toBe(false);
    expect(__mock.lastCamera().isActive).toBe(true);
    // the library reports the restart: the preview is ready again and the chosen zoom is still selected
    await startPreview();
    expect(__mock.lastCamera().zoom).toBe(2);
    expect(textsIn(host(r, 'camera-aspect'))).toEqual(['16:9']);
  });

  test('the capture controller stays registered after a ratio change (a capture is still possible)', async () => {
    const r = await renderCamera();
    await startPreview();
    await press(r, 'camera-aspect');
    const { hasCaptureController } = require('../../../services/camera/captureControllerRegistry') as typeof import('../../../services/camera/captureControllerRegistry');
    expect(hasCaptureController()).toBe(true);
  });

  test.each(['si', 'ta'] as const)('%s: the control works the same and its label follows the ratio', async lang => {
    await setLang(lang);
    const camera = LOCALES[lang].camera;
    const r = await renderCamera();
    await startPreview();
    await press(r, 'camera-aspect');
    expect(label(r, 'camera-aspect')).toBe(fill(camera.aspectLabelValue, { ratio: '16:9' }));
    expect(textsIn(host(r, 'camera-aspect'))).toEqual(['16:9']);
    expect(lastTarget()).toEqual({ width: 2048, height: 1152 });
  });
});

// ---- no regression to the other controls ------------------------------------------------------------------------------------
describe('flash, HD, blur and the guide still work, independently of the ratio', () => {
  test('each toggles as before, the ratio keeps its value, and the zoom and the other controls are untouched', async () => {
    const r = await renderCamera();
    await startPreview();
    await press(r, 'camera-aspect'); // 16:9
    await press(r, 'camera-flash');
    expect(label(r, 'camera-flash')).toBe('Flash On');
    await press(r, 'camera-hd');
    expect(label(r, 'camera-hd')).toBe('HD On');
    await press(r, 'camera-blur');
    expect(label(r, 'camera-blur')).toBe('Blur On');
    await press(r, 'camera-leaf');
    expect(label(r, 'camera-leaf')).toBe('Leaf guide On');
    expect(textsIn(host(r, 'camera-aspect'))).toEqual(['16:9']);
    // HD is on: the photo target is the HD long edge at 16:9 (HD off would be 2048 x 1152).
    expect(lastTarget()).toEqual({ width: 4000, height: 2250 });
    // and the reverse: flipping the ratio keeps the others
    await press(r, 'camera-aspect');
    expect(label(r, 'camera-flash')).toBe('Flash On');
    expect(label(r, 'camera-hd')).toBe('HD On');
    expect(label(r, 'camera-blur')).toBe('Blur On');
    expect(label(r, 'camera-leaf')).toBe('Leaf guide On');
  });

  test('HD and Blur are still NOT passed to the library as props: HD only changes the photo target resolution', async () => {
    const r = await renderCamera();
    await startPreview();
    await press(r, 'camera-aspect');
    await press(r, 'camera-hd');
    await press(r, 'camera-blur');
    const camera = __mock.lastCamera();
    expect('hd' in camera || 'blur' in camera || 'aspect' in camera).toBe(false);
    for (const options of __mock.state.photoOutputOptions) {
      expect('hd' in options || 'blur' in options || 'aspect' in options).toBe(false);
      expect(Object.keys(options).sort()).toEqual(['containerFormat', 'quality', 'targetResolution']);
    }
  });
});

// ---- the reconfiguration lifecycle (the "Camera unavailable" regression) ----------------------------------------------------
// ROOT CAUSE: changing the ratio gives the photo output a new target resolution, so the library creates a NEW output, unbinds
// the session and rebinds it with a NEW controller. The native session does NOT report a stop for the camera it replaced, so the
// surface's "started" zoom gate stayed true, the new controller received `zoom` while its camera was not open yet, CameraX
// cancelled it ("Camera is not active"), the library reported that through `onError`, and the screen showed "Camera unavailable".
// The strict mock below behaves like the library in exactly these respects.
describe('changing the ratio reconfigures the camera without a "Camera unavailable"', () => {
  const open = () =>
    act(async () => {
      __mock.open();
    });
  const lastCamera = () => __mock.lastCamera();

  beforeEach(() => __mock.strictZoom(true));

  test('camera starts, 16:9 is selected, the session reconfigures, the camera reopens: no error, preview ready, zoom re-applied', async () => {
    const r = await renderCamera();
    await open();
    await press(r, 'camera-zoom-2');
    expect(lastCamera().zoom).toBe(2);
    await press(r, 'camera-aspect');
    expect(lastTarget()).toEqual({ width: 2048, height: 1152 });
    // the reconfigured session has a new output and withholds the zoom until it has reopened
    expect(lastCamera().zoom).toBeUndefined();
    expect(__mock.state.zoomErrors).toBe(0);
    expect(has(r, 'camera-unavailable')).toBe(false);
    expect(has(r, 'camera-screen')).toBe(true);
    await open();
    expect(lastCamera().zoom).toBe(2);
    expect(__mock.state.zoomErrors).toBe(0);
    expect(has(r, 'camera-unavailable')).toBe(false);
    expect(host(r, 'camera-aspect').props.accessibilityState.disabled).toBe(false);
  });

  test('a temporary onStopped during the reconfiguration is not a failure, and the restart brings the camera back', async () => {
    const r = await renderCamera();
    await open();
    await press(r, 'camera-aspect');
    await act(async () => {
      lastCamera().onStopped();
    });
    expect(has(r, 'camera-unavailable')).toBe(false);
    await open();
    expect(has(r, 'camera-unavailable')).toBe(false);
    expect(host(r, 'camera-aspect').props.accessibilityState.disabled).toBe(false);
  });

  test('capture works in 16:9 and again after switching back to 4:3', async () => {
    __mock.state.photoOutput.capturePhotoToFile.mockResolvedValue({ filePath: '/tmp/x.jpg', width: 2048, height: 1152, orientation: 'up', isMirrored: false });
    const { requestRawCapture } = require('../../../services/camera/captureControllerRegistry') as typeof import('../../../services/camera/captureControllerRegistry');
    const r = await renderCamera();
    await open();
    await press(r, 'camera-aspect');
    await open();
    const shot16 = await requestRawCapture({ flash: 'off' } as never);
    expect(shot16.kind).toBe('captured');
    await press(r, 'camera-aspect');
    expect(lastTarget()).toEqual({ width: 2048, height: 1536 });
    await open();
    const shot43 = await requestRawCapture({ flash: 'off' } as never);
    expect(shot43.kind).toBe('captured');
    expect(__mock.state.photoOutput.capturePhotoToFile).toHaveBeenCalledTimes(2);
  });

  test('repeated switching never sticks: every restart is ready again and no zoom is ever applied to an unopened camera', async () => {
    const r = await renderCamera();
    await open();
    await press(r, 'camera-zoom-2');
    for (let i = 0; i < 6; i += 1) {
      await press(r, 'camera-aspect');
      expect(has(r, 'camera-unavailable')).toBe(false);
      await open();
      expect(lastCamera().zoom).toBe(2);
    }
    expect(textsIn(host(r, 'camera-aspect'))).toEqual(['4:3']);
    expect(__mock.state.zoomErrors).toBe(0);
    expect(has(r, 'camera-unavailable')).toBe(false);
  });

  test('a rapid double tap (16:9 then 4:3 before the camera reopens) also ends ready', async () => {
    const r = await renderCamera();
    await open();
    await press(r, 'camera-aspect');
    await press(r, 'camera-aspect'); // controls are still enabled (the screen state says started)
    await open();
    expect(__mock.state.zoomErrors).toBe(0);
    expect(has(r, 'camera-unavailable')).toBe(false);
  });

  test('GENUINE errors are still reported: a library error after a ratio change shows "Camera unavailable"', async () => {
    const r = await renderCamera();
    await open();
    await press(r, 'camera-aspect');
    await open();
    await act(async () => {
      lastCamera().onError(new Error('Stream configuration failed'));
    });
    expect(has(r, 'camera-unavailable')).toBe(true);
  });

  test('a camera that never restarts after the change still ends in the start-wait error (the failure is not hidden)', async () => {
    jest.useFakeTimers();
    try {
      const r = await renderCamera();
      await open();
      await press(r, 'camera-aspect');
      await act(async () => {
        lastCamera().onStopped();
      });
      await act(async () => {
        jest.advanceTimersByTime(10500);
      });
      expect(has(r, 'camera-unavailable')).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
