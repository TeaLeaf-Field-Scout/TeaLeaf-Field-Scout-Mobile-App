/**
 * @format
 */

import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { Icon } from '../src/components/common/Icon';
import { ChoiceChip, ChoiceChipView } from '../src/components/selection/ChoiceChip';
import type { ChoiceChipProps } from '../src/components/selection/ChoiceChip';
import {
  ChoiceChipGroup,
  EQUAL_FIT_MARGIN,
  MEASURE_LAYER_WIDTH,
  equalLayoutFits,
  equalRowHeight,
  splitWords,
} from '../src/components/selection/ChoiceChipGroup';
import type {
  ChoiceChipGroupProps,
  ChoiceOption,
} from '../src/components/selection/ChoiceChipGroup';
import {
  CHIP_GAP,
  CHIP_GROUP_GAP,
  CHIP_ICON_SIZE,
  CHIP_MIN_HEIGHT,
  CHIP_PADDING_HORIZONTAL,
  chipVisualState,
  chipVisuals,
} from '../src/components/selection/selectionVisuals';
import { useAppStore } from '../src/store';
import { colors, focusRing, focusRingRadius, radius, textStyle, touchTargetMin } from '../src/theme';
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

function Chip(props: Partial<ChoiceChipProps>) {
  return <ChoiceChip label="Option" selected={false} onPress={() => {}} testID="chip" {...props} />;
}

const pressable = (r: Renderer) => r.root.findByType(PressableType);
/** The chip box: the host View that is a 48 dp-minimum, fully rounded flex row. */
const box = (scope: Renderer | Instance) => {
  const root = 'root' in scope ? scope.root : scope;
  return root.findAll(
    (n) => (n.type as unknown) === 'View' && flat(n).minHeight === 48 && flat(n).borderRadius === radius.full,
  )[0];
};
const labelOf = (r: Renderer, content: string) =>
  hostElements(r, 'Text').find((n) => n.children.join('') === content)!;
const rings = (r: Renderer) =>
  hostElements(r, 'View').filter(
    (v) => flat(v).borderWidth === focusRing.width && flat(v).position === 'absolute',
  );
const press = async (r: Renderer) => {
  await ReactTestRenderer.act(() => {
    pressable(r).props.onPress({});
  });
};
/** The visual a screen would see while the chip is pressed. */
const renderPressed = async (element: React.ReactElement) => {
  const r = await t.render(element);
  const children = pressable(r).props.children as (s: {
    pressed: boolean;
  }) => React.ReactElement;
  return t.render(children({ pressed: true }));
};

const OPTIONS: ChoiceOption[] = [
  { value: 'a', label: 'Option A' },
  { value: 'b', label: 'Option B' },
  { value: 'c', label: 'Option C' },
];

function Group(props: Partial<ChoiceChipGroupProps>) {
  const merged = {
    accessibilityLabel: 'Sample choices',
    options: OPTIONS,
    onValueChange: () => {},
    testID: 'g',
    ...props,
  } as ChoiceChipGroupProps;
  return <ChoiceChipGroup {...merged} />;
}

/** The radiogroup container (a host View). */
const groupView = (r: Renderer) =>
  hostElements(r, 'View').find((v) => v.props.accessibilityRole === 'radiogroup')!;
/** Every chip Pressable in a group, in order. */
const chips = (r: Renderer) =>
  r.root.findAllByType(PressableType).filter((p) => p.props.accessibilityRole === 'radio');
const pressChip = async (r: Renderer, index: number) => {
  await ReactTestRenderer.act(() => {
    chips(r)[index].props.onPress({});
  });
};
/** Deliver a layout event to a node, as the native side would. */
const fireLayout = async (node: Instance, width: number) => {
  await ReactTestRenderer.act(() => {
    node.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height: 48 } } });
  });
};
/**
 * Give the container a width and every measuring copy a width. A number is the
 * chip width of every word of that option; an array gives one width per word.
 */
const measureGroup = async (
  r: Renderer,
  container: number,
  widths: Record<string, number | number[]>,
  id = 'g',
) => {
  await fireLayout(groupView(r), container);
  for (const [optionValue, spec] of Object.entries(widths)) {
    for (let index = 0; ; index += 1) {
      const copies = r.root.findAll(
        (n) => (n.type as unknown) === 'View' && n.props.testID === `${id}-measure-${optionValue}-${index}`,
      );
      if (copies.length === 0) {
        break;
      }
      const width = Array.isArray(spec) ? spec[Math.min(index, spec.length - 1)] : spec;
      await fireLayout(copies[0], width);
    }
  }
};
/** The equal-width shares (one per chip) that the equal layout wraps its chips in. */
const equalShares = (r: Renderer) =>
  hostElements(r, 'View').filter((v) => flat(v).flex === 1 && flat(v).minWidth === 0);
const isEqualRow = (r: Renderer) => flat(groupView(r)).flexWrap === undefined && equalShares(r).length > 0;
const isWrapRow = (r: Renderer) => flat(groupView(r)).flexWrap === 'wrap' && equalShares(r).length === 0;
const snapshotOf = (r: Renderer) =>
  chips(r).map((c) => ({
    label: c.props.accessibilityLabel,
    role: c.props.accessibilityRole,
    state: c.props.accessibilityState,
  }));

// ---------------------------------------------------------------------------
// ChoiceChip
// ---------------------------------------------------------------------------

describe('ChoiceChip: anatomy (Figma 25:223)', () => {
  test('is a 48 dp minimum, fully rounded row with 16 dp padding, a 6 dp gap and centred content', async () => {
    const r = await t.render(<Chip />);
    const style = flat(box(r));
    expect(CHIP_MIN_HEIGHT).toBe(48);
    expect(style.minHeight).toBe(48);
    expect(style.borderRadius).toBe(radius.full);
    expect(style.paddingHorizontal).toBe(16);
    expect(CHIP_PADDING_HORIZONTAL).toBe(16);
    expect(style.flexDirection).toBe('row');
    expect(style.alignItems).toBe('center');
    expect(style.justifyContent).toBe('center');
    expect(style.gap).toBe(6);
    expect(CHIP_GAP).toBe(6);
  });

  test('has no fixed height, so a wrapped label can grow it', async () => {
    for (const selected of [false, true]) {
      const r = await t.render(<Chip selected={selected} />);
      expect(flat(box(r)).height).toBeUndefined();
      expect(flat(box(r)).minHeight).toBe(48);
    }
  });

  test('the touch target is at least 48 dp in every state', async () => {
    for (const props of [{}, { selected: true }, { disabled: true }] as Partial<ChoiceChipProps>[]) {
      const r = await t.render(<Chip {...props} />);
      expect(flat(box(r)).minHeight as number).toBeGreaterThanOrEqual(touchTargetMin);
    }
  });

  test('the horizontal padding is the same in every state (the border is inside the Figma widths)', async () => {
    for (const props of [{}, { selected: true }, { disabled: true }] as Partial<ChoiceChipProps>[]) {
      const r = await t.render(<Chip {...props} />);
      expect(flat(box(r)).paddingHorizontal).toBe(16);
    }
  });

  test('the label is Type/Label/Field, centred, and shrinks to wrap', async () => {
    const r = await t.render(<Chip label="Option" />);
    const style = flat(labelOf(r, 'Option'));
    const expected = textStyle('labelField', 'en');
    expect(style.fontFamily).toBe(expected.fontFamily);
    expect(style.fontSize).toBe(14);
    expect(style.lineHeight).toBe(20);
    expect(style.letterSpacing).toBe(0.1);
    expect(style.textAlign).toBe('center');
    expect(style.flexShrink).toBe(1);
  });

  test('a hugging chip is never wider than its row; a full-width chip stretches', async () => {
    const hug = await t.render(<Chip />);
    expect(flat(pressable(hug)).alignSelf).toBe('flex-start');
    expect(flat(pressable(hug)).maxWidth).toBe('100%');
    const full = await t.render(<Chip fullWidth />);
    expect(flat(pressable(full)).alignSelf).toBe('stretch');
    expect(flat(box(full)).alignSelf).toBe('stretch');
  });
});

