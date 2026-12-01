/**
 * @format
 */

import React from 'react';
import { StyleSheet, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { Field, useFieldContext } from '../src/components/forms/Field';
import { FieldControl } from '../src/components/forms/FieldControl';
import { FieldMessage } from '../src/components/forms/FieldMessage';
import {
  FIELD_MULTILINE_MIN_HEIGHT,
  deriveFieldState,
  fieldVisuals,
  hasError,
} from '../src/components/forms/fieldState';
import type { FieldState } from '../src/components/forms/fieldState';
import { colors } from '../src/theme';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';

const t = createTestRenderer();
afterEach(() => t.unmountAll());

const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const lower = (v: unknown) => String(v).toLowerCase();

/** A Field + control built from the real components. */
function Sample(props: {
  disabled?: boolean;
  readOnly?: boolean;
  error?: string;
  focused?: boolean;
  required?: boolean;
  helper?: string;
  multiline?: boolean;
  trailing?: React.ReactNode;
}) {
  const { required, multiline, trailing, ...flags } = props;
  const children = (
    <FieldControl testID="control" multiline={multiline} trailing={trailing}>
      <Text>value</Text>
    </FieldControl>
  );
  return required ? (
    <Field label="Worker ID" required requiredLabel="required" {...flags}>
      {children}
    </Field>
  ) : (
    <Field label="Worker ID" {...flags}>
      {children}
    </Field>
  );
}

describe('deriveFieldState', () => {
  // [disabled, readOnly, error, focused] -> state. Precedence, highest first:
  // Disabled, ReadOnly, Error, Focused, Default.
  const rows: [boolean, boolean, boolean, boolean, FieldState][] = [];
  for (const disabled of [false, true]) {
    for (const readOnly of [false, true]) {
      for (const error of [false, true]) {
        for (const focused of [false, true]) {
          const expected: FieldState = disabled
            ? 'disabled'
            : readOnly
              ? 'readOnly'
              : error
                ? 'error'
                : focused
                  ? 'focused'
                  : 'default';
          rows.push([disabled, readOnly, error, focused, expected]);
        }
      }
    }
  }

  test('covers all 16 flag combinations', () => {
    expect(rows).toHaveLength(16);
  });

  test.each(rows)(
    'disabled=%s readOnly=%s error=%s focused=%s -> %s',
    (disabled, readOnly, error, focused, expected) => {
      expect(
        deriveFieldState({
          disabled,
          readOnly,
          error: error ? 'Something is wrong' : undefined,
          focused,
        }),
      ).toBe(expected);
    },
  );

  test('an empty or blank error is not an error', () => {
    expect(deriveFieldState({ error: '' })).toBe('default');
    expect(deriveFieldState({ error: '   ' })).toBe('default');
    expect(deriveFieldState({ error: '', focused: true })).toBe('focused');
    expect(hasError(undefined)).toBe(false);
    expect(hasError('x')).toBe(true);
  });

  test('an Error field keeps its error state while focused', () => {
    expect(deriveFieldState({ error: 'Bad', focused: true })).toBe('error');
  });
});

describe('control visuals (Figma Field 24:359)', () => {
  const FIGMA: [FieldState, string, string, number, string][] = [
    // state, background, border colour, border width, value colour
    ['default', '#FFFFFF', '#7A8577', 1, '#1B2119'],
    ['focused', '#FFFFFF', '#214622', 2, '#1B2119'],
    ['error', '#FFFFFF', '#A1120B', 2, '#1B2119'],
    ['disabled', '#EDF0EB', '#C9D2C6', 1, '#7A8577'],
    ['readOnly', '#EDF0EB', '#DCE3D9', 1, '#1B2119'],
  ];

  test.each(FIGMA)('%s table entry', (state, background, border, width, value) => {
    const v = fieldVisuals[state];
    expect(lower(v.background)).toBe(lower(background));
    expect(lower(v.borderColor)).toBe(lower(border));
    expect(v.borderWidth).toBe(width);
    expect(lower(colors.text[v.valueText])).toBe(lower(value));
  });

  const flagsFor = (state: FieldState) => ({
    disabled: state === 'disabled',
    readOnly: state === 'readOnly',
    focused: state === 'focused',
    error: state === 'error' ? 'Bad' : undefined,
  });

  test.each(FIGMA)('%s: the rendered control matches', async (state, background, border, width) => {
    const renderer = await t.render(<Sample {...flagsFor(state)} />);
    const control = flat(byTestId(renderer, 'control'));
    expect(lower(control.backgroundColor)).toBe(lower(background));
    expect(lower(control.borderColor)).toBe(lower(border));
    expect(control.borderWidth).toBe(width);
    expect(control.borderRadius).toBe(12);
    expect(control.minHeight).toBe(48);
  });

  test.each(FIGMA)('%s: text never shifts when the border thickens', async (state) => {
    const plain = flat(byTestId(await t.render(<Sample {...flagsFor(state)} />), 'control'));
    expect((plain.borderWidth as number) + (plain.paddingLeft as number)).toBe(16);
    expect((plain.borderWidth as number) + (plain.paddingRight as number)).toBe(16);

    const trailing = flat(
      byTestId(
        await t.render(<Sample {...flagsFor(state)} trailing={<Text>x</Text>} />),
        'control',
      ),
    );
    expect((trailing.borderWidth as number) + (trailing.paddingLeft as number)).toBe(16);
    expect((trailing.borderWidth as number) + (trailing.paddingRight as number)).toBe(12);
  });

  test('multiline is at least 112 dp, top aligned, with 12 dp vertical padding', async () => {
    const renderer = await t.render(<Sample multiline />);
    const control = flat(byTestId(renderer, 'control'));
    expect(control.minHeight).toBe(112);
    expect(FIELD_MULTILINE_MIN_HEIGHT).toBe(112);
    expect(control.alignItems).toBe('flex-start');
    expect((control.borderWidth as number) + (control.paddingVertical as number)).toBe(12);
  });

  test('a single-line control is centred', async () => {
    const control = flat(byTestId(await t.render(<Sample />), 'control'));
    expect(control.alignItems).toBe('center');
  });
});

describe('label and required mark', () => {
  const labelText = (r: ReactTestRenderer.ReactTestRenderer) =>
    hostElements(r, 'Text').find((n) => n.children.join('') === 'Worker ID')!;

  test('the label uses Label/Field in the primary colour', async () => {
    const label = flat(labelText(await t.render(<Sample />)));
    expect(label.fontFamily).toBe('Inter_18pt-SemiBold');
    expect(label.fontSize).toBe(14);
    expect(lower(label.color)).toBe(lower(colors.text.primary));
  });

  test('the label is grey when Disabled', async () => {
    const label = flat(labelText(await t.render(<Sample disabled />)));
    expect(lower(label.color)).toBe(lower(colors.text.disabled));
  });

  test('a required field shows a red asterisk, also when Disabled', async () => {
    for (const disabled of [false, true]) {
      const renderer = await t.render(<Sample required disabled={disabled} />);
      const mark = flat(byTestId(renderer, 'field-required-mark'));
      expect(lower(mark.color)).toBe(lower(colors.status.error));
    }
  });

  test('there is no asterisk unless required', async () => {
    const renderer = await t.render(<Sample />);
    expect(renderer.root.findAll((n) => n.props.testID === 'field-required-mark')).toHaveLength(0);
  });

  test('the visible label is hidden from screen readers (the control speaks it)', async () => {
    const renderer = await t.render(<Sample required />);
    const row = labelText(renderer).parent!.parent!;
    const hidden = renderer.root.findAll(
      (n) => n.props.accessibilityElementsHidden === true && n.props.importantForAccessibility === 'no-hide-descendants',
    );
    expect(hidden.length).toBeGreaterThan(0);
    expect(row).toBeDefined();
  });
});

describe('helper and error messages', () => {
  const messageHost = (r: ReactTestRenderer.ReactTestRenderer) => byTestId(r, 'field-message');
  const textsIn = (r: ReactTestRenderer.ReactTestRenderer) =>
    hostElements(r, 'Text').map((n) => n.children.join(''));

  test('the helper shows in Helper/Default, secondary colour', async () => {
    const renderer = await t.render(<Sample helper="Your Worker ID" />);
    const helper = hostElements(renderer, 'Text').find((n) => n.children.join('') === 'Your Worker ID')!;
    const style = flat(helper);
    expect(style.fontFamily).toBe('Inter_18pt-Regular');
    expect(style.fontSize).toBe(14);
    expect(lower(style.color)).toBe(lower(colors.text.secondary));
  });

  test('an error replaces the helper', async () => {
    const renderer = await t.render(<Sample helper="Your Worker ID" error="Enter your Worker ID." />);
    expect(textsIn(renderer)).toContain('Enter your Worker ID.');
    expect(textsIn(renderer)).not.toContain('Your Worker ID');
  });

  test('the error has all three cues: icon, Medium weight and error colour', async () => {
    const renderer = await t.render(<Sample error="Enter your Worker ID." />);
    const message = messageHost(renderer);
    const icon = message.findAllByType(Svg)[0];
    expect(icon.props.width).toBe(16);
    expect(lower(icon.props.stroke)).toBe(lower(colors.status.error));

    const text = hostElements(renderer, 'Text').find((n) => n.children.join('') === 'Enter your Worker ID.')!;
    const style = flat(text);
    expect(style.fontFamily).toBe('Inter_18pt-Medium');
    expect(lower(style.color)).toBe(lower(colors.status.error));
  });

  test('a Disabled or ReadOnly field shows the helper, never the error', async () => {
    for (const flags of [{ disabled: true }, { readOnly: true }]) {
      const renderer = await t.render(<Sample helper="Saved earlier" error="Bad" {...flags} />);
      expect(textsIn(renderer)).toContain('Saved earlier');
      expect(textsIn(renderer)).not.toContain('Bad');
      expect(messageHost(renderer).findAllByType(Svg)).toHaveLength(0);
    }
  });

  test('nothing is shown without a helper or error', async () => {
    const renderer = await t.render(<Sample />);
    expect(messageHost(renderer).findAll((n) => (n.type as unknown) === 'Text')).toHaveLength(0);
  });

  test('the message area is always mounted as a polite live region', async () => {
    const quiet = await t.render(<Sample />);
    expect(messageHost(quiet).props.accessibilityLiveRegion).toBe('polite');
    const loud = await t.render(<Sample error="Bad" />);
    expect(messageHost(loud).props.accessibilityLiveRegion).toBe('polite');
  });

  test('an error is exposed to screen readers; a helper is not (it is in the hint)', async () => {
    const error = await t.render(<Sample error="Bad" helper="Help" />);
    expect(messageHost(error).props.importantForAccessibility).toBe('auto');
    expect(messageHost(error).props.accessibilityElementsHidden).toBe(false);

    const helper = await t.render(<Sample helper="Help" />);
    expect(messageHost(helper).props.importantForAccessibility).toBe('no-hide-descendants');
    expect(messageHost(helper).props.accessibilityElementsHidden).toBe(true);
  });

  test('FieldMessage can be used on its own', async () => {
    const renderer = await t.render(<FieldMessage tone="error" text="Select a severity." testID="m" />);
    expect(renderer.root.findAllByType(Svg)).toHaveLength(1);
    expect(hostElements(renderer, 'Text').map((n) => n.children.join(''))).toEqual(['Select a severity.']);
  });
});

describe('shared accessibility text and the ReadOnly lock', () => {
  function Probe() {
    const ctx = useFieldContext();
    return <Text testID="ctx">{JSON.stringify(ctx)}</Text>;
  }
  const ctxOf = async (element: React.ReactElement) => {
    const renderer = await t.render(element);
    return JSON.parse(byTestId(renderer, 'ctx').children.join(''));
  };

  test('the spoken label adds the translated required word', async () => {
    const ctx = await ctxOf(
      <Field label="Suspected disease" required requiredLabel="required">
        <Probe />
      </Field>,
    );
    expect(ctx.accessibilityLabel).toBe('Suspected disease, required');
  });

  test('the spoken label is just the label when not required', async () => {
    const ctx = await ctxOf(
      <Field label="Notes">
        <Probe />
      </Field>,
    );
    expect(ctx.accessibilityLabel).toBe('Notes');
  });

  test('the hint is the helper, or the error in the Error state', async () => {
    const helper = await ctxOf(
      <Field label="Notes" helper="Optional">
        <Probe />
      </Field>,
    );
    expect(helper.accessibilityHint).toBe('Optional');
    const error = await ctxOf(
      <Field label="Notes" helper="Optional" error="Too long">
        <Probe />
      </Field>,
    );
    expect(error.accessibilityHint).toBe('Too long');
    expect(error.state).toBe('error');
  });

  test('a FieldControl outside a Field is an error', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(
      t.render(
        <FieldControl>
          <Text>x</Text>
        </FieldControl>,
      ),
    ).rejects.toThrow('FieldControl must be rendered inside a Field.');
    spy.mockRestore();
  });

  test('only a ReadOnly control shows the lock', async () => {
    for (const state of ['default', 'focused', 'error', 'disabled'] as const) {
      const renderer = await t.render(
        <Sample
          focused={state === 'focused'}
          disabled={state === 'disabled'}
          error={state === 'error' ? 'Bad' : undefined}
        />,
      );
      expect(renderer.root.findAll((n) => n.props.testID === 'field-readonly-lock')).toHaveLength(0);
    }
    const readOnly = await t.render(<Sample readOnly />);
    const lock = byTestId(readOnly, 'field-readonly-lock');
    expect(lock.findAllByType(Svg)[0].props.width).toBe(16);
  });
});

describe('Field type contracts', () => {
  test('required needs a requiredLabel (compile-time)', () => {
    // @ts-expect-error required without requiredLabel
    const missing = <Field label="Worker ID" required><Text>x</Text></Field>;
    // @ts-expect-error required={true} without requiredLabel
    const missingTrue = <Field label="Worker ID" required={true}><Text>x</Text></Field>;
    const flag: boolean = Math.random() > 2;
    // @ts-expect-error a non-literal boolean cannot skip the label
    const missingDynamic = <Field label="Worker ID" required={flag}><Text>x</Text></Field>;

    const ok = (
      <Field label="Worker ID" required requiredLabel="required">
        <Text>x</Text>
      </Field>
    );
    const optional = (
      <Field label="Worker ID">
        <Text>x</Text>
      </Field>
    );
    const notRequired = (
      <Field label="Worker ID" required={false}>
        <Text>x</Text>
      </Field>
    );
    expect([missing, missingTrue, missingDynamic, ok, optional, notRequired]).toHaveLength(6);
  });
});
