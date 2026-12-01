/**
 * @format
 * BUG-01 safety net: when the photo that was actually saved does not have the aspect ratio that was selected, the camera says so
 * honestly (with the real saved size). Nothing is cropped or changed. The check compares the REAL width and height of the saved
 * photo, after a successful delivery only.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { createTestRenderer } from '../../../../test-utils/render';
import type { CameraCaptureHandler, CameraCaptureHandlerDeps } from '../../../services/camera/cameraCaptureHandler';
import type { StagedPhotoMetadata } from '../../../services/camera/photoMetadata';
import { resetPhotoMetadataStoreForTests } from '../../../services/camera/photoMetadataStore';
import { resetCaptureControllerForTests } from '../../../services/camera/captureControllerRegistry';
import { resetCameraNativeLoadersForTests } from '../../../services/camera/loadCameraNative';
import { CameraScreen } from '../camera/CameraScreen';
import { stopSessionPhotoCleanupForTests } from '../camera/cameraCaptureSink';
import { useCameraCapture } from '../camera/useCameraCapture';
import type { AspectMismatch, CameraCapture } from '../camera/useCameraCapture';
import { resetCaptureSession, startCaptureSession } from '../capture/useCaptureSession';

jest.setTimeout(30000);
const { __mock } = require('react-native-vision-camera');
const act = ReactTestRenderer.act;
const t = createTestRenderer();
type R = ReactTestRenderer.ReactTestRenderer;

// ---- the hook ---------------------------------------------------------------------------------------------------------------
const photo = (id: string, width: number, height: number): StagedPhotoMetadata => ({
  id,
  uri: `file:///data/user/0/app/files/photos/staging/${id}.jpg`,
  width,
  height,
  sizeBytes: 30,
  mimeType: 'image/jpeg',
  capturedAt: '2026-11-22T12:00:00.000Z',
  orientation: null,
  isMirrored: null,
  flash: 'auto',
});

function setupHook() {
  let deps!: CameraCaptureHandlerDeps;
  const next = { current: photo('p1', 1440, 1920), deliver: true };
  const createHandler = (d: CameraCaptureHandlerDeps): CameraCaptureHandler => {
    deps = d;
    return {
      capture: jest.fn(),
      captureAndDeliver: jest.fn(),
      handleCapture: jest.fn(async () => {
        if (!next.deliver) return false;
        await deps.onPhotoCaptured?.(next.current);
        return true;
      }),
      cancel: jest.fn(),
      dispose: jest.fn(),
      isBusy: jest.fn(() => false),
    } as unknown as CameraCaptureHandler;
  };
  const out: { current: CameraCapture | null } = { current: null };
  const appState = { current: () => 'active', subscribe: () => () => undefined };
  function Harness() {
    out.current = useCameraCapture({ screenFocused: true, createHandler, appState, sweepTemps: async () => 0 });
    return null;
  }
  return { out, next, Harness };
}

let counter = 0;
async function capture(s: ReturnType<typeof setupHook>, aspect: '4:3' | '16:9' | undefined, size: [number, number], deliver = true) {
  counter += 1;
  s.next.current = photo(`p${counter}`, size[0], size[1]);
  s.next.deliver = deliver;
  let result: boolean | undefined;
  await act(async () => {
    result = await s.out.current?.onCapture?.({ flash: 'off', aspect });
  });
  return result;
}

describe('useCameraCapture: aspectMismatch', () => {
  let renderer: R;
  const s = setupHook();
  beforeEach(async () => {
    counter = 0;
    resetCaptureSession();
    resetPhotoMetadataStoreForTests();
    startCaptureSession();
    await act(async () => {
      renderer = ReactTestRenderer.create(<s.Harness />);
    });
  });
  afterEach(async () => {
    await act(async () => renderer.unmount());
    stopSessionPhotoCleanupForTests();
    resetCaptureSession();
  });

  test('the measured BUG-01 case: 16:9 selected, a 2448 x 3264 photo saved -> a mismatch with the real size', async () => {
    expect(await capture(s, '16:9', [2448, 3264])).toBe(true);
    expect(s.out.current?.aspectMismatch).toEqual({ requested: '16:9', width: 2448, height: 3264 });
  });

  test('a photo with the selected ratio (either orientation, hardware 1088) is not a mismatch', async () => {
    await capture(s, '16:9', [1088, 1920]);
    expect(s.out.current?.aspectMismatch).toBeNull();
    await capture(s, '4:3', [1440, 1920]);
    expect(s.out.current?.aspectMismatch).toBeNull();
    await capture(s, '4:3', [3264, 2448]);
    expect(s.out.current?.aspectMismatch).toBeNull();
  });

  test('a new capture clears an earlier mismatch before it knows its own result', async () => {
    await capture(s, '16:9', [2448, 3264]);
    expect(s.out.current?.aspectMismatch).not.toBeNull();
    await capture(s, '16:9', [1088, 1920]);
    expect(s.out.current?.aspectMismatch).toBeNull();
  });

  test('a capture that fails reports no mismatch, and a request without an aspect is never judged', async () => {
    expect(await capture(s, '16:9', [2448, 3264], false)).toBe(false);
    expect(s.out.current?.aspectMismatch).toBeNull();
    await capture(s, undefined, [2448, 3264]);
    expect(s.out.current?.aspectMismatch).toBeNull();
  });
});

// ---- the screen --------------------------------------------------------------------------------------------------------------
const authorizedPort = () => ({ getInfo: () => ({ status: 'authorized' as const }), request: async () => ({ status: 'authorized' as const }) });
const appStateSource = { current: () => 'active', subscribe: () => () => undefined };
const has = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const textsIn = (r: R, id: string) =>
  r.root
    .findAll(n => n.props.testID === id && typeof n.type === 'string')[0]
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));

async function renderCamera(aspectMismatch: AspectMismatch | null): Promise<R> {
  const r = await t.render(
    <CameraScreen
      mode="normal"
      photoCount={1}
      retaking={false}
      screenFocused
      onBack={jest.fn()}
      aspectMismatch={aspectMismatch}
      sessionOptions={{ permissionPort: authorizedPort() as never, appState: appStateSource }}
    />,
  );
  await act(async () => {
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
  });
  return r;
}

describe('the camera screen warning', () => {
  beforeEach(async () => {
    __mock.reset();
    resetCaptureControllerForTests();
    resetCameraNativeLoadersForTests();
    await act(async () => {
      await i18n.changeLanguage('en');
    });
  });
  afterEach(async () => {
    await t.unmountAll();
  });

  test('nothing is shown without a mismatch', async () => {
    expect(has(await renderCamera(null), 'camera-aspect-warning')).toBe(false);
  });

  test('a mismatch for the selected ratio is shown, with the requested ratio and the real saved size', async () => {
    const r = await renderCamera({ requested: '4:3', width: 1088, height: 1920 }); // the screen starts at 4:3
    expect(has(r, 'camera-aspect-warning')).toBe(true);
    expect(textsIn(r, 'camera-aspect-warning').join(' ')).toBe(
      en.camera.aspectMismatch.replace('{{width}}', '1088').replace('{{height}}', '1920').replace('{{requested}}', '4:3'),
    );
    expect(r.root.findAll(n => n.props.testID === 'camera-aspect-warning')[0].props.accessibilityRole).toBe('alert');
  });

  test('it is hidden once the worker changes the ratio (it no longer applies), and the control still works', async () => {
    const r = await renderCamera({ requested: '4:3', width: 1088, height: 1920 });
    await act(async () => {
      __mock.lastCamera().onStarted();
    });
    await act(async () => {
      r.root.findAll(n => n.props.testID === 'camera-aspect' && typeof n.props.onPress === 'function')[0].props.onPress();
    });
    expect(has(r, 'camera-aspect-warning')).toBe(false);
  });

  test('a mismatch for another ratio than the selected one is not shown', async () => {
    expect(has(await renderCamera({ requested: '16:9', width: 2448, height: 3264 }), 'camera-aspect-warning')).toBe(false);
  });

  test('English, Sinhala and Tamil have the message with the same three placeholders', () => {
    for (const locale of [en, si, ta]) {
      expect((locale.camera.aspectMismatch.match(/\{\{\s*\w+\s*\}\}/g) ?? []).sort()).toEqual(['{{height}}', '{{requested}}', '{{width}}']);
    }
    expect(si.camera.aspectMismatch).toMatch(/[඀-෿]/);
    expect(ta.camera.aspectMismatch).toMatch(/[஀-௿]/);
  });
});