describe('ChoiceChip: states (Figma Default, Selected, Disabled)', () => {
  test('default: raised surface, 1 dp border.strong, text.primary, no check', async () => {
    const r = await t.render(<Chip selected={false} />);
    const style = flat(box(r));
    expect(lower(style.backgroundColor)).toBe('#ffffff');
    expect(lower(style.borderColor)).toBe('#7a8577');
    expect(style.borderWidth).toBe(1);
    expect(lower(flat(labelOf(r, 'Option')).color)).toBe(lower(colors.text.primary));
    expect(r.root.findAllByType(Svg)).toHaveLength(0);
  });

  test('selected: surface green, 2 dp brand.primary, text.brand and an 18 dp brand check', async () => {
    const r = await t.render(<Chip selected />);
    const style = flat(box(r));
    expect(lower(style.backgroundColor)).toBe('#eaf3e8');
    expect(lower(style.borderColor)).toBe('#338732');
    expect(style.borderWidth).toBe(2);
    expect(lower(flat(labelOf(r, 'Option')).color)).toBe(lower(colors.text.brand));
    const svgs = r.root.findAllByType(Svg);
    expect(svgs).toHaveLength(1);
    expect(CHIP_ICON_SIZE).toBe(18);
    expect(svgs[0].props.width).toBe(18);
    expect(svgs[0].props.height).toBe(18);
    expect(lower(svgs[0].props.stroke)).toBe('#2c642b');
  });

  test('the check comes before the label', async () => {
    const r = await t.render(<Chip selected />);
    const children = box(r).children as Instance[];
    const order = children.map((c) => (c.findAllByType(Svg).length > 0 ? 'icon' : 'label'));
    expect(order.slice(0, 2)).toEqual(['icon', 'label']);
  });

  test('disabled: subtle surface, 1 dp border.default, text.disabled, no check', async () => {
    const r = await t.render(<Chip disabled />);
    const style = flat(box(r));
    expect(lower(style.backgroundColor)).toBe('#edf0eb');
    expect(lower(style.borderColor)).toBe('#c9d2c6');
    expect(style.borderWidth).toBe(1);
    expect(lower(flat(labelOf(r, 'Option')).color)).toBe(lower(colors.text.disabled));
    expect(r.root.findAllByType(Svg)).toHaveLength(0);
  });

  test('PROVISIONAL: the check uses the shared Icon, so its 2-unit stroke scales to about 1.5 dp at 18 dp', async () => {
    // Figma specifies a fixed 2 dp stroke. Recorded, not hidden.
    const r = await t.render(<Chip selected />);
    const svg = r.root.findAllByType(Svg)[0];
    expect(svg.props.strokeWidth).toBe(2);
    expect((svg.props.strokeWidth * svg.props.width) / 24).toBeCloseTo(1.5, 5);
  });

  test('the check is decorative: hidden from screen readers', async () => {
    const r = await t.render(<Chip selected />);
    expect(
      r.root.findAll((n) => n.props.importantForAccessibility === 'no-hide-descendants').length,
    ).toBeGreaterThan(0);
  });

  test('the check is the registered `check` glyph, not another icon', async () => {
    const pathOf = (r: Renderer) =>
      r.root
        .findAll((n) => typeof n.props.d === 'string')
        .map((n) => n.props.d as string)
        .join('|');
    const chip = await t.render(<Chip selected />);
    const check = await t.render(<Icon name="check" size={CHIP_ICON_SIZE} />);
    const other = await t.render(<Icon name="x" size={CHIP_ICON_SIZE} />);
    expect(pathOf(chip).length).toBeGreaterThan(0);
    expect(pathOf(chip)).toBe(pathOf(check));
    expect(pathOf(chip)).not.toBe(pathOf(other));
  });

  test('the visual table comes from the semantic tokens', () => {
    expect(chipVisuals.default.background).toBe(colors.background.surfaceRaised);
    expect(chipVisuals.default.borderColor).toBe(colors.border.strong);
    expect(chipVisuals.selected.background).toBe(colors.background.surface);
    expect(chipVisuals.selected.borderColor).toBe(colors.brand.primary);
    expect(chipVisuals.disabled.background).toBe(colors.background.surfaceSubtle);
    expect(chipVisuals.disabled.borderColor).toBe(colors.border.default);
  });
});

describe('ChoiceChip: pressed and precedence (PROVISIONAL, no Figma pressed state)', () => {
  test('an unselected enabled chip fills with background.surface while pressed; border and padding unchanged', async () => {
    const r = await renderPressed(<Chip selected={false} />);
    const style = flat(box(r));
    expect(lower(style.backgroundColor)).toBe(lower(colors.background.surface));
    expect(lower(style.borderColor)).toBe(lower(colors.border.strong));
    expect(style.borderWidth).toBe(1);
    expect(style.paddingHorizontal).toBe(16);
  });

  test('a selected chip has no additional pressed visual', async () => {
    const idle = await t.render(<ChoiceChipView label="Option" selected pressed={false} />);
    const pressed = await t.render(<ChoiceChipView label="Option" selected pressed />);
    expect(flat(box(pressed))).toEqual(flat(box(idle)));
    expect(chipVisualState({ selected: true, disabled: false, pressed: true })).toBe('selected');
  });

  test('a disabled chip keeps the Disabled appearance while "pressed"', async () => {
    const idle = await t.render(<ChoiceChipView label="Option" selected={false} disabled />);
    const pressed = await t.render(<ChoiceChipView label="Option" selected={false} disabled pressed />);
    expect(flat(box(pressed))).toEqual(flat(box(idle)));
    expect(chipVisualState({ selected: false, disabled: true, pressed: true })).toBe('disabled');
  });

  test('Disabled takes precedence over Selected visually (no check, Disabled colours)', async () => {
    const r = await t.render(<ChoiceChipView label="Option" selected disabled />);
    const style = flat(box(r));
    expect(lower(style.backgroundColor)).toBe('#edf0eb');
    expect(lower(style.borderColor)).toBe('#c9d2c6');
    expect(style.borderWidth).toBe(1);
    expect(r.root.findAllByType(Svg)).toHaveLength(0);
    expect(chipVisualState({ selected: true, disabled: true, pressed: false })).toBe('disabled');
  });

  test('...but the accessibility state still reflects the real selected value', async () => {
    const r = await t.render(<Chip selected disabled />);
    expect(pressable(r).props.accessibilityState).toEqual({ checked: true, disabled: true });
  });

  test('the visual state is derived in one place with the documented precedence', () => {
    const f = (selected: boolean, disabled: boolean, pressed: boolean) =>
      chipVisualState({ selected, disabled, pressed });
    expect(f(false, false, false)).toBe('default');
    expect(f(false, false, true)).toBe('pressed');
    expect(f(true, false, false)).toBe('selected');
    expect(f(true, false, true)).toBe('selected');
    expect(f(false, true, false)).toBe('disabled');
    expect(f(true, true, true)).toBe('disabled');
  });

  test('the real component maps the Pressable pressed state to the view', async () => {
    const r = await t.render(<Chip />);
    const children = pressable(r).props.children as (s: {
      pressed: boolean;
    }) => React.ReactElement<{ pressed: boolean }>;
    expect(children({ pressed: false }).props.pressed).toBe(false);
    expect(children({ pressed: true }).props.pressed).toBe(true);
  });
});

describe('ChoiceChip: focus ring (existing focusRing token, whole chip)', () => {
  test('is drawn on focus around the whole chip and removed on blur', async () => {
    const r = await t.render(<Chip />);
    expect(rings(r)).toHaveLength(0);

    await ReactTestRenderer.act(() => {
      pressable(r).props.onFocus();
    });
    expect(rings(r)).toHaveLength(1);
    const ring = flat(rings(r)[0]);
    expect(lower(ring.borderColor)).toBe(lower(focusRing.color));
    expect(ring.borderWidth).toBe(2);
    // 4 dp (2 dp offset + 2 dp ring) outside the chip's OUTER edge: React Native measures an
    // absolute child from inside the 1 dp border, so the offset is 4 + 1.
    expect(ring.top).toBe(-5);
    expect(ring.left).toBe(-5);
    expect(ring.right).toBe(-5);
    expect(ring.bottom).toBe(-5);
    expect(ring.position).toBe('absolute');
    expect(ring.borderRadius).toBe(focusRingRadius(radius.full));

    await ReactTestRenderer.act(() => {
      pressable(r).props.onBlur();
    });
    expect(rings(r)).toHaveLength(0);
  });

  test('the ring is always 4 dp clear of the chip edge, so it does not change size when the chip is selected', async () => {
    const sizes: number[] = [];
    for (const props of [{}, { selected: true }, { disabled: true }] as Partial<ChoiceChipProps>[]) {
      const r = await t.render(<Chip {...props} />);
      await ReactTestRenderer.act(() => {
        pressable(r).props.onFocus();
      });
      const border = flat(box(r)).borderWidth as number;
      const ring = flat(rings(r)[0]);
      // the ring's outer edge is the same distance from the chip's outer edge in every state
      expect(-(ring.top as number) - border).toBe(4);
      expect(-(ring.left as number) - border).toBe(4);
      expect(-(ring.right as number) - border).toBe(4);
      expect(-(ring.bottom as number) - border).toBe(4);
      sizes.push(border);
    }
    // the three states really have different borders (1, 2 and 1 dp)
    expect(sizes).toEqual([1, 2, 1]);
  });

  test('the ring is a child of the chip box itself and ignores touches', async () => {
    const r = await t.render(<Chip />);
    await ReactTestRenderer.act(() => {
      pressable(r).props.onFocus();
    });
    // Booleans, never instances: a failing identity check would print the tree.
    expect(box(r).findAll((n) => n.props.testID === 'chip-focus-ring').length).toBeGreaterThan(0);
    expect(byTestId(r, 'chip-focus-ring').props.pointerEvents).toBe('none');
  });

  test('a focused chip keeps the same box geometry as an unfocused one', async () => {
    const plain = await t.render(<ChoiceChipView label="Option" selected={false} />);
    const focused = await t.render(<ChoiceChipView label="Option" selected={false} focused />);
    expect(flat(box(focused))).toEqual(flat(box(plain)));
  });
});

