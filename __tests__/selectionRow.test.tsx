/**
 * @format
 */

import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { Checkbox } from '../src/components/selection/Checkbox';
import { ChoiceChip } from '../src/components/selection/ChoiceChip';
import { SelectionRow, SelectionRowView } from '../src/components/selection/SelectionRow';
import type { SelectionRowProps } from '../src/components/selection/SelectionRow';
import { SelectionRowGroup } from '../src/components/selection/SelectionRowGroup';
import type {
  SelectionRowGroupProps,
  SelectionRowOption,
} from '../src/components/selection/SelectionRowGroup';
import {
  ROW_GAP,
  ROW_MIN_HEIGHT,
  ROW_PADDING_HORIZONTAL,
  ROW_PADDING_VERTICAL,
  ROW_RADIO_BORDER,
  ROW_RADIO_DOT_SIZE,
  ROW_RADIO_SIZE,
  ROW_TEXT_GAP,
  radioVisuals,
  rowGroupGap,
  rowVisualState,
  rowVisuals,
} from '../src/components/selection/selectionVisuals';
import { useAppStore } from '../src/store';
import {
  colors,
  focusRing,
  focusRingRadius,
  radius,
  semanticSpacing,
  textStyle,
  touchTargetMin,
} from '../src/theme';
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

type Renderer = ReactTestRenderer.ReactTestRenderer;
type Instance = ReactTestRenderer.ReactTestInstance;

const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const lower = (v: unknown) => String(v).toLowerCase();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function Row(props: Partial<SelectionRowProps>) {
  return (
    <SelectionRow
      title="Option"
      subtitle="Supporting detail"
      selected={false}
      onPress={() => {}}
      testID="row"
      {...props}
    />
  );
}

const pressable = (r: Renderer) => r.root.findByType(PressableType);
const scopeRoot = (scope: Renderer | Instance): Instance => ('root' in scope ? scope.root : scope);
/** The row box: the host View that is a 56 dp-minimum flex row with the control radius. */
const rowBox = (scope: Renderer | Instance) =>
  scopeRoot(scope).findAll(
    (n) =>
      (n.type as unknown) === 'View' &&
      flat(n).minHeight === ROW_MIN_HEIGHT &&
      flat(n).borderRadius === radius.control,
  )[0];
const radioOf = (scope: Renderer | Instance) =>
  scopeRoot(scope).findAll(
    (n) => (n.type as unknown) === 'View' && n.props.testID === 'selection-row-radio',
  )[0];
const dotsOf = (scope: Renderer | Instance) =>
  scopeRoot(scope).findAll(
    (n) => (n.type as unknown) === 'View' && n.props.testID === 'selection-row-dot',
  );
const textOf = (scope: Renderer | Instance, content: string) =>
  scopeRoot(scope)
    .findAll((n) => (n.type as unknown) === 'Text')
    .find((n) => n.children.join('') === content)!;
const texts = (scope: Renderer | Instance) =>
  scopeRoot(scope).findAll((n) => (n.type as unknown) === 'Text');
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

const OPTIONS: SelectionRowOption[] = [
  { value: 'a', title: 'Option A', subtitle: 'Supporting detail' },
  { value: 'b', title: 'Option B' },
  { value: 'c', title: 'Option C', subtitle: 'More detail' },
];

function Group(props: Partial<SelectionRowGroupProps>) {
  const merged = {
    accessibilityLabel: 'Sample rows',
    options: OPTIONS,
    onValueChange: () => {},
    testID: 'g',
    ...props,
  } as SelectionRowGroupProps;
  return <SelectionRowGroup {...merged} />;
}

const groupView = (r: Renderer) =>
  hostElements(r, 'View').find((v) => v.props.accessibilityRole === 'radiogroup')!;
/** Every row Pressable in a group, in order. */
const rows = (r: Renderer) =>
  r.root.findAllByType(PressableType).filter((p) => p.props.accessibilityRole === 'radio');
const checked = (r: Renderer) => rows(r).map((p) => p.props.accessibilityState.checked);
const pressRow = async (r: Renderer, index: number) => {
  await ReactTestRenderer.act(() => {
    rows(r)[index].props.onPress({});
  });
};

// ---------------------------------------------------------------------------
// SelectionRow
// ---------------------------------------------------------------------------

