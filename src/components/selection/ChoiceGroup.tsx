import React from 'react';
import { LayoutChangeEvent, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { spacing } from '../../theme';
import { Field, useFieldContext } from '../forms/Field';
import type { FieldRequiredProps } from '../forms/Field';
import { hasError } from '../forms/fieldState';

/**
 * The header of a choice group: either a visible label (with the optional
 * required mark and an error) or only a spoken name.
 *
 * - Labelled: the visible label, the required mark, the spoken "required" and
 *   the error come from `Field` and `FieldRequiredProps`, unchanged, so a
 *   group looks and is announced like the form fields. `FieldMessage` draws
 *   the error through `Field`. Marking a group `required` without
 *   `requiredLabel` does not compile.
 * - Unlabelled (Figma's filter rows and Yes/No rows have no label): only an
 *   `accessibilityLabel`. It takes no error and no required mark.
 */
export type ChoiceGroupHeader =
  | (FieldRequiredProps & {
      label: string;
      /** Validation is done by the caller; this only presents the message. */
      error?: string;
      accessibilityLabel?: never;
    })
  | {
      label?: never;
      error?: never;
      required?: never;
      requiredLabel?: never;
      /** The spoken name of the group, already translated. */
      accessibilityLabel: string;
    };

type ChoiceGroupProps = ChoiceGroupHeader & {
  /** Layout of the options (the caller decides: wrapping row, equal-width row, list). */
  contentStyle?: StyleProp<ViewStyle>;
  /** Reports the width of the options container (used by the adaptive chip layout). */
  onLayout?: (event: LayoutChangeEvent) => void;
  children: React.ReactNode;
  testID?: string;
};

/**
 * INTERNAL building block of `ChoiceChipGroup` (and later `SelectionRowGroup`).
 * It is deliberately small: it adds the radiogroup semantics around the
 * options and reuses `Field` for everything about the label and the error.
 * It does not know what the options are, and it holds no selection.
 *
 * Accessibility: the container is `accessibilityRole="radiogroup"`. `Field`
 * hides its visible label from screen readers (a control is expected to speak
 * it), so the group takes the spoken label, and the error as the hint, from
 * `Field`'s context.
 */
export function ChoiceGroup(props: ChoiceGroupProps) {
  if (props.label === undefined) {
    return (
      <View
        testID={props.testID}
        accessibilityRole="radiogroup"
        accessibilityLabel={props.accessibilityLabel}
        onLayout={props.onLayout}
        style={props.contentStyle}
      >
        {props.children}
      </View>
    );
  }

  const requiredProps: FieldRequiredProps =
    props.required === true
      ? { required: true, requiredLabel: props.requiredLabel }
      : { required: false, requiredLabel: props.requiredLabel };

  return (
    <Field
      label={props.label}
      error={props.error}
      testID={props.testID ? `${props.testID}-field` : undefined}
      {...requiredProps}
    >
      <LabelledBody
        testID={props.testID}
        showsError={hasError(props.error)}
        contentStyle={props.contentStyle}
        onLayout={props.onLayout}
      >
        {props.children}
      </LabelledBody>
    </Field>
  );
}

interface LabelledBodyProps {
  testID?: string;
  showsError: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
  children: React.ReactNode;
}

function LabelledBody({ testID, showsError, contentStyle, onLayout, children }: LabelledBodyProps) {
  const { accessibilityLabel, accessibilityHint } = useFieldContext();

  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onLayout={onLayout}
      style={[styles.body, showsError ? styles.bodyWithError : null, contentStyle]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  // Figma: 8 dp between the label and the options. `Field` adds none itself.
  body: { marginTop: spacing[8] },
  // Figma: 8 dp between the options and the error. `FieldMessage` adds 4 dp.
  bodyWithError: { marginBottom: spacing[4] },
});
