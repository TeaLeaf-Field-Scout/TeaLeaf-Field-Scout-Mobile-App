/**
 * @format
 */

import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { Icon } from '../src/components/common/Icon';
import { Checkbox, CheckboxView } from '../src/components/selection/Checkbox';
import type { CheckboxProps } from '../src/components/selection/Checkbox';
import { FocusRing } from '../src/components/selection/FocusRing';
import {
  CHECKBOX_BOX_SIZE,
  CHECKBOX_CHECK_SIZE,
  CHECKBOX_RADIUS,
  CHECKBOX_ROW_MIN_HEIGHT,
  checkboxBoxVisual,
} from '../src/components/selection/selectionVisuals';
import { useAppStore } from '../src/store';
import { colors, focusRing, radius, textStyle, touchTargetMin } from '../src/theme';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
const fs = require('fs');
const path = require('path');

/** Pressable is a React.memo wrapper; the renderer exposes its inner type. */
const PressableType = (Pressable as unknown as { type: React.ElementType }).type;

const t = createTestRenderer();
afterEach(async () => {
  await t.unmountAll();
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('en');
  });
});

const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const lower = (v: unknown) => String(v).toLowerCase();

type Renderer = ReactTestRenderer.ReactTestRenderer;

function Box(props: Partial<CheckboxProps>) {
  return (
    <Checkbox
      label="Remember me"
      helper="Keep my Worker ID for next time"
      checked={false}
      onCheckedChange={() => {}}
      testID="cb"
      {...props}
    />
  );
}

const pressable = (r: Renderer) => r.root.findByType(PressableType);
const box = (r: Renderer) => byTestId(r, 'checkbox-box');
const text = (r: Renderer, content: string) =>
  hostElements(r, 'Text').find((n) => n.children.join('') === content)!;
/** The row: the host View that is a 48 dp-minimum flex row. */
const row = (r: Renderer) =>
  hostElements(r, 'View').find(
    (v) => flat(v).flexDirection === 'row' && flat(v).minHeight === 48,
  )!;
/** The text column: the host View that holds the label and the helper. */
const column = (r: Renderer) =>
  hostElements(r, 'View').find((v) => flat(v).flex === 1 && flat(v).gap === 2)!;
/** Focus-ring overlays: absolute, 2 dp ring (the unchecked box also has a 2 dp border, but is not absolute). */
const rings = (r: Renderer) =>
  hostElements(r, 'View').filter(
    (v) => flat(v).borderWidth === focusRing.width && flat(v).position === 'absolute',
  );
const press = async (r: Renderer) => {
  await ReactTestRenderer.act(() => {
    pressable(r).props.onPress({});
  });
};
/** The visual a screen would see while the row is pressed. */
const renderPressed = async (element: React.ReactElement) => {
  const r = await t.render(element);
  const children = pressable(r).props.children as (s: {
    pressed: boolean;
  }) => React.ReactElement;
  return t.render(children({ pressed: true }));
};

