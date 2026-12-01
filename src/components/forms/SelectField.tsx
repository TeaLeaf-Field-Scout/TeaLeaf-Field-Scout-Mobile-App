import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { colors } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import { Field, useFieldContext } from './Field';
import type { FieldRequiredProps } from './Field';
import { FieldControl } from './FieldControl';
import { fieldVisuals } from './fieldState';

export type SelectFieldProps = FieldRequiredProps & {
  label: string;
  helper?: string;
  /** Validation is done by the caller; this only presents the message. */
  error?: string;
  disabled?: boolean;
  readOnly?: boolean;
  /** Translated "read only", spoken after the label of a ReadOnly field. */
  readOnlyLabel?: string;
  /** The text of the current choice. This component has no data model. */
  value?: string;
  /** Shown (muted) while there is no value. */
  placeholder: string;
  /** The screen opens its own picker; this component never does. */
  onPress: () => void;
  /** Optional: true while the screen's picker is open (for screen readers). */
  expanded?: boolean;
  testID?: string;
};

interface ControlProps {
  value?: string;
  placeholder: string;
  onPress: () => void;
  expanded?: boolean;
  onFocus: () => void;
  onBlur: () => void;
  testID?: string;
}

function SelectControl({
  value,
  placeholder,
  onPress,
  expanded,
  onFocus,
  onBlur,
  testID,
}: ControlProps) {
  const { state, accessibilityLabel, accessibilityHint } = useFieldContext();
  const [pressed, setPressed] = useState(false);
  const hasValue = typeof value === 'string' && value.length > 0;
  const interactive = state !== 'disabled' && state !== 'readOnly';

  return (
    <Pressable
      testID={testID}
      // A read-only select shows a value and cannot be opened, so it is not
      // announced as a combobox.
      accessibilityRole={state === 'readOnly' ? 'text' : 'combobox'}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityValue={{ text: hasValue ? value : placeholder }}
      accessibilityState={{
        disabled: state === 'disabled',
        ...(expanded === undefined ? null : { expanded }),
      }}
      disabled={state === 'disabled'}
      onPress={() => {
        if (interactive) {
          onPress();
        }
      }}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <FieldControl
        pressed={pressed && interactive}
        trailing={
          <Icon
            name="chevron-down"
            size="lg"
            color={state === 'disabled' ? colors.text.disabled : colors.text.primary}
          />
        }
      >
        <AppText
          variant="bodyDefault"
          selectable={state === 'readOnly' && hasValue}
          color={hasValue ? fieldVisuals[state].valueText : 'muted'}
          style={state === 'disabled' ? { color: colors.text.disabled } : null}
        >
          {hasValue ? value : placeholder}
        </AppText>
      </FieldControl>
    </Pressable>
  );
}

/**
 * Figma Select field (Screen Kit Field 24:359, type Select): a trigger that
 * shows the current choice and a chevron. It does not contain a picker and has
 * no options: the screen decides what opens when it is pressed.
 */
export function SelectField(props: SelectFieldProps) {
  const [focused, setFocused] = useState(false);

  const requiredProps: FieldRequiredProps =
    props.required === true
      ? { required: true, requiredLabel: props.requiredLabel }
      : { required: false, requiredLabel: props.requiredLabel };

  return (
    <Field
      label={props.label}
      helper={props.helper}
      error={props.error}
      disabled={props.disabled}
      readOnly={props.readOnly}
      readOnlyLabel={props.readOnlyLabel}
      focused={focused}
      testID={props.testID}
      {...requiredProps}
    >
      <SelectControl
        value={props.value}
        placeholder={props.placeholder}
        onPress={props.onPress}
        expanded={props.expanded}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        testID={props.testID ? `${props.testID}-trigger` : undefined}
      />
    </Field>
  );
}