describe('ChoiceChip: interaction (controlled, single choice)', () => {
  test('pressing an unselected enabled chip calls onPress once', async () => {
    const onPress = jest.fn();
    const r = await t.render(<Chip onPress={onPress} />);
    await press(r);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('pressing the selected chip does nothing: a single choice is not deselected', async () => {
    const onPress = jest.fn();
    const r = await t.render(<Chip selected onPress={onPress} />);
    await press(r);
    expect(onPress).not.toHaveBeenCalled();
  });

  test('a disabled chip never calls onPress, and the Pressable is disabled', async () => {
    const onPress = jest.fn();
    const r = await t.render(<Chip disabled onPress={onPress} />);
    expect(pressable(r).props.disabled).toBe(true);
    await press(r);
    expect(onPress).not.toHaveBeenCalled();
  });

  test('keeps no state of its own: it shows whatever `selected` says, even after a press', async () => {
    const r = await t.render(<Chip selected={false} />);
    await press(r);
    expect(r.root.findAllByType(Svg)).toHaveLength(0);
    await ReactTestRenderer.act(() => {
      r.update(<Chip selected />);
    });
    expect(r.root.findAllByType(Svg)).toHaveLength(1);
  });
});

describe('ChoiceChip: accessibility', () => {
  test('is a radio whose checked state is the selected value', async () => {
    const off = await t.render(<Chip selected={false} />);
    expect(pressable(off).props.accessibilityRole).toBe('radio');
    expect(pressable(off).props.accessibilityState).toEqual({ checked: false, disabled: false });
    const on = await t.render(<Chip selected />);
    expect(pressable(on).props.accessibilityState).toEqual({ checked: true, disabled: false });
  });

  test('the visible label is the spoken name, and an explicit accessibilityLabel wins', async () => {
    const r = await t.render(<Chip label="Option" />);
    expect(pressable(r).props.accessibilityLabel).toBe('Option');
    const custom = await t.render(<Chip label="Opt" accessibilityLabel="Option, long form" />);
    expect(pressable(custom).props.accessibilityLabel).toBe('Option, long form');
  });

  test('selection is not colour alone: it adds a check, a thicker border and a different text colour', async () => {
    const off = await t.render(<Chip selected={false} />);
    const on = await t.render(<Chip selected />);
    expect(off.root.findAllByType(Svg)).toHaveLength(0);
    expect(on.root.findAllByType(Svg)).toHaveLength(1);
    expect(flat(box(off)).borderWidth).not.toBe(flat(box(on)).borderWidth);
    expect(flat(labelOf(off, 'Option')).color).not.toBe(flat(labelOf(on, 'Option')).color);
  });

  test('system font scaling stays enabled on the label', async () => {
    const r = await t.render(<Chip />);
    for (const node of hostElements(r, 'Text')) {
      expect(node.props.allowFontScaling).not.toBe(false);
      expect(node.props.maxFontSizeMultiplier).toBeUndefined();
    }
  });
});

describe('ChoiceChip: wrapping and language', () => {
  test('a long label wraps: no line limit, a shrinking label and a minimum (not fixed) height', async () => {
    const long = 'A long sample label that has to wrap onto a second line';
    const r = await t.render(<Chip label={long} />);
    expect(labelOf(r, long).props.numberOfLines).toBeUndefined();
    expect(flat(labelOf(r, long)).flexShrink).toBe(1);
    expect(flat(box(r)).height).toBeUndefined();
    expect(flat(box(r)).paddingVertical).toBe(8);
  });

  test('English uses Inter', async () => {
    const r = await t.render(<Chip label="Option" />);
    expect(flat(labelOf(r, 'Option')).fontFamily).toBe(textStyle('labelField', 'en').fontFamily);
  });

  test('Sinhala text uses Noto Sans Sinhala', async () => {
    const r = await t.render(<Chip label="සිංහල" />);
    expect(flat(labelOf(r, 'සිංහල')).fontFamily).toBe(textStyle('labelField', 'si').fontFamily);
  });

  test('Tamil text uses Noto Sans Tamil', async () => {
    const r = await t.render(<Chip label="தமிழ்" />);
    expect(flat(labelOf(r, 'தமிழ்')).fontFamily).toBe(textStyle('labelField', 'ta').fontFamily);
  });

  test('a native-script name keeps its own font even when the app language is different', async () => {
    await ReactTestRenderer.act(() => {
      useAppStore.getState().setLanguage('si');
    });
    const r = await t.render(<Chip label="தமிழ்" />);
    expect(flat(labelOf(r, 'தமிழ்')).fontFamily).toBe(textStyle('labelField', 'ta').fontFamily);
  });

  test('Sinhala and Tamil chips have the same box geometry as English', async () => {
    const en = await t.render(<Chip label="Option" />);
    const si = await t.render(<Chip label="සිංහල" />);
    const ta = await t.render(<Chip label="தமிழ்" />);
    for (const r of [si, ta]) {
      expect(flat(box(r))).toEqual(flat(box(en)));
    }
  });
});

describe('ChoiceChip: type contracts', () => {
  test('label, selected and onPress are required; the contract is closed', () => {
    const cases = [
      // @ts-expect-error the label is required
      <ChoiceChip selected onPress={() => {}} />,
      // @ts-expect-error selected is required (the chip is controlled)
      <ChoiceChip label="x" onPress={() => {}} />,
      // @ts-expect-error onPress is required
      <ChoiceChip label="x" selected />,
      // @ts-expect-error there is no uncontrolled default
      <ChoiceChip label="x" defaultSelected onPress={() => {}} />,
      // @ts-expect-error the chip takes no children
      <ChoiceChip label="x" selected onPress={() => {}}><></></ChoiceChip>,
      // @ts-expect-error the chip has no icon prop: the check is part of the Selected state
      <ChoiceChip label="x" selected onPress={() => {}} icon="check" />,
    ];
    expect(cases).toHaveLength(6);
  });
});

// ---------------------------------------------------------------------------
// ChoiceChipGroup (and the internal ChoiceGroup)
// ---------------------------------------------------------------------------

describe('ChoiceChipGroup: options and selection', () => {
  test('renders one chip per option, in order, with the label as text', async () => {
    const r = await t.render(<Group />);
    expect(chips(r)).toHaveLength(3);
    expect(chips(r).map((c) => c.props.accessibilityLabel)).toEqual(['Option A', 'Option B', 'Option C']);
  });

  test('selects the chip whose value matches, and only that one', async () => {
    const r = await t.render(<Group value="b" />);
    expect(chips(r).map((c) => c.props.accessibilityState.checked)).toEqual([false, true, false]);
    expect(r.root.findAllByType(Svg)).toHaveLength(1);
  });

  test('no value, or an unknown value, selects nothing', async () => {
    const none = await t.render(<Group value={undefined} />);
    expect(chips(none).every((c) => c.props.accessibilityState.checked === false)).toBe(true);
    const unknown = await t.render(<Group value="zzz" />);
    expect(chips(unknown).every((c) => c.props.accessibilityState.checked === false)).toBe(true);
  });

  test('an empty option list renders an empty group', async () => {
    const r = await t.render(<Group options={[]} />);
    expect(chips(r)).toHaveLength(0);
    expect(groupView(r)).toBeDefined();
  });

  test('chips get testIDs from the group testID and the option value', async () => {
    const r = await t.render(<Group />);
    expect(byTestId(r, 'g-a')).toBeDefined();
    expect(byTestId(r, 'g-c')).toBeDefined();
  });

  test('a per-option accessibilityLabel is used as the spoken name', async () => {
    const r = await t.render(
      <Group options={[{ value: 'a', label: 'A', accessibilityLabel: 'Option A, first' }]} />,
    );
    expect(chips(r)[0].props.accessibilityLabel).toBe('Option A, first');
  });
});

describe('ChoiceChipGroup: interaction (controlled, no deselect)', () => {
  test('pressing an unselected chip reports its value', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(<Group value="a" onValueChange={onValueChange} />);
    await pressChip(r, 1);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith('b');
  });

  test('pressing the selected chip does nothing', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(<Group value="a" onValueChange={onValueChange} />);
    await pressChip(r, 0);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  test('a disabled option never selects, and its chip is marked disabled', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(
      <Group
        value="a"
        onValueChange={onValueChange}
        options={[
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B', disabled: true },
        ]}
      />,
    );
    expect(chips(r)[1].props.accessibilityState).toEqual({ checked: false, disabled: true });
    await pressChip(r, 1);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  test('keeps no selection of its own: the value only changes when the parent says so', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(<Group value="a" onValueChange={onValueChange} />);
    await pressChip(r, 2);
    expect(chips(r).map((c) => c.props.accessibilityState.checked)).toEqual([true, false, false]);
  });

  test('a parent that owns the state gets single-choice behaviour', async () => {
    function Parent() {
      const [value, setValue] = React.useState<string | undefined>(undefined);
      return <Group value={value} onValueChange={setValue} />;
    }
    const r = await t.render(<Parent />);
    const checked = () => chips(r).map((c) => c.props.accessibilityState.checked);
    expect(checked()).toEqual([false, false, false]);
    await pressChip(r, 0);
    expect(checked()).toEqual([true, false, false]);
    await pressChip(r, 2);
    expect(checked()).toEqual([false, false, true]);
    await pressChip(r, 2);
    expect(checked()).toEqual([false, false, true]);
  });
});

describe('ChoiceChipGroup: layouts', () => {
  test('wrap (default): a wrapping row with an 8 dp gap, chips hugging their labels', async () => {
    const r = await t.render(<Group />);
    const style = flat(groupView(r));
    expect(style.flexDirection).toBe('row');
    expect(style.flexWrap).toBe('wrap');
    expect(style.gap).toBe(8);
    expect(CHIP_GROUP_GAP).toBe(8);
    expect(style.alignItems).toBe('flex-start');
    expect(chips(r).every((c) => flat(c).alignSelf === 'flex-start')).toBe(true);
  });

  test('equal: one row of equal shares with an 8 dp gap, chips stretching to their share', async () => {
    const r = await t.render(<Group layout="equal" />);
    const style = flat(groupView(r));
    expect(style.flexDirection).toBe('row');
    expect(style.flexWrap).toBeUndefined();
    expect(style.gap).toBe(8);
    const items = chips(r).map((c) => c.parent!);
    expect(items).toHaveLength(3);
    for (const chip of chips(r)) {
      expect(flat(chip).alignSelf).toBe('stretch');
    }
    const shares = hostElements(r, 'View').filter((v) => flat(v).flex === 1 && flat(v).minWidth === 0);
    expect(shares).toHaveLength(3);
  });

  test('the layouts show the same chips and the same selection', async () => {
    const wrap = await t.render(<Group value="b" layout="wrap" />);
    const equal = await t.render(<Group value="b" layout="equal" />);
    expect(chips(equal).map((c) => c.props.accessibilityState.checked)).toEqual(
      chips(wrap).map((c) => c.props.accessibilityState.checked),
    );
  });

  test('in the equal layout a long label wraps inside its chip, and the 48 dp minimum holds', async () => {
    const long = 'A long sample label that has to wrap onto a second line';
    const r = await t.render(
      <Group layout="equal" options={[{ value: 'a', label: long }, { value: 'b', label: 'B' }]} />,
    );
    expect(labelOf(r, long).props.numberOfLines).toBeUndefined();
    for (const chip of chips(r)) {
      expect(flat(box(chip)).minHeight).toBe(48);
      expect(flat(box(chip)).height).toBeUndefined();
    }
  });

  test('Sinhala, English and Tamil names show in their own fonts in the equal layout', async () => {
    const r = await t.render(
      <Group
        layout="equal"
        value="en"
        options={[
          { value: 'si', label: 'සිංහල' },
          { value: 'en', label: 'English' },
          { value: 'ta', label: 'தமிழ்' },
        ]}
      />,
    );
    expect(flat(labelOf(r, 'සිංහල')).fontFamily).toBe(textStyle('labelField', 'si').fontFamily);
    expect(flat(labelOf(r, 'English')).fontFamily).toBe(textStyle('labelField', 'en').fontFamily);
    expect(flat(labelOf(r, 'தமிழ்')).fontFamily).toBe(textStyle('labelField', 'ta').fontFamily);
  });
});

describe('splitWords: the places a label may wrap', () => {
  test('splits at spaces, tabs and line breaks, and drops empty pieces', () => {
    expect(splitWords('Two words')).toEqual(['Two', 'words']);
    expect(splitWords('  Another   label  ')).toEqual(['Another', 'label']);
    expect(splitWords('a\tb\nc\r\nd')).toEqual(['a', 'b', 'c', 'd']);
  });

  test('a single word, and an empty label', () => {
    expect(splitWords('English')).toEqual(['English']);
    expect(splitWords('')).toEqual([]);
    expect(splitWords('   ')).toEqual([]);
  });

  test('a non-breaking space does not separate words', () => {
    expect(splitWords('Two words')).toEqual(['Two words']);
  });

  test('Sinhala and Tamil labels split at their spaces', () => {
    expect(splitWords('සිංහල නියැදි පෙළ')).toEqual(['සිංහල', 'නියැදි', 'පෙළ']);
    expect(splitWords('தமிழ் மாதிரி உரை')).toEqual(['தமிழ்', 'மாதிரி', 'உரை']);
  });
});

describe('equalLayoutFits: the rule for keeping the equal-width row', () => {
  test('constants: a 1 dp margin and a measuring row far wider than any word', () => {
    expect(EQUAL_FIT_MARGIN).toBe(1);
    expect(MEASURE_LAYER_WIDTH).toBeGreaterThanOrEqual(2048);
  });

  test('unknown means "fits": no width, no options, no words or a missing measurement keep the equal row', () => {
    expect(equalLayoutFits(0, 2, [80, 90])).toBe(true);
    expect(equalLayoutFits(-5, 2, [80, 90])).toBe(true);
    expect(equalLayoutFits(360, 0, [80, 90])).toBe(true);
    expect(equalLayoutFits(360, 3, [])).toBe(true);
    expect(equalLayoutFits(360, 3, [80, undefined, 90])).toBe(true);
    expect(equalLayoutFits(360, 3, [undefined, undefined])).toBe(true);
  });

  test('fits when every word is narrower than the share', () => {
    // 3 options, 8 dp gaps: (360 - 16) / 3 = 114.67 dp each. More words than options is normal.
    expect(equalLayoutFits(360, 3, [80, 100, 110, 60, 90, 20])).toBe(true);
  });

  test('does not fit as soon as one word is wider than the share', () => {
    expect(equalLayoutFits(360, 3, [80, 100, 114.5])).toBe(false);
    expect(equalLayoutFits(360, 3, [200, 10, 10])).toBe(false);
    expect(equalLayoutFits(360, 3, [10, 10, 130])).toBe(false);
  });

  test('keeps the 1 dp margin: exactly at the share minus the margin fits, a hair more does not', () => {
    // 2 options, 8 dp gap, 100 dp wide: 46 dp each
    expect(equalLayoutFits(100, 2, [45, 10])).toBe(true);
    expect(equalLayoutFits(100, 2, [45.01, 10])).toBe(false);
  });

  test('the gap is part of the share', () => {
    expect(equalLayoutFits(100, 2, [49, 10], 0)).toBe(true);
    expect(equalLayoutFits(100, 2, [49, 10], 8)).toBe(false);
  });

  test('the share depends on the number of OPTIONS, not on the number of words', () => {
    // 2 options: (360 - 8) / 2 = 176 dp each, however many words there are
    expect(equalLayoutFits(360, 2, [170, 170, 170, 170, 170])).toBe(true);
    expect(equalLayoutFits(360, 2, [170, 175.5, 170])).toBe(false);
  });

  test('a single option may use the whole width', () => {
    expect(equalLayoutFits(200, 1, [198])).toBe(true);
    expect(equalLayoutFits(200, 1, [199.5])).toBe(false);
  });

  test('the default gap is the chip group gap', () => {
    expect(equalLayoutFits(100, 2, [45, 10])).toBe(equalLayoutFits(100, 2, [45, 10], 8));
  });
});

describe('ChoiceChipGroup: adaptive equal layout (PROVISIONAL responsive adaptation)', () => {
  const eq = (extra: Record<string, unknown> = {}) => (
    <Group layout="equal" value="a" {...(extra as object)} />
  );
  // Every word of every option fits comfortably in a 360 dp row of three.
  const FITS = { a: 80, b: 100, c: 110 };
  // One word of option c is wider than its 114.67 dp share.
  const TOO_WIDE = { a: 80, b: 100, c: 130 };

  test('before anything is measured the row is the equal-width row, exactly as the Figma look', async () => {
    const r = await t.render(eq());
    expect(isEqualRow(r)).toBe(true);
    expect(equalShares(r)).toHaveLength(3);
    expect(chips(r).every((c) => flat(c).alignSelf === 'stretch')).toBe(true);
  });

  test('a measuring layer exists for an equal group, and never for a wrap group', async () => {
    const equal = await t.render(eq());
    expect(byTestId(equal, 'g-measure')).toBeDefined();
    const wrap = await t.render(<Group layout="wrap" />);
    expect(wrap.root.findAll((n) => n.props.testID === 'g-measure')).toHaveLength(0);
    expect(wrap.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('g-measure-'))).toHaveLength(0);
  });

  test('the measuring layer is invisible, untouchable, hidden from screen readers and out of the layout', async () => {
    const r = await t.render(eq());
    const layer = byTestId(r, 'g-measure');
    expect(layer.props.pointerEvents).toBe('none');
    expect(layer.props.accessibilityElementsHidden).toBe(true);
    expect(layer.props.importantForAccessibility).toBe('no-hide-descendants');
    const style = flat(layer);
    expect(style.position).toBe('absolute');
    expect(style.opacity).toBe(0);
    expect(style.width).toBe(MEASURE_LAYER_WIDTH);
    expect(style.flexDirection).toBe('row');
  });

  test('it measures every WORD in the Selected state (the widest), one copy per word', async () => {
    const r = await t.render(eq({ value: undefined }));
    const layer = byTestId(r, 'g-measure');
    // "Option A", "Option B", "Option C": two words each, although nothing is selected in the real chips
    expect(layer.findAllByType(Svg)).toHaveLength(6);
    const texts = layer
      .findAll((n) => (n.type as unknown) === 'Text')
      .map((n) => n.children.join(''));
    expect(texts.sort()).toEqual(['A', 'B', 'C', 'Option', 'Option', 'Option']);
  });

  test('words are measured, not whole labels', async () => {
    const r = await t.render(
      eq({ options: [{ value: 'a', label: 'Two words' }, { value: 'b', label: 'English' }] }),
    );
    const layer = byTestId(r, 'g-measure');
    const texts = layer
      .findAll((n) => (n.type as unknown) === 'Text')
      .map((n) => n.children.join(''));
    expect(texts.sort()).toEqual(['English', 'Two', 'words']);
    expect(texts).not.toContain('Two words');
    expect(byTestId(r, 'g-measure-a-0')).toBeDefined();
    expect(byTestId(r, 'g-measure-a-1')).toBeDefined();
    expect(byTestId(r, 'g-measure-b-0')).toBeDefined();
    expect(r.root.findAll((n) => n.props.testID === 'g-measure-b-1')).toHaveLength(0);
  });

  test('the copies are plain views: nothing in the layer can be pressed, focused or announced as a radio', async () => {
    const r = await t.render(eq());
    const layer = byTestId(r, 'g-measure');
    expect(layer.findAll((n) => n.props.accessibilityRole === 'radio')).toHaveLength(0);
    expect(layer.findAll((n) => typeof n.props.onPress === 'function')).toHaveLength(0);
    expect(chips(r)).toHaveLength(3);
  });

  test('when every word fits its share, the equal-width row is kept', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, FITS);
    expect(isEqualRow(r)).toBe(true);
    expect(chips(r).every((c) => flat(c).alignSelf === 'stretch')).toBe(true);
  });

  test('a multi-word label that cannot fit on ONE line keeps the equal row, because each of its words fits', async () => {
    const options = [
      { value: 'a', label: 'Two words' },
      { value: 'b', label: 'Another label' },
      { value: 'c', label: 'Third one here' },
    ];
    const r = await t.render(eq({ options }));
    // Whole labels would be ~150 to ~190 dp wide, wider than the 114.67 dp share, but the widest
    // single word chip is only 100 dp, so the labels wrap at their spaces inside equal chips.
    await measureGroup(r, 360, {
      a: [60, 90],
      b: [100, 80],
      c: [60, 50, 70],
    });
    expect(isEqualRow(r)).toBe(true);
    expect(equalShares(r)).toHaveLength(3);
    // the labels are free to wrap: no line limit, no truncation
    for (const label of ['Two words', 'Another label', 'Third one here']) {
      expect(labelOf(r, label).props.numberOfLines).toBeUndefined();
      expect(labelOf(r, label).props.ellipsizeMode).toBeUndefined();
    }
  });

  test('when a single word does not fit, the whole group falls back to the wrap layout', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, TOO_WIDE);
    expect(isWrapRow(r)).toBe(true);
    expect(flat(groupView(r)).gap).toBe(8);
    expect(chips(r).every((c) => flat(c).alignSelf === 'flex-start' && flat(c).maxWidth === '100%')).toBe(true);
  });

  test('only the widest word decides: one long word among short ones triggers the fallback', async () => {
    const options = [{ value: 'a', label: 'Short Extraordinarily' }, { value: 'b', label: 'Tiny' }];
    const r = await t.render(eq({ options }));
    await measureGroup(r, 300, { a: [60, 190], b: [50] });
    // (300 - 8) / 2 = 146 dp: the 190 dp word cannot fit
    expect(isWrapRow(r)).toBe(true);
    await measureGroup(r, 300, { a: [60, 140], b: [50] });
    expect(isEqualRow(r)).toBe(true);
  });

  test('the fallback keeps the same chips, order, labels, roles and selection state', async () => {
    const r = await t.render(eq({ value: 'b' }));
    const before = snapshotOf(r);
    await measureGroup(r, 360, TOO_WIDE);
    expect(isWrapRow(r)).toBe(true);
    expect(snapshotOf(r)).toEqual(before);
  });

  test('the fallback is still a named radiogroup with the same accessibility', async () => {
    const r = await t.render(eq({ accessibilityLabel: 'Choose one' }));
    await measureGroup(r, 360, TOO_WIDE);
    expect(groupView(r).props.accessibilityRole).toBe('radiogroup');
    expect(groupView(r).props.accessibilityLabel).toBe('Choose one');
    expect(chips(r).every((c) => c.props.accessibilityRole === 'radio')).toBe(true);
  });

  test('accessibility is the same in the equal row and the fallback: the spoken names are the full labels', async () => {
    const options = [{ value: 'a', label: 'Two words' }, { value: 'b', label: 'Another label' }];
    const r = await t.render(eq({ options, value: 'a' }));
    const equalState = snapshotOf(r);
    expect(equalState.map((c) => c.label)).toEqual(['Two words', 'Another label']);
    await measureGroup(r, 300, { a: [60, 90], b: [100, 190] });
    expect(isWrapRow(r)).toBe(true);
    expect(snapshotOf(r)).toEqual(equalState);
  });

  test('single selection still works in the fallback: select, no deselect, disabled stays disabled', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(
      eq({
        onValueChange,
        options: [
          { value: 'a', label: 'Option A' },
          { value: 'b', label: 'Option B' },
          { value: 'c', label: 'Option C', disabled: true },
        ],
      }),
    );
    await measureGroup(r, 360, TOO_WIDE);
    expect(isWrapRow(r)).toBe(true);
    await pressChip(r, 0); // selected
    expect(onValueChange).not.toHaveBeenCalled();
    await pressChip(r, 2); // disabled
    expect(onValueChange).not.toHaveBeenCalled();
    await pressChip(r, 1);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith('b');
  });

  test('single selection still works in the equal row with wrapped multi-word labels', async () => {
    const onValueChange = jest.fn();
    const r = await t.render(
      eq({
        onValueChange,
        options: [
          { value: 'a', label: 'Two words' },
          { value: 'b', label: 'Another label' },
          { value: 'c', label: 'Third one', disabled: true },
        ],
      }),
    );
    await measureGroup(r, 360, { a: [60, 90], b: [100, 80], c: [60, 50] });
    expect(isEqualRow(r)).toBe(true);
    await pressChip(r, 0);
    await pressChip(r, 2);
    expect(onValueChange).not.toHaveBeenCalled();
    await pressChip(r, 1);
    expect(onValueChange).toHaveBeenCalledWith('b');
    expect(chips(r)[2].props.accessibilityState).toEqual({ checked: false, disabled: true });
  });

  test('a parent that owns the state keeps single choice across the layout fallback', async () => {
    function Parent() {
      const [current, setCurrent] = React.useState<string | undefined>('a');
      return <Group layout="equal" value={current} onValueChange={setCurrent} />;
    }
    const r = await t.render(<Parent />);
    await measureGroup(r, 360, TOO_WIDE);
    expect(isWrapRow(r)).toBe(true);
    await pressChip(r, 2);
    expect(chips(r).map((c) => c.props.accessibilityState.checked)).toEqual([false, false, true]);
    await pressChip(r, 2);
    expect(chips(r).map((c) => c.props.accessibilityState.checked)).toEqual([false, false, true]);
  });

  test('the decision does not depend on the selection: choosing another option never flips the layout', async () => {
    const fits = await t.render(eq({ value: 'a' }));
    await measureGroup(fits, 360, FITS);
    for (const next of ['b', 'c', undefined]) {
      await ReactTestRenderer.act(() => {
        fits.update(eq({ value: next }));
      });
      expect(isEqualRow(fits)).toBe(true);
    }

    const tooWide = await t.render(eq({ value: 'a' }));
    await measureGroup(tooWide, 360, TOO_WIDE);
    for (const next of ['b', 'c', undefined]) {
      await ReactTestRenderer.act(() => {
        tooWide.update(eq({ value: next }));
      });
      expect(isWrapRow(tooWide)).toBe(true);
    }
  });

  test('changing the selection does not re-create the chips, so nothing about them is reset', async () => {
    const r = await t.render(eq({ value: 'a' }));
    await measureGroup(r, 360, FITS);
    const before = chips(r);
    const containerBefore = groupView(r);
    for (const next of ['b', 'c', undefined, 'a']) {
      await ReactTestRenderer.act(() => {
        r.update(eq({ value: next }));
      });
      const after = chips(r);
      // booleans, never instances: a failing identity check would print the tree
      expect(after.length).toBe(before.length);
      expect(after.every((chip, index) => chip === before[index])).toBe(true);
      expect(groupView(r) === containerBefore).toBe(true);
    }
  });

  test('the focus ring stays on the focused chip during ordinary selection, in the equal row and in the fallback', async () => {
    for (const widths of [FITS, TOO_WIDE]) {
      function Parent() {
        const [current, setCurrent] = React.useState<string | undefined>('a');
        return <Group layout="equal" value={current} onValueChange={setCurrent} />;
      }
      const r = await t.render(<Parent />);
      await measureGroup(r, 360, widths);
      await ReactTestRenderer.act(() => {
        chips(r)[1].props.onFocus();
      });
      expect(rings(r)).toHaveLength(1);
      // select the focused chip (ENTER), then another one, and select the first again
      await pressChip(r, 1);
      expect(rings(r)).toHaveLength(1);
      expect(chips(r)[1].findAll((n) => n.props.testID === 'chip-focus-ring').length).toBeGreaterThan(0);
      await pressChip(r, 2);
      expect(rings(r)).toHaveLength(1);
      expect(chips(r)[1].findAll((n) => n.props.testID === 'chip-focus-ring').length).toBeGreaterThan(0);
      await ReactTestRenderer.act(() => {
        chips(r)[1].props.onBlur();
      });
      expect(rings(r)).toHaveLength(0);
    }
  });

  test('it adapts when the available width or the font changes, in both directions', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, FITS);
    expect(isEqualRow(r)).toBe(true);

    // a narrower container: 280 dp -> (280 - 16) / 3 = 88 dp, so words of 100 and 110 dp no longer fit
    await fireLayout(groupView(r), 280);
    expect(isWrapRow(r)).toBe(true);

    // the container is wide again
    await fireLayout(groupView(r), 360);
    expect(isEqualRow(r)).toBe(true);

    // a larger system font makes a word wider (its copy re-measures)
    await fireLayout(byTestId(r, 'g-measure-c-1'), 150);
    expect(isWrapRow(r)).toBe(true);
    await fireLayout(byTestId(r, 'g-measure-c-1'), 100);
    expect(isEqualRow(r)).toBe(true);
  });

  test('a sub-half-dp change in a measurement is ignored, so the layout does not flicker', async () => {
    const r = await t.render(eq());
    // 113.5 + 1 dp margin = 114.5 <= the 114.67 dp share: fits
    await measureGroup(r, 360, { a: 80, b: 100, c: 113.5 });
    expect(isEqualRow(r)).toBe(true);
    // 113.9 would not fit (114.9 > 114.67) if it were applied, but a change under
    // 0.5 dp is ignored
    await fireLayout(byTestId(r, 'g-measure-c-0'), 113.9);
    expect(isEqualRow(r)).toBe(true);
    // a real change is applied
    await fireLayout(byTestId(r, 'g-measure-c-0'), 114.5);
    expect(isWrapRow(r)).toBe(true);
  });

  test('a sub-half-dp change in the container width is ignored too', async () => {
    const r = await t.render(eq());
    // 113.6 + 1 = 114.6 <= (360 - 16) / 3 = 114.67: fits
    await measureGroup(r, 360, { a: 80, b: 100, c: 113.6 });
    expect(isEqualRow(r)).toBe(true);
    // 359.7 dp would give a 114.57 dp share and flip to the fallback if it were
    // applied, but a change under 0.5 dp is ignored
    await fireLayout(groupView(r), 359.7);
    expect(isEqualRow(r)).toBe(true);
    // a real change is applied
    await fireLayout(groupView(r), 358);
    expect(isWrapRow(r)).toBe(true);
  });

  test('new options start unmeasured, so they keep the equal row until they are measured', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, TOO_WIDE);
    expect(isWrapRow(r)).toBe(true);

    await ReactTestRenderer.act(() => {
      r.update(
        eq({
          options: [
            { value: 'x', label: 'Option X' },
            { value: 'y', label: 'Option Y' },
          ],
        }),
      );
    });
    expect(isEqualRow(r)).toBe(true);
    await measureGroup(r, 360, { x: 60, y: 200 });
    expect(isWrapRow(r)).toBe(true);
  });

  test('a changed label is measured again: a new word that is too wide triggers the fallback', async () => {
    const r = await t.render(eq({ options: [{ value: 'a', label: 'Two words' }, { value: 'b', label: 'Yes' }] }));
    await measureGroup(r, 300, { a: [60, 90], b: [50] });
    expect(isEqualRow(r)).toBe(true);
    await ReactTestRenderer.act(() => {
      r.update(eq({ options: [{ value: 'a', label: 'Two words' }, { value: 'b', label: 'Extraordinarily' }] }));
    });
    await fireLayout(byTestId(r, 'g-measure-b-0'), 200);
    expect(isWrapRow(r)).toBe(true);
  });

  test('the container is as wide as its parent in both layouts, so its width never depends on the layout', async () => {
    const r = await t.render(eq());
    expect(flat(groupView(r)).alignSelf).toBe('stretch');
    await measureGroup(r, 360, TOO_WIDE);
    expect(flat(groupView(r)).alignSelf).toBe('stretch');
  });

  test('wrap groups do not listen to layout at all', async () => {
    const r = await t.render(<Group layout="wrap" />);
    expect(groupView(r).props.onLayout).toBeUndefined();
  });

  test('it also works for a labelled group inside Field, and the error spacing is unchanged', async () => {
    const r = await t.render(
      <ChoiceChipGroup
        label="Choice"
        layout="equal"
        options={OPTIONS}
        value="a"
        onValueChange={() => {}}
        testID="g"
        error="Select an option."
      />,
    );
    expect(isEqualRow(r)).toBe(true);
    await measureGroup(r, 360, TOO_WIDE);
    expect(isWrapRow(r)).toBe(true);
    expect(groupView(r).props.accessibilityLabel).toBe('Choice');
    expect(groupView(r).props.accessibilityHint).toBe('Select an option.');
    expect(flat(groupView(r)).marginTop).toBe(8);
    expect(flat(groupView(r)).marginBottom).toBe(4);
  });

  test('in the fallback a long label wraps at word boundaries inside its chip, never clipped or truncated', async () => {
    const long = 'A long label that wraps at word boundaries';
    const r = await t.render(
      eq({
        options: [
          { value: 'a', label: long },
          { value: 'b', label: 'Short' },
        ],
      }),
    );
    await measureGroup(r, 280, { a: [40, 330], b: [70] });
    expect(isWrapRow(r)).toBe(true);
    const label = labelOf(r, long);
    expect(label.props.numberOfLines).toBeUndefined();
    expect(label.props.ellipsizeMode).toBeUndefined();
    expect(flat(label).flexShrink).toBe(1);
    const chip = flat(chips(r)[0]);
    expect(chip.maxWidth).toBe('100%');
    expect(flat(box(chips(r)[0])).height).toBeUndefined();
  });

  test('English, Sinhala and Tamil: each keeps its own font in the equal row and in the fallback', async () => {
    const options = [
      { value: 'si', label: 'සිංහල' },
      { value: 'en', label: 'English' },
      { value: 'ta', label: 'தமிழ்' },
    ];
    const r = await t.render(eq({ options, value: 'en' }));
    const check = () => {
      expect(flat(labelOf(r, 'සිංහල')).fontFamily).toBe(textStyle('labelField', 'si').fontFamily);
      expect(flat(labelOf(r, 'English')).fontFamily).toBe(textStyle('labelField', 'en').fontFamily);
      expect(flat(labelOf(r, 'தமிழ்')).fontFamily).toBe(textStyle('labelField', 'ta').fontFamily);
    };
    check();
    await measureGroup(r, 361, { si: 90, en: 100, ta: 95 });
    expect(isEqualRow(r)).toBe(true);
    check();
    await fireLayout(byTestId(r, 'g-measure-en-0'), 140);
    expect(isWrapRow(r)).toBe(true);
    check();
  });

  test('multi-word Sinhala and Tamil labels wrap inside equal chips and keep their own fonts', async () => {
    const options = [
      { value: 'si', label: 'සිංහල නියැදි පෙළ' },
      { value: 'ta', label: 'தமிழ் மாதிரி உரை' },
    ];
    const r = await t.render(eq({ options, value: 'si' }));
    await measureGroup(r, 360, { si: [70, 80, 60], ta: [70, 90, 60] });
    expect(isEqualRow(r)).toBe(true);
    expect(flat(labelOf(r, 'සිංහල නියැදි පෙළ')).fontFamily).toBe(textStyle('labelField', 'si').fontFamily);
    expect(flat(labelOf(r, 'தமிழ் மாதிரி உரை')).fontFamily).toBe(textStyle('labelField', 'ta').fontFamily);
  });

  test('equal row: the chips keep equal widths (equal shares) and share the height of the tallest chip', async () => {
    const options = [
      { value: 'a', label: 'Two words' },
      { value: 'b', label: 'Yes' },
      { value: 'c', label: 'Another label' },
    ];
    const r = await t.render(eq({ options }));
    await measureGroup(r, 360, { a: [60, 90], b: [50], c: [100, 80] });
    expect(isEqualRow(r)).toBe(true);
    // the row stretches its chips, and every chip fills the height it is given
    expect(flat(groupView(r)).alignItems).toBe('stretch');
    for (const share of equalShares(r)) {
      expect(flat(share).width).toBeUndefined();
    }
    for (const chip of chips(r)) {
      expect(flat(chip).alignSelf).toBe('stretch');
      expect(flat(chip).flexGrow).toBe(1);
      expect(flat(box(chip)).alignSelf).toBe('stretch');
      expect(flat(box(chip)).flexGrow).toBe(1);
      // the label stays centred in the taller chip
      expect(flat(box(chip)).alignItems).toBe('center');
      expect(flat(box(chip)).justifyContent).toBe('center');
      expect(flat(box(chip)).height).toBeUndefined();
      expect(flat(box(chip)).minHeight).toBe(48);
    }
  });

  test('the fallback does not stretch or grow its chips: they hug their labels', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, TOO_WIDE);
    expect(isWrapRow(r)).toBe(true);
    expect(flat(groupView(r)).alignItems).toBe('flex-start');
    for (const chip of chips(r)) {
      expect(flat(chip).flexGrow).toBeUndefined();
      expect(flat(chip).alignSelf).toBe('flex-start');
    }
  });

  test('when every label fits on one line the equal row is the same as before the adaptation', async () => {
    const r = await t.render(eq());
    const unmeasured = {
      container: flat(groupView(r)),
      chips: chips(r).map((c) => flat(c)),
      boxes: chips(r).map((c) => flat(box(c))),
    };
    await measureGroup(r, 360, FITS);
    expect(isEqualRow(r)).toBe(true);
    expect(flat(groupView(r))).toEqual(unmeasured.container);
    expect(chips(r).map((c) => flat(c))).toEqual(unmeasured.chips);
    expect(chips(r).map((c) => flat(box(c)))).toEqual(unmeasured.boxes);
    // one line: nothing makes a chip taller than 48 dp
    for (const chip of chips(r)) {
      expect(flat(box(chip)).minHeight).toBe(48);
      expect(flat(box(chip)).height).toBeUndefined();
    }
  });
});