describe('SelectionRow: anatomy (Figma 25:235)', () => {
  test('the Figma constants are exact', () => {
    expect(ROW_MIN_HEIGHT).toBe(56);
    expect(ROW_PADDING_HORIZONTAL).toBe(16);
    expect(ROW_PADDING_VERTICAL).toBe(12);
    expect(ROW_GAP).toBe(12);
    expect(ROW_TEXT_GAP).toBe(2);
    expect(ROW_RADIO_SIZE).toBe(22);
    expect(ROW_RADIO_BORDER).toBe(2);
    expect(ROW_RADIO_DOT_SIZE).toBe(10);
  });

  test('is a flex row, at least 56 dp high, with 16 / 12 dp padding, a 12 dp gap and the control radius', async () => {
    const r = await t.render(<Row />);
    const style = flat(rowBox(r));
    expect(style.flexDirection).toBe('row');
    expect(style.alignItems).toBe('center');
    expect(style.minHeight).toBe(56);
    expect(style.paddingHorizontal).toBe(16);
    expect(style.paddingVertical).toBe(12);
    expect(style.gap).toBe(12);
    expect(style.borderRadius).toBe(radius.control);
    expect(radius.control).toBe(12);
  });

  test('has no fixed height, so the row can grow with its text', async () => {
    for (const selected of [false, true]) {
      const r = await t.render(<Row selected={selected} />);
      expect(flat(rowBox(r)).height).toBeUndefined();
      expect(flat(rowBox(r)).minHeight).toBe(56);
    }
  });

  test('the whole row is the touch target: the Pressable holds the radio and the text, and is at least 48 dp', async () => {
    const r = await t.render(<Row />);
    const p = pressable(r);
    expect(flat(p).alignSelf).toBe('stretch');
    expect(radioOf(p)).toBeDefined();
    expect(textOf(p, 'Option')).toBeDefined();
    expect(textOf(p, 'Supporting detail')).toBeDefined();
    expect(flat(rowBox(p)).minHeight as number).toBeGreaterThanOrEqual(touchTargetMin);
  });

  test('the text column shrinks and wraps, with a 2 dp gap between the title and the subtitle', async () => {
    const r = await t.render(<Row />);
    const column = hostElements(r, 'View').find((v) => flat(v).flex === 1 && flat(v).gap === 2)!;
    expect(flat(column).minWidth).toBe(0);
    expect(texts(column)).toHaveLength(2);
  });

  test('the title is Type/Body/Default in text.primary', async () => {
    const r = await t.render(<Row />);
    const style = flat(textOf(r, 'Option'));
    const expected = textStyle('bodyDefault', 'en');
    expect(style.fontFamily).toBe(expected.fontFamily);
    expect(style.fontSize).toBe(16);
    expect(style.lineHeight).toBe(24);
    expect(lower(style.color)).toBe(lower(colors.text.primary));
  });

  test('the subtitle is Type/Body/Small in text.secondary', async () => {
    const r = await t.render(<Row />);
    const style = flat(textOf(r, 'Supporting detail'));
    const expected = textStyle('bodySmall', 'en');
    expect(style.fontFamily).toBe(expected.fontFamily);
    expect(style.fontSize).toBe(14);
    expect(style.lineHeight).toBe(20);
    expect(lower(style.color)).toBe(lower(colors.text.secondary));
  });

  test('without a subtitle only the title is shown, and an empty subtitle counts as none', async () => {
    const none = await t.render(<Row subtitle={undefined} />);
    expect(texts(none)).toHaveLength(1);
    const empty = await t.render(<Row subtitle="" />);
    expect(texts(empty)).toHaveLength(1);
    expect(flat(rowBox(none)).minHeight).toBe(56);
    expect(flat(rowBox(empty)).minHeight).toBe(56);
  });

  test('the Figma heights follow from the styles: 72 dp unselected and 74 dp selected with a subtitle', async () => {
    // padding + (title line 24 + 2 dp gap + subtitle line 20) + the border on both sides
    const content =
      (textStyle('bodyDefault', 'en').lineHeight as number) +
      ROW_TEXT_GAP +
      (textStyle('bodySmall', 'en').lineHeight as number);
    expect(content).toBe(46);
    const off = flat(rowBox(await t.render(<Row selected={false} />)));
    const on = flat(rowBox(await t.render(<Row selected />)));
    expect((off.paddingVertical as number) * 2 + content + (off.borderWidth as number) * 2).toBe(72);
    expect((on.paddingVertical as number) * 2 + content + (on.borderWidth as number) * 2).toBe(74);
  });

  test('a row without a subtitle stays at the 56 dp minimum in both states', async () => {
    // 24 dp padding + one 24 dp line + the border is below 56, so the minimum decides
    for (const selected of [false, true]) {
      const style = flat(rowBox(await t.render(<Row subtitle={undefined} selected={selected} />)));
      const natural =
        (style.paddingVertical as number) * 2 + 24 + (style.borderWidth as number) * 2;
      expect(natural).toBeLessThan(56);
      expect(style.minHeight).toBe(56);
    }
  });
});

describe('SelectionRow: the radio (drawn with views, no new asset)', () => {
  test('unselected: an empty 22 dp circle with a 2 dp border.strong ring', async () => {
    const r = await t.render(<Row selected={false} />);
    const style = flat(radioOf(r));
    expect(style.width).toBe(22);
    expect(style.height).toBe(22);
    expect(style.borderRadius).toBe(11);
    expect(style.borderWidth).toBe(2);
    expect(lower(style.borderColor)).toBe('#7a8577');
    expect(style.backgroundColor).toBeUndefined();
    expect(dotsOf(r)).toHaveLength(0);
  });

  test('selected: a 2 dp brand.primary ring with a centred 10 dp dot', async () => {
    const r = await t.render(<Row selected />);
    const style = flat(radioOf(r));
    expect(style.width).toBe(22);
    expect(style.height).toBe(22);
    expect(style.borderRadius).toBe(11);
    expect(style.borderWidth).toBe(2);
    expect(lower(style.borderColor)).toBe('#338732');
    expect(style.alignItems).toBe('center');
    expect(style.justifyContent).toBe('center');
    const dots = dotsOf(r);
    expect(dots).toHaveLength(1);
    const dot = flat(dots[0]);
    expect(dot.width).toBe(10);
    expect(dot.height).toBe(10);
    expect(dot.borderRadius).toBe(5);
    expect(lower(dot.backgroundColor)).toBe('#338732');
  });

  test('the radio is the same size in both states, so the row does not shift', async () => {
    const off = flat(radioOf(await t.render(<Row selected={false} />)));
    const on = flat(radioOf(await t.render(<Row selected />)));
    expect(off.width).toBe(on.width);
    expect(off.height).toBe(on.height);
    expect(off.borderWidth).toBe(on.borderWidth);
  });

  test('uses no image, icon or SVG: nothing is added or redrawn', async () => {
    for (const selected of [false, true]) {
      const r = await t.render(<Row selected={selected} />);
      expect(r.root.findAllByType(Svg)).toHaveLength(0);
    }
  });

  test('the radio colours come from the semantic tokens', () => {
    expect(radioVisuals.unselected.borderColor).toBe(colors.border.strong);
    expect(radioVisuals.selected.borderColor).toBe(colors.brand.primary);
    expect(radioVisuals.selected.dotColor).toBe(colors.brand.primary);
  });
});

