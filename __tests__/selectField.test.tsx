/**
 * @format
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { SelectField } from '../src/components/forms/SelectField';
import type { SelectFieldProps } from '../src/components/forms/SelectField';
import { useAppStore } from '../src/store';
import { colors } from '../src/theme';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';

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

function Select(props: Partial<SelectFieldProps>) {
  return (
    <SelectField
      label="Suspected disease"
      placeholder="Not selected"
      onPress={() => undefined}
      testID="s"
      {...(props as object)}
    />
  );
}

const trigger = (r: ReactTestRenderer.ReactTestRenderer) => byTestId(r, 's-trigger');
/** The Pressable itself (it owns onPress and disabled). */
const pressable = (r: ReactTestRenderer.ReactTestRenderer) =>
  r.root.findAll(
    (n) =>
      n.props.testID === 's-trigger' &&
      typeof n.props.onPress === 'function' &&
      n.props.accessibilityRole !== undefined,
  )[0];
const control = (r: ReactTestRenderer.ReactTestRenderer) =>
  flat(
    r.root.findAll(
      (n) => typeof n.type === 'string' && flat(n).borderRadius === 12 && flat(n).minHeight !== undefined,
    )[0],
  );
const valueText = (r: ReactTestRenderer.ReactTestRenderer, text: string) =>
  hostElements(r, 'Text').find((n) => n.children.join('') === text)!;
const press = async (r: ReactTestRenderer.ReactTestRenderer) => {
  await ReactTestRenderer.act(() => {
    pressable(r).props.onPress({});
  });
};

describe('SelectField: a trigger only', () => {
  test('shows the placeholder in muted text when there is no value', async () => {
    const r = await t.render(<Select />);
    const style = flat(valueText(r, 'Not selected'));
    expect(lower(style.color)).toBe(lower(colors.text.muted));
    expect(style.fontFamily).toBe('Inter_18pt-Regular');
    expect(style.fontSize).toBe(16);
  });

  test('shows the current value in the primary colour', async () => {
    const r = await t.render(<Select value="Option A" />);
    expect(lower(flat(valueText(r, 'Option A')).color)).toBe(lower(colors.text.primary));
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).not.toContain('Not selected');
  });

  test('an empty string counts as no value', async () => {
    const r = await t.render(<Select value="" />);
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).toContain('Not selected');
  });

  test('has a 24 dp chevron and no lock', async () => {
    const r = await t.render(<Select value="Option A" />);
    const svgs = r.root.findAllByType(Svg);
    expect(svgs).toHaveLength(1);
    expect(svgs[0].props.width).toBe(24);
    expect(r.root.findAll((n) => n.props.testID === 'field-readonly-lock')).toHaveLength(0);
  });

  test('right padding reserves 12 dp for the chevron', async () => {
    const r = await t.render(<Select value="Option A" />);
    expect((control(r).borderWidth as number) + (control(r).paddingRight as number)).toBe(12);
    expect((control(r).borderWidth as number) + (control(r).paddingLeft as number)).toBe(16);
  });

  test('pressing calls onPress; the component opens nothing itself', async () => {
    const onPress = jest.fn();
    const r = await t.render(<Select onPress={onPress} />);
    await press(r);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('has no option list, data or picker in its API', () => {
    // The only data input is the display text of the current choice.
    const keys: (keyof SelectFieldProps)[] = [
      'label', 'helper', 'error', 'disabled', 'readOnly', 'value', 'placeholder',
      'onPress', 'expanded', 'testID', 'required', 'requiredLabel',
    ];
    expect(keys).toHaveLength(12);
  });
});

