/**
 * @format
 * C6.8 UX: the camera controls are ICONS of one fixed size, so Sinhala and Tamil labels cannot wrap, widen or misalign them; the
 * words live in the translated accessibility labels. The photos control shows a thumbnail of the newest photo.
 */
import React from 'react';
import { Image, Platform, StyleSheet, ToastAndroid } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { createTestRenderer } from '../../../../test-utils/render';
import { CameraBottomBar, CameraTopBar } from '../camera/CameraControls';
import type { CameraBottomBarProps, CameraTopBarProps } from '../camera/CameraControls';
import { cameraGlyphs } from '../camera/cameraIcons';
import { defaultCameraSettings } from '../camera/cameraSettings';

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string; readdirSync(dir: string): string[] };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

jest.setTimeout(30000);
const act = ReactTestRenderer.act;
const t = createTestRenderer();
/** Changing the language re-renders mounted components, so it happens inside act. */
const setLang = (lang: string) =>
  act(async () => {
    await i18n.changeLanguage(lang);
  });
type Renderer = ReactTestRenderer.ReactTestRenderer;

const CONTROLS = ['camera-flash', 'camera-aspect', 'camera-hd', 'camera-blur', 'camera-leaf'] as const;
const LOCALES = { en, si, ta } as const;

const host = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0];
  if (!found) throw new Error(`no host element ${id}`);
  return found;
};
/** The Pressable element itself (it carries onPress / onLongPress; the host view does not). */
const touch = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const longTouch = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onLongPress === 'function')[0];
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const label = (r: Renderer, id: string) => host(r, id).props.accessibilityLabel as string;
const style = (r: Renderer, id: string) => StyleSheet.flatten(host(r, id).props.style);
/** Every string rendered inside a node. */
const textsIn = (node: ReactTestRenderer.ReactTestInstance): string[] =>
  node
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));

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
      onHd={jest.fn()}
      onBlur={jest.fn()}
      onAspect={jest.fn()}
      onLeafGuide={jest.fn()}
      {...overrides}
    />
  );
}

function bottomBar(overrides: Partial<CameraBottomBarProps> = {}): React.ReactElement {
  return <CameraBottomBar photoCount={0} previewButton="disabled" shutterEnabled insetBottom={0} onShutter={jest.fn()} {...overrides} />;
}

beforeEach(async () => {
  await setLang('en');
});
afterEach(async () => {
  await t.unmountAll();
  jest.restoreAllMocks();
});

describe('language-independent layout (English, Sinhala, Tamil)', () => {
  test('every control has the SAME fixed size and the same style in all three languages', async () => {
    const styles: Record<string, Record<string, unknown>> = {};
    for (const lang of ['en', 'si', 'ta']) {
      await setLang(lang);
      const r = await t.render(topBar());
      styles[lang] = Object.fromEntries(CONTROLS.map(id => [id, { ...style(r, id) }]));
    }
    for (const id of CONTROLS) {
      expect([id, styles.en[id]]).toEqual([id, styles.si[id]]);
      expect([id, styles.en[id]]).toEqual([id, styles.ta[id]]);
      expect([id, (styles.en[id] as { width: number }).width, (styles.en[id] as { height: number }).height]).toEqual([id, 44, 44]);
    }
  });

  test('the controls carry no translated words: only the symbols "HD", "A" and the ratio "4:3" are text', async () => {
    for (const lang of ['en', 'si', 'ta']) {
      await setLang(lang);
      const r = await t.render(topBar({ settings: { ...defaultCameraSettings('normal'), flash: 'auto' } }));
      const words = CONTROLS.flatMap(id => textsIn(host(r, id)));
      expect([lang, [...new Set(words)].sort()]).toEqual([lang, ['4:3', 'A', 'HD']]);
    }
  });

  test('the bottom bar carries no translated words: only the numeric badge is text', async () => {
    for (const lang of ['en', 'si', 'ta']) {
      await setLang(lang);
      const r = await t.render(bottomBar({ photoCount: 12, previewButton: 'enabled', onPreview: jest.fn(), lastPhotoUri: 'file:///p.jpg', onOpenPhotos: jest.fn() }));
      expect([lang, textsIn(r.root)]).toEqual([lang, ['12']]);
    }
  });

  test('the mode and retake tags stay on ONE line and can shrink: a long Tamil label cannot push the controls', async () => {
    await setLang('ta');
    const r = await t.render(topBar({ retaking: true, modeLabel: ta.camera.modeSpecialized }));
    for (const id of ['camera-mode-tag', 'camera-retaking-tag']) {
      expect([id, style(r, id).flexShrink]).toEqual([id, 1]);
      for (const text of host(r, id).findAll(n => (n.type as unknown) === 'Text')) {
        expect(text.props.numberOfLines).toBe(1);
      }
    }
    // The control row itself does not depend on the tags above it.
    expect(style(r, 'camera-hd').width).toBe(44);
  });
});

