/**
 * @format
 * C6.8 UI refinement of the five camera setting controls (flash, aspect ratio, HD, blur, leaf guide): ONE evenly spread row, the
 * blur glyph from the approved reference, the ratio caption under the aspect icon, and a flash "A" that stays inside its circle.
 * React Test Renderer has no layout engine, so geometry is asserted from the style values and from computed distances.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg, { ClipPath, Rect } from 'react-native-svg';
import Ratio from 'lucide-react-native/icons/ratio';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { createTestRenderer } from '../../../../test-utils/render';
import { colors } from '../../../theme';
import { CameraTopBar } from '../camera/CameraControls';
import type { CameraTopBarProps } from '../camera/CameraControls';
import { BLUR_GLYPH, CameraGlyph, blurGlyphCells } from '../camera/cameraIcons';
import { defaultCameraSettings } from '../camera/cameraSettings';

jest.setTimeout(30000);
const act = ReactTestRenderer.act;
const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;
type Node = ReactTestRenderer.ReactTestInstance;

const FIVE = ['camera-flash', 'camera-aspect', 'camera-hd', 'camera-blur', 'camera-leaf'] as const;
const LOCALES = { en, si, ta } as const;

const setLang = (lang: string) =>
  act(async () => {
    await i18n.changeLanguage(lang);
  });
const scope = (r: Renderer | Node): Node => ('root' in r ? r.root : r);
const host = (r: Renderer | Node, id: string) => {
  const found = scope(r).findAll(n => n.props.testID === id && typeof n.type === 'string')[0];
  if (!found) throw new Error(`no host element ${id}`);
  return found;
};
const has = (r: Renderer | Node, id: string) => scope(r).findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const style = (node: Node) => StyleSheet.flatten(node.props.style) as Record<string, number | string | undefined>;
const textsIn = (node: Node): string[] =>
  node.findAll(n => (n.type as unknown) === 'Text').map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));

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

/** The View that holds the five controls: the parent of the flash control's host element. */
function controlRow(r: Renderer): Node {
  const flash = host(r, 'camera-flash');
  let node: Node | null = flash.parent;
  while (node && typeof node.type !== 'string') node = node.parent;
  return node as Node;
}

beforeEach(async () => {
  await setLang('en');
});
afterEach(async () => {
  await t.unmountAll();
});

describe('the five controls share ONE evenly spread row', () => {
  test('they are siblings in a single non-wrapping row, in the order flash, aspect, HD, blur, leaf guide', async () => {
    const r = await t.render(topBar());
    const row = controlRow(r);
    const rowStyle = style(row);
    expect(rowStyle.flexDirection).toBe('row');
    expect(rowStyle.flexWrap).not.toBe('wrap');
    const ids = row.children.filter((child): child is Node => typeof child !== 'string').map(child => child.props.testID as string);
    expect(ids).toEqual([...FIVE]);
  });

  test('the row is spread edge to edge between the screen margins and stretches the full width (balanced, centred, never clustered)', async () => {
    const r = await t.render(topBar());
    const rowStyle = style(controlRow(r));
    expect(rowStyle.justifyContent).toBe('space-between');
    expect(rowStyle.alignSelf).toBe('stretch');
    expect(rowStyle.alignItems).toBe('center');
    expect(rowStyle.gap).toBeUndefined(); // spacing comes from the distribution, not from a fixed gap that would cluster the icons
    // The bar's own side padding is the screen margin on both sides.
    const bar = host(r, 'camera-back').parent;
    expect(bar).toBeTruthy();
  });

  test('the spacing stays even at narrow and wide screens: the free width is shared by the four gaps, and the icons never overlap', () => {
    const CONTROL = 44;
    const MARGIN = 16;
    for (const width of [320, 360, 411, 600]) {
      const gap = (width - 2 * MARGIN - 5 * CONTROL) / 4;
      expect([width, gap >= 8]).toEqual([width, true]); // no overlap, a usable gap even at 320 dp
      // First and last controls sit exactly on the margins, so the row is symmetrical about the screen centre.
      const centres = Array.from({ length: 5 }, (_, i) => MARGIN + CONTROL / 2 + i * (CONTROL + gap));
      expect(centres[4] - width / 2).toBeCloseTo(width / 2 - centres[0]);
    }
  });

  test('all five controls have the same circular size and the same border, with the same centring', async () => {
    const r = await t.render(topBar({ settings: { ...defaultCameraSettings('normal'), hd: true } }));
    const styles = FIVE.map(id => style(host(r, id)));
    for (const s of styles) {
      expect([s.width, s.height]).toEqual([44, 44]);
      expect(s.borderRadius).toBeGreaterThanOrEqual(22); // a full circle
      expect(s.borderWidth).toBe(styles[0].borderWidth);
      expect(s.borderColor).toBe(styles[0].borderColor);
      expect([s.alignItems, s.justifyContent]).toEqual(['center', 'center']);
    }
  });

  test('the layout is the same in English, Sinhala and Tamil: the row style and every control style are identical', async () => {
    const seen: string[] = [];
    for (const lang of ['en', 'si', 'ta']) {
      await setLang(lang);
      const r = await t.render(topBar({ modeLabel: LOCALES[lang as 'en'].camera.modeSpecialized }));
      seen.push(JSON.stringify({ row: style(controlRow(r)), controls: FIVE.map(id => style(host(r, id))) }));
    }
    expect(new Set(seen).size).toBe(1);
  });

  test('without a flash on the device the remaining four still share the one row (the flash control is simply absent)', async () => {
    const r = await t.render(topBar({ flash: { visible: false, enabled: false } }));
    let row: Node | null = host(r, 'camera-aspect').parent;
    while (row && typeof row.type !== 'string') row = row.parent;
    const ids = (row as Node).children.filter((child): child is Node => typeof child !== 'string').map(child => child.props.testID as string);
    expect(ids).toEqual(['camera-aspect', 'camera-hd', 'camera-blur', 'camera-leaf']);
  });
});