describe('Checkbox: anatomy (Figma 71:277)', () => {
  test('the row is top-aligned, with a 12 dp gap, 12 dp vertical padding and a 48 dp minimum', async () => {
    const r = await t.render(<Box />);
    const style = flat(row(r));
    expect(style.flexDirection).toBe('row');
    expect(style.alignItems).toBe('flex-start');
    expect(style.gap).toBe(12);
    expect(style.paddingVertical).toBe(12);
    expect(style.minHeight).toBe(48);
    expect(CHECKBOX_ROW_MIN_HEIGHT).toBe(touchTargetMin);
  });

  test('the whole row is the touch target: the Pressable contains the box and the text', async () => {
    const r = await t.render(<Box />);
    const p = pressable(r);
    expect(p.findAll((n) => n.props.testID === 'checkbox-box').length).toBeGreaterThan(0);
    expect(
      p.findAll((n) => (n.type as unknown) === 'Text' && n.children.join('') === 'Remember me'),
    ).toHaveLength(1);
    expect(flat(p).alignSelf).toBe('stretch');
  });

  test('the box is a 22 dp square with the provisional 6 dp radius', async () => {
    const r = await t.render(<Box />);
    const style = flat(box(r));
    expect(CHECKBOX_BOX_SIZE).toBe(22);
    expect(style.width).toBe(22);
    expect(style.height).toBe(22);
    expect(CHECKBOX_RADIUS).toBe(6);
    expect(style.borderRadius).toBe(6);
  });

  test('the 6 dp radius is a component constant, not a theme token', () => {
    expect(Object.values(radius)).not.toContain(6);
    expect(CHECKBOX_RADIUS).toBe(6);
  });

  test('the label is Type/Label/Field in text.primary', async () => {
    const r = await t.render(<Box />);
    const style = flat(text(r, 'Remember me'));
    const expected = textStyle('labelField', 'en');
    expect(style.fontFamily).toBe(expected.fontFamily);
    expect(style.fontSize).toBe(14);
    expect(style.lineHeight).toBe(20);
    expect(style.letterSpacing).toBe(0.1);
    expect(lower(style.color)).toBe(lower(colors.text.primary));
  });

  test('the helper is Type/Helper/Default in text.secondary, 2 dp under the label', async () => {
    const r = await t.render(<Box />);
    const style = flat(text(r, 'Keep my Worker ID for next time'));
    const expected = textStyle('helperDefault', 'en');
    expect(style.fontFamily).toBe(expected.fontFamily);
    expect(style.fontSize).toBe(14);
    expect(style.lineHeight).toBe(20);
    expect(lower(style.color)).toBe(lower(colors.text.secondary));
    expect(flat(column(r)).gap).toBe(2);
  });

  test('without a helper only the label is shown, and the row stays 48 dp high', async () => {
    const r = await t.render(<Box helper={undefined} />);
    expect(hostElements(r, 'Text')).toHaveLength(1);
    expect(flat(row(r)).minHeight).toBe(48);
  });

  test('the text column shrinks and wraps instead of overflowing', async () => {
    const r = await t.render(<Box />);
    const style = flat(column(r));
    expect(style.flex).toBe(1);
    expect(style.minWidth).toBe(0);
    expect(column(r).findAll((n) => (n.type as unknown) === 'Text')).toHaveLength(2);
  });
});

describe('Checkbox: states', () => {
  test('unchecked: white box, 2 dp border.strong, no check icon', async () => {
    const r = await t.render(<Box checked={false} />);
    const style = flat(box(r));
    expect(lower(style.backgroundColor)).toBe('#ffffff');
    expect(lower(style.borderColor)).toBe('#7a8577');
    expect(style.borderWidth).toBe(2);
    expect(r.root.findAllByType(Svg)).toHaveLength(0);
  });

  test('checked: action.primary fill, no border, a 16 dp white check', async () => {
    const r = await t.render(<Box checked />);
    const style = flat(box(r));
    expect(lower(style.backgroundColor)).toBe('#338732');
    expect(style.borderWidth).toBe(0);
    const svgs = r.root.findAllByType(Svg);
    expect(svgs).toHaveLength(1);
    expect(CHECKBOX_CHECK_SIZE).toBe(16);
    expect(svgs[0].props.width).toBe(16);
    expect(svgs[0].props.height).toBe(16);
    expect(lower(svgs[0].props.stroke)).toBe('#ffffff');
  });

  test('the box has the same size checked and unchecked, so the row does not move', async () => {
    const off = await t.render(<Box checked={false} />);
    const on = await t.render(<Box checked />);
    expect(flat(box(off)).width).toBe(flat(box(on)).width);
    expect(flat(box(off)).height).toBe(flat(box(on)).height);
    expect(flat(row(off))).toEqual(flat(row(on)));
  });

  test('PROVISIONAL: the check is drawn with the shared Icon, so its stroke scales to about 1.33 dp', async () => {
    // Figma specifies a fixed 2 dp stroke. The shared Icon keeps 2 units in a
    // 24-unit viewBox, so 16 dp renders about 1.33 dp. Recorded, not hidden.
    const r = await t.render(<Box checked />);
    const svg = r.root.findAllByType(Svg)[0];
    expect(svg.props.strokeWidth).toBe(2);
    expect((svg.props.strokeWidth * svg.props.width) / 24).toBeCloseTo(1.333, 2);
  });

  test('the check is the registered `check` glyph, not another icon', async () => {
    const pathOf = (r: Renderer) =>
      r.root
        .findAll((n) => typeof n.props.d === 'string')
        .map((n) => n.props.d as string)
        .join('|');
    const checked = await t.render(<Box checked />);
    const check = await t.render(<Icon name="check" size={CHECKBOX_CHECK_SIZE} />);
    const other = await t.render(<Icon name="x" size={CHECKBOX_CHECK_SIZE} />);
    expect(pathOf(checked).length).toBeGreaterThan(0);
    expect(pathOf(checked)).toBe(pathOf(check));
    expect(pathOf(checked)).not.toBe(pathOf(other));
  });

  test('the check is decorative: hidden from screen readers', async () => {
    const r = await t.render(<Box checked />);
    const hidden = r.root.findAll(
      (n) => n.props.importantForAccessibility === 'no-hide-descendants',
    );
    expect(hidden.length).toBeGreaterThan(0);
  });

  test('colours per state come from the semantic tokens', () => {
    expect(checkboxBoxVisual(false, false).background).toBe(colors.background.surfaceRaised);
    expect(checkboxBoxVisual(false, false).borderColor).toBe(colors.border.strong);
    expect(checkboxBoxVisual(true, false).background).toBe(colors.action.primary);
  });
});

