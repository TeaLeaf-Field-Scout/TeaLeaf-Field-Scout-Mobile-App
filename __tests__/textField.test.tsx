/**
 * @format
 */

import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { TextField } from '../src/components/forms/TextField';
import type { TextFieldProps, TextInputHandle } from '../src/components/forms/TextField';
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

/** A controlled TextField, as a screen would use it. */
function Harness(props: Partial<TextFieldProps> & { initial?: string }) {
  const { initial = '', ...rest } = props;
  const [value, setValue] = useState(initial);
  const all = {
    label: 'Worker ID',
    testID: 'f',
    ...rest,
    value,
    onChangeText: (text: string) => {
      setValue(text);
      rest.onChangeText?.(text);
    },
  } as TextFieldProps;
  return <TextField {...all} />;
}

const input = (r: ReactTestRenderer.ReactTestRenderer) => byTestId(r, 'f-input');
const control = (r: ReactTestRenderer.ReactTestRenderer) =>
  flat(
    r.root.findAll(
      (n) => typeof n.type === 'string' && flat(n).borderRadius === 12 && flat(n).minHeight !== undefined,
    )[0],
  );
const type = async (r: ReactTestRenderer.ReactTestRenderer, text: string) => {
  await ReactTestRenderer.act(() => {
    input(r).props.onChangeText(text);
  });
};

describe('TextField: text input', () => {
  test('shows the label, helper and a muted placeholder', async () => {
    const r = await t.render(
      <Harness helper="Your Worker ID" placeholder="Enter your Worker ID" />,
    );
    const texts = hostElements(r, 'Text').map((n) => n.children.join(''));
    expect(texts).toContain('Worker ID');
    expect(texts).toContain('Your Worker ID');
    expect(input(r).props.placeholder).toBe('Enter your Worker ID');
    expect(lower(input(r).props.placeholderTextColor)).toBe(lower(colors.text.muted));
  });

  test('typing updates the controlled value and notifies the caller', async () => {
    const onChangeText = jest.fn();
    const r = await t.render(<Harness onChangeText={onChangeText} />);
    await type(r, 'W-0042');
    expect(onChangeText).toHaveBeenCalledWith('W-0042');
    expect(input(r).props.value).toBe('W-0042');
  });

  test('the value is preserved when an error appears, clears, and the language changes', async () => {
    function WithError() {
      const [value, setValue] = useState('W-0042');
      const [error, setError] = useState<string | undefined>(undefined);
      return (
        <>
          <TextField label="Worker ID" testID="f" value={value} onChangeText={setValue} error={error} />
          <TextField label="x" testID="toggle" value="" onChangeText={() => setError(error ? undefined : 'Bad')} />
        </>
      );
    }
    const r = await t.render(<WithError />);
    expect(input(r).props.value).toBe('W-0042');
    await ReactTestRenderer.act(() => {
      byTestId(r, 'toggle-input').props.onChangeText('go');
    });
    expect(input(r).props.value).toBe('W-0042');
    await ReactTestRenderer.act(() => {
      byTestId(r, 'toggle-input').props.onChangeText('go');
    });
    expect(input(r).props.value).toBe('W-0042');
    await ReactTestRenderer.act(() => {
      useAppStore.getState().setLanguage('si');
    });
    expect(input(r).props.value).toBe('W-0042');
  });

  test('uses the Figma value style: Body/Default, primary colour', async () => {
    const r = await t.render(<Harness initial="abc" />);
    const style = flat(input(r));
    expect(style.fontFamily).toBe('Inter_18pt-Regular');
    expect(style.fontSize).toBe(16);
    expect(lower(style.color)).toBe(lower(colors.text.primary));
    expect(lower(input(r).props.cursorColor)).toBe(lower(colors.brand.primary));
    expect(lower(input(r).props.selectionColor)).toBe(lower(colors.brand.primary));
  });

  test('the input fills the control so a tap anywhere focuses it', async () => {
    const r = await t.render(<Harness />);
    expect(flat(input(r)).minHeight).toBe(46); // 48 minus the 1 dp border on each side
    await ReactTestRenderer.act(() => {
      input(r).props.onFocus();
    });
    expect(flat(input(r)).minHeight).toBe(44); // 2 dp border
  });

  test('a single-line input sets no fixed line height (Android alignment)', async () => {
    const r = await t.render(<Harness initial="abc" />);
    expect(flat(input(r)).lineHeight).toBeUndefined();
    expect(flat(input(r)).textAlignVertical).toBe('center');
  });

  test('passes the testID to the field and a derived one to the input', async () => {
    const r = await t.render(<Harness />);
    expect(r.root.findAll((n) => n.props.testID === 'f' && typeof n.type === 'string')).toHaveLength(1);
    expect(input(r)).toBeDefined();
  });

  test('forwards a ref for focus chaining', async () => {
    const ref = React.createRef<TextInputHandle>();
    await t.render(<TextField label="Worker ID" value="" onChangeText={() => undefined} ref={ref} />);
    expect(ref.current).not.toBeNull();
  });

  test('forwards onSubmitEditing, returnKeyType and the other pass-through props', async () => {
    const onSubmitEditing = jest.fn();
    const r = await t.render(
      <Harness
        onSubmitEditing={onSubmitEditing}
        returnKeyType="next"
        inputMode="numeric"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        maxLength={8}
        autoComplete="username"
        importantForAutofill="no"
        textContentType="username"
      />,
    );
    const p = input(r).props;
    await ReactTestRenderer.act(() => {
      p.onSubmitEditing();
    });
    expect(onSubmitEditing).toHaveBeenCalledTimes(1);
    expect(p.returnKeyType).toBe('next');
    expect(p.inputMode).toBe('numeric');
    expect(p.autoCapitalize).toBe('none');
    expect(p.autoCorrect).toBe(false);
    expect(p.spellCheck).toBe(false);
    expect(p.maxLength).toBe(8);
    expect(p.autoComplete).toBe('username');
    expect(p.importantForAutofill).toBe('no');
    expect(p.textContentType).toBe('username');
  });

  test('sets no autofill, keyboard or capitalisation policy by default', async () => {
    const r = await t.render(<Harness />);
    const p = input(r).props;
    for (const name of [
      'autoComplete',
      'importantForAutofill',
      'textContentType',
      'autoCapitalize',
      'autoCorrect',
      'spellCheck',
      'inputMode',
      'returnKeyType',
      'maxLength',
    ]) {
      expect(p[name]).toBeUndefined();
    }
  });
});

