/**
 * @format
 * C6.8 UX: the full-screen photo viewer, as a component and inside the review screen. It is read only: it shows the selected photo,
 * closes with its button or the Android Back button, and never changes the selection, the photos or any file.
 */
import React from 'react';
import { Dimensions, Image, Modal, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { CapturedPhotosScreen } from '../camera/CapturedPhotosScreen';
import type { CapturedPhotosScreenProps } from '../camera/CapturedPhotosScreen';
import { FULLSCREEN_ZOOM_FACTOR, PhotoFullScreenViewer } from '../camera/PhotoFullScreenViewer';
import type { ReviewPhoto } from '../camera/capturedPhotosModel';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), addListener: jest.fn() }),
}));

jest.setTimeout(30000);
type R = ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const mounted: R[] = [];
/** Changing the language re-renders mounted components, so it happens inside act. */
const setLang = (lang: string) =>
  act(async () => {
    await i18n.changeLanguage(lang);
  });

const photo = (n: number): ReviewPhoto => ({ id: `p${n}`, uri: `file:///data/user/0/app/files/photos/staging/p${n}.jpg` });
const photos = (count: number) => Array.from({ length: count }, (_, i) => photo(i + 1));

async function render(element: React.ReactElement): Promise<R> {
  let renderer!: R;
  await act(async () => {
    renderer = ReactTestRenderer.create(<SafeAreaProvider>{element}</SafeAreaProvider>);
  });
  mounted.push(renderer);
  return renderer;
}
async function update(r: R, element: React.ReactElement) {
  await act(async () => {
    r.update(<SafeAreaProvider>{element}</SafeAreaProvider>);
  });
}

const host = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
const has = (r: R, id: string) => host(r, id).length > 0;
const pressable = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const press = async (r: R, id: string) => {
  await act(async () => {
    pressable(r, id).props.onPress();
  });
};
const viewerImage = (r: R) => r.root.findAll(n => n.props.testID === 'photo-viewer-image' && n.type === Image)[0];

beforeEach(async () => {
  await setLang('en');
});
afterEach(async () => {
  await act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
  });
});

function viewer(overrides: Partial<React.ComponentProps<typeof PhotoFullScreenViewer>> = {}) {
  return <PhotoFullScreenViewer visible photo={photo(2)} photoLabel="Photo 2 of 3" onClose={jest.fn()} {...overrides} />;
}