describe('Checkbox: pressed (PROVISIONAL, no Figma pressed state)', () => {
  test('an unchecked box fills with background.surface while pressed; border and size are unchanged', async () => {
    const r = await renderPressed(<Box checked={false} />);
    const style = flat(box(r));
    expect(lower(style.backgroundColor)).toBe(lower(colors.background.surface));
    expect(lower(style.borderColor)).toBe(lower(colors.border.strong));
    expect(style.borderWidth).toBe(2);
    expect(style.width).toBe(22);
  });

  test('a checked box has no additional pressed visual', async () => {
    const idle = await t.render(<CheckboxView label="x" checked pressed={false} testID="v" />);
    const pressed = await t.render(<CheckboxView label="x" checked pressed testID="v" />);
    expect(flat(box(pressed))).toEqual(flat(box(idle)));
    expect(checkboxBoxVisual(true, true)).toEqual(checkboxBoxVisual(true, false));
  });

  test('the real component maps the Pressable pressed state to the view', async () => {
    const r = await t.render(<Box />);
    const children = pressable(r).props.children as (s: {
      pressed: boolean;
    }) => React.ReactElement<{ pressed: boolean }>;
    expect(children({ pressed: false }).props.pressed).toBe(false);
    expect(children({ pressed: true }).props.pressed).toBe(true);
  });
});