describe('TextField: states', () => {
  test('focus and blur change the border and notify the caller', async () => {
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    const r = await t.render(<Harness onFocus={onFocus} onBlur={onBlur} />);
    expect(control(r).borderWidth).toBe(1);
    expect(lower(control(r).borderColor)).toBe(lower(colors.border.strong));

    await ReactTestRenderer.act(() => {
      input(r).props.onFocus();
    });
    expect(control(r).borderWidth).toBe(2);
    expect(lower(control(r).borderColor)).toBe(lower(colors.border.focus));
    expect(onFocus).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(() => {
      input(r).props.onBlur();
    });
    expect(control(r).borderWidth).toBe(1);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  test('an error beats focus: the border stays red while typing', async () => {
    const r = await t.render(<Harness error="Enter your Worker ID." />);
    await ReactTestRenderer.act(() => {
      input(r).props.onFocus();
    });
    expect(lower(control(r).borderColor)).toBe(lower(colors.border.error));
    expect(control(r).borderWidth).toBe(2);
  });

  test('the error text is the spoken hint and replaces the helper', async () => {
    const r = await t.render(<Harness helper="Your Worker ID" error="Enter your Worker ID." />);
    expect(input(r).props.accessibilityHint).toBe('Enter your Worker ID.');
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).not.toContain('Your Worker ID');
  });

  test('Disabled: not editable, grey, and announced as disabled', async () => {
    const r = await t.render(<Harness disabled initial="W-0001" />);
    const p = input(r).props;
    expect(p.editable).toBe(false);
    expect(p.readOnly).toBeUndefined();
    expect(p.accessibilityState).toEqual({ disabled: true });
    expect(lower(flat(input(r)).color)).toBe(lower(colors.text.disabled));
    expect(lower(control(r).backgroundColor)).toBe(lower(colors.background.surfaceSubtle));
    expect(lower(control(r).borderColor)).toBe(lower(colors.border.default));
  });

  test('ReadOnly is selectable text, not an input, and not a Disabled state', async () => {
    const r = await t.render(<Harness readOnly readOnlyLabel="read only" initial="21 Oct 2026" />);
    const node = input(r);
    // Rendered as Text: no TextInput exists, so it cannot be edited or focused for typing.
    expect(r.root.findAll((n) => n.props.testID === 'f-input' && typeof n.props.onChangeText === 'function')).toHaveLength(0);
    expect(node.props.selectable).toBe(true);
    expect(node.props.accessibilityRole).toBe('text');
    // Not Disabled: no disabled accessibility state is sent.
    expect(node.props.accessibilityState).toBeUndefined();
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).toContain('21 Oct 2026');
    expect(lower(flat(node).color)).toBe(lower(colors.text.primary));
    expect(lower(control(r).borderColor)).toBe(lower(colors.border.divider));
    expect(lower(control(r).backgroundColor)).toBe(lower(colors.background.surfaceSubtle));
  });

  test('ReadOnly speaks the label, "read only", the value and the hint', async () => {
    const r = await t.render(
      <Harness readOnly readOnlyLabel="read only" required requiredLabel="required" helper="Saved" initial="W-0001" />,
    );
    expect(input(r).props.accessibilityLabel).toBe('Worker ID, required, read only, W-0001');
    expect(input(r).props.accessibilityHint).toBe('Saved');
  });

  test('a ReadOnly value wraps (long values are never cut off) and keeps the 48 dp height', async () => {
    const long = 'A very long read-only value that has to wrap onto several lines without being truncated at all';
    const r = await t.render(<Harness readOnly initial={long} />);
    expect(input(r).props.numberOfLines).toBeUndefined();
    expect(control(r).minHeight).toBe(48);
    expect(flat(input(r)).paddingVertical).toBe(11);
  });

  test('a multiline ReadOnly value is padded once (by the control), like the input', async () => {
    const r = await t.render(<Harness readOnly multiline initial="Line one\nLine two" />);
    expect(flat(input(r)).paddingVertical).toBe(0);
    expect(control(r).minHeight).toBe(112);
    expect((control(r).paddingTop as number | undefined) ?? (control(r).paddingVertical as number)).toBe(11);
  });

  test('a ReadOnly Sinhala value keeps its script font and stays selectable', async () => {
    const r = await t.render(<Harness readOnly initial="සිංහල" />);
    expect(flat(input(r)).fontFamily).toBe('NotoSansSinhala-Regular');
    expect(input(r).props.selectable).toBe(true);
  });

  test('a masked ReadOnly password is dots, cannot be selected and is never spoken', async () => {
    const r = await t.render(
      <Harness
        readOnly
        readOnlyLabel="read only"
        initial="secret"
        secure
        showPasswordLabel="Show password"
        hidePasswordLabel="Hide password"
      />,
    );
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).toContain('••••••');
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).not.toContain('secret');
    expect(input(r).props.selectable).toBe(false);
    expect(input(r).props.accessibilityLabel).toBe('Worker ID, read only');
  });

  test('Disabled keeps a non-selectable, non-editable input', async () => {
    const r = await t.render(<Harness disabled initial="W-0001" />);
    expect(input(r).props.editable).toBe(false);
    expect(input(r).props.selectable).toBeUndefined();
  });

  test('ReadOnly shows the lock; Disabled does not', async () => {
    const readOnly = await t.render(<Harness readOnly />);
    expect(readOnly.root.findAll((n) => n.props.testID === 'field-readonly-lock' && typeof n.type === 'string')).toHaveLength(1);
    const disabled = await t.render(<Harness disabled />);
    expect(disabled.root.findAll((n) => n.props.testID === 'field-readonly-lock')).toHaveLength(0);
  });

  test('the React Native readOnly prop is never used on the input', async () => {
    for (const props of [{}, { disabled: true }, { error: 'Bad' }, { readOnly: true }]) {
      const r = await t.render(<Harness {...props} />);
      expect(input(r).props.readOnly).toBeUndefined();
    }
  });

  test('Disabled wins over ReadOnly, and neither shows an error', async () => {
    const r = await t.render(<Harness disabled readOnly error="Bad" helper="Saved" />);
    expect(input(r).props.editable).toBe(false);
    expect(input(r).props.accessibilityState).toEqual({ disabled: true });
    expect(input(r).props.accessibilityHint).toBe('Saved');
    expect(lower(control(r).borderColor)).toBe(lower(colors.border.default));
  });
});