describe('SelectionRow: states (Figma Selected=No, Selected=Yes)', () => {
  test('unselected: raised surface, 1 dp border.default', async () => {
    const r = await t.render(<Row selected={false} />);
    const style = flat(rowBox(r));
    expect(lower(style.backgroundColor)).toBe('#ffffff');
    expect(lower(style.borderColor)).toBe('#c9d2c6');
    expect(style.borderWidth).toBe(1);
  });

  test('selected: surface green, 2 dp brand.primary', async () => {
    const r = await t.render(<Row selected />);
    const style = flat(rowBox(r));
    expect(lower(style.backgroundColor)).toBe('#eaf3e8');
    expect(lower(style.borderColor)).toBe('#338732');
    expect(style.borderWidth).toBe(2);
  });

  test('selection is not colour alone: the dot, the border width and the fill all change', async () => {
    const off = await t.render(<Row selected={false} />);
    const on = await t.render(<Row selected />);
    expect(dotsOf(off)).toHaveLength(0);
    expect(dotsOf(on)).toHaveLength(1);
    expect(flat(rowBox(off)).borderWidth).not.toBe(flat(rowBox(on)).borderWidth);
    expect(flat(rowBox(off)).backgroundColor).not.toBe(flat(rowBox(on)).backgroundColor);
    expect(flat(radioOf(off)).borderColor).not.toBe(flat(radioOf(on)).borderColor);
  });

  test('the title and subtitle colours do not change with the selection (Figma)', async () => {
    const off = await t.render(<Row selected={false} />);
    const on = await t.render(<Row selected />);
    expect(flat(textOf(off, 'Option')).color).toBe(flat(textOf(on, 'Option')).color);
    expect(flat(textOf(off, 'Supporting detail')).color).toBe(
      flat(textOf(on, 'Supporting detail')).color,
    );
  });

  test('the visual table comes from the semantic tokens', () => {
    expect(rowVisuals.default.background).toBe(colors.background.surfaceRaised);
    expect(rowVisuals.default.borderColor).toBe(colors.border.default);
    expect(rowVisuals.selected.background).toBe(colors.background.surface);
    expect(rowVisuals.selected.borderColor).toBe(colors.brand.primary);
  });
});

describe('SelectionRow: pressed (PROVISIONAL, no Figma pressed state)', () => {
  test('an unselected row fills with background.surface while pressed; border and size are unchanged', async () => {
    const r = await renderPressed(<Row selected={false} />);
    const style = flat(rowBox(r));
    expect(lower(style.backgroundColor)).toBe(lower(colors.background.surface));
    expect(lower(style.borderColor)).toBe(lower(colors.border.default));
    expect(style.borderWidth).toBe(1);
    expect(style.minHeight).toBe(56);
  });

  test('a selected row has no additional pressed visual', async () => {
    const idle = await t.render(<SelectionRowView title="x" selected pressed={false} />);
    const pressed = await t.render(<SelectionRowView title="x" selected pressed />);
    expect(flat(rowBox(pressed))).toEqual(flat(rowBox(idle)));
    expect(flat(radioOf(pressed))).toEqual(flat(radioOf(idle)));
    expect(rowVisualState({ selected: true, pressed: true })).toBe('selected');
  });

  test('the state is derived in one place with the documented precedence', () => {
    expect(rowVisualState({ selected: false, pressed: false })).toBe('default');
    expect(rowVisualState({ selected: false, pressed: true })).toBe('pressed');
    expect(rowVisualState({ selected: true, pressed: false })).toBe('selected');
    expect(rowVisualState({ selected: true, pressed: true })).toBe('selected');
  });

  test('the real component maps the Pressable pressed state to the view', async () => {
    const r = await t.render(<Row />);
    const children = pressable(r).props.children as (s: {
      pressed: boolean;
    }) => React.ReactElement<{ pressed: boolean }>;
    expect(children({ pressed: false }).props.pressed).toBe(false);
    expect(children({ pressed: true }).props.pressed).toBe(true);
  });
});

describe('SelectionRow: focus ring (existing focusRing token, whole row)', () => {
  test('is drawn on focus around the whole row and removed on blur', async () => {
    const r = await t.render(<Row />);
    expect(rings(r)).toHaveLength(0);

    await ReactTestRenderer.act(() => {
      pressable(r).props.onFocus();
    });
    expect(rings(r)).toHaveLength(1);
    const ring = flat(rings(r)[0]);
    expect(lower(ring.borderColor)).toBe(lower(focusRing.color));
    expect(ring.borderWidth).toBe(2);
    expect(ring.position).toBe('absolute');
    // 4 dp outside the row's outer edge: the 1 dp border is added to the 4 dp offset
    for (const side of ['top', 'left', 'right', 'bottom'] as const) {
      expect(ring[side]).toBe(-5);
    }
    expect(ring.borderRadius).toBe(focusRingRadius(radius.control));
    expect(ring.borderRadius).toBe(14);

    await ReactTestRenderer.act(() => {
      pressable(r).props.onBlur();
    });
    expect(rings(r)).toHaveLength(0);
  });

  test('the ring is a child of the row itself and ignores touches', async () => {
    const r = await t.render(<Row />);
    await ReactTestRenderer.act(() => {
      pressable(r).props.onFocus();
    });
    // booleans, never instances: a failing identity check would print the tree
    expect(rowBox(r).findAll((n) => n.props.testID === 'selection-row-focus-ring').length).toBeGreaterThan(0);
    expect(byTestId(r, 'selection-row-focus-ring').props.pointerEvents).toBe('none');
  });

  test('the ring is 4 dp clear of the row edge in both states, so it does not change size when the row is selected', async () => {
    for (const selected of [false, true]) {
      const r = await t.render(<Row selected={selected} />);
      await ReactTestRenderer.act(() => {
        pressable(r).props.onFocus();
      });
      const border = flat(rowBox(r)).borderWidth as number;
      const ring = flat(rings(r)[0]);
      for (const side of ['top', 'left', 'right', 'bottom'] as const) {
        expect(-(ring[side] as number) - border).toBe(4);
      }
    }
  });

  test('a focused row keeps the same box geometry as an unfocused one', async () => {
    const plain = await t.render(<SelectionRowView title="x" selected={false} />);
    const focused = await t.render(<SelectionRowView title="x" selected={false} focused />);
    expect(flat(rowBox(focused))).toEqual(flat(rowBox(plain)));
  });

  test('the ring is the same distance from the edge as in the Checkbox and the ChoiceChip (shared FocusRing)', async () => {
    const clear = async (element: React.ReactElement, border: number) => {
      const r = await t.render(element);
      await ReactTestRenderer.act(() => {
        r.root.findByType(PressableType).props.onFocus();
      });
      const ring = flat(rings(r)[0]);
      return -(ring.top as number) - border;
    };
    expect(await clear(<Row />, 1)).toBe(4);
    expect(await clear(<Checkbox label="x" checked={false} onCheckedChange={() => {}} />, 0)).toBe(4);
    expect(await clear(<ChoiceChip label="x" selected={false} onPress={() => {}} />, 1)).toBe(4);
  });
});