describe('Checkbox: focus ring (existing focusRing token, whole row)', () => {
  test('is drawn on focus around the whole row and removed on blur', async () => {
    const r = await t.render(<Box />);
    expect(rings(r)).toHaveLength(0);

    await ReactTestRenderer.act(() => {
      pressable(r).props.onFocus();
    });
    expect(rings(r)).toHaveLength(1);
    const ring = flat(rings(r)[0]);
    expect(lower(ring.borderColor)).toBe(lower(focusRing.color));
    expect(ring.borderWidth).toBe(2);
    // 2 dp ring + 2 dp offset outside the row, on every side.
    expect(ring.top).toBe(-4);
    expect(ring.left).toBe(-4);
    expect(ring.right).toBe(-4);
    expect(ring.bottom).toBe(-4);
    expect(ring.position).toBe('absolute');
    // radius.control + 2
    expect(ring.borderRadius).toBe(radius.control + 2);
    expect(ring.borderRadius).toBe(14);

    await ReactTestRenderer.act(() => {
      pressable(r).props.onBlur();
    });
    expect(rings(r)).toHaveLength(0);
  });

  test('the ring is a child of the row itself, so it surrounds the whole row', async () => {
    const r = await t.render(<Box />);
    await ReactTestRenderer.act(() => {
      pressable(r).props.onFocus();
    });
    // Compared as booleans: a failing identity check on test instances would
    // try to print the whole tree.
    const insideRow = row(r).findAll((n) => n.props.testID === 'checkbox-focus-ring');
    expect(insideRow.length).toBeGreaterThan(0);
    const insideBox = box(r).findAll((n) => n.props.testID === 'checkbox-focus-ring');
    expect(insideBox).toHaveLength(0);
  });

  test('the ring ignores touches and adds no layout of its own', async () => {
    const r = await t.render(<Box />);
    await ReactTestRenderer.act(() => {
      pressable(r).props.onFocus();
    });
    const ring = byTestId(r, 'checkbox-focus-ring');
    expect(ring.props.pointerEvents).toBe('none');
    expect(flat(ring).position).toBe('absolute');
  });

  test('FocusRing keeps 4 dp clear of a control with a border: the border width is added to the offset', async () => {
    const none = await t.render(<FocusRing controlRadius={8} testID="fr" />);
    expect(flat(byTestId(none, 'fr')).top).toBe(-4);
    for (const border of [1, 2]) {
      const r = await t.render(<FocusRing controlRadius={8} borderWidth={border} testID="fr" />);
      const style = flat(byTestId(r, 'fr'));
      for (const side of ['top', 'left', 'right', 'bottom'] as const) {
        expect(style[side]).toBe(-(4 + border));
      }
    }
  });

  test('FocusRing offsets itself from the radius of the control it surrounds', async () => {
    const r = await t.render(<FocusRing controlRadius={8} testID="fr" />);
    expect(flat(byTestId(r, 'fr')).borderRadius).toBe(10);
  });
});