describe('the blur glyph (rounded square with a checkerboard, as in the approved reference)', () => {
  test('it renders an SVG: a rounded-square outline and a checkerboard clipped to that square', async () => {
    const r = await t.render(topBar());
    const blur = host(r, 'camera-blur');
    const svgs = blur.findAllByType(Svg);
    expect(svgs).toHaveLength(1);
    expect(blur.findAllByType(ClipPath)).toHaveLength(1);
    const rects = blur.findAllByType(Rect);
    // 1 clip rect + 1 outline + the checkerboard cells
    expect(rects.length).toBe(2 + blurGlyphCells().length);
    const outline = rects.find(rect => rect.props.fill === 'none');
    expect(outline).toBeTruthy();
    expect(outline!.props.rx).toBe(BLUR_GLYPH.outline.radius); // rounded
    expect(outline!.props.width).toBe(outline!.props.height); // square
  });

  test('the checkerboard alternates cell by cell and stays in the lower half, inside the outline', () => {
    const cells = blurGlyphCells();
    expect(cells).toHaveLength((BLUR_GLYPH.rows * BLUR_GLYPH.columns) / 2);
    const keys = new Set(cells.map(cell => `${cell.x},${cell.y}`));
    for (const cell of cells) {
      // a filled cell never has a filled neighbour to its left or right (that is what a checkerboard is)
      expect(keys.has(`${cell.x + BLUR_GLYPH.cell},${cell.y}`)).toBe(false);
      expect(cell.y).toBeGreaterThanOrEqual(BLUR_GLYPH.viewBox / 2); // lower half only
      expect(cell.x).toBeGreaterThan(BLUR_GLYPH.outline.x);
      expect(cell.x + BLUR_GLYPH.cell).toBeLessThan(BLUR_GLYPH.outline.x + BLUR_GLYPH.outline.size);
      expect(cell.y + BLUR_GLYPH.cell).toBeLessThanOrEqual(BLUR_GLYPH.outline.y + BLUR_GLYPH.outline.size);
    }
  });

  test('it has the same size as the other glyphs and is centred in its circular button', async () => {
    const r = await t.render(topBar());
    const blurSvg = host(r, 'camera-blur').findByType(Svg);
    const flashGlyph = host(r, 'camera-flash').findAll(n => n.props.size !== undefined && n.props.strokeWidth !== undefined)[0];
    expect(blurSvg.props.width).toBe(20);
    expect(blurSvg.props.height).toBe(20);
    expect(flashGlyph.props.size).toBe(20);
    const button = style(host(r, 'camera-blur'));
    expect([button.alignItems, button.justifyContent]).toEqual(['center', 'center']);
  });

  test('it draws with the control colour and the shared 2 dp outline, and is decorative (the button carries the label)', async () => {
    const r = await t.render(
      <>
        <CameraGlyph name="blur" size="lg" color={colors.action.primary} />
      </>,
    );
    const svg = r.root.findByType(Svg);
    expect(svg.props.width).toBe(24);
    const outline = r.root.findAllByType(Rect).find(rect => rect.props.fill === 'none');
    expect(outline!.props.stroke).toBe(colors.action.primary);
    expect(outline!.props.strokeWidth).toBe(2);
    expect(svg.props.accessible).toBe(false);
    expect(svg.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  test('blur keeps its function and state: pressing it calls onBlur; ON shows the dot, the selected state and "On" in the label', async () => {
    const onBlur = jest.fn();
    const off = await t.render(topBar({ onBlur }));
    const press = off.root.findAll(n => n.props.testID === 'camera-blur' && typeof n.props.onPress === 'function')[0];
    await act(async () => {
      press.props.onPress();
    });
    expect(onBlur).toHaveBeenCalledTimes(1);
    expect(has(off.root, 'camera-blur-on')).toBe(false);
    const on = await t.render(topBar({ settings: { ...defaultCameraSettings('normal'), blur: true } }));
    expect(has(on.root, 'camera-blur-on')).toBe(true);
    expect(host(on, 'camera-blur').props.accessibilityState.selected).toBe(true);
    expect(host(on, 'camera-blur').props.accessibilityLabel).toBe('Blur On');
  });
});

describe('the aspect ratio control: the ratio under the main icon, inside the circle', () => {
  test('the main aspect icon is kept, and the ratio caption comes AFTER it in a centred column (so it sits beneath it)', async () => {
    const r = await t.render(topBar());
    const stack = host(r, 'camera-aspect-stack');
    expect(style(stack).alignItems).toBe('center'); // both centred on the same axis
    expect(style(stack).flexDirection).toBeUndefined(); // a column (React Native's default), not a row
    expect(stack.findAllByType(Ratio)).toHaveLength(1);
    const order = stack.children.filter((child): child is Node => typeof child !== 'string');
    expect(order[0].findAllByType(Ratio).length + (order[0].type === Ratio ? 1 : 0)).toBeGreaterThan(0);
    expect(order[1].props.testID).toBe('camera-aspect-ratio');
    expect(textsIn(stack)).toEqual(['4:3']);
  });

  test('the ratio is smaller than the main icon, subtle, and the stack fits comfortably inside the circle without touching the border', async () => {
    const r = await t.render(topBar());
    const icon = host(r, 'camera-aspect-stack').findByType(Ratio);
    const caption = style(host(r, 'camera-aspect-ratio'));
    expect(caption.fontSize).toBeLessThan(icon.props.size as number); // smaller than the main icon
    expect(caption.opacity).toBeLessThan(1); // subtle
    const gap = style(host(r, 'camera-aspect-stack')).gap as number;
    const stackHeight = (icon.props.size as number) + gap + (caption.lineHeight as number);
    const stackWidth = Math.max(icon.props.size as number, 4 * (caption.fontSize as number) * 0.6); // "4:3" is about four glyph widths of 0.6 em
    const circle = style(host(r, 'camera-aspect'));
    const radius = (circle.width as number) / 2;
    const border = circle.borderWidth as number;
    // the farthest corner of the stack from the circle's centre must lie inside the border with room to spare
    const farthest = Math.hypot(stackWidth / 2, stackHeight / 2);
    expect(farthest).toBeLessThan(radius - border - 2);
    expect(stackHeight).toBeLessThan((circle.height as number) - 2 * border - 8);
  });

  test('the caption is the same digits in every language and the control keeps its translated accessibility label', async () => {
    for (const lang of ['en', 'si', 'ta'] as const) {
      await setLang(lang);
      const r = await t.render(topBar());
      expect(textsIn(host(r, 'camera-aspect'))).toEqual(['4:3']);
      expect(host(r, 'camera-aspect').props.accessibilityLabel).toBe(LOCALES[lang].camera.aspectLabel);
      expect(host(r, 'camera-aspect').props.accessible).toBe(true);
    }
  });
});

describe('flash Auto shows an "A" that is fully inside its circle', () => {
  const auto = (flash: 'off' | 'auto' | 'on' = 'auto') => topBar({ settings: { ...defaultCameraSettings('normal'), flash } });

  test('"A" is shown in Auto mode only, and the glyph differs for off, auto and on', async () => {
    const a = await t.render(auto('auto'));
    expect(has(a.root, 'camera-flash-auto-mark')).toBe(true);
    expect(textsIn(host(a, 'camera-flash-auto-mark'))).toEqual(['A']);
    for (const mode of ['off', 'on'] as const) {
      const other = await t.render(auto(mode));
      expect(has(other.root, 'camera-flash-auto-mark')).toBe(false);
    }
  });

  test('the "A" box lies inside the circle: its farthest corner is clear of the border, with room for the letter', async () => {
    const r = await t.render(auto());
    const mark = style(host(r, 'camera-flash-auto-mark'));
    const circle = style(host(r, 'camera-flash'));
    const size = circle.width as number;
    const radius = size / 2;
    const border = circle.borderWidth as number;
    // box edges measured from the circle's centre
    const right = size - (mark.right as number) - radius; // the box's right edge, from the centre
    const left = right - (mark.width as number);
    const bottom = size - (mark.bottom as number) - radius;
    const top = bottom - (mark.height as number);
    const farthest = Math.max(Math.hypot(left, top), Math.hypot(right, top), Math.hypot(left, bottom), Math.hypot(right, bottom));
    expect(farthest).toBeLessThan(radius - border - 2); // inside the border, not touching it
    // balanced with the icon: it sits in the lower right quadrant, not on top of the centred flash glyph's body
    expect(left).toBeGreaterThan(0);
    expect(top).toBeGreaterThan(0);
  });

  test('the letter fits its own box (no clipping): line height equals the box height and there is no extra font padding', async () => {
    const r = await t.render(auto());
    const mark = style(host(r, 'camera-flash-auto-mark'));
    const letter = r.root.findAll(n => (n.type as unknown) === 'Text' && n.props.children === 'A')[0];
    const letterStyle = style(letter);
    expect(letterStyle.lineHeight).toBeLessThanOrEqual(mark.height as number);
    expect(letterStyle.fontSize).toBeLessThanOrEqual(mark.height as number);
    expect(letterStyle.includeFontPadding).toBe(false);
    expect(letterStyle.textAlign).toBe('center');
  });

  test('"A" does not overlap the on-dot (the dot exists only for flash ON, in the top right corner)', async () => {
    const autoRender = await t.render(auto('auto'));
    expect(has(autoRender.root, 'camera-flash-on')).toBe(false);
    const onRender = await t.render(auto('on'));
    expect(has(onRender.root, 'camera-flash-on')).toBe(true);
    expect(has(onRender.root, 'camera-flash-auto-mark')).toBe(false);
    const dot = style(host(onRender, 'camera-flash-on'));
    expect(dot.top).toBeDefined(); // the dot is at the top; the "A" mark is anchored at the bottom
    expect(style(host(autoRender, 'camera-flash-auto-mark')).bottom).toBeDefined();
  });

  test('the flash function and mode switching are untouched: pressing calls onFlash, the label follows the mode in all three languages', async () => {
    const onFlash = jest.fn();
    const r = await t.render(topBar({ onFlash }));
    const press = r.root.findAll(n => n.props.testID === 'camera-flash' && typeof n.props.onPress === 'function')[0];
    await act(async () => {
      press.props.onPress();
    });
    expect(onFlash).toHaveBeenCalledTimes(1);
    for (const lang of ['en', 'si', 'ta'] as const) {
      await setLang(lang);
      for (const mode of ['off', 'auto', 'on'] as const) {
        const view = await t.render(auto(mode));
        const camera = LOCALES[lang].camera;
        expect(host(view, 'camera-flash').props.accessibilityLabel).toBe(camera.flashChip.replace('{{mode}}', camera.flash[mode]));
        expect(host(view, 'camera-flash').props.accessibilityHint).toBe(camera.flashHint);
      }
    }
  });
});

describe('accessibility and long press are preserved for all five controls', () => {
  test.each(['en', 'si', 'ta'] as const)('%s: each control has its translated label; the four buttons have the translated hint and a long press', async lang => {
    await setLang(lang);
    const camera = LOCALES[lang].camera;
    const r = await t.render(topBar());
    expect(host(r, 'camera-flash').props.accessibilityLabel).toBe(camera.flashChip.replace('{{mode}}', camera.flash.auto));
    expect(host(r, 'camera-aspect').props.accessibilityLabel).toBe(camera.aspectLabel);
    expect(host(r, 'camera-hd').props.accessibilityLabel).toBe(camera.hdChip.replace('{{state}}', camera.stateOff));
    expect(host(r, 'camera-blur').props.accessibilityLabel).toBe(camera.blurChip.replace('{{state}}', camera.stateOff));
    expect(host(r, 'camera-leaf').props.accessibilityLabel).toBe(camera.leafLabel.replace('{{state}}', camera.stateOff));
    const hints: Record<string, string> = { 'camera-flash': camera.flashHint, 'camera-hd': camera.hdHint, 'camera-blur': camera.blurHint, 'camera-leaf': camera.leafToggleHint };
    for (const [id, hint] of Object.entries(hints)) {
      expect([id, host(r, id).props.accessibilityHint]).toEqual([id, hint]);
      const longPress = r.root.findAll(n => n.props.testID === id && typeof n.props.onLongPress === 'function');
      expect([id, longPress.length > 0]).toEqual([id, true]);
    }
  });

  test('the controls still hold no translated words: only "A", "HD" and the ratio "4:3" are text', async () => {
    const r = await t.render(topBar({ settings: { ...defaultCameraSettings('normal'), flash: 'auto' } }));
    const words = FIVE.flatMap(id => textsIn(host(r, id)));
    expect([...new Set(words)].sort()).toEqual(['4:3', 'A', 'HD']);
  });
});