describe('SelectionRow: interaction (controlled, single choice)', () => {
  test('pressing an unselected row calls onPress once', async () => {
    const onPress = jest.fn();
    const r = await t.render(<Row onPress={onPress} />);
    await press(r);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('pressing the selected row does nothing: a single choice is not deselected', async () => {
    const onPress = jest.fn();
    const r = await t.render(<Row selected onPress={onPress} />);
    await press(r);
    expect(onPress).not.toHaveBeenCalled();
  });

  test('keeps no state of its own: it shows whatever `selected` says, even after a press', async () => {
    const r = await t.render(<Row selected={false} />);
    await press(r);
    expect(dotsOf(r)).toHaveLength(0);
    expect(pressable(r).props.accessibilityState).toEqual({ checked: false });
    await ReactTestRenderer.act(() => {
      r.update(<Row selected />);
    });
    expect(dotsOf(r)).toHaveLength(1);
    expect(pressable(r).props.accessibilityState).toEqual({ checked: true });
  });

  test('activating the focused row (ENTER) goes through the same press, and the ring stays', async () => {
    const onPress = jest.fn();
    const r = await t.render(<Row onPress={onPress} />);
    await ReactTestRenderer.act(() => {
      pressable(r).props.onFocus();
    });
    await press(r);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(rings(r)).toHaveLength(1);
  });
});

describe('SelectionRow: accessibility', () => {
  test('is a radio whose checked state is the selected value, with no disabled state', async () => {
    const off = await t.render(<Row selected={false} />);
    expect(pressable(off).props.accessibilityRole).toBe('radio');
    expect(pressable(off).props.accessibilityState).toEqual({ checked: false });
    const on = await t.render(<Row selected />);
    expect(pressable(on).props.accessibilityState).toEqual({ checked: true });
    expect(pressable(on).props.disabled).toBeUndefined();
  });

  test('the spoken name is the title, then the subtitle, and an explicit accessibilityLabel wins', async () => {
    const both = await t.render(<Row title="Division DIV" subtitle="Estate row" />);
    expect(pressable(both).props.accessibilityLabel).toBe('Division DIV, Estate row');
    const titleOnly = await t.render(<Row title="Only title" subtitle={undefined} />);
    expect(pressable(titleOnly).props.accessibilityLabel).toBe('Only title');
    const empty = await t.render(<Row title="Only title" subtitle="" />);
    expect(pressable(empty).props.accessibilityLabel).toBe('Only title');
    const custom = await t.render(<Row title="Opt" accessibilityLabel="Option, full name" />);
    expect(pressable(custom).props.accessibilityLabel).toBe('Option, full name');
  });

  test('the radio and the dot add nothing to the accessibility tree', async () => {
    const r = await t.render(<Row selected />);
    expect(radioOf(r).props.accessibilityRole).toBeUndefined();
    expect(radioOf(r).props.accessible).toBeUndefined();
    expect(dotsOf(r)[0].props.accessibilityRole).toBeUndefined();
  });

  test('the touch target is at least 48 dp in both states', async () => {
    for (const selected of [false, true]) {
      const r = await t.render(<Row selected={selected} subtitle={undefined} />);
      expect(flat(rowBox(r)).minHeight as number).toBeGreaterThanOrEqual(touchTargetMin);
    }
  });

  test('system font scaling stays enabled on the title and the subtitle', async () => {
    const r = await t.render(<Row />);
    for (const node of hostElements(r, 'Text')) {
      expect(node.props.allowFontScaling).not.toBe(false);
      expect(node.props.maxFontSizeMultiplier).toBeUndefined();
    }
  });
});

describe('SelectionRow: wrapping and language', () => {
  test('a long title and subtitle wrap: no line limit, a flexible column and a row without a fixed height', async () => {
    const title = 'A long title that has to wrap onto a second line when the screen is narrow';
    const subtitle = 'A long supporting sentence that also wraps onto several lines.';
    const r = await t.render(<Row title={title} subtitle={subtitle} />);
    for (const content of [title, subtitle]) {
      expect(textOf(r, content).props.numberOfLines).toBeUndefined();
      expect(textOf(r, content).props.ellipsizeMode).toBeUndefined();
    }
    const column = hostElements(r, 'View').find((v) => flat(v).flex === 1 && flat(v).gap === 2)!;
    expect(flat(column).minWidth).toBe(0);
    expect(flat(rowBox(r)).height).toBeUndefined();
    expect(flat(rowBox(r)).minHeight).toBe(56);
  });

  test('the radio keeps its size when the text wraps (it does not shrink or stretch)', async () => {
    const r = await t.render(<Row title={'word '.repeat(40)} />);
    expect(flat(radioOf(r)).width).toBe(22);
    expect(flat(radioOf(r)).height).toBe(22);
    expect(flat(radioOf(r)).flexShrink).toBeUndefined();
  });

  test('English uses Inter', async () => {
    const r = await t.render(<Row />);
    expect(flat(textOf(r, 'Option')).fontFamily).toBe(textStyle('bodyDefault', 'en').fontFamily);
    expect(flat(textOf(r, 'Supporting detail')).fontFamily).toBe(textStyle('bodySmall', 'en').fontFamily);
  });

  test('a Sinhala title and subtitle use Noto Sans Sinhala', async () => {
    const r = await t.render(<Row title="සිංහල නියැදි පෙළ" subtitle="සිංහල නියැදි පෙළ සහ තවත්" />);
    expect(flat(textOf(r, 'සිංහල නියැදි පෙළ')).fontFamily).toBe(textStyle('bodyDefault', 'si').fontFamily);
    expect(flat(textOf(r, 'සිංහල නියැදි පෙළ සහ තවත්')).fontFamily).toBe(
      textStyle('bodySmall', 'si').fontFamily,
    );
  });

  test('a Tamil title and subtitle use Noto Sans Tamil', async () => {
    const r = await t.render(<Row title="தமிழ் மாதிரி உரை" subtitle="தமிழ் மாதிரி உரை மற்றும்" />);
    expect(flat(textOf(r, 'தமிழ் மாதிரி உரை')).fontFamily).toBe(textStyle('bodyDefault', 'ta').fontFamily);
    expect(flat(textOf(r, 'தமிழ் மாதிரி உரை மற்றும்')).fontFamily).toBe(
      textStyle('bodySmall', 'ta').fontFamily,
    );
  });

  test('a native-script title over an English subtitle keeps each in its own font (language picker)', async () => {
    await ReactTestRenderer.act(() => {
      useAppStore.getState().setLanguage('en');
    });
    const sinhala = await t.render(<Row title="සිංහල" subtitle="Sinhala" />);
    expect(flat(textOf(sinhala, 'සිංහල')).fontFamily).toBe(textStyle('bodyDefault', 'si').fontFamily);
    expect(flat(textOf(sinhala, 'Sinhala')).fontFamily).toBe(textStyle('bodySmall', 'en').fontFamily);
    const tamil = await t.render(<Row title="தமிழ்" subtitle="Tamil" />);
    expect(flat(textOf(tamil, 'தமிழ்')).fontFamily).toBe(textStyle('bodyDefault', 'ta').fontFamily);
    expect(flat(textOf(tamil, 'Tamil')).fontFamily).toBe(textStyle('bodySmall', 'en').fontFamily);
  });

  test('the app language does not override the script of native-script text', async () => {
    for (const language of ['en', 'si', 'ta'] as const) {
      await ReactTestRenderer.act(() => {
        useAppStore.getState().setLanguage(language);
      });
      const r = await t.render(<Row title="සිංහල" subtitle="தமிழ்" />);
      expect(flat(textOf(r, 'සිංහල')).fontFamily).toBe(textStyle('bodyDefault', 'si').fontFamily);
      expect(flat(textOf(r, 'தமிழ்')).fontFamily).toBe(textStyle('bodySmall', 'ta').fontFamily);
    }
  });

  test('Latin text follows the app language, exactly as AppText does everywhere else', async () => {
    await ReactTestRenderer.act(() => {
      useAppStore.getState().setLanguage('si');
    });
    const r = await t.render(<Row title="English" subtitle="English name" />);
    expect(flat(textOf(r, 'English')).fontFamily).toBe(textStyle('bodyDefault', 'si').fontFamily);
    expect(flat(textOf(r, 'English name')).fontFamily).toBe(textStyle('bodySmall', 'si').fontFamily);
  });

  test('Sinhala and Tamil rows have the same row and radio geometry as English', async () => {
    const en = await t.render(<Row title="Option" subtitle="Detail" />);
    const si = await t.render(<Row title="සිංහල" subtitle="විස්තරය" />);
    const ta = await t.render(<Row title="தமிழ்" subtitle="விவரம்" />);
    for (const r of [si, ta]) {
      expect(flat(rowBox(r))).toEqual(flat(rowBox(en)));
      expect(flat(radioOf(r))).toEqual(flat(radioOf(en)));
    }
  });
});

describe('SelectionRow: type contracts', () => {
  test('title, selected and onPress are required; there is no disabled variant and the contract is closed', () => {
    const cases = [
      // @ts-expect-error the title is required
      <SelectionRow selected onPress={() => {}} />,
      // @ts-expect-error selected is required (the row is controlled)
      <SelectionRow title="x" onPress={() => {}} />,
      // @ts-expect-error onPress is required
      <SelectionRow title="x" selected />,
      // @ts-expect-error Figma defines no disabled Selection Row
      <SelectionRow title="x" selected onPress={() => {}} disabled />,
      // @ts-expect-error there is no uncontrolled default
      <SelectionRow title="x" defaultSelected onPress={() => {}} />,
      // @ts-expect-error the row takes no children
      <SelectionRow title="x" selected onPress={() => {}}><></></SelectionRow>,
      // @ts-expect-error the title is text
      <SelectionRow title={5} selected onPress={() => {}} />,
    ];
    expect(cases).toHaveLength(7);
  });

  test('valid forms compile', () => {
    const ok = [
      <SelectionRow key="1" title="x" selected onPress={() => {}} />,
      <SelectionRow key="2" title="x" subtitle="y" selected={false} onPress={() => {}} accessibilityLabel="z" testID="t" />,
    ];
    expect(ok).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// SelectionRowGroup
// ---------------------------------------------------------------------------

describe('SelectionRowGroup: options and selection', () => {
  test('renders one row per option, in order, with the title and subtitle as text', async () => {
    const r = await t.render(<Group />);
    expect(rows(r)).toHaveLength(3);
    expect(rows(r).map((p) => p.props.accessibilityLabel)).toEqual([
      'Option A, Supporting detail',
      'Option B',
      'Option C, More detail',
    ]);
    expect(textOf(rows(r)[0], 'Option A')).toBeDefined();
    expect(textOf(rows(r)[2], 'More detail')).toBeDefined();
  });

  test('selects the row whose value matches, and only that one', async () => {
    const r = await t.render(<Group value="b" />);
    expect(checked(r)).toEqual([false, true, false]);
    expect(dotsOf(r)).toHaveLength(1);
  });

  test('no value, or an unknown value, selects nothing', async () => {
    const none = await t.render(<Group value={undefined} />);
    expect(checked(none)).toEqual([false, false, false]);
    const unknown = await t.render(<Group value="zzz" />);
    expect(checked(unknown)).toEqual([false, false, false]);
    expect(dotsOf(unknown)).toHaveLength(0);
  });

  test('an empty value still selects the option whose value is empty', async () => {
    const r = await t.render(
      <Group value="" options={[{ value: '', title: 'None' }, { value: 'x', title: 'X' }]} />,
    );
    expect(checked(r)).toEqual([true, false]);
  });

  test('an empty option list renders an empty group and does not fail', async () => {
    const r = await t.render(<Group options={[]} value="a" />);
    expect(rows(r)).toHaveLength(0);
    expect(groupView(r)).toBeDefined();
    expect(groupView(r).props.accessibilityLabel).toBe('Sample rows');
  });

  test('a single option works', async () => {
    const r = await t.render(<Group options={[{ value: 'only', title: 'Only' }]} value="only" />);
    expect(rows(r)).toHaveLength(1);
    expect(checked(r)).toEqual([true]);
  });

  test('rows get testIDs from the group testID and the option value', async () => {
    const r = await t.render(<Group />);
    expect(byTestId(r, 'g-a')).toBeDefined();
    expect(byTestId(r, 'g-c')).toBeDefined();
  });

  test('without a group testID the rows have none', async () => {
    const r = await t.render(<Group testID={undefined} />);
    expect(rows(r).every((p) => p.props.testID === undefined)).toBe(true);
  });

  test('a per-option accessibilityLabel is the spoken name', async () => {
    const r = await t.render(
      <Group options={[{ value: 'a', title: 'A', subtitle: 'detail', accessibilityLabel: 'Option A, first' }]} />,
    );
    expect(rows(r)[0].props.accessibilityLabel).toBe('Option A, first');
  });

  test('rows with and without a subtitle can share a group', async () => {
    const r = await t.render(<Group />);
    expect(texts(rows(r)[0])).toHaveLength(2);
    expect(texts(rows(r)[1])).toHaveLength(1);
  });
});

describe('SelectionRowGroup: interaction (controlled, single choice, no deselect)', () => {
  test('pressing an unselected row reports its value once', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(<Group value="a" onValueChange={onValueChange} />);
    await pressRow(r, 1);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith('b');
  });

  test('pressing the selected row does nothing', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(<Group value="a" onValueChange={onValueChange} />);
    await pressRow(r, 0);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  test('keeps no selection of its own: the value only changes when the parent says so', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(<Group value="a" onValueChange={onValueChange} />);
    await pressRow(r, 2);
    expect(checked(r)).toEqual([true, false, false]);
  });

  test('with no value there is no hidden state: presses are reported but nothing ever becomes selected', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(<Group value={undefined} onValueChange={onValueChange} />);
    for (const index of [0, 1, 2, 1]) {
      await pressRow(r, index);
      expect(checked(r)).toEqual([false, false, false]);
      expect(dotsOf(r)).toHaveLength(0);
    }
    expect(onValueChange.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c', 'b']);
  });

  test('a parent that owns the state gets single-choice behaviour and never two selected rows', async () => {
    function Parent() {
      const [current, setCurrent] = React.useState<string | undefined>(undefined);
      return <Group value={current} onValueChange={setCurrent} />;
    }
    const r = await t.render(<Parent />);
    expect(checked(r)).toEqual([false, false, false]);
    for (const [index, expected] of [
      [0, [true, false, false]],
      [2, [false, false, true]],
      [2, [false, false, true]], // the selected row again: still selected
      [1, [false, true, false]],
      [0, [true, false, false]],
      [0, [true, false, false]],
    ] as [number, boolean[]][]) {
      await pressRow(r, index);
      expect(checked(r)).toEqual(expected);
      expect(checked(r).filter(Boolean).length).toBeLessThanOrEqual(1);
    }
  });

  test('tapping the already selected option leaves the value alone', async () => {
    const onValueChange = jest.fn();
    function Parent() {
      const [current, setCurrent] = React.useState<string | undefined>('b');
      return (
        <Group
          value={current}
          onValueChange={(next) => {
            onValueChange(next);
            setCurrent(next);
          }}
        />
      );
    }
    const r = await t.render(<Parent />);
    await pressRow(r, 1);
    await pressRow(r, 1);
    await pressRow(r, 1);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(checked(r)).toEqual([false, true, false]);
  });

  test('every row reports its own value', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(<Group value={undefined} onValueChange={onValueChange} />);
    await pressRow(r, 0);
    await pressRow(r, 1);
    await pressRow(r, 2);
    expect(onValueChange.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c']);
  });
});

describe('SelectionRowGroup: accessibility and minimal scope', () => {
  test('is a radiogroup named by accessibilityLabel, with no hint', async () => {
    const r = await t.render(<Group accessibilityLabel="Choose a division" />);
    expect(groupView(r).props.accessibilityRole).toBe('radiogroup');
    expect(groupView(r).props.accessibilityLabel).toBe('Choose a division');
    expect(groupView(r).props.accessibilityHint).toBeUndefined();
  });

  test('every row is a radio with a checked state', async () => {
    const r = await t.render(<Group value="b" />);
    expect(rows(r).every((p) => p.props.accessibilityRole === 'radio')).toBe(true);
    expect(rows(r).map((p) => p.props.accessibilityState)).toEqual([
      { checked: false },
      { checked: true },
      { checked: false },
    ]);
  });

  test('has no visible label, error or required mark: only the rows own text', async () => {
    const r = await t.render(<Group />);
    // titles and subtitles only: Option A + detail, Option B, Option C + detail
    expect(hostElements(r, 'Text')).toHaveLength(5);
    expect(r.root.findAll((n) => n.props.testID === 'field-required-mark')).toHaveLength(0);
    expect(r.root.findAll((n) => n.props.testID === 'field-message')).toHaveLength(0);
    expect(r.root.findAll((n) => n.props.testID === 'g-field')).toHaveLength(0);
  });

  test('adds no margins of its own: the group sits directly in its parent', async () => {
    const r = await t.render(<Group />);
    expect(flat(groupView(r)).marginTop).toBeUndefined();
    expect(flat(groupView(r)).marginBottom).toBeUndefined();
  });

  test('system font scaling stays enabled on every row text', async () => {
    const r = await t.render(<Group />);
    for (const node of hostElements(r, 'Text')) {
      expect(node.props.allowFontScaling).not.toBe(false);
    }
  });
});

describe('SelectionRowGroup: item gap (approved: 12 default, 16 Division, 10 disease / language)', () => {
  test('the approved gaps', () => {
    expect(rowGroupGap).toEqual({ default: 12, wide: 16, compact: 10 });
    expect(rowGroupGap.default).toBe(semanticSpacing.listItemGap);
  });

  test('the default gap is 12 dp', async () => {
    const r = await t.render(<Group />);
    expect(flat(groupView(r)).gap).toBe(12);
  });

  test('itemGap 16 gives 16 dp between the rows', async () => {
    const r = await t.render(<Group itemGap={16} />);
    expect(flat(groupView(r)).gap).toBe(16);
  });

  test('itemGap 10 gives 10 dp between the rows (the Figma-specific exception)', async () => {
    const r = await t.render(<Group itemGap={10} />);
    expect(flat(groupView(r)).gap).toBe(10);
  });

  test('the gap is between the rows only: the rows have no margin of their own', async () => {
    const r = await t.render(<Group itemGap={16} />);
    for (const p of rows(r)) {
      expect(flat(p).margin).toBeUndefined();
      expect(flat(p).marginTop).toBeUndefined();
      expect(flat(p).marginBottom).toBeUndefined();
    }
  });

  test('the gap does not depend on the selection or on a subtitle', async () => {
    const r = await t.render(<Group itemGap={10} value="a" />);
    for (const next of ['b', 'c', undefined]) {
      await ReactTestRenderer.act(() => {
        r.update(<Group itemGap={10} value={next} />);
      });
      expect(flat(groupView(r)).gap).toBe(10);
    }
  });

  test('the gap can be changed on a mounted group', async () => {
    const r = await t.render(<Group itemGap={12} />);
    await ReactTestRenderer.act(() => {
      r.update(<Group itemGap={16} />);
    });
    expect(flat(groupView(r)).gap).toBe(16);
  });
});

describe('SelectionRowGroup: layout', () => {
  test('one row under the other, each as wide as the group', async () => {
    const r = await t.render(<Group />);
    const style = flat(groupView(r));
    expect(style.flexDirection).toBe('column');
    expect(style.alignSelf).toBe('stretch');
    expect(rows(r).every((p) => flat(p).alignSelf === 'stretch')).toBe(true);
  });

  test('every row keeps the 56 dp minimum and the shared geometry', async () => {
    const r = await t.render(<Group />);
    for (const p of rows(r)) {
      expect(flat(rowBox(p)).minHeight).toBe(56);
      expect(flat(rowBox(p)).borderRadius).toBe(12);
    }
  });

  test('long titles wrap inside their row without changing the other rows', async () => {
    const long = 'A long title that has to wrap onto a second line when the screen is narrow';
    const r = await t.render(
      <Group options={[{ value: 'a', title: long, subtitle: 'detail' }, { value: 'b', title: 'Short' }]} />,
    );
    expect(textOf(rows(r)[0], long).props.numberOfLines).toBeUndefined();
    expect(flat(rowBox(rows(r)[0])).height).toBeUndefined();
    expect(flat(rowBox(rows(r)[1])).minHeight).toBe(56);
  });
});

describe('SelectionRowGroup: keyboard focus and stability', () => {
  test('focusing a row draws the ring on that row only', async () => {
    const r = await t.render(<Group />);
    await ReactTestRenderer.act(() => {
      rows(r)[1].props.onFocus();
    });
    expect(rings(r)).toHaveLength(1);
    expect(rows(r)[1].findAll((n) => n.props.testID === 'selection-row-focus-ring').length).toBeGreaterThan(0);
    expect(rows(r)[0].findAll((n) => n.props.testID === 'selection-row-focus-ring')).toHaveLength(0);
  });

  test('ENTER selects the focused row, and the ring stays on it at the same size', async () => {
    function Parent() {
      const [current, setCurrent] = React.useState<string | undefined>('a');
      return <Group value={current} onValueChange={setCurrent} />;
    }
    const r = await t.render(<Parent />);
    await ReactTestRenderer.act(() => {
      rows(r)[1].props.onFocus();
    });
    const before = flat(rings(r)[0]);
    await pressRow(r, 1);
    expect(checked(r)).toEqual([false, true, false]);
    expect(rings(r)).toHaveLength(1);
    // the ring is 4 dp clear of the row edge in both states (the border is compensated)
    const border = flat(rowBox(rows(r)[1])).borderWidth as number;
    const after = flat(rings(r)[0]);
    expect(-(before.top as number) - 1).toBe(4);
    expect(-(after.top as number) - border).toBe(4);
    await pressRow(r, 1);
    expect(rings(r)).toHaveLength(1);
    await ReactTestRenderer.act(() => {
      rows(r)[1].props.onBlur();
    });
    expect(rings(r)).toHaveLength(0);
  });

  test('changing the selection does not re-create the rows, the group or their layout', async () => {
    const r = await t.render(<Group value="a" />);
    const before = rows(r);
    const container = groupView(r);
    const containerStyle = flat(container);
    for (const next of ['b', 'c', undefined, 'a']) {
      await ReactTestRenderer.act(() => {
        r.update(<Group value={next} />);
      });
      const after = rows(r);
      // booleans, never instances: a failing identity check would print the tree
      expect(after.length).toBe(before.length);
      expect(after.every((row, index) => row === before[index])).toBe(true);
      expect(groupView(r) === container).toBe(true);
      expect(flat(groupView(r))).toEqual(containerStyle);
    }
  });

  test('the row geometry (minimum height, padding, gap, radius) is the same in every state', async () => {
    const r = await t.render(<Group value="a" />);
    const geometry = () =>
      rows(r).map((p) => {
        const style = flat(rowBox(p));
        return [style.minHeight, style.paddingHorizontal, style.paddingVertical, style.gap, style.borderRadius];
      });
    const first = geometry();
    await ReactTestRenderer.act(() => {
      r.update(<Group value="c" />);
    });
    expect(geometry()).toEqual(first);
  });
});

describe('SelectionRowGroup: language and pickers (sample structure only)', () => {
  test('a language-picker style list keeps each native-script title and English subtitle in its own font', async () => {
    const r = await t.render(
      <Group
        itemGap={10}
        value="en"
        options={[
          { value: 'en', title: 'English', subtitle: 'English' },
          { value: 'si', title: 'සිංහල', subtitle: 'Sinhala' },
          { value: 'ta', title: 'தமிழ்', subtitle: 'Tamil' },
        ]}
      />,
    );
    expect(checked(r)).toEqual([true, false, false]);
    expect(flat(textOf(rows(r)[1], 'සිංහල')).fontFamily).toBe(textStyle('bodyDefault', 'si').fontFamily);
    expect(flat(textOf(rows(r)[1], 'Sinhala')).fontFamily).toBe(textStyle('bodySmall', 'en').fontFamily);
    expect(flat(textOf(rows(r)[2], 'தமிழ்')).fontFamily).toBe(textStyle('bodyDefault', 'ta').fontFamily);
    expect(flat(groupView(r)).gap).toBe(10);
  });

  test('a catalogue-style list without subtitles keeps every row at the 56 dp minimum', async () => {
    const r = await t.render(
      <Group
        itemGap={10}
        options={[
          { value: '1', title: 'First item' },
          { value: '2', title: 'Second item' },
          { value: '3', title: 'Third item' },
        ]}
        value="2"
      />,
    );
    expect(rows(r).every((p) => flat(rowBox(p)).minHeight === 56)).toBe(true);
    expect(rows(r).every((p) => texts(p).length === 1)).toBe(true);
  });
});

describe('SelectionRowGroup: type contracts', () => {
  const noop = () => {};
  test('the group is minimal: an accessibilityLabel, options, a value handler and an approved gap only', () => {
    const cases = [
      // @ts-expect-error accessibilityLabel is required
      <SelectionRowGroup value={undefined} options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error there is no visible label in this stage
      <SelectionRowGroup value={undefined} accessibilityLabel="x" label="L" options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error there is no visible error in this stage
      <SelectionRowGroup value={undefined} accessibilityLabel="x" error="e" options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error there is no required marker in this stage
      <SelectionRowGroup value={undefined} accessibilityLabel="x" required options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error there is no required label in this stage
      <SelectionRowGroup value={undefined} accessibilityLabel="x" requiredLabel="r" options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error only 10, 12 and 16 are approved gaps
      <SelectionRowGroup value={undefined} accessibilityLabel="x" itemGap={8} options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error onValueChange is required (the group is controlled)
      <SelectionRowGroup value={undefined} accessibilityLabel="x" options={OPTIONS} />,
      // @ts-expect-error options are required (the group never supplies its own)
      <SelectionRowGroup value={undefined} accessibilityLabel="x" onValueChange={noop} />,
      // @ts-expect-error an option needs a value
      <SelectionRowGroup value={undefined} accessibilityLabel="x" options={[{ title: 'x' }]} onValueChange={noop} />,
      // @ts-expect-error an option needs a title
      <SelectionRowGroup value={undefined} accessibilityLabel="x" options={[{ value: 'x' }]} onValueChange={noop} />,
      // @ts-expect-error there is no disabled row
      <SelectionRowGroup value={undefined} accessibilityLabel="x" options={[{ value: 'x', title: 'x', disabled: true }]} onValueChange={noop} />,
      // @ts-expect-error there is no uncontrolled default value
      <SelectionRowGroup value={undefined} accessibilityLabel="x" defaultValue="a" options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error the group has no layout choice
      <SelectionRowGroup value={undefined} accessibilityLabel="x" layout="wrap" options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error value is required: pass `undefined` explicitly for "nothing selected"
      <SelectionRowGroup accessibilityLabel="x" options={OPTIONS} onValueChange={noop} />,
    ];
    expect(cases).toHaveLength(14);
  });

  test('valid forms compile', () => {
    const ok = [
      <SelectionRowGroup value={undefined} key="1" accessibilityLabel="x" options={OPTIONS} onValueChange={noop} />,
      <SelectionRowGroup key="2" accessibilityLabel="x" options={OPTIONS} value="a" onValueChange={noop} itemGap={16} testID="t" />,
      <SelectionRowGroup value={undefined} key="3" accessibilityLabel="x" options={[]} onValueChange={noop} itemGap={10} />,
      <SelectionRowGroup value={undefined} key="4" accessibilityLabel="x" options={OPTIONS} onValueChange={noop} itemGap={rowGroupGap.wide} />,
    ];
    expect(ok).toHaveLength(4);
  });

  test('value accepts a string or an explicit undefined, and nothing else', () => {
    const ok = [
      <SelectionRowGroup key="1" accessibilityLabel="x" options={OPTIONS} value="a" onValueChange={noop} />,
      <SelectionRowGroup key="2" accessibilityLabel="x" options={OPTIONS} value={undefined} onValueChange={noop} />,
    ];
    const bad = [
      // @ts-expect-error null is not a value
      <SelectionRowGroup accessibilityLabel="x" options={OPTIONS} value={null} onValueChange={noop} />,
      // @ts-expect-error a number is not a value
      <SelectionRowGroup accessibilityLabel="x" options={OPTIONS} value={1} onValueChange={noop} />,
    ];
    expect(ok).toHaveLength(2);
    expect(bad).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Source checks
// ---------------------------------------------------------------------------

describe('selection row sources: reuse, and no logic or data that does not belong', () => {
  const dir = path.join(__dirname, '..', 'src', 'components', 'selection');
  const read = (name: string) => fs.readFileSync(path.join(dir, name), 'utf8');
  const code = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  test('SelectionRowGroup reuses the internal ChoiceGroup and does not use Field or the required props itself', () => {
    const source = code(read('SelectionRowGroup.tsx'));
    expect(source).toMatch(/from '\.\/ChoiceGroup'/);
    expect(source).not.toMatch(/forms\/Field/);
    expect(source).not.toMatch(/FieldRequiredProps/);
    expect(source).not.toMatch(/FieldMessage/);
  });

  test('the row uses the shared FocusRing, AppText and the selection visuals', () => {
    const source = code(read('SelectionRow.tsx'));
    expect(source).toMatch(/from '\.\/FocusRing'/);
    expect(source).toMatch(/from '\.\.\/common\/AppText'/);
    expect(source).toMatch(/from '\.\/selectionVisuals'/);
  });

  test('the row draws its radio with views: no Icon, no SVG and no new asset', () => {
    const source = code(read('SelectionRow.tsx'));
    expect(source).not.toMatch(/common\/Icon/);
    expect(source).not.toMatch(/react-native-svg/);
    expect(source).not.toMatch(/require\(|\.png|\.svg|Image/);
  });

  test('there is no disabled variant in the row or the group', () => {
    for (const name of ['SelectionRow.tsx', 'SelectionRowGroup.tsx']) {
      expect(code(read(name))).not.toMatch(/disabled/i);
    }
  });

  test('the row and group sources contain no option values, state, storage or business logic', () => {
    const forbidden =
      /\b(fetch|axios|XMLHttpRequest|navigation|useNavigation|setTimeout|setInterval|AsyncStorage|useAppStore|i18n|useTranslation|useState\(.*selected)\b/;
    for (const name of ['SelectionRow.tsx', 'SelectionRowGroup.tsx']) {
      const source = code(read(name));
      expect(forbidden.test(source)).toBe(false);
      expect(source).not.toMatch(/value:\s*'/);
      expect(source).not.toMatch(/title:\s*'/);
      expect(source).not.toMatch(/subtitle:\s*'/);
    }
  });

  test('the row keeps no selection state: its only state is focus', () => {
    const source = code(read('SelectionRow.tsx'));
    const states = source.match(/useState\(/g) ?? [];
    expect(states).toHaveLength(1);
    expect(source).toMatch(/const \[focused, setFocused\] = useState\(false\)/);
  });

  test('the selection folder now holds the five selection components and the shared helpers', () => {
    const names = fs
      .readdirSync(dir, { withFileTypes: true })
      .map((e: DirEntry) => e.name)
      .sort();
    expect(names).toEqual([
      'Checkbox.tsx',
      'ChoiceChip.tsx',
      'ChoiceChipGroup.tsx',
      'ChoiceGroup.tsx',
      'FocusRing.tsx',
      'SelectionRow.tsx',
      'SelectionRowGroup.tsx',
      'selectionVisuals.ts',
    ]);
  });
});