describe('equalRowHeight: one height for the whole row', () => {
  test('is the largest Selected-state height when everything is measured', () => {
    expect(equalRowHeight([48, 60.2, 48])).toBe(60.2);
    expect(equalRowHeight([80])).toBe(80);
    expect(equalRowHeight([48, 48, 48])).toBe(48);
  });

  test('is unknown until every option has been measured', () => {
    expect(equalRowHeight([])).toBeUndefined();
    expect(equalRowHeight([48, undefined, 60])).toBeUndefined();
    expect(equalRowHeight([undefined])).toBeUndefined();
  });
});

describe('ChoiceChipGroup: the equal row keeps one height whatever is selected (PROVISIONAL)', () => {
  const eq = (extra: Record<string, unknown> = {}) => (
    <Group layout="equal" value="a" {...(extra as object)} />
  );
  const rowCopies = (r: Renderer) =>
    r.root.findAll(
      (n) => (n.type as unknown) === 'View' && typeof n.props.testID === 'string' && n.props.testID.startsWith('g-measure-row-'),
    );
  const measureRows = async (r: Renderer, heights: Record<string, number>) => {
    for (const [optionValue, height] of Object.entries(heights)) {
      const node = byTestId(r, `g-measure-row-${optionValue}`);
      await ReactTestRenderer.act(() => {
        node.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 100, height } } });
      });
    }
  };
  const shareHeights = (r: Renderer) => equalShares(r).map((s) => flat(s).minHeight);
  // every word fits a 360 dp row of three
  const FITS = { a: 80, b: 100, c: 110 };
  const TOO_WIDE = { a: 80, b: 100, c: 130 };

  test('no whole-label copy exists until the container width is known', async () => {
    const r = await t.render(eq());
    expect(rowCopies(r)).toHaveLength(0);
    await fireLayout(groupView(r), 360);
    expect(rowCopies(r)).toHaveLength(3);
  });

  test('each copy is one whole label in the Selected state, as wide as one share', async () => {
    const r = await t.render(eq({ value: undefined }));
    await fireLayout(groupView(r), 360);
    const copies = rowCopies(r);
    // (360 - 2 gaps of 8) / 3 = 114.67 dp
    for (const copy of copies) {
      expect(flat(copy).width as number).toBeCloseTo(114.667, 2);
      expect(copy.findAllByType(Svg)).toHaveLength(1);
      // the same full-width chip style as a real chip in the equal row
      expect(flat(box(copy)).alignSelf).toBe('stretch');
      expect(flat(box(copy)).flexGrow).toBe(1);
    }
    const labels = copies.map((copy) =>
      copy.findAll((n) => (n.type as unknown) === 'Text').map((n) => n.children.join(''))[0],
    );
    expect(labels).toEqual(['Option A', 'Option B', 'Option C']);
  });

  test('the copies are inside the invisible, untouchable measuring layer', async () => {
    const r = await t.render(eq());
    await fireLayout(groupView(r), 360);
    const layer = byTestId(r, 'g-measure');
    expect(layer.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('g-measure-row-')).length).toBeGreaterThan(0);
    expect(layer.props.pointerEvents).toBe('none');
    expect(layer.findAll((n) => n.props.accessibilityRole === 'radio')).toHaveLength(0);
  });

  test('the copies are as wide as a share when the container changes', async () => {
    const r = await t.render(eq());
    await fireLayout(groupView(r), 360);
    await fireLayout(groupView(r), 280);
    // (280 - 16) / 3 = 88 dp
    for (const copy of rowCopies(r)) {
      expect(flat(copy).width).toBe(88);
    }
  });

  test('before anything is measured the shares have no minimum height', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, FITS);
    expect(isEqualRow(r)).toBe(true);
    expect(shareHeights(r)).toEqual([undefined, undefined, undefined]);
  });

  test('once measured, every share has the height of the tallest Selected label', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, FITS);
    await measureRows(r, { a: 48, b: 60.2, c: 48 });
    expect(shareHeights(r)).toEqual([60.2, 60.2, 60.2]);
  });

  test('a partly measured row has no minimum height yet', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, FITS);
    await measureRows(r, { a: 48, b: 60.2 });
    expect(shareHeights(r)).toEqual([undefined, undefined, undefined]);
  });

  test('selecting another chip never changes the row height', async () => {
    const r = await t.render(eq({ value: 'a' }));
    await measureGroup(r, 360, FITS);
    await measureRows(r, { a: 80.4, b: 60.2, c: 60.2 });
    expect(shareHeights(r)).toEqual([80.4, 80.4, 80.4]);
    for (const next of ['b', 'c', undefined, 'a']) {
      await ReactTestRenderer.act(() => {
        r.update(eq({ value: next }));
      });
      expect(shareHeights(r)).toEqual([80.4, 80.4, 80.4]);
      expect(isEqualRow(r)).toBe(true);
    }
  });

  test('a one-line row keeps the 48 dp chips: the shared height is the chip minimum', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, FITS);
    await measureRows(r, { a: 48, b: 48, c: 48 });
    expect(shareHeights(r)).toEqual([48, 48, 48]);
    for (const chip of chips(r)) {
      expect(flat(box(chip)).minHeight).toBe(48);
      expect(flat(box(chip)).height).toBeUndefined();
    }
  });

  test('a larger font grows the shared height, and a change under half a dp is ignored', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, FITS);
    await measureRows(r, { a: 60.2, b: 60.2, c: 60.2 });
    expect(shareHeights(r)).toEqual([60.2, 60.2, 60.2]);
    await measureRows(r, { b: 60.5 });
    expect(shareHeights(r)).toEqual([60.2, 60.2, 60.2]);
    await measureRows(r, { b: 80.4 });
    expect(shareHeights(r)).toEqual([80.4, 80.4, 80.4]);
    await measureRows(r, { b: 60.2 });
    expect(shareHeights(r)).toEqual([60.2, 60.2, 60.2]);
  });

  test('the fallback layout does not set a row height, and the equal row gets it back when it fits again', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, FITS);
    await measureRows(r, { a: 60.2, b: 60.2, c: 60.2 });
    expect(shareHeights(r)).toEqual([60.2, 60.2, 60.2]);
    await measureGroup(r, 360, TOO_WIDE);
    expect(isWrapRow(r)).toBe(true);
    expect(chips(r).every((c) => flat(c).minHeight === undefined)).toBe(true);
    await measureGroup(r, 360, FITS);
    expect(isEqualRow(r)).toBe(true);
    expect(shareHeights(r)).toEqual([60.2, 60.2, 60.2]);
  });

  test('new options start unmeasured, so the row has no shared height until they are measured', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, FITS);
    await measureRows(r, { a: 60.2, b: 60.2, c: 60.2 });
    await ReactTestRenderer.act(() => {
      r.update(
        eq({
          options: [
            { value: 'x', label: 'Option X' },
            { value: 'y', label: 'Option Y' },
          ],
        }),
      );
    });
    expect(shareHeights(r)).toEqual([undefined, undefined]);
    await measureGroup(r, 360, { x: 60, y: 60 });
    await measureRows(r, { x: 48, y: 48 });
    expect(shareHeights(r)).toEqual([48, 48]);
  });

  test('wrap groups never measure heights', async () => {
    const r = await t.render(<Group layout="wrap" />);
    expect(rowCopies(r)).toHaveLength(0);
    expect(chips(r).every((c) => flat(c).minHeight === undefined)).toBe(true);
  });

  test('the chips in the equal row still fill the shared height and keep their label centred', async () => {
    const r = await t.render(eq());
    await measureGroup(r, 360, FITS);
    await measureRows(r, { a: 48, b: 80.4, c: 48 });
    for (const chip of chips(r)) {
      expect(flat(chip).flexGrow).toBe(1);
      expect(flat(box(chip)).flexGrow).toBe(1);
      expect(flat(box(chip)).alignItems).toBe('center');
      expect(flat(box(chip)).justifyContent).toBe('center');
    }
  });
});

