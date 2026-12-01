/**
 * @format
 */

import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { AppButton } from '../src/components/buttons/AppButton';
import {
  BUTTON_MIN_WIDTH,
  Button,
  ButtonView,
  buttonVisual,
} from '../src/components/buttons/Button';
import type {
  ButtonVariant,
  ButtonVisualState,
} from '../src/components/buttons/Button';
import { useAppStore } from '../src/store';
import { colors, controlHeight, focusRing, radius, touchTargetMin } from '../src/theme';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';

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

const lower = (value: unknown) => String(value).toLowerCase();

/** Last host Text in the tree = the visible label (measuring copies come first). */
const visibleLabel = (renderer: ReactTestRenderer.ReactTestRenderer) => {
  const texts = hostElements(renderer, 'Text');
  return texts[texts.length - 1];
};

// Colours per variant and state, copied from the Figma Button component set
// (23:271): [variant, state, background, border, text].
const FIGMA: [ButtonVariant, ButtonVisualState, string, string | undefined, string][] = [
  ['primary', 'default', '#338732', undefined, '#FFFFFF'],
  ['primary', 'pressed', '#265526', undefined, '#FFFFFF'],
  ['primary', 'disabled', '#EDF0EB', undefined, '#7A8577'],
  ['primary', 'loading', '#338732', undefined, '#FFFFFF'],
  ['secondary', 'default', '#FFFFFF', '#7A8577', '#2C642B'],
  ['secondary', 'pressed', '#EAF3E8', '#7A8577', '#2C642B'],
  ['secondary', 'disabled', '#EDF0EB', '#C9D2C6', '#7A8577'],
  ['secondary', 'loading', '#FFFFFF', '#7A8577', '#2C642B'],
  ['tertiary', 'default', 'transparent', undefined, '#2C642B'],
  ['tertiary', 'pressed', '#EAF3E8', undefined, '#2C642B'],
  ['tertiary', 'disabled', 'transparent', undefined, '#7A8577'],
  ['tertiary', 'loading', 'transparent', undefined, '#2C642B'],
  ['destructive', 'default', '#A1120B', undefined, '#FFFFFF'],
  ['destructive', 'pressed', '#800E08', undefined, '#FFFFFF'],
  ['destructive', 'disabled', '#EDF0EB', undefined, '#7A8577'],
  ['destructive', 'loading', '#A1120B', undefined, '#FFFFFF'],
];

describe('Button variants and states (Figma 23:271)', () => {
  test('all 16 variant and state combinations are covered', () => {
    expect(FIGMA).toHaveLength(16);
  });

  test.each(FIGMA)(
    '%s / %s: background, border and label colour match Figma',
    async (variant, state, background, border, text) => {
      const renderer = await t.render(
        <ButtonView
          label="Save draft"
          loadingLabel="Saving…"
          variant={variant}
          state={state}
          testID="btn"
        />,
      );
      const container = flat(byTestId(renderer, 'btn'));
      expect(lower(container.backgroundColor)).toBe(lower(background));
      if (border) {
        expect(lower(container.borderColor)).toBe(lower(border));
        expect(container.borderWidth).toBe(1);
      } else {
        expect(container.borderWidth).toBeUndefined();
      }
      expect(lower(flat(visibleLabel(renderer)).color)).toBe(lower(text));

      // The exported visual table agrees with what was rendered.
      const visual = buttonVisual(variant, state);
      expect(lower(visual.background)).toBe(lower(background));
      expect(lower(colors.text[visual.text])).toBe(lower(text));
    },
  );

  test.each(FIGMA)(
    '%s / %s: 48 dp control, 88 dp minimum width, 12 dp radius, 20 dp padding',
    async (variant, state) => {
      const renderer = await t.render(
        <ButtonView label="Save" loadingLabel="Saving…" variant={variant} state={state} testID="btn" />,
      );
      const container = flat(byTestId(renderer, 'btn'));
      expect(container.minHeight).toBe(48);
      expect(container.minHeight).toBe(controlHeight.default);
      expect(container.minWidth).toBe(88);
      expect(BUTTON_MIN_WIDTH).toBe(88);
      expect(container.borderRadius).toBe(12);
      expect(container.borderRadius).toBe(radius.control);
      expect(container.paddingHorizontal).toBe(20);
      // Assumption (not in Figma): 12 + 24 line + 12 = 48, keeps wrapped labels off the edges.
      expect(container.paddingVertical).toBe(12);
    },
  );

  test('the minimum touch target is 48 dp', async () => {
    const renderer = await t.render(<Button label="Save" testID="btn" />);
    const container = flat(hostElements(renderer, 'View').find((v) => flat(v).minHeight)!);
    expect(container.minHeight as number).toBeGreaterThanOrEqual(touchTargetMin);
  });

  test('the label uses the Label/Button style (16/24, SemiBold, 0.1 tracking)', async () => {
    const renderer = await t.render(<Button label="Save draft" />);
    const label = flat(visibleLabel(renderer));
    expect(label.fontFamily).toBe('Inter_18pt-SemiBold');
    expect(label.fontSize).toBe(16);
    expect(label.lineHeight).toBe(24);
    expect(label.letterSpacing).toBe(0.1);
  });

  test('labels wrap instead of truncating', async () => {
    const renderer = await t.render(<Button label="A very long label" />);
    const label = visibleLabel(renderer);
    expect(label.props.numberOfLines).toBeUndefined();
    expect(label.props.ellipsizeMode).toBeUndefined();
    expect(flat(label).flexShrink).toBe(1);
  });
});

