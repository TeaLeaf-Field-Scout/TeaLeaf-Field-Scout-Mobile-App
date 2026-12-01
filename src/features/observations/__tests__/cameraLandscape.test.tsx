/**
 * @format
 * The camera screen in landscape (UI completion): the zoom levels, photos, shutter and Preview move to a side panel and the top
 * controls keep clear of it. Portrait is unchanged. React Test Renderer has no layout engine, so the geometry is asserted from the
 * style values and from which container each control sits in. Nothing here uses a camera or a device.
 */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import '../../../i18n';
import { createTestRenderer } from '../../../../test-utils/render';
import { CameraScreen } from '../camera/CameraScreen';
import { resetCaptureControllerForTests } from '../../../services/camera/captureControllerRegistry';
import { resetCameraNativeLoadersForTests } from '../../../services/camera/loadCameraNative';

jest.setTimeout(30000);

const act = ReactTestRenderer.act;
const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;
type Node = ReactTestRenderer.ReactTestInstance;

const port = () => ({ getInfo: () => ({ status: 'authorized' as const }), request: async () => ({ status: 'authorized' as const }) });
const appState = { current: () => 'active', subscribe: () => () => undefined };

const setWindow = (width: number, height: number) =>
  jest.spyOn(Dimensions, 'get').mockImplementation(((name: string) => ({ width, height, scale: 1, fontScale: 1, ...(name === 'screen' ? {} : {}) })) as never);

async function renderCamera(over: { onCapture?: jest.Mock; onPreview?: () => void; onOpenPhotos?: () => void } = {}): Promise<Renderer> {
  const r = await t.render(
    <CameraScreen
      mode="specialized"
      photoCount={2}
      retaking={false}
      screenFocused
      onBack={jest.fn()}
      onCapture={over.onCapture}
      onPreview={over.onPreview ?? jest.fn()}
      onOpenPhotos={over.onOpenPhotos ?? jest.fn()}
      sessionOptions={{ permissionPort: port() as never, appState }}
    />,
  );
  await act(async () => {
    for (let i = 0; i < 4; i += 1) {
      await Promise.resolve();
    }
  });
  return r;
}

const host = (r: Renderer, id: string): Node => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0];
  if (!found) throw new Error(`no host element ${id}`);
  return found;
};
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const style = (node: Node) => (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, number | string | undefined>;
const inside = (node: Node, id: string) => node.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;

beforeEach(() => {
  resetCaptureControllerForTests();
  resetCameraNativeLoadersForTests();
});
afterEach(async () => {
  await t.unmountAll();
  jest.restoreAllMocks();
});

describe('portrait is unchanged', () => {
  test('the controls are one band under the preview, the zoom levels are a row, and there is no side panel', async () => {
    setWindow(360, 800);
    const r = await renderCamera();
    expect(has(r, 'camera-bottom-panel')).toBe(true);
    expect(has(r, 'camera-side-panel')).toBe(false);
    expect(style(host(r, 'camera-bottom-bar')).flexDirection).toBe('row');
    expect(style(host(r, 'camera-zoom')).flexDirection).toBe('row');
    expect(style(host(r, 'camera-bottom-panel')).bottom).toBe(0);
  });
});

describe('landscape', () => {
  const LANDSCAPE: [number, number][] = [
    [800, 360],
    [640, 360],
    [900, 412],
  ];

  test.each(LANDSCAPE)('%ix%i: the zoom levels, photos, shutter and Preview are stacked in a side panel on the right', async (w, h) => {
    setWindow(w, h);
    const r = await renderCamera();
    const panel = host(r, 'camera-side-panel');
    expect(has(r, 'camera-bottom-panel')).toBe(false);
    expect(style(panel)).toMatchObject({ position: 'absolute', top: 0, bottom: 0, right: 0 });
    expect(style(panel).width as number).toBeGreaterThanOrEqual(104);
    for (const id of ['camera-zoom', 'camera-bottom-bar', 'camera-shutter', 'camera-thumbnail', 'camera-preview-button']) {
      expect(inside(panel, id)).toBe(true);
    }
    expect(style(host(r, 'camera-bottom-bar')).flexDirection).toBe('column');
    expect(style(host(r, 'camera-zoom')).flexDirection).toBe('column');
  });

  test('the top controls (back, mode, and the five settings) stay outside the side panel and keep clear of it', async () => {
    setWindow(800, 360);
    const r = await renderCamera();
    const panel = host(r, 'camera-side-panel');
    for (const id of ['camera-back', 'camera-flash', 'camera-aspect', 'camera-hd', 'camera-blur', 'camera-leaf']) {
      expect(has(r, id)).toBe(true);
      expect(inside(panel, id)).toBe(false);
    }
    const topBar = r.root.findAll(n => typeof n.type === 'string' && style(n).position === 'absolute' && style(n).top === 0 && style(n).left === 0 && style(n).right === 0 && style(n).paddingRight !== undefined && (style(n).paddingRight as number) > 16)[0];
    expect(topBar).toBeTruthy();
    expect(style(topBar).paddingRight as number).toBeGreaterThanOrEqual(16 + (style(panel).width as number));
  });

  test('the shutter still captures, the thumbnail still opens the photos, and Preview still works', async () => {
    setWindow(800, 360);
    const onCapture = jest.fn(async () => true);
    const onOpenPhotos = jest.fn();
    const onPreview = jest.fn();
    const r = await renderCamera({ onCapture, onOpenPhotos, onPreview });
    await act(async () => {
      r.root.findAll(n => n.props.testID === 'camera-shutter' && typeof n.props.onPress === 'function')[0].props.onPress({});
    });
    expect(onCapture).toHaveBeenCalledTimes(1);
    await act(async () => {
      r.root.findAll(n => n.props.testID === 'camera-thumbnail' && typeof n.props.onPress === 'function')[0].props.onPress({});
      r.root.findAll(n => n.props.testID === 'camera-preview-button' && typeof n.props.onPress === 'function')[0].props.onPress({});
    });
    expect(onOpenPhotos).toHaveBeenCalledTimes(1);
    expect(onPreview).toHaveBeenCalledTimes(1);
  });

  test('every control keeps its size and its accessibility role in landscape', async () => {
    setWindow(800, 360);
    const r = await renderCamera();
    expect(host(r, 'camera-shutter').props.accessibilityRole).toBe('button');
    expect(style(host(r, 'camera-shutter')).width).toBe(72);
    expect(host(r, 'camera-zoom').props.accessibilityRole).toBe('radiogroup');
    expect(host(r, 'camera-back').props.accessibilityRole).toBe('button');
  });

  test('rotating back to portrait restores the bottom band', async () => {
    setWindow(800, 360);
    const r = await renderCamera();
    expect(has(r, 'camera-side-panel')).toBe(true);
    // A rotation: the window size changes and React Native reports it through the Dimensions change event.
    setWindow(360, 800);
    await act(async () => {
      (Dimensions as unknown as { set: (dims: object) => void }).set({
        window: { width: 360, height: 800, scale: 1, fontScale: 1 },
        screen: { width: 360, height: 800, scale: 1, fontScale: 1 },
      });
    });
    expect(has(r, 'camera-bottom-panel')).toBe(true);
    expect(has(r, 'camera-side-panel')).toBe(false);
  });
});