describe('TextField: accessibility', () => {
  test('the spoken label adds the translated required word', async () => {
    const r = await t.render(<Harness required requiredLabel="required" />);
    expect(input(r).props.accessibilityLabel).toBe('Worker ID, required');
  });

  test('without required the label is just the label', async () => {
    const r = await t.render(<Harness />);
    expect(input(r).props.accessibilityLabel).toBe('Worker ID');
  });

  test('the helper is the hint', async () => {
    const r = await t.render(<Harness helper="Your Worker ID" />);
    expect(input(r).props.accessibilityHint).toBe('Your Worker ID');
  });

  test('the typed value never appears in any accessibility text or test id', async () => {
    const secret = 'SECRET-p4ss-123';
    const r = await t.render(
      <Harness
        initial={secret}
        secure
        showPasswordLabel="Show password"
        hidePasswordLabel="Hide password"
        helper="Your password"
        error="Wrong"
        required
        requiredLabel="required"
      />,
    );
    const a11y = r.root
      .findAll((n) => typeof n.type === 'string')
      .map((n) =>
        JSON.stringify({
          l: n.props.accessibilityLabel,
          h: n.props.accessibilityHint,
          v: n.props.accessibilityValue,
          s: n.props.accessibilityState,
          t: n.props.testID,
        }),
      )
      .join(' ');
    expect(a11y).not.toContain(secret);
  });
});