describe('Checkbox: interaction (controlled)', () => {
  test('pressing an unchecked checkbox requests true', async () => {
    const onCheckedChange = jest.fn();
    const r = await t.render(<Box checked={false} onCheckedChange={onCheckedChange} />);
    await press(r);
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  test('pressing a checked checkbox requests false', async () => {
    const onCheckedChange = jest.fn();
    const r = await t.render(<Box checked onCheckedChange={onCheckedChange} />);
    await press(r);
    expect(onCheckedChange).toHaveBeenCalledWith(false);
  });

  test('keeps no state of its own: it shows whatever `checked` says, even after a press', async () => {
    const onCheckedChange = jest.fn();
    const r = await t.render(<Box checked={false} onCheckedChange={onCheckedChange} />);
    await press(r);
    expect(r.root.findAllByType(Svg)).toHaveLength(0);
    expect(flat(box(r)).borderWidth).toBe(2);

    await ReactTestRenderer.act(() => {
      r.update(<Box checked onCheckedChange={onCheckedChange} />);
    });
    expect(r.root.findAllByType(Svg)).toHaveLength(1);
  });

  test('a parent that owns the state toggles it', async () => {
    function Parent() {
      const [on, setOn] = React.useState(false);
      return <Checkbox label="x" checked={on} onCheckedChange={setOn} testID="cb" />;
    }
    const r = await t.render(<Parent />);
    expect(pressable(r).props.accessibilityState).toEqual({ checked: false });
    await press(r);
    expect(pressable(r).props.accessibilityState).toEqual({ checked: true });
    await press(r);
    expect(pressable(r).props.accessibilityState).toEqual({ checked: false });
  });
});

describe('Checkbox: accessibility', () => {
  test('is a checkbox with the checked state', async () => {
    const off = await t.render(<Box checked={false} />);
    expect(pressable(off).props.accessibilityRole).toBe('checkbox');
    expect(pressable(off).props.accessibilityState).toEqual({ checked: false });
    const on = await t.render(<Box checked />);
    expect(pressable(on).props.accessibilityState).toEqual({ checked: true });
  });

  test('the label is the spoken name and the helper is the hint', async () => {
    const r = await t.render(<Box />);
    expect(pressable(r).props.accessibilityLabel).toBe('Remember me');
    expect(pressable(r).props.accessibilityHint).toBe('Keep my Worker ID for next time');
  });

  test('without a helper there is no hint', async () => {
    const r = await t.render(<Box helper={undefined} />);
    expect(pressable(r).props.accessibilityHint).toBeUndefined();
  });

  test('the checked state is not colour alone: the box also gains a check glyph and loses its border', async () => {
    const off = await t.render(<Box checked={false} />);
    const on = await t.render(<Box checked />);
    expect(off.root.findAllByType(Svg)).toHaveLength(0);
    expect(on.root.findAllByType(Svg)).toHaveLength(1);
    expect(flat(box(off)).borderWidth).not.toBe(flat(box(on)).borderWidth);
  });

  test('the touch target is at least 48 dp', async () => {
    const r = await t.render(<Box helper={undefined} />);
    expect(flat(row(r)).minHeight as number).toBeGreaterThanOrEqual(touchTargetMin);
  });

  test('system font scaling stays enabled on the label and the helper', async () => {
    const r = await t.render(<Box />);
    for (const node of hostElements(r, 'Text')) {
      expect(node.props.allowFontScaling).not.toBe(false);
      expect(node.props.maxFontSizeMultiplier).toBeUndefined();
    }
  });

  test('has no disabled variant: the contract does not accept `disabled`', () => {
    const element = (
      // @ts-expect-error Figma has no disabled Checkbox
      <Checkbox label="x" checked={false} onCheckedChange={() => {}} disabled />
    );
    expect(element).toBeDefined();
  });
});

describe('Checkbox: wrapping and language', () => {
  test('a long label wraps: the text column is flexible and the row has no fixed height', async () => {
    const long = 'A long label that has to wrap onto a second line when the screen is narrow';
    const r = await t.render(<Box label={long} />);
    const style = flat(row(r));
    expect(style.height).toBeUndefined();
    expect(style.minHeight).toBe(48);
    expect(text(r, long).props.numberOfLines).toBeUndefined();
  });

  test('English uses Inter', async () => {
    const r = await t.render(<Box />);
    expect(flat(text(r, 'Remember me')).fontFamily).toBe(textStyle('labelField', 'en').fontFamily);
    expect(flat(text(r, 'Keep my Worker ID for next time')).fontFamily).toBe(
      textStyle('helperDefault', 'en').fontFamily,
    );
  });

  test('Sinhala text uses Noto Sans Sinhala for the label and the helper', async () => {
    const r = await t.render(<Box label="සිංහල නියැදි පෙළ" helper="සිංහල නියැදි පෙළ සහ තවත්" />);
    expect(flat(text(r, 'සිංහල නියැදි පෙළ')).fontFamily).toBe(textStyle('labelField', 'si').fontFamily);
    expect(flat(text(r, 'සිංහල නියැදි පෙළ සහ තවත්')).fontFamily).toBe(
      textStyle('helperDefault', 'si').fontFamily,
    );
  });

  test('Tamil text uses Noto Sans Tamil for the label and the helper', async () => {
    const r = await t.render(<Box label="தமிழ் மாதிரி உரை" helper="தமிழ் மாதிரி உரை மற்றும்" />);
    expect(flat(text(r, 'தமிழ் மாதிரி உரை')).fontFamily).toBe(textStyle('labelField', 'ta').fontFamily);
    expect(flat(text(r, 'தமிழ் மாதிரி உரை மற்றும்')).fontFamily).toBe(
      textStyle('helperDefault', 'ta').fontFamily,
    );
  });

  test('Sinhala and Tamil keep the same box and row geometry as English', async () => {
    const en = await t.render(<Box />);
    const si = await t.render(<Box label="සිංහල" helper="සිංහල පෙළ" />);
    const ta = await t.render(<Box label="தமிழ்" helper="தமிழ் உரை" />);
    for (const r of [si, ta]) {
      expect(flat(box(r))).toEqual(flat(box(en)));
      expect(flat(row(r))).toEqual(flat(row(en)));
    }
  });
});

describe('Checkbox: type contracts', () => {
  test('label, checked and onCheckedChange are required; the contract is closed', () => {
    const cases = [
      // @ts-expect-error the label is required
      <Checkbox checked onCheckedChange={() => {}} />,
      // @ts-expect-error checked is required (the component is controlled)
      <Checkbox label="x" onCheckedChange={() => {}} />,
      // @ts-expect-error onCheckedChange is required
      <Checkbox label="x" checked />,
      // @ts-expect-error there is no uncontrolled default
      <Checkbox label="x" defaultChecked onCheckedChange={() => {}} />,
      // @ts-expect-error the handler receives a boolean
      <Checkbox label="x" checked onCheckedChange={(v: string) => v} />,
      // @ts-expect-error the checkbox takes no children
      <Checkbox label="x" checked onCheckedChange={() => {}}>
        <></>
      </Checkbox>,
    ];
    expect(cases).toHaveLength(6);
  });
});

describe('selection components do only presentation', () => {
  const files: { name: string; text: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        files.push({ name: entry.name, text: fs.readFileSync(full, 'utf8') });
      }
    }
  };
  walk(path.join(__dirname, '..', 'src', 'components', 'selection'));

  // No API or network, navigation, timers, storage or persistence, translation,
  // app state, and nothing about authentication or Remember Me. Pressable and
  // local focus/pressed state are the component's own interaction and are allowed.
  const FORBIDDEN =
    /\b(fetch|axios|XMLHttpRequest|NetInfo|netinfo|isConnected|connectivity|navigation|useNavigation|navigate|setTimeout|setInterval|requestAnimationFrame|AsyncStorage|SecureStore|MMKV|localStorage|useTranslation|i18n|queryClient|useQuery|useAppStore|http|https|login|logout|signIn|password|token|session|rememberMe|persist|keychain)\b/i;

  // Real project vocabulary that does not belong in a generic selection control.
  const BUSINESS =
    /\b(blister|blight|leaf spot|pest damage|lesion|severity|moderate|division|estate|underside|clustered|isolated)\b/i;

  const code = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  test('the Checkpoint 1 sources are checked', () => {
    const names = files.map((f) => f.name);
    for (const name of ['Checkbox.tsx', 'FocusRing.tsx', 'selectionVisuals.ts']) {
      expect(names).toContain(name);
    }
  });

  test('none of them contains API, navigation, timer, storage, authentication or app-state logic', () => {
    const offenders = files
      .map((f) => ({ name: f.name, hit: FORBIDDEN.exec(code(f.text))?.[0] }))
      .filter((f) => f.hit !== undefined);
    expect(offenders).toEqual([]);
  });

  test('none of them contains catalogue, severity or division values', () => {
    const offenders = files
      .map((f) => ({ name: f.name, hit: BUSINESS.exec(code(f.text))?.[0] }))
      .filter((f) => f.hit !== undefined);
    expect(offenders).toEqual([]);
  });

  test('the checks recognise what they are meant to catch', () => {
    for (const snippet of ['fetch(url)', 'AsyncStorage.setItem', 'setTimeout(fn, 1)', 'useNavigation()', 'rememberMe']) {
      expect(FORBIDDEN.test(snippet)).toBe(true);
    }
    for (const snippet of ['Blister blight', 'Division DIV-001', 'Severity']) {
      expect(BUSINESS.test(snippet)).toBe(true);
    }
    expect(FORBIDDEN.test('accessibilityRole="checkbox"')).toBe(false);
  });

  test('the Checkbox contract has no remember-me, storage or persistence prop', () => {
    const checkbox = files.find((f) => f.name === 'Checkbox.tsx')!;
    expect(/rememb|persist|storage|AsyncStorage/i.test(code(checkbox.text))).toBe(false);
  });
});