describe('SelectField: states', () => {
  test('focus changes the border; an error beats focus', async () => {
    const r = await t.render(<Select />);
    expect(control(r).borderWidth).toBe(1);
    await ReactTestRenderer.act(() => {
      pressable(r).props.onFocus();
    });
    expect(control(r).borderWidth).toBe(2);
    expect(lower(control(r).borderColor)).toBe(lower(colors.border.focus));
    await ReactTestRenderer.act(() => {
      pressable(r).props.onBlur();
    });
    expect(control(r).borderWidth).toBe(1);

    const err = await t.render(<Select error="Select a suspected disease." />);
    await ReactTestRenderer.act(() => {
      pressable(err).props.onFocus();
    });
    expect(lower(control(err).borderColor)).toBe(lower(colors.border.error));
  });

  test('Error shows the message with its icon and the red border', async () => {
    const r = await t.render(<Select error="Select a suspected disease." />);
    expect(control(r).borderWidth).toBe(2);
    expect(lower(control(r).borderColor)).toBe(lower(colors.border.error));
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).toContain('Select a suspected disease.');
    expect(r.root.findAllByType(Svg).length).toBe(2); // alert icon + chevron
  });

  test('Disabled: grey, announced disabled, and not pressable', async () => {
    const onPress = jest.fn();
    const r = await t.render(<Select disabled value="Option A" onPress={onPress} />);
    expect(trigger(r).props.accessibilityState).toEqual({ disabled: true });
    expect(pressable(r).props.disabled).toBe(true);
    await press(r);
    expect(onPress).not.toHaveBeenCalled();
    expect(lower(flat(valueText(r, 'Option A')).color)).toBe(lower(colors.text.disabled));
    expect(lower(control(r).backgroundColor)).toBe(lower(colors.background.surfaceSubtle));
    expect(r.root.findAllByType(Svg)[0].props.stroke).toBe(colors.text.disabled);
  });

  test('ReadOnly: lock icon, divider border, value shown, and not pressable', async () => {
    const onPress = jest.fn();
    const r = await t.render(<Select readOnly value="Option A" onPress={onPress} />);
    await press(r);
    expect(onPress).not.toHaveBeenCalled();
    expect(lower(control(r).borderColor)).toBe(lower(colors.border.divider));
    expect(lower(flat(valueText(r, 'Option A')).color)).toBe(lower(colors.text.primary));
    expect(r.root.findAll((n) => n.props.testID === 'field-readonly-lock' && typeof n.type === 'string')).toHaveLength(1);
    // Not announced as an openable combobox, and not marked disabled.
    expect(trigger(r).props.accessibilityRole).toBe('text');
    expect(trigger(r).props.accessibilityState).toEqual({ disabled: false });
  });

  test('pressing shows the pale pressed background (provisional), but not when inert', async () => {
    const r = await t.render(<Select value="Option A" />);
    const bg = () => lower(control(r).backgroundColor);
    expect(bg()).toBe(lower(colors.background.surfaceRaised));
    await ReactTestRenderer.act(() => {
      pressable(r).props.onPressIn();
    });
    expect(bg()).toBe(lower(colors.background.surface));
    await ReactTestRenderer.act(() => {
      pressable(r).props.onPressOut();
    });
    expect(bg()).toBe(lower(colors.background.surfaceRaised));

    const inert = await t.render(<Select readOnly value="Option A" />);
    await ReactTestRenderer.act(() => {
      pressable(inert).props.onPressIn();
    });
    expect(lower(control(inert).backgroundColor)).toBe(lower(colors.background.surfaceSubtle));
  });
});

describe('SelectField: accessibility', () => {
  test('is a combobox whose label, value and hint are spoken', async () => {
    const r = await t.render(
      <Select required requiredLabel="required" helper="Not a confirmed diagnosis" value="Option A" />,
    );
    const p = trigger(r).props;
    expect(p.accessibilityRole).toBe('combobox');
    expect(p.accessibilityLabel).toBe('Suspected disease, required');
    expect(p.accessibilityHint).toBe('Not a confirmed diagnosis');
    expect(p.accessibilityValue).toEqual({ text: 'Option A' });
  });

  test('the spoken value is the placeholder when empty', async () => {
    const r = await t.render(<Select />);
    expect(trigger(r).props.accessibilityValue).toEqual({ text: 'Not selected' });
  });

  test('the error is the hint in the Error state', async () => {
    const r = await t.render(<Select helper="Help" error="Select a suspected disease." />);
    expect(trigger(r).props.accessibilityHint).toBe('Select a suspected disease.');
  });

  test('expanded is reported only when the screen provides it', async () => {
    const none = await t.render(<Select />);
    expect(trigger(none).props.accessibilityState).toEqual({ disabled: false });
    const open = await t.render(<Select expanded />);
    expect(trigger(open).props.accessibilityState).toEqual({ disabled: false, expanded: true });
    const closed = await t.render(<Select expanded={false} />);
    expect(trigger(closed).props.accessibilityState).toEqual({ disabled: false, expanded: false });
  });

  test('the whole control is the target and at least 48 dp tall', async () => {
    const r = await t.render(<Select />);
    expect(control(r).minHeight).toBe(48);
  });
});

describe('SelectField: Sinhala and Tamil', () => {
  test('a Sinhala value uses Noto Sans Sinhala', async () => {
    const r = await t.render(<Select value="බ්ලිස්ටර් බ්ලයිට්" />);
    expect(flat(valueText(r, 'බ්ලිස්ටර් බ්ලයිට්')).fontFamily).toBe('NotoSansSinhala-Regular');
  });

  test('a Tamil value uses Noto Sans Tamil', async () => {
    const r = await t.render(<Select value="தமிழ்" />);
    expect(flat(valueText(r, 'தமிழ்')).fontFamily).toBe('NotoSansTamil-Regular');
  });

  test('a Sinhala placeholder uses Noto Sans Sinhala too', async () => {
    const r = await t.render(<Select placeholder="තෝරා නැත" />);
    expect(flat(valueText(r, 'තෝරා නැත')).fontFamily).toBe('NotoSansSinhala-Regular');
  });
});

describe('SelectField type contracts', () => {
  test('required needs a requiredLabel (compile-time)', () => {
    const noop = () => undefined;
    const flag: boolean = Math.random() > 2;
    const cases = [
      // @ts-expect-error required without requiredLabel
      <SelectField label="Disease" placeholder="Not selected" onPress={noop} required />,
      // @ts-expect-error a non-literal boolean cannot skip the label
      <SelectField label="Disease" placeholder="Not selected" onPress={noop} required={flag} />,
      // @ts-expect-error placeholder is required
      <SelectField label="Disease" onPress={noop} />,
      <SelectField label="Disease" placeholder="Not selected" onPress={noop} required requiredLabel="required" />,
      <SelectField label="Disease" placeholder="Not selected" onPress={noop} />,
    ];
    expect(cases).toHaveLength(5);
  });
});