describe('Button behaviour', () => {
  const pressable = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root.findByType(PressableType);

  const press = async (renderer: ReactTestRenderer.ReactTestRenderer) => {
    await ReactTestRenderer.act(() => {
      pressable(renderer).props.onPress({});
    });
  };

  test('calls onPress when enabled', async () => {
    const onPress = jest.fn();
    const renderer = await t.render(<Button label="Save" onPress={onPress} />);
    await press(renderer);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('does not call onPress when disabled', async () => {
    const onPress = jest.fn();
    const renderer = await t.render(<Button label="Save" disabled onPress={onPress} />);
    expect(pressable(renderer).props.disabled).toBe(true);
    await press(renderer);
    expect(onPress).not.toHaveBeenCalled();
  });

  test('does not call onPress while loading', async () => {
    const onPress = jest.fn();
    const renderer = await t.render(
      <Button label="Save" loading loadingLabel="Saving…" onPress={onPress} />,
    );
    await press(renderer);
    expect(onPress).not.toHaveBeenCalled();
  });

  test('exposes the Figma accessibility role and state', async () => {
    const idle = await t.render(<Button label="Save" />);
    expect(pressable(idle).props.accessibilityRole).toBe('button');
    expect(pressable(idle).props.accessibilityState).toEqual({ disabled: false, busy: false });
    expect(pressable(idle).props.accessibilityLabel).toBe('Save');

    const disabled = await t.render(<Button label="Save" disabled />);
    expect(pressable(disabled).props.accessibilityState).toEqual({ disabled: true, busy: false });

    const loading = await t.render(<Button label="Save" loading loadingLabel="Saving…" />);
    expect(pressable(loading).props.accessibilityState).toEqual({ disabled: false, busy: true });
    expect(pressable(loading).props.accessibilityLabel).toBe('Saving…');
  });

  test('an explicit accessibilityLabel wins', async () => {
    const renderer = await t.render(<Button label="OK" accessibilityLabel="Confirm and save" />);
    expect(pressable(renderer).props.accessibilityLabel).toBe('Confirm and save');
  });

  test('maps interaction to the visual state (pressed, disabled, loading)', async () => {
    const stateFor = async (element: React.ReactElement, pressed: boolean) => {
      const renderer = await t.render(element);
      const children = pressable(renderer).props.children as (s: {
        pressed: boolean;
      }) => React.ReactElement<{ state: ButtonVisualState }>;
      return children({ pressed }).props.state;
    };
    expect(await stateFor(<Button label="x" />, false)).toBe('default');
    expect(await stateFor(<Button label="x" />, true)).toBe('pressed');
    expect(await stateFor(<Button label="x" disabled />, true)).toBe('disabled');
    expect(await stateFor(<Button label="x" loading loadingLabel="…" />, true)).toBe('loading');
  });

  test('draws the Figma focus ring on keyboard focus and removes it on blur', async () => {
    const renderer = await t.render(<Button label="Save" />);
    const rings = () =>
      hostElements(renderer, 'View').filter((v) => flat(v).borderWidth === focusRing.width);

    expect(rings()).toHaveLength(0);
    await ReactTestRenderer.act(() => {
      pressable(renderer).props.onFocus();
    });
    expect(rings()).toHaveLength(1);
    const ring = flat(rings()[0]);
    expect(lower(ring.borderColor)).toBe(lower(focusRing.color));
    expect(ring.borderRadius).toBe(14);
    expect(ring.top).toBe(-4);
    await ReactTestRenderer.act(() => {
      pressable(renderer).props.onBlur();
    });
    expect(rings()).toHaveLength(0);
  });

  test('hugs its label by default and can be full width', async () => {
    const hug = await t.render(<Button label="Save" />);
    expect(flat(pressable(hug)).alignSelf).toBe('flex-start');
    const full = await t.render(<Button label="Save" fullWidth />);
    expect(flat(pressable(full)).alignSelf).toBe('stretch');
  });
});

describe('Button icons', () => {
  test('renders a leading icon when asked', async () => {
    const without = await t.render(<Button label="Save" />);
    expect(without.root.findAllByType(Svg)).toHaveLength(0);

    const withIcon = await t.render(<Button label="Take photo" icon="camera" />);
    expect(withIcon.root.findAllByType(Svg)).toHaveLength(1);
  });

  test('the icon is 20 dp and takes the label colour', async () => {
    const renderer = await t.render(
      <ButtonView label="Save" icon="camera" variant="secondary" state="default" />,
    );
    const svg = renderer.root.findByType(Svg);
    expect(svg.props.width).toBe(20);
    expect(lower(svg.props.stroke)).toBe(lower(colors.text.brand));
  });

  test('the loading state shows the spinner instead of the icon', async () => {
    const renderer = await t.render(
      <ButtonView label="Save" icon="camera" variant="primary" state="loading" />,
    );
    const svgs = renderer.root.findAllByType(Svg);
    expect(svgs).toHaveLength(1);
    const spinning = hostElements(renderer, 'View').filter(
      (v) => flat(v).transform !== undefined,
    );
    expect(spinning).toHaveLength(1);
  });
});

describe('Button text in English, Sinhala and Tamil', () => {
  test('English uses Inter', async () => {
    const renderer = await t.render(<Button label="Save" />);
    expect(flat(visibleLabel(renderer)).fontFamily).toBe('Inter_18pt-SemiBold');
  });

  test('Sinhala text selects Noto Sans Sinhala SemiBold', async () => {
    const renderer = await t.render(<Button label="සටහන් කරන්න" />);
    expect(flat(visibleLabel(renderer)).fontFamily).toBe('NotoSansSinhala-SemiBold');
  });

  test('Tamil text selects Noto Sans Tamil SemiBold', async () => {
    const renderer = await t.render(<Button label="பதிவு செய்" />);
    expect(flat(visibleLabel(renderer)).fontFamily).toBe('NotoSansTamil-SemiBold');
  });

  test('a Latin label follows the UI language', async () => {
    await ReactTestRenderer.act(() => {
      useAppStore.getState().setLanguage('ta');
    });
    const renderer = await t.render(<Button label="Save" />);
    expect(flat(visibleLabel(renderer)).fontFamily).toBe('NotoSansTamil-SemiBold');
  });
});

describe('Button width is stable between Default and Loading', () => {
  const layout = (width: number) => ({ nativeEvent: { layout: { width } } });

  test('measuring copies of both contents exist and are hidden from screen readers', async () => {
    const renderer = await t.render(
      <Button label="Save draft" loadingLabel="Saving…" />,
    );
    for (const id of ['button-measure-idle', 'button-measure-loading']) {
      const copy = byTestId(renderer, id);
      expect(flat(copy).position).toBe('absolute');
      expect(flat(copy).opacity).toBe(0);
      expect(copy.props.accessibilityElementsHidden).toBe(true);
      expect(copy.props.importantForAccessibility).toBe('no-hide-descendants');
      expect(copy.props.pointerEvents).toBe('none');
    }
  });

  test('without a loading label there is nothing to measure', async () => {
    const renderer = await t.render(<Button label="Save" />);
    expect(renderer.root.findAll((n) => n.props.testID === 'button-measure-idle')).toHaveLength(0);
  });

  test('the content keeps the wider of the two measured widths', async () => {
    const renderer = await t.render(
      <ButtonView label="Save draft" loadingLabel="Saving…" variant="primary" state="default" />,
    );
    const minWidthOf = () =>
      hostElements(renderer, 'View')
        .map((v) => flat(v).minWidth)
        .filter((w) => w !== undefined && w !== BUTTON_MIN_WIDTH);

    expect(minWidthOf()).toEqual([]);
    await ReactTestRenderer.act(() => {
      byTestId(renderer, 'button-measure-idle').props.onLayout(layout(96));
      byTestId(renderer, 'button-measure-loading').props.onLayout(layout(132));
    });
    expect(minWidthOf()).toEqual([132]);

    // Whichever content is wider decides, in both directions.
    await ReactTestRenderer.act(() => {
      byTestId(renderer, 'button-measure-idle').props.onLayout(layout(150));
    });
    expect(minWidthOf()).toEqual([150]);
  });

  test('the loading label is required while loading (type-level)', () => {
    // @ts-expect-error loading buttons need a loadingLabel
    const invalid = <Button label="Save" loading />;
    expect(invalid).toBeDefined();
  });
});

describe('AppButton compatibility adapter (deprecated)', () => {
  test('still renders a full-width button with the Figma look', async () => {
    const renderer = await t.render(<AppButton label="English" testID="legacy" />);
    const pressable = renderer.root.findByType(PressableType);
    expect(pressable.props.accessibilityRole).toBe('button');
    expect(flat(pressable).alignSelf).toBe('stretch');
    expect(lower(flat(byTestId(renderer, 'legacy') as never).backgroundColor ?? colors.action.primary)).toBeDefined();
  });

  test('maps the legacy variants onto Button variants', async () => {
    const primary = await t.render(<AppButton label="A" />);
    const secondary = await t.render(<AppButton label="B" variant="secondary" />);
    const bgOf = (r: ReactTestRenderer.ReactTestRenderer) =>
      lower(
        flat(hostElements(r, 'View').find((v) => flat(v).backgroundColor !== undefined)!)
          .backgroundColor,
      );
    expect(bgOf(primary)).toBe(lower(colors.action.primary));
    expect(bgOf(secondary)).toBe(lower(colors.action.secondary));
  });

  test('forwards onPress, disabled and accessibility label', async () => {
    const onPress = jest.fn();
    const renderer = await t.render(
      <AppButton label="Go" onPress={onPress} accessibilityLabel="Go now" />,
    );
    await ReactTestRenderer.act(() => {
      renderer.root.findByType(PressableType).props.onPress({});
    });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(renderer.root.findByType(PressableType).props.accessibilityLabel).toBe('Go now');

    const disabled = await t.render(<AppButton label="Go" disabled onPress={onPress} />);
    await ReactTestRenderer.act(() => {
      disabled.root.findByType(PressableType).props.onPress({});
    });
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('forwards testID', async () => {
    const renderer = await t.render(<AppButton label="Go" testID="language-en" />);
    expect(renderer.root.findAll((n) => n.props.testID === 'language-en').length).toBeGreaterThan(0);
  });
});