describe('ChoiceChipGroup: unlabelled (spoken name only)', () => {
  test('is a radiogroup named by accessibilityLabel, with no visible label, mark or error', async () => {
    const r = await t.render(<Group accessibilityLabel="Status filter" />);
    expect(groupView(r).props.accessibilityRole).toBe('radiogroup');
    expect(groupView(r).props.accessibilityLabel).toBe('Status filter');
    expect(groupView(r).props.accessibilityHint).toBeUndefined();
    expect(hostElements(r, 'Text')).toHaveLength(3);
    expect(r.root.findAll((n) => n.props.testID === 'field-required-mark')).toHaveLength(0);
    expect(r.root.findAll((n) => n.props.testID === 'field-message')).toHaveLength(0);
  });

  test('adds no outer margins: the options sit directly in the group', async () => {
    const r = await t.render(<Group accessibilityLabel="Status filter" />);
    expect(flat(groupView(r)).marginTop).toBeUndefined();
    expect(flat(groupView(r)).marginBottom).toBeUndefined();
  });
});

describe('ChoiceChipGroup: labelled, inside Field (reused, not modified)', () => {
  const labelled = (extra: Record<string, unknown> = {}) => (
    <ChoiceChipGroup
      label="Choice"
      options={OPTIONS}
      value="a"
      onValueChange={() => {}}
      testID="g"
      {...(extra as object)}
    />
  );

  test('shows the label as Type/Label/Field in text.primary, hidden from screen readers like Field labels', async () => {
    const r = await t.render(labelled());
    const label = labelOf(r, 'Choice');
    expect(flat(label).fontSize).toBe(14);
    expect(lower(flat(label).color)).toBe(lower(colors.text.primary));
    const hidden = r.root.findAll(
      (n) => n.props.importantForAccessibility === 'no-hide-descendants' && n.findAll((m) => m === label).length > 0,
    );
    expect(hidden.length).toBeGreaterThan(0);
  });

  test('the radiogroup is named by the label; it is the group, not Field, that speaks it', async () => {
    const r = await t.render(labelled());
    expect(groupView(r).props.accessibilityRole).toBe('radiogroup');
    expect(groupView(r).props.accessibilityLabel).toBe('Choice');
    expect(groupView(r).props.accessibilityHint).toBeUndefined();
  });

  test('required: shows the Field mark and speaks the translated "required"', async () => {
    const r = await t.render(labelled({ required: true, requiredLabel: 'required' }));
    expect(byTestId(r, 'field-required-mark')).toBeDefined();
    expect(groupView(r).props.accessibilityLabel).toBe('Choice, required');
  });

  test('not required: no mark and no "required"', async () => {
    const r = await t.render(labelled());
    expect(r.root.findAll((n) => n.props.testID === 'field-required-mark')).toHaveLength(0);
    expect(groupView(r).props.accessibilityLabel).toBe('Choice');
  });

  test('an error is shown by FieldMessage (icon, error text) and is the hint of the group', async () => {
    const r = await t.render(labelled({ error: 'Select an option.' }));
    const message = labelOf(r, 'Select an option.');
    expect(lower(flat(message).color)).toBe(lower(colors.status.error));
    // the 16 dp error icon from FieldMessage
    expect(r.root.findAllByType(Svg).some((s) => s.props.width === 16)).toBe(true);
    expect(groupView(r).props.accessibilityHint).toBe('Select an option.');
  });

  test('the error sits in Field\'s polite live region, which is always mounted', async () => {
    const quiet = await t.render(labelled());
    expect(byTestId(quiet, 'field-message').props.accessibilityLiveRegion).toBe('polite');
    expect(hostElements(quiet, 'Text').some((n) => n.children.join('') === 'Select an option.')).toBe(false);
    const loud = await t.render(labelled({ error: 'Select an option.' }));
    expect(byTestId(loud, 'field-message').props.accessibilityLiveRegion).toBe('polite');
  });

  test('an empty or whitespace error is no error', async () => {
    for (const error of ['', '   ']) {
      const r = await t.render(labelled({ error }));
      expect(groupView(r).props.accessibilityHint).toBeUndefined();
      expect(flat(groupView(r)).marginBottom).toBeUndefined();
    }
  });

  test('spacing: 8 dp between the label and the options, and 8 dp to the error (4 here + 4 from FieldMessage)', async () => {
    const plain = await t.render(labelled());
    expect(flat(groupView(plain)).marginTop).toBe(8);
    expect(flat(groupView(plain)).marginBottom).toBeUndefined();
    const withError = await t.render(labelled({ error: 'Select an option.' }));
    expect(flat(groupView(withError)).marginTop).toBe(8);
    expect(flat(groupView(withError)).marginBottom).toBe(4);
  });

  test('keeps the chip layout inside the Field', async () => {
    const r = await t.render(labelled());
    expect(flat(groupView(r)).flexWrap).toBe('wrap');
    expect(flat(groupView(r)).gap).toBe(8);
    const equal = await t.render(labelled({ layout: 'equal' }));
    expect(flat(groupView(equal)).flexWrap).toBeUndefined();
  });

  test('the group state does not change with the error: the selection is preserved', async () => {
    const r = await t.render(labelled({ error: 'Select an option.', value: 'c' }));
    expect(chips(r).map((c) => c.props.accessibilityState.checked)).toEqual([false, false, true]);
  });
});