describe('accessibility labels in every language', () => {
  const fill = (text: string, values: Record<string, string>) => text.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => values[key]);

  test.each(['en', 'si', 'ta'] as const)('%s: each control is a button with the translated label and hint, and the state is in the label', async lang => {
    await setLang(lang);
    const camera = LOCALES[lang].camera;
    const r = await t.render(topBar());
    expect(label(r, 'camera-flash')).toBe(fill(camera.flashChip, { mode: camera.flash.auto }));
    expect(label(r, 'camera-aspect')).toBe(camera.aspectLabel);
    expect(label(r, 'camera-hd')).toBe(fill(camera.hdChip, { state: camera.stateOff }));
    expect(label(r, 'camera-blur')).toBe(fill(camera.blurChip, { state: camera.stateOff }));
    expect(label(r, 'camera-leaf')).toBe(fill(camera.leafLabel, { state: camera.stateOff }));
    expect(host(r, 'camera-flash').props.accessibilityHint).toBe(camera.flashHint);
    expect(host(r, 'camera-hd').props.accessibilityHint).toBe(camera.hdHint);
    expect(host(r, 'camera-blur').props.accessibilityHint).toBe(camera.blurHint);
    expect(host(r, 'camera-leaf').props.accessibilityHint).toBe(camera.leafToggleHint);
    for (const id of ['camera-flash', 'camera-hd', 'camera-blur', 'camera-leaf']) {
      expect([id, host(r, id).props.accessibilityRole]).toEqual([id, 'button']);
    }
  });

  test('Sinhala and Tamil labels are in their own scripts (not English)', async () => {
    await setLang('si');
    const rsi = await t.render(topBar());
    expect(label(rsi, 'camera-flash')).toMatch(/[඀-෿]/);
    expect(label(rsi, 'camera-blur')).toMatch(/[඀-෿]/);
    await setLang('ta');
    const rta = await t.render(topBar());
    expect(label(rta, 'camera-flash')).toMatch(/[஀-௿]/);
    expect(label(rta, 'camera-blur')).toMatch(/[஀-௿]/);
  });

  test('the new labels (photos control, review, full screen) exist in all three languages with matching placeholders', () => {
    const keys: Array<[string, string]> = [
      ['camera', 'openPhotos'], ['camera', 'openPhotosHint'], ['camera', 'photoAdded'],
      ['capture', 'reviewPhotos'], ['capture', 'reviewPhotosHint'],
      ['photoPreview', 'fullscreen'], ['photoPreview', 'fullscreenHint'], ['photoPreview', 'fullscreenClose'], ['photoPreview', 'zoomIn'], ['photoPreview', 'zoomOut'],
    ];
    for (const [ns, key] of keys) {
      const values = (['en', 'si', 'ta'] as const).map(lang => (LOCALES[lang] as unknown as Record<string, Record<string, string>>)[ns][key]);
      for (const value of values) expect([ns, key, typeof value === 'string' && value.trim().length > 0]).toEqual([ns, key, true]);
      const placeholders = values.map(value => (value.match(/\{\{\s*\w+\s*\}\}/g) ?? []).sort().join(','));
      expect([ns, key, new Set(placeholders).size]).toEqual([ns, key, 1]);
    }
    expect(LOCALES.si.camera.openPhotos).toMatch(/[඀-෿]/);
    expect(LOCALES.ta.camera.openPhotos).toMatch(/[஀-௿]/);
  });
});

