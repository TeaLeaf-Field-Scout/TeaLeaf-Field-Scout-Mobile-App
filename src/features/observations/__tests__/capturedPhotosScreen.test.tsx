/**
 * @format
 * C6.7.2: the "Captured photos (n)" screen and its "Remove this photo?" dialog, as PRESENTATIONAL components: photos and
 * selection in, callbacks out. Navigation, the session and the real removal are covered in
 * `__tests__/cameraPhotoReview.test.tsx` (real navigator).
 *
 * The Sinhala and Tamil texts are PROVISIONAL machine drafts: native-speaker review is pending (also noted in the roadmap).
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { CapturedPhotosInactiveView, CapturedPhotosScreen } from '../camera/CapturedPhotosScreen';
import type { CapturedPhotosScreenProps } from '../camera/CapturedPhotosScreen';
import type { ReviewPhoto } from '../camera/capturedPhotosModel';
import { PHOTO_DISCLOSURES, openDisclosures } from '../../../../test-utils/openDisclosures';

const mockPopTo = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), popTo: mockPopTo, addListener: jest.fn() }),
}));

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

jest.setTimeout(30000);

type R = ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const mounted: R[] = [];

const photo = (n: number): ReviewPhoto => ({ id: `p${n}`, uri: `file:///data/user/0/app/files/photos/staging/p${n}.jpg` });
const photos = (count: number) => Array.from({ length: count }, (_, i) => photo(i + 1));

function makeProps(overrides: Partial<CapturedPhotosScreenProps> = {}) {
  const props = {
    photos: photos(3),
    selection: { index: 0, id: 'p1' },
    busy: false,
    onCheckQuality: jest.fn(),
    onSelect: jest.fn(),
    onRetake: jest.fn(),
    onRemoveConfirmed: jest.fn(),
    onAddMore: jest.fn(),
    onBack: jest.fn(),
    ...overrides,
  };
  return props;
}

async function render(props: CapturedPhotosScreenProps): Promise<R> {
  let renderer!: R;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider>
        <CapturedPhotosScreen {...props} />
      </SafeAreaProvider>,
    );
  });
  mounted.push(renderer);
  await openDisclosures(renderer, ...PHOTO_DISCLOSURES);
  return renderer;
}

const host = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
const has = (r: R, id: string) => host(r, id).length > 0;
const pressable = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const press = async (r: R, id: string) => {
  await act(async () => {
    pressable(r, id).props.onPress();
  });
  await openDisclosures(r, ...PHOTO_DISCLOSURES);
};
const texts = (r: R) =>
  r.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
const state = (r: R, id: string) => host(r, id)[0].props.accessibilityState as { disabled?: boolean; selected?: boolean } | undefined;
const mainImage = (r: R) => host(r, 'photo-preview-image')[0];
const flatten = (style: unknown): Record<string, unknown> => (Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : ((style as Record<string, unknown>) ?? {}));

beforeEach(async () => {
  mockPopTo.mockReset();
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  await act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
  });
  await i18n.changeLanguage('en');
});

// =====================================================================================================================
describe('how many photos', () => {
  test('ZERO photos: the empty state and an "Open camera" button; no pager, no thumbnails, no Retake / Remove', async () => {
    const props = makeProps({ photos: [], selection: { index: 0, id: null } });
    const r = await render(props);
    expect(texts(r)).toContain('Captured photos (0)');
    expect(has(r, 'photo-preview-empty')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.photoPreview.emptyTitle, en.photoPreview.emptyBody]));
    for (const id of ['photo-preview-pager-label', 'photo-preview-strip', 'photo-preview-retake', 'photo-preview-remove', 'photo-preview-image']) {
      expect(has(r, id)).toBe(false);
    }
    await press(r, 'photo-preview-open-camera');
    expect(props.onAddMore).toHaveBeenCalledTimes(1);
  });

  test('ONE photo: "Photo 1 of 1", both pager buttons disabled, one selected thumbnail, the photo is shown', async () => {
    const r = await render(makeProps({ photos: photos(1), selection: { index: 0, id: 'p1' } }));
    expect(texts(r)).toContain('Captured photos (1)');
    expect(texts(r)).toContain('Photo 1 of 1');
    expect(state(r, 'photo-preview-previous')?.disabled).toBe(true);
    expect(state(r, 'photo-preview-next')?.disabled).toBe(true);
    expect(has(r, 'photo-preview-tile-0')).toBe(true);
    expect(has(r, 'photo-preview-tile-1')).toBe(false);
    expect(state(r, 'photo-preview-tile-0')?.selected).toBe(true);
    expect((mainImage(r).props.source as { uri: string }).uri).toBe(photo(1).uri);
  });

  test.each([
    [2, 'Captured photos (2)'],
    [3, 'Captured photos (3)'],
  ])('%i photos: the title count, one thumbnail each, and only the first is selected', async (n, title) => {
    const r = await render(makeProps({ photos: photos(n), selection: { index: 0, id: 'p1' } }));
    expect(texts(r)).toContain(title);
    expect(texts(r)).toContain(`Photo 1 of ${n}`);
    for (let i = 0; i < n; i += 1) {
      expect(has(r, `photo-preview-tile-${i}`)).toBe(true);
      expect(state(r, `photo-preview-tile-${i}`)?.selected).toBe(i === 0);
    }
  });

  test('MANY photos (25, there is no maximum): the title and pager are right, and the strip is virtualised (not every tile is mounted at once)', async () => {
    const r = await render(makeProps({ photos: photos(25), selection: { index: 0, id: 'p1' } }));
    expect(texts(r)).toContain('Captured photos (25)');
    expect(texts(r)).toContain('Photo 1 of 25');
    expect(has(r, 'photo-preview-tile-0')).toBe(true);
    expect(has(r, 'photo-preview-tile-24')).toBe(false); // far beyond the initial window
    const mountedTiles = r.root.findAll(n => typeof n.props.testID === 'string' && /^photo-preview-tile-\d+$/.test(n.props.testID) && typeof n.type === 'string');
    expect(mountedTiles.length).toBeLessThan(25);
    expect(mountedTiles.length).toBeGreaterThan(0);
  });
});

// =====================================================================================================================
describe('selection, the pager and the thumbnail strip', () => {
  test('the selected photo is the one shown large, with its pager number and its selected thumbnail', async () => {
    const r = await render(makeProps({ selection: { index: 1, id: 'p2' } }));
    expect((mainImage(r).props.source as { uri: string }).uri).toBe(photo(2).uri);
    expect(texts(r)).toContain('Photo 2 of 3');
    expect(state(r, 'photo-preview-tile-0')?.selected).toBe(false);
    expect(state(r, 'photo-preview-tile-1')?.selected).toBe(true);
    expect(state(r, 'photo-preview-tile-2')?.selected).toBe(false);
  });

  test('pressing a thumbnail selects THAT photo (onSelect with its position)', async () => {
    const props = makeProps();
    const r = await render(props);
    await press(r, 'photo-preview-tile-2');
    expect(props.onSelect).toHaveBeenCalledWith(2);
    await press(r, 'photo-preview-tile-1');
    expect(props.onSelect).toHaveBeenLastCalledWith(1);
  });

  test('Previous/Next move one photo, and are DISABLED (and do nothing) at the ends', async () => {
    const first = makeProps({ selection: { index: 0, id: 'p1' } });
    const r1 = await render(first);
    expect(state(r1, 'photo-preview-previous')?.disabled).toBe(true);
    expect(state(r1, 'photo-preview-next')?.disabled).toBe(false);
    await press(r1, 'photo-preview-previous'); // pressing a disabled control must not select anything
    expect(first.onSelect).not.toHaveBeenCalled();
    await press(r1, 'photo-preview-next');
    expect(first.onSelect).toHaveBeenCalledWith(1);

    const last = makeProps({ selection: { index: 2, id: 'p3' } });
    const r3 = await render(last);
    expect(state(r3, 'photo-preview-next')?.disabled).toBe(true);
    expect(state(r3, 'photo-preview-previous')?.disabled).toBe(false);
    await press(r3, 'photo-preview-next');
    expect(last.onSelect).not.toHaveBeenCalled();
    await press(r3, 'photo-preview-previous');
    expect(last.onSelect).toHaveBeenCalledWith(1);

    const middle = makeProps({ selection: { index: 1, id: 'p2' } });
    const r2 = await render(middle);
    expect(state(r2, 'photo-preview-previous')?.disabled).toBe(false);
    expect(state(r2, 'photo-preview-next')?.disabled).toBe(false);
    await press(r2, 'photo-preview-previous');
    expect(middle.onSelect).toHaveBeenLastCalledWith(0);
    await press(r2, 'photo-preview-next');
    expect(middle.onSelect).toHaveBeenLastCalledWith(2);
  });

  test('an out-of-range selection index is clamped by the screen\'s own pager, never crashing', async () => {
    const r = await render(makeProps({ selection: { index: 9, id: 'zzz' } }));
    expect(texts(r)).toContain('Photo 3 of 3');
  });
});

// =====================================================================================================================
describe('actions', () => {
  test('Retake, Add more photos and Back call back once each', async () => {
    const props = makeProps();
    const r = await render(props);
    await press(r, 'photo-preview-retake');
    await press(r, 'photo-preview-add-more');
    await press(r, 'app-bar-back');
    expect(props.onRetake).toHaveBeenCalledTimes(1);
    expect(props.onAddMore).toHaveBeenCalledTimes(1);
    expect(props.onBack).toHaveBeenCalledTimes(1);
    expect(props.onRemoveConfirmed).not.toHaveBeenCalled();
  });

  test('while an action is running (busy) Retake, Remove and Add more are disabled', async () => {
    const r = await render(makeProps({ busy: true }));
    for (const id of ['photo-preview-retake', 'photo-preview-remove', 'photo-preview-add-more']) {
      expect(state(r, id)?.disabled).toBe(true);
    }
  });

  test('the Figma note and the Specialized mode label are shown', async () => {
    const r = await render(makeProps());
    expect(texts(r)).toContain(en.photoPreview.note);
    expect(texts(r)).toContain('Mode: Specialized Capture');
  });
});

// =====================================================================================================================
describe('"Check quality": enabled, reports progress, and starts only the check', () => {
  test('the button is in the footer, enabled, with a hint, and says how many photos are reviewed', async () => {
    const r = await render(makeProps({ reviewedCount: 1 }));
    expect(texts(r)).toContain('Check quality');
    expect(texts(r)).toContain('1 of 3 photos reviewed');
    expect(state(r, 'photo-preview-check-quality')?.disabled).toBeFalsy();
    expect(host(r, 'photo-preview-check-quality')[0].props.accessibilityHint).toBe(en.photoQuality.gallery.checkHint);
  });

  test('pressing it calls onCheckQuality once and nothing else: no removal, no retake, no navigation', async () => {
    const props = makeProps();
    const r = await render(props);
    await press(r, 'photo-preview-check-quality');
    expect(props.onCheckQuality).toHaveBeenCalledTimes(1);
    for (const callback of [props.onSelect, props.onRetake, props.onRemoveConfirmed, props.onAddMore, props.onBack]) {
      expect(callback).not.toHaveBeenCalled();
    }
    expect(mockPopTo).not.toHaveBeenCalled();
    expect(has(r, 'remove-photo-dialog')).toBe(false);
  });

  test('is disabled while an action (a removal) is running', async () => {
    const r = await render(makeProps({ busy: true }));
    expect(state(r, 'photo-preview-check-quality')?.disabled).toBe(true);
  });
});

// =====================================================================================================================
describe('removal confirmation', () => {
  test('the dialog is closed until Remove is pressed', async () => {
    const r = await render(makeProps());
    expect(has(r, 'remove-photo-dialog')).toBe(false);
  });

  test('Remove opens the confirmation with the "other photos" wording; "Remove photo" confirms ONCE and closes it', async () => {
    const props = makeProps();
    const r = await render(props);
    await press(r, 'photo-preview-remove');
    expect(has(r, 'remove-photo-dialog')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining(['Remove this photo?', en.photoPreview.removeDialog.body, 'Remove photo', 'Keep photo']));
    expect(texts(r)).not.toContain(en.photoPreview.removeDialog.bodyLast);
    expect(props.onRemoveConfirmed).not.toHaveBeenCalled();

    await act(async () => {
      pressable(r, 'remove-photo-dialog-confirm').props.onPress();
      pressable(r, 'remove-photo-dialog-confirm').props.onPress(); // a double press
    });
    expect(props.onRemoveConfirmed).toHaveBeenCalledTimes(1);
    expect(has(r, 'remove-photo-dialog')).toBe(false);
  });

  test.each([
    ['"Keep photo"', 'remove-photo-dialog-cancel'],
    ['the scrim', 'remove-photo-dialog-scrim'],
  ])('cancelling with %s closes the dialog and removes NOTHING; the dialog can be opened again', async (_name, id) => {
    const props = makeProps();
    const r = await render(props);
    await press(r, 'photo-preview-remove');
    await press(r, id);
    expect(has(r, 'remove-photo-dialog')).toBe(false);
    expect(props.onRemoveConfirmed).not.toHaveBeenCalled();
    await press(r, 'photo-preview-remove');
    expect(has(r, 'remove-photo-dialog')).toBe(true);
    await press(r, 'remove-photo-dialog-confirm');
    expect(props.onRemoveConfirmed).toHaveBeenCalledTimes(1); // a re-opened dialog confirms normally
  });

  test('the Android Back button cancels the dialog (onRequestClose)', async () => {
    const props = makeProps();
    const r = await render(props);
    await press(r, 'photo-preview-remove');
    // The open one: the screen also holds an information sheet.
    const modal = r.root.findAll(n => typeof n.props.onRequestClose === 'function' && n.props.visible === true).pop()!;
    await act(async () => {
      modal.props.onRequestClose();
    });
    expect(has(r, 'remove-photo-dialog')).toBe(false);
    expect(props.onRemoveConfirmed).not.toHaveBeenCalled();
  });

  test('for the ONLY photo the wording says the camera will open empty', async () => {
    const r = await render(makeProps({ photos: photos(1), selection: { index: 0, id: 'p1' } }));
    await press(r, 'photo-preview-remove');
    expect(texts(r)).toContain(en.photoPreview.removeDialog.bodyLast);
    expect(texts(r)).not.toContain(en.photoPreview.removeDialog.body);
    expect(en.photoPreview.removeDialog.bodyLast).toContain('the camera will open empty');
  });
});

// =====================================================================================================================
describe('photo files that cannot be shown', () => {
  test('the large photo fails: a "Photo unavailable" placeholder replaces it, the pager and other photos still work', async () => {
    const props = makeProps({ selection: { index: 0, id: 'p1' } });
    const r = await render(props);
    await act(async () => {
      mainImage(r).props.onError();
    });
    expect(has(r, 'photo-preview-unavailable')).toBe(true);
    expect(has(r, 'photo-preview-image')).toBe(false);
    expect(texts(r)).toEqual(expect.arrayContaining([en.photoPreview.unavailableTitle, en.photoPreview.unavailableBody]));
    // the rest of the screen is intact
    expect(texts(r)).toContain('Photo 1 of 3');
    await press(r, 'photo-preview-next');
    expect(props.onSelect).toHaveBeenCalledWith(1);
    expect(has(r, 'photo-preview-retake')).toBe(true);
  });

  test('the failure belongs to THAT photo only: selecting another photo shows it normally', async () => {
    const r = await render(makeProps({ selection: { index: 0, id: 'p1' } }));
    await act(async () => {
      mainImage(r).props.onError();
    });
    expect(has(r, 'photo-preview-unavailable')).toBe(true);
    // the same screen, now with the second photo selected
    await act(async () => {
      r.update(
        <SafeAreaProvider>
          <CapturedPhotosScreen {...makeProps({ selection: { index: 1, id: 'p2' } })} />
        </SafeAreaProvider>,
      );
    });
    expect(has(r, 'photo-preview-unavailable')).toBe(false);
    expect((mainImage(r).props.source as { uri: string }).uri).toBe(photo(2).uri);
  });

  test('a thumbnail that fails shows an icon instead; the other thumbnails keep their images', async () => {
    const r = await render(makeProps({ selection: { index: 0, id: 'p1' } }));
    const tileImages = (index: number) => host(r, `photo-preview-tile-${index}`)[0].findAll(n => (n.type as unknown) === 'Image' && n.props.source !== undefined);
    expect(tileImages(1).length).toBeGreaterThan(0);
    await act(async () => {
      tileImages(1)[0].props.onError();
    });
    expect(tileImages(1)).toHaveLength(0);
    expect(tileImages(2).length).toBeGreaterThan(0);
  });
});

// =====================================================================================================================
describe('display rules: the photos are shown as stored, whole, and downscaled', () => {
  test('NO rotation, flip or other transform is applied to the large photo or to a thumbnail', async () => {
    const r = await render(makeProps());
    const large = flatten(mainImage(r).props.style);
    expect(large.transform).toBeUndefined();
    const tileImage = host(r, 'photo-preview-tile-0')[0].findAll(n => (n.type as unknown) === 'Image')[0];
    expect(flatten(tileImage.props.style).transform).toBeUndefined();
    expect(tileImage.props.source).toEqual({ uri: photo(1).uri }); // the file as stored
  });

  test('the large photo is shown WHOLE (contain), thumbnails fill their tile (cover), and both ask for a downscaled decode', async () => {
    const r = await render(makeProps());
    expect(mainImage(r).props.resizeMode).toBe('contain');
    expect(mainImage(r).props.resizeMethod).toBe('resize');
    const tileImage = host(r, 'photo-preview-tile-1')[0].findAll(n => (n.type as unknown) === 'Image')[0];
    expect(tileImage.props.resizeMode).toBe('cover');
    expect(tileImage.props.resizeMethod).toBe('resize');
  });

  test('only the SELECTED photo is the large image: one large Image on screen whatever the number of photos', async () => {
    const r = await render(makeProps({ photos: photos(12), selection: { index: 5, id: 'p6' } }));
    expect(host(r, 'photo-preview-image')).toHaveLength(1);
    expect((mainImage(r).props.source as { uri: string }).uri).toBe(photo(6).uri);
  });

  test('the screen file applies no transform to a photo and never reads the session, navigates or deletes (source scan)', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'camera', 'CapturedPhotosScreen.tsx'), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/transform|rotate|scaleX|scaleY/);
    expect(code).not.toMatch(/useCaptureState|removeCapturedPhoto|useNavigation|navigation\.|unlink|dispatchCapture|getCaptureState/);
  });
});

// =====================================================================================================================
describe('accessibility', () => {
  test('every control has a spoken label and a hint, and the photo has a description', async () => {
    const r = await render(makeProps({ selection: { index: 1, id: 'p2' } }));
    expect(mainImage(r).props.accessibilityLabel).toBe('Photo 2 of 3');
    expect(mainImage(r).props.accessibilityRole).toBe('image');
    const expectations: Array<[string, string, string]> = [
      ['photo-preview-previous', 'Previous photo', 'Shows the previous photo'],
      ['photo-preview-next', 'Next photo', 'Shows the next photo'],
      ['photo-preview-tile-0', 'Photo 1 of 3', 'Shows this photo in the large preview'],
      ['photo-preview-tile-1', 'Photo 2 of 3', 'Shows this photo in the large preview'],
      ['photo-preview-tile-2', 'Photo 3 of 3', 'Shows this photo in the large preview'],
      ['photo-preview-retake', 'Retake', 'Replaces only the selected photo with a new one'],
      ['photo-preview-remove', 'Remove', 'Removes only the selected photo after you confirm'],
      ['photo-preview-add-more', 'Add more photos', 'Opens the camera to take more photos. Your photos are kept'],
    ];
    for (const [id, label, hint] of expectations) {
      const props = host(r, id)[0].props;
      expect(props.accessibilityLabel).toBe(label);
      expect(props.accessibilityHint).toBe(hint);
      expect(props.accessibilityRole).toBe('button');
    }
  });

  test('the selected thumbnail is announced as selected, the others are not', async () => {
    const r = await render(makeProps({ selection: { index: 2, id: 'p3' } }));
    expect([0, 1, 2].map(i => state(r, `photo-preview-tile-${i}`)?.selected)).toEqual([false, false, true]);
  });

  test('the pager label is a polite live region (a screen reader hears the new photo number)', async () => {
    const r = await render(makeProps());
    expect(host(r, 'photo-preview-pager-label')[0].props.accessibilityLiveRegion).toBe('polite');
  });

  test('the dialog title is a header and the dialog is modal for screen readers', async () => {
    const r = await render(makeProps());
    await press(r, 'photo-preview-remove');
    expect(host(r, 'remove-photo-dialog-title')[0].props.accessibilityRole).toBe('header');
    expect(r.root.findAll(n => n.props.accessibilityViewIsModal === true).length).toBeGreaterThan(0);
  });
});

// =====================================================================================================================
describe('localisation (Sinhala and Tamil are provisional: native-speaker review is pending)', () => {
  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('the screen shows the %s title, mode, pager, buttons, note and footer from the locale file', async (lang, locale) => {
    await i18n.changeLanguage(lang);
    const r = await render(makeProps({ selection: { index: 1, id: 'p2' } }));
    const p = locale.photoPreview;
    expect(texts(r)).toEqual(
      expect.arrayContaining([
        p.title.replace('{{count}}', '3'),
        p.mode,
        p.pager.replace('{{current}}', '2').replace('{{total}}', '3'),
        p.retake,
        p.remove,
        p.addMore,
        p.note,
        p.checkQuality,
      ]),
    );
    expect(host(r, 'photo-preview-retake')[0].props.accessibilityHint).toBe(p.retakeHint);
    await press(r, 'photo-preview-remove');
    expect(texts(r)).toEqual(expect.arrayContaining([p.removeDialog.title, p.removeDialog.body, p.removeDialog.confirm, p.removeDialog.keep]));
  });

  test('the "last photo" wording is translated too', async () => {
    for (const [lang, locale] of [['si', si], ['ta', ta]] as const) {
      await i18n.changeLanguage(lang);
      const r = await render(makeProps({ photos: photos(1), selection: { index: 0, id: 'p1' } }));
      await press(r, 'photo-preview-remove');
      expect(texts(r)).toContain(locale.photoPreview.removeDialog.bodyLast);
    }
  });
});

// =====================================================================================================================
describe('the inactive views (no observation, or the observation is gone)', () => {
  async function renderInactive(kind: 'noSession' | 'stale', onBack = jest.fn()) {
    let renderer!: R;
    await act(async () => {
      renderer = ReactTestRenderer.create(
        <SafeAreaProvider>
          <CapturedPhotosInactiveView kind={kind} onBack={onBack} />
        </SafeAreaProvider>,
      );
    });
    mounted.push(renderer);
    return { r: renderer, onBack };
  }

  test('stale: a clear message and Back; no photo and no Retake / Remove / Add more', async () => {
    const { r, onBack } = await renderInactive('stale');
    expect(has(r, 'photo-preview-stale')).toBe(true);
    expect(texts(r)).toEqual(expect.arrayContaining([en.photoPreview.staleTitle, en.photoPreview.staleBody]));
    for (const id of ['photo-preview-image', 'photo-preview-retake', 'photo-preview-remove', 'photo-preview-add-more']) {
      expect(has(r, id)).toBe(false);
    }
    await press(r, 'photo-preview-stale-back');
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('no observation in progress: the existing wizard message is shown', async () => {
    const { r } = await renderInactive('noSession');
    expect(has(r, 'capture-no-session')).toBe(true);
    expect(has(r, 'photo-preview-retake')).toBe(false);
  });
});