describe('TextField: password', () => {
  const secureProps = {
    secure: true as const,
    showPasswordLabel: 'Show password',
    hidePasswordLabel: 'Hide password',
  };
  const toggle = (r: ReactTestRenderer.ReactTestRenderer) => byTestId(r, 'textfield-password-toggle');
  /** The Pressable itself (it owns onPress and disabled; the host view does not). */
  const pressable = (r: ReactTestRenderer.ReactTestRenderer) =>
    r.root.findAll(
      (n) => n.props.testID === 'textfield-password-toggle' && typeof n.props.onPress === 'function',
    )[0];
  const press = async (r: ReactTestRenderer.ReactTestRenderer) => {
    await ReactTestRenderer.act(() => {
      pressable(r).props.onPress();
    });
  };

  test('is masked by default and shows an eye toggle', async () => {
    const r = await t.render(<Harness initial="pw" {...secureProps} />);
    expect(input(r).props.secureTextEntry).toBe(true);
    expect(toggle(r).props.accessibilityLabel).toBe('Show password');
    expect(toggle(r).props.accessibilityRole).toBe('button');
  });

  test('the toggle reveals and hides the password and changes its spoken label', async () => {
    const r = await t.render(<Harness initial="pw" {...secureProps} />);
    await press(r);
    expect(input(r).props.secureTextEntry).toBe(false);
    expect(toggle(r).props.accessibilityLabel).toBe('Hide password');
    await press(r);
    expect(input(r).props.secureTextEntry).toBe(true);
    expect(toggle(r).props.accessibilityLabel).toBe('Show password');
  });

  test('the toggle has a 48 dp touch target (24 dp icon plus hit slop)', async () => {
    const r = await t.render(<Harness {...secureProps} />);
    const slop = toggle(r).props.hitSlop;
    expect(slop).toEqual({ top: 12, bottom: 12, left: 12, right: 12 });
    expect(toggle(r).findAllByType(Svg)[0].props.width).toBe(24);
    expect(24 + slop.top + slop.bottom).toBe(48);
    expect(24 + slop.left + slop.right).toBe(48);
  });

  test('the toggle is disabled when the field is Disabled', async () => {
    const r = await t.render(<Harness disabled {...secureProps} />);
    expect(toggle(r).props.accessibilityState).toEqual({ disabled: true });
    expect(pressable(r).props.disabled).toBe(true);
  });

  test('the toggle still works in the ReadOnly state', async () => {
    const r = await t.render(<Harness readOnly initial="pw" {...secureProps} />);
    expect(pressable(r).props.disabled).toBeFalsy();
    await press(r);
    // Revealed: the real value is shown and can now be selected.
    expect(hostElements(r, 'Text').map((n) => n.children.join(''))).toContain('pw');
    expect(input(r).props.selectable).toBe(true);
    expect(toggle(r).props.accessibilityLabel).toBe('Hide password');
  });

  test('a password control reserves 12 dp on the right for the toggle', async () => {
    const r = await t.render(<Harness {...secureProps} />);
    expect((control(r).borderWidth as number) + (control(r).paddingRight as number)).toBe(12);
    const plain = await t.render(<Harness />);
    expect((control(plain).borderWidth as number) + (control(plain).paddingRight as number)).toBe(16);
  });

  test('a secure field is always single line', async () => {
    const r = await t.render(<Harness multiline {...secureProps} />);
    expect(input(r).props.multiline).toBe(false);
  });

  test('there is no toggle on a plain field', async () => {
    const r = await t.render(<Harness />);
    expect(r.root.findAll((n) => n.props.testID === 'textfield-password-toggle')).toHaveLength(0);
    expect(input(r).props.secureTextEntry).toBe(false);
  });
});