describe('the viewer component', () => {
  test('nothing is rendered or decoded while it is closed, or when there is no photo', async () => {
    const closed = await render(viewer({ visible: false }));
    expect(closed.root.findAllByType(Modal)).toHaveLength(0);
    expect(closed.root.findAllByType(Image)).toHaveLength(0);
    const none = await render(viewer({ photo: undefined }));
    expect(none.root.findAllByType(Modal)).toHaveLength(0);
  });

  test('open: the photo is shown WHOLE (contain), as stored (no transform), with a downscaled decode and the photo label', async () => {
    const r = await render(viewer());
    expect(r.root.findAllByType(Modal)).toHaveLength(1);
    const image = viewerImage(r);
    expect(image.props.source).toEqual({ uri: photo(2).uri });
    expect(image.props.resizeMode).toBe('contain');
    expect(image.props.resizeMethod).toBe('resize');
    expect(image.props.accessibilityLabel).toBe('Photo 2 of 3');
    expect((StyleSheet.flatten(image.props.style) as Record<string, unknown>).transform).toBeUndefined();
  });

  test('an obvious close button (labelled) closes it', async () => {
    const onClose = jest.fn();
    const r = await render(viewer({ onClose }));
    expect(host(r, 'photo-viewer-close')[0].props.accessibilityLabel).toBe('Close full screen');
    expect(host(r, 'photo-viewer-close')[0].props.accessibilityRole).toBe('button');
    await press(r, 'photo-viewer-close');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('the Android Back button (the modal\'s onRequestClose) closes it', async () => {
    const onClose = jest.fn();
    const r = await render(viewer({ onClose }));
    await act(async () => {
      r.root.findByType(Modal).props.onRequestClose();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('zoom: fit to the screen first; the zoom button shows it 2.5 times wider inside a two-way scroll area; again to fit', async () => {
    const r = await render(viewer());
    const screenWidth = Dimensions.get('window').width;
    expect(has(r, 'photo-viewer-scroll')).toBe(false);
    expect(host(r, 'photo-viewer-zoom')[0].props.accessibilityLabel).toBe('Zoom in');
    expect(host(r, 'photo-viewer-zoom')[0].props.accessibilityState.selected).toBe(false);

    await press(r, 'photo-viewer-zoom');
    expect(has(r, 'photo-viewer-scroll')).toBe(true);
    const zoomed = StyleSheet.flatten(viewerImage(r).props.style) as { width: number; height: number };
    expect(zoomed.width).toBeCloseTo(screenWidth * FULLSCREEN_ZOOM_FACTOR);
    expect(zoomed.height).toBeCloseTo((screenWidth * FULLSCREEN_ZOOM_FACTOR) / (3 / 4)); // portrait 3:4 until the real size is known
    expect(host(r, 'photo-viewer-zoom')[0].props.accessibilityLabel).toBe('Fit to screen');
    expect(host(r, 'photo-viewer-zoom')[0].props.accessibilityState.selected).toBe(true);
    expect(r.root.findAllByType(Image)).toHaveLength(1); // still ONE image decoded

    await press(r, 'photo-viewer-zoom');
    expect(has(r, 'photo-viewer-scroll')).toBe(false);
  });

  test('the zoomed size follows the real photo size once it has loaded', async () => {
    const r = await render(viewer());
    await act(async () => {
      viewerImage(r).props.onLoad({ nativeEvent: { source: { width: 1920, height: 1440, uri: 'x' } } });
    });
    await press(r, 'photo-viewer-zoom');
    const zoomed = StyleSheet.flatten(viewerImage(r).props.style) as { width: number; height: number };
    expect(zoomed.width / zoomed.height).toBeCloseTo(1920 / 1440);
  });

  test('a photo that cannot be shown gives "Photo unavailable", no zoom button, and the close button still works', async () => {
    const onClose = jest.fn();
    const r = await render(viewer({ onClose }));
    await act(async () => {
      viewerImage(r).props.onError();
    });
    expect(has(r, 'photo-viewer-unavailable')).toBe(true);
    expect(has(r, 'photo-viewer-zoom')).toBe(false);
    await press(r, 'photo-viewer-close');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('a different photo always opens fitted, not zoomed', async () => {
    const r = await render(viewer());
    await press(r, 'photo-viewer-zoom');
    expect(has(r, 'photo-viewer-scroll')).toBe(true);
    await update(r, viewer({ photo: photo(3), photoLabel: 'Photo 3 of 3' }));
    expect(has(r, 'photo-viewer-scroll')).toBe(false);
    expect(viewerImage(r).props.source).toEqual({ uri: photo(3).uri });
  });

  test.each(['en', 'si', 'ta'] as const)('%s: the viewer buttons use the translated labels', async lang => {
    await setLang(lang);
    const locale = { en, si, ta }[lang].photoPreview;
    const r = await render(viewer());
    expect(host(r, 'photo-viewer-close')[0].props.accessibilityLabel).toBe(locale.fullscreenClose);
    expect(host(r, 'photo-viewer-zoom')[0].props.accessibilityLabel).toBe(locale.zoomIn);
    await press(r, 'photo-viewer-zoom');
    expect(host(r, 'photo-viewer-zoom')[0].props.accessibilityLabel).toBe(locale.zoomOut);
  });
});

describe('the viewer inside the review screen', () => {
  function makeProps(overrides: Partial<CapturedPhotosScreenProps> = {}) {
    return {
      photos: photos(3),
      selection: { index: 1, id: 'p2' },
      busy: false,
      onCheckQuality: jest.fn(),
      onSelect: jest.fn(),
      onRetake: jest.fn(),
      onRemoveConfirmed: jest.fn(),
      onAddMore: jest.fn(),
      onBack: jest.fn(),
      ...overrides,
    };
  }
  const callbacks = (p: ReturnType<typeof makeProps>) => [p.onSelect, p.onRetake, p.onRemoveConfirmed, p.onAddMore, p.onBack];

  test('a small expand icon sits on the large photo, labelled in the current language', async () => {
    const r = await render(<CapturedPhotosScreen {...makeProps()} />);
    expect(has(r, 'photo-preview-fullscreen')).toBe(true);
    expect(host(r, 'photo-preview-fullscreen')[0].props.accessibilityLabel).toBe('View full screen');
    expect(host(r, 'photo-preview-fullscreen')[0].props.accessibilityRole).toBe('button');
    expect(has(r, 'photo-viewer')).toBe(false); // closed by default
    await setLang('ta');
    const ta2 = await render(<CapturedPhotosScreen {...makeProps()} />);
    expect(host(ta2, 'photo-preview-fullscreen')[0].props.accessibilityLabel).toBe(ta.photoPreview.fullscreen);
  });

  test('tapping it opens the SELECTED photo; closing returns to the same selection; nothing was called or changed', async () => {
    const props = makeProps();
    const r = await render(<CapturedPhotosScreen {...props} />);
    const before = r.root.findAllByType(Image).length;
    await press(r, 'photo-preview-fullscreen');
    expect(has(r, 'photo-viewer')).toBe(true);
    expect(viewerImage(r).props.source).toEqual({ uri: photo(2).uri }); // the selected photo, not the first
    expect(viewerImage(r).props.accessibilityLabel).toBe('Photo 2 of 3');
    expect(r.root.findAllByType(Image).length).toBe(before + 1); // exactly one more image while it is open

    await press(r, 'photo-viewer-close');
    expect(has(r, 'photo-viewer')).toBe(false);
    expect(r.root.findAllByType(Image).length).toBe(before); // released again
    expect(host(r, 'photo-preview-tile-1')[0].props.accessibilityState.selected).toBe(true);
    expect(host(r, 'photo-preview-pager-label')[0].props.children).toContain('2');
    for (const callback of callbacks(props)) expect(callback).not.toHaveBeenCalled();
  });

  test('the Android Back button closes the viewer and stays on the review (the screen\'s own Back is not called)', async () => {
    const props = makeProps();
    const r = await render(<CapturedPhotosScreen {...props} />);
    await press(r, 'photo-preview-fullscreen');
    // The review also holds the (closed) remove dialog's modal; the viewer's is the one that contains the viewer.
    const viewerModal = r.root.findAllByType(Modal).find(modal => modal.findAll(n => n.props.testID === 'photo-viewer').length > 0);
    await act(async () => {
      viewerModal!.props.onRequestClose();
    });
    expect(has(r, 'photo-viewer')).toBe(false);
    expect(has(r, 'photo-preview-screen')).toBe(true);
    expect(props.onBack).not.toHaveBeenCalled();
  });

  test('after selecting another photo the viewer opens THAT photo', async () => {
    const props = makeProps();
    const r = await render(<CapturedPhotosScreen {...props} />);
    await update(r, <CapturedPhotosScreen {...props} selection={{ index: 2, id: 'p3' }} />);
    await press(r, 'photo-preview-fullscreen');
    expect(viewerImage(r).props.source).toEqual({ uri: photo(3).uri });
  });

  test('no expand icon while the selected photo cannot be shown (the placeholder has nothing to enlarge)', async () => {
    const r = await render(<CapturedPhotosScreen {...makeProps()} />);
    const large = r.root.findAll(n => n.props.testID === 'photo-preview-image' && n.type === Image)[0];
    await act(async () => {
      large.props.onError();
    });
    expect(has(r, 'photo-preview-unavailable')).toBe(true);
    expect(has(r, 'photo-preview-fullscreen')).toBe(false);
  });

  test('the viewer is closed with the photo list: if the selected photo disappears while it is open it simply closes', async () => {
    const props = makeProps({ photos: photos(1), selection: { index: 0, id: 'p1' } });
    const r = await render(<CapturedPhotosScreen {...props} />);
    await press(r, 'photo-preview-fullscreen');
    expect(has(r, 'photo-viewer')).toBe(true);
    await update(r, <CapturedPhotosScreen {...props} photos={[]} selection={{ index: 0, id: null }} />);
    expect(has(r, 'photo-viewer')).toBe(false);
  });

  test('thumbnails stay interactive: tapping any thumbnail calls onSelect with its position (T6/T7 behaviour preserved)', async () => {
    const props = makeProps();
    const r = await render(<CapturedPhotosScreen {...props} />);
    for (const position of [0, 2, 1]) {
      await press(r, `photo-preview-tile-${position}`);
    }
    expect((props.onSelect as jest.Mock).mock.calls.map((call: unknown[]) => call[0])).toEqual([0, 2, 1]);
    // every thumbnail decodes at thumbnail size, never the full bitmap
    const tiles = r.root.findAll(n => n.type === Image && n.props.testID === undefined);
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) expect(tile.props.resizeMethod).toBe('resize');
  });
});