describe('ChoiceChipGroup: type contracts', () => {
  const noop = () => {};
  test('a group needs a label or an accessibilityLabel, never both, and only a labelled group can be required or have an error', () => {
    const cases = [
      // @ts-expect-error neither a label nor an accessibilityLabel
      <ChoiceChipGroup value={undefined} options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error an unlabelled group takes no error
      <ChoiceChipGroup value={undefined} accessibilityLabel="x" error="e" options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error an unlabelled group takes no required mark
      <ChoiceChipGroup value={undefined} accessibilityLabel="x" required requiredLabel="r" options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error required needs the translated requiredLabel
      <ChoiceChipGroup value={undefined} label="L" required options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error a label and an accessibilityLabel together are ambiguous
      <ChoiceChipGroup value={undefined} label="L" accessibilityLabel="x" options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error unknown layout
      <ChoiceChipGroup value={undefined} label="L" layout="grid" options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error onValueChange is required (the group is controlled)
      <ChoiceChipGroup value={undefined} label="L" options={OPTIONS} />,
      // @ts-expect-error options are required (the group never supplies its own)
      <ChoiceChipGroup value={undefined} label="L" onValueChange={noop} />,
      // @ts-expect-error an option needs a value
      <ChoiceChipGroup value={undefined} label="L" options={[{ label: 'x' }]} onValueChange={noop} />,
      // @ts-expect-error there is no uncontrolled default value
      <ChoiceChipGroup value={undefined} label="L" defaultValue="a" options={OPTIONS} onValueChange={noop} />,
      // @ts-expect-error value is required: pass `undefined` explicitly for "nothing selected"
      <ChoiceChipGroup label="L" options={OPTIONS} onValueChange={noop} />,
    ];
    expect(cases).toHaveLength(11);
  });

  test('valid forms compile', () => {
    const ok = [
      <ChoiceChipGroup value={undefined} key="1" label="L" options={OPTIONS} onValueChange={noop} />,
      <ChoiceChipGroup key="2" label="L" required requiredLabel="required" error="e" options={OPTIONS} value="a" onValueChange={noop} layout="equal" />,
      <ChoiceChipGroup value={undefined} key="3" accessibilityLabel="x" options={OPTIONS} onValueChange={noop} />,
    ];
    expect(ok).toHaveLength(3);
  });

  test('value accepts a string or an explicit undefined, and nothing else', () => {
    const ok = [
      <ChoiceChipGroup key="1" label="L" options={OPTIONS} value="a" onValueChange={noop} />,
      <ChoiceChipGroup key="2" label="L" options={OPTIONS} value={undefined} onValueChange={noop} />,
    ];
    const bad = [
      // @ts-expect-error null is not a value
      <ChoiceChipGroup label="L" options={OPTIONS} value={null} onValueChange={noop} />,
      // @ts-expect-error a number is not a value
      <ChoiceChipGroup label="L" options={OPTIONS} value={1} onValueChange={noop} />,
    ];
    expect(ok).toHaveLength(2);
    expect(bad).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Source checks
// ---------------------------------------------------------------------------

describe('choice chip sources: reuse, and no logic or data that does not belong', () => {
  const dir = path.join(__dirname, '..', 'src', 'components', 'selection');
  const read = (name: string) => fs.readFileSync(path.join(dir, name), 'utf8');
  const code = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  test('ChoiceGroup reuses Field and FieldRequiredProps from the form fields', () => {
    const source = code(read('ChoiceGroup.tsx'));
    expect(source).toMatch(/from '\.\.\/forms\/Field'/);
    expect(source).toMatch(/FieldRequiredProps/);
    expect(source).toMatch(/useFieldContext/);
  });

  test('the error is drawn by FieldMessage through Field: the group has no error icon or message of its own', () => {
    for (const name of ['ChoiceGroup.tsx', 'ChoiceChipGroup.tsx', 'ChoiceChip.tsx']) {
      const source = code(read(name));
      expect(source).not.toMatch(/alert-circle/);
      expect(source).not.toMatch(/helperError/);
    }
  });

  test('the group and chip sources contain no option values or business data', () => {
    for (const name of ['ChoiceGroup.tsx', 'ChoiceChipGroup.tsx', 'ChoiceChip.tsx']) {
      const source = code(read(name));
      expect(source).not.toMatch(/value:\s*'/);
      expect(source).not.toMatch(/label:\s*'/);
    }
  });

  test('none of the chip sources fetches, navigates, schedules or stores anything', () => {
    const forbidden =
      /\b(fetch|axios|XMLHttpRequest|navigation|useNavigation|setTimeout|setInterval|AsyncStorage|useAppStore|i18n|useTranslation)\b/;
    for (const name of ['ChoiceGroup.tsx', 'ChoiceChipGroup.tsx', 'ChoiceChip.tsx']) {
      expect(forbidden.test(code(read(name)))).toBe(false);
    }
  });

  test('the chip contract has no remember, filter-logic or persistence concept', () => {
    for (const name of ['ChoiceChip.tsx', 'ChoiceChipGroup.tsx']) {
      expect(/rememb|persist|storage|filterBy|applyFilter/i.test(code(read(name)))).toBe(false);
    }
  });
});