describe('icon states are clear (never colour alone)', () => {
  test('OFF controls have no on-dot and are not selected; ON controls have the dot, the selected state and "On" in the label', async () => {
    const off = await t.render(topBar());
    for (const id of ['camera-hd', 'camera-blur', 'camera-leaf']) {
      expect([id, has(off, `${id}-on`), host(off, id).props.accessibilityState.selected]).toEqual([id, false, false]);
    }
    const on = await t.render(topBar({ settings: { ...defaultCameraSettings('normal'), hd: true, blur: true, leafGuide: true } }));
    for (const id of ['camera-hd', 'camera-blur', 'camera-leaf']) {
      expect([id, has(on, `${id}-on`), host(on, id).props.accessibilityState.selected]).toEqual([id, true, true]);
      expect(label(on, id)).toContain('On');
    }
  });

  test('flash shows a DIFFERENT glyph for off, auto and on, and auto adds the "A" mark', async () => {
    const off = await t.render(topBar({ settings: { ...defaultCameraSettings('normal'), flash: 'off' } }));
    expect(off.root.findAllByType(cameraGlyphs['flash-off']).length).toBe(1);
    expect(has(off, 'camera-flash-auto-mark')).toBe(false);
    expect(label(off, 'camera-flash')).toBe('Flash Off');

    const auto = await t.render(topBar({ settings: { ...defaultCameraSettings('normal'), flash: 'auto' } }));
    expect(auto.root.findAllByType(cameraGlyphs['flash-off']).length).toBe(0);
    expect(has(auto, 'camera-flash-auto-mark')).toBe(true);
    expect(host(auto, 'camera-flash').props.accessibilityState.selected).toBe(false);

    const on = await t.render(topBar({ settings: { ...defaultCameraSettings('normal'), flash: 'on' } }));
    expect(has(on, 'camera-flash-auto-mark')).toBe(false);
    expect(host(on, 'camera-flash').props.accessibilityState.selected).toBe(true);
    expect(has(on, 'camera-flash-on')).toBe(true);
    expect(label(on, 'camera-flash')).toBe('Flash On');
  });

  test('controls are dimmed and announced as disabled until the camera is ready (the aspect ratio is a control too since C6.8)', async () => {
    const r = await t.render(topBar({ controlsOn: false, flash: { visible: true, enabled: false } }));
    for (const id of ['camera-flash', 'camera-aspect', 'camera-hd', 'camera-blur', 'camera-leaf']) {
      expect([id, host(r, id).props.accessibilityState.disabled]).toEqual([id, true]);
    }
    const hidden = await t.render(topBar({ flash: { visible: false, enabled: false } }));
    expect(has(hidden, 'camera-flash')).toBe(false);
  });

  test('pressing each control calls its handler', async () => {
    const handlers = { onFlash: jest.fn(), onAspect: jest.fn(), onHd: jest.fn(), onBlur: jest.fn(), onLeafGuide: jest.fn() };
    const r = await t.render(topBar(handlers));
    for (const id of ['camera-flash', 'camera-aspect', 'camera-hd', 'camera-blur', 'camera-leaf']) {
      await act(async () => {
        touch(r, id).props.onPress();
      });
    }
    for (const fn of Object.values(handlers)) expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('contextual guidance for icon-only controls', () => {
  test('a long press shows the control\'s label as a short Android message', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const show = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => undefined);
    const r = await t.render(topBar());
    await act(async () => {
      longTouch(r, 'camera-hd').props.onLongPress();
    });
    expect(show).toHaveBeenCalledWith('HD Off', ToastAndroid.SHORT);
  });

  test('a missing or failing toast never breaks a control, and iOS shows none', async () => {
    const show = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => {
      throw new Error('no toast');
    });
    jest.replaceProperty(Platform, 'OS', 'android');
    const r = await t.render(topBar());
    await act(async () => {
      expect(() => longTouch(r, 'camera-blur').props.onLongPress()).not.toThrow();
    });
    show.mockClear();
    jest.replaceProperty(Platform, 'OS', 'ios');
    await act(async () => {
      longTouch(r, 'camera-blur').props.onLongPress();
    });
    expect(show).not.toHaveBeenCalled();
  });
});

describe('the photos control: a thumbnail of the newest photo', () => {
  test('zero photos: an empty-state box with the photos icon, no image, not interactive', async () => {
    const r = await t.render(bottomBar({ photoCount: 0, onOpenPhotos: jest.fn() }));
    expect(has(r, 'camera-thumbnail-empty')).toBe(true);
    expect(r.root.findAllByType(Image)).toHaveLength(0);
    expect(host(r, 'camera-thumbnail').props.accessibilityState.disabled).toBe(true);
    expect(has(r, 'camera-photo-count')).toBe(false);
    expect(label(r, 'camera-thumbnail')).toBe('Review photos (0)');
  });

  test('with photos: ONE small image of the NEWEST photo, decoded at thumbnail size, with the count as a badge', async () => {
    const r = await t.render(bottomBar({ photoCount: 7, lastPhotoUri: 'file:///staging/newest.jpg', onOpenPhotos: jest.fn() }));
    const images = r.root.findAllByType(Image);
    expect(images).toHaveLength(1); // never one image per photo
    expect(images[0].props.source).toEqual({ uri: 'file:///staging/newest.jpg' });
    expect(images[0].props.resizeMethod).toBe('resize'); // a downscaled decode, not the 1440 x 1920 bitmap
    expect(images[0].props.resizeMode).toBe('cover');
    expect(textsIn(r.root)).toEqual(['7']);
    expect(label(r, 'camera-thumbnail')).toBe('Review photos (7)');
  });

  test('the image has no rotation or other transform (shown as stored)', async () => {
    const r = await t.render(bottomBar({ photoCount: 1, lastPhotoUri: 'file:///p.jpg', onOpenPhotos: jest.fn() }));
    const flat = StyleSheet.flatten(r.root.findAllByType(Image)[0].props.style) as Record<string, unknown>;
    expect(flat.transform).toBeUndefined();
  });

  test('tapping the control opens the captured photos; without a handler (for example while retaking) it is only an indicator', async () => {
    const onOpenPhotos = jest.fn();
    const r = await t.render(bottomBar({ photoCount: 2, lastPhotoUri: 'file:///p.jpg', onOpenPhotos }));
    expect(host(r, 'camera-thumbnail').props.accessibilityRole).toBe('button');
    await act(async () => {
      touch(r, 'camera-thumbnail').props.onPress();
    });
    expect(onOpenPhotos).toHaveBeenCalledTimes(1);
    const indicator = await t.render(bottomBar({ photoCount: 2, lastPhotoUri: 'file:///p.jpg' }));
    expect(host(indicator, 'camera-thumbnail').props.accessibilityState.disabled).toBe(true);
    expect(host(indicator, 'camera-thumbnail').props.accessibilityRole).toBe('image');
  });

  test('a thumbnail that cannot be loaded falls back to the photos icon, and a NEW newest photo tries again', async () => {
    const r = await t.render(bottomBar({ photoCount: 1, lastPhotoUri: 'file:///broken.jpg', onOpenPhotos: jest.fn() }));
    await act(async () => {
      r.root.findAllByType(Image)[0].props.onError();
    });
    expect(r.root.findAllByType(Image)).toHaveLength(0);
    expect(has(r, 'camera-thumbnail-fallback')).toBe(true);
    expect(textsIn(r.root)).toEqual(['1']); // the count is still shown
    await act(async () => {
      r.update(bottomBar({ photoCount: 2, lastPhotoUri: 'file:///next.jpg', onOpenPhotos: jest.fn() }));
    });
    expect(r.root.findAllByType(Image)).toHaveLength(1);
    expect(r.root.findAllByType(Image)[0].props.source).toEqual({ uri: 'file:///next.jpg' });
  });

  test('a photo count without a uri (nothing to show) uses the fallback icon, not a broken image', async () => {
    const r = await t.render(bottomBar({ photoCount: 3, lastPhotoUri: null, onOpenPhotos: jest.fn() }));
    expect(r.root.findAllByType(Image)).toHaveLength(0);
    expect(has(r, 'camera-thumbnail-fallback')).toBe(true);
  });

  test('no photo-count limit: 400 photos is just a badge', async () => {
    const r = await t.render(bottomBar({ photoCount: 400, lastPhotoUri: 'file:///p.jpg', onOpenPhotos: jest.fn() }));
    expect(textsIn(r.root)).toEqual(['400']);
    expect(r.root.findAllByType(Image)).toHaveLength(1);
  });
});

describe('icons and symbols in the source', () => {
  const dir = path.join(__dirname, '..', 'camera');
  const files = fs.readdirSync(dir).filter(name => /\.tsx?$/.test(name));

  test('no emoji is used as a UI icon anywhere in the camera module', () => {
    for (const name of files) {
      const source = fs.readFileSync(path.join(dir, name), 'utf8');
      expect([name, /\p{Extended_Pictographic}/u.test(source)]).toEqual([name, false]);
    }
  });

  test('the icon glyphs come from the project icon library (Lucide) and react-native-svg (already a dependency, used for the blur glyph) only', () => {
    const source = fs.readFileSync(path.join(dir, 'cameraIcons.tsx'), 'utf8');
    const imports = [...source.matchAll(/^import .* from '([^']+)';$/gm)].map(match => match[1]);
    const external = imports.filter(spec => !spec.startsWith('.') && spec !== 'react' && spec !== 'react-native');
    expect(external.length).toBeGreaterThan(0);
    for (const spec of external) expect(spec).toMatch(/^(lucide-react-native(\/icons\/[a-z0-9-]+)?|react-native-svg)$/);
  });
});