describe('TextField: multiline', () => {
  test('is at least 112 dp, top aligned, with a Body/Default line height', async () => {
    const r = await t.render(<Harness multiline initial="notes" />);
    expect(input(r).props.multiline).toBe(true);
    expect(flat(input(r)).textAlignVertical).toBe('top');
    expect(flat(input(r)).lineHeight).toBe(24);
    expect(flat(input(r)).minHeight).toBe(88); // 112 minus 2 × 12 dp padding
    expect(control(r).minHeight).toBe(112);
    expect(control(r).alignItems).toBe('flex-start');
  });
});

describe('TextField: Sinhala, Tamil and English text', () => {
  test('Latin text in an English UI uses Inter', async () => {
    const r = await t.render(<Harness initial="Worker" />);
    expect(flat(input(r)).fontFamily).toBe('Inter_18pt-Regular');
  });

  test('typed or prefilled Sinhala uses Noto Sans Sinhala', async () => {
    const r = await t.render(<Harness initial="සිංහල" />);
    expect(flat(input(r)).fontFamily).toBe('NotoSansSinhala-Regular');
  });

  test('typed or prefilled Tamil uses Noto Sans Tamil', async () => {
    const r = await t.render(<Harness initial="தமிழ்" />);
    expect(flat(input(r)).fontFamily).toBe('NotoSansTamil-Regular');
  });

  test('the font follows the value as it changes', async () => {
    const r = await t.render(<Harness initial="abc" />);
    expect(flat(input(r)).fontFamily).toBe('Inter_18pt-Regular');
    await type(r, 'සිංහල');
    expect(flat(input(r)).fontFamily).toBe('NotoSansSinhala-Regular');
    await type(r, 'abc');
    expect(flat(input(r)).fontFamily).toBe('Inter_18pt-Regular');
  });

  test('Latin text follows the UI language', async () => {
    await ReactTestRenderer.act(() => {
      useAppStore.getState().setLanguage('ta');
    });
    const r = await t.render(<Harness initial="Worker" />);
    expect(flat(input(r)).fontFamily).toBe('NotoSansTamil-Regular');
  });

  test('a masked password never picks its font from its characters', async () => {
    const r = await t.render(
      <Harness initial="සිංහල" secure showPasswordLabel="Show" hidePasswordLabel="Hide" />,
    );
    expect(flat(input(r)).fontFamily).toBe('Inter_18pt-Regular');
  });

  test('system font scaling is not disabled', async () => {
    const r = await t.render(<Harness initial="abc" />);
    expect(input(r).props.allowFontScaling).not.toBe(false);
    expect(input(r).props.maxFontSizeMultiplier).toBeUndefined();
  });
});

describe('TextField type contracts', () => {
  const noop = () => undefined;
  test('required and password labels are enforced at compile time', () => {
    const flag: boolean = Math.random() > 2;
    const cases = [
      // @ts-expect-error required without requiredLabel
      <TextField label="ID" value="" onChangeText={noop} required />,
      // @ts-expect-error a non-literal boolean cannot skip the label
      <TextField label="ID" value="" onChangeText={noop} required={flag} />,
      // @ts-expect-error secure without any toggle labels
      <TextField label="Password" value="" onChangeText={noop} secure />,
      // @ts-expect-error secure with only one toggle label
      <TextField label="Password" value="" onChangeText={noop} secure showPasswordLabel="Show" />,
      // @ts-expect-error toggle labels on a field that is not secure
      <TextField label="ID" value="" onChangeText={noop} showPasswordLabel="Show" hidePasswordLabel="Hide" />,
      <TextField label="ID" value="" onChangeText={noop} required requiredLabel="required" />,
      <TextField
        label="Password"
        value=""
        onChangeText={noop}
        secure
        showPasswordLabel="Show"
        hidePasswordLabel="Hide"
      />,
      <TextField label="Notes" value="" onChangeText={noop} />,
    ];
    expect(cases).toHaveLength(8);
  });
});
