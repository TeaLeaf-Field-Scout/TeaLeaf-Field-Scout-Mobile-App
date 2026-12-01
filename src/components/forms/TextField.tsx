import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput } from 'react-native';
import type { TextInputProps, TextStyle } from 'react-native';
import { useAppStore } from '../../store';
import { colors, controlHeight, detectScript, textStyle } from '../../theme';
import type { AppLanguage } from '../../types';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import { Field, useFieldContext } from './Field';
import type { FieldRequiredProps } from './Field';
import { FieldControl } from './FieldControl';
import {
  FIELD_MULTILINE_MIN_HEIGHT,
  fieldPadding,
  fieldVisuals,
} from './fieldState';

/**
 * Password visibility labels. A secure field must name both toggle states
 * (translated by the caller); the labels are not allowed on a plain field.
 */
export type SecureProps =
  | { secure?: false; showPasswordLabel?: never; hidePasswordLabel?: never }
  | { secure: true; showPasswordLabel: string; hidePasswordLabel: string };

/** Thin pass-through to `TextInput`; the screens own input behaviour. */
type InputPassThrough = Pick<
  TextInputProps,
  | 'inputMode'
  | 'returnKeyType'
  | 'autoCapitalize'
  | 'autoCorrect'
  | 'spellCheck'
  | 'maxLength'
  // Autofill related. No default or policy is set here (authentication stage).
  | 'autoComplete'
  | 'importantForAutofill'
  | 'textContentType'
>;

/** The TextInput instance type (for 
ef), as RN 0.88 exposes it. */
export type TextInputHandle = React.ComponentRef<typeof TextInput>;

export type TextFieldProps = FieldRequiredProps &
  SecureProps &
  InputPassThrough & {
    label: string;
    /** A decorative icon before the value. It is hidden from screen readers; the label names the field. */
    leadingIcon?: IconName;
    helper?: string;
    /** Validation is done by the caller; this only presents the message. */
    error?: string;
    disabled?: boolean;
    /**
     * Shown as selectable text (not an input): it cannot be edited or focused
     * for typing, but the value can be selected and copied.
     */
    readOnly?: boolean;
    /** Translated "read only", spoken after the label of a ReadOnly field. */
    readOnlyLabel?: string;
    /** Controlled: the caller owns the value, so it survives errors and language changes. */
    value: string;
    onChangeText: (text: string) => void;
    placeholder?: string;
    multiline?: boolean;
    onSubmitEditing?: () => void;
    onFocus?: () => void;
    onBlur?: () => void;
    /** Focus chaining (React 19 passes `ref` as a normal prop). */
    ref?: React.Ref<TextInputHandle>;
    testID?: string;
  };

/** Figma gives the eye toggle only a 24 dp icon; this makes the target 48 dp. */
const TOGGLE_HIT_SLOP = { top: 12, bottom: 12, left: 12, right: 12 } as const;

/**
 * Text style of the typed value: Body/Default in the font of the text itself
 * (Sinhala or Tamil characters select that script's font), otherwise the UI
 * language.
 *
 * `lineHeight` is only set for multiline input: a fixed line height on a
 * single-line Android `TextInput` can push the text off-centre.
 */
function inputTextStyle(language: AppLanguage, multiline: boolean): TextStyle {
  const { lineHeight, ...rest } = textStyle('bodyDefault', language);
  return multiline ? { ...rest, lineHeight } : rest;
}

interface ControlProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  multiline: boolean;
  secure: boolean;
  revealed: boolean;
  onToggleReveal: () => void;
  showPasswordLabel?: string;
  hidePasswordLabel?: string;
  onFocus: () => void;
  onBlur: () => void;
  onSubmitEditing?: () => void;
  inputRef?: React.Ref<TextInputHandle>;
  inputTestID?: string;
  leadingIcon?: IconName;
  passThrough: InputPassThrough;
}

function TextFieldControl({
  value,
  onChangeText,
  placeholder,
  multiline,
  secure,
  revealed,
  onToggleReveal,
  showPasswordLabel,
  hidePasswordLabel,
  onFocus,
  onBlur,
  onSubmitEditing,
  inputRef,
  inputTestID,
  leadingIcon,
  passThrough,
}: ControlProps) {
  const { state, accessibilityLabel, accessibilityHint } = useFieldContext();
  const uiLanguage = useAppStore((s) => s.language);
  const visual = fieldVisuals[state];
  const masked = secure && !revealed;
  // A masked password is dots, so it never picks a font from its characters.
  const language = masked ? uiLanguage : (detectScript(value) ?? uiLanguage);
  const isMultiline = multiline && !secure;

  const toggle = secure ? (
    <Pressable
      testID="textfield-password-toggle"
      accessibilityRole="button"
      accessibilityLabel={revealed ? hidePasswordLabel : showPasswordLabel}
      accessibilityState={{ disabled: state === 'disabled' }}
      disabled={state === 'disabled'}
      hitSlop={TOGGLE_HIT_SLOP}
      onPress={onToggleReveal}
    >
      <Icon
        name={revealed ? 'eye-off' : 'eye'}
        size="lg"
        color={state === 'disabled' ? colors.text.disabled : colors.text.primary}
      />
    </Pressable>
  ) : undefined;

  const leading = leadingIcon ? <Icon name={leadingIcon} size="lg" color={state === 'disabled' ? colors.text.disabled : colors.text.muted} /> : undefined;

  // ReadOnly is selectable text, not an input. Android turns a read-only
  // `TextInput` into a disabled view (no selection, announced as disabled), so
  // this is the only way to keep it distinct from Disabled. A masked password
  // is shown as dots that cannot be selected, and its value is never spoken.
  if (state === 'readOnly') {
    const shown = masked ? '•'.repeat(value.length) : value;
    // A multiline control already pads its content; a single-line one has
    // none, so the text supplies it (wrapped values keep their spacing).
    const readOnlyPadding: TextStyle = {
      paddingVertical: isMultiline ? 0 : fieldPadding.multilineVertical - visual.borderWidth,
    };
    return (
      <FieldControl multiline={isMultiline} trailing={toggle} leading={leading}>
        <AppText
          testID={inputTestID}
          variant="bodyDefault"
          accessibilityRole="text"
          selectable={!masked}
          accessibilityLabel={masked ? accessibilityLabel : `${accessibilityLabel}, ${value}`}
          accessibilityHint={accessibilityHint}
          style={[styles.readOnlyText, readOnlyPadding]}
        >
          {shown}
        </AppText>
      </FieldControl>
    );
  }

  // The whole control height is the input, so a tap anywhere in it focuses it.
  const minHeight = isMultiline
    ? FIELD_MULTILINE_MIN_HEIGHT - 2 * fieldPadding.multilineVertical
    : controlHeight.default - 2 * visual.borderWidth;

  return (
    <FieldControl multiline={isMultiline} trailing={toggle} leading={leading}>
      <TextInput
        ref={inputRef}
        testID={inputTestID}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.text.muted}
        cursorColor={colors.brand.primary}
        selectionColor={colors.brand.primary}
        // Only Disabled reaches here as non-editable: ReadOnly is rendered as
        // selectable text above, because Android makes a read-only
        // `TextInput` indistinguishable from a disabled one.
        editable={state !== 'disabled'}
        secureTextEntry={masked}
        multiline={isMultiline}
        onFocus={onFocus}
        onBlur={onBlur}
        onSubmitEditing={onSubmitEditing}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        // Never send `disabled: false`: on Android an accessibility state also
        // toggles the native enabled flag, which would defeat `readOnly`.
        accessibilityState={state === 'disabled' ? { disabled: true } : undefined}
        style={[
          styles.input,
          inputTextStyle(language, isMultiline),
          { color: colors.text[visual.valueText], minHeight },
          isMultiline ? styles.multiline : styles.singleLine,
        ]}
        {...passThrough}
      />
    </FieldControl>
  );
}

/**
 * Figma text input (Screen Kit Field 24:359): Text, Password (`secure`) and
 * Multiline. Controlled only; validation and the meaning of `error` belong to
 * the caller.
 *
 * The password is never copied into component state: only whether the field
 * is focused and whether the eye toggle has revealed it.
 */
export function TextField(props: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  // Narrowed from the union so Field keeps its required/requiredLabel contract.
  const requiredProps: FieldRequiredProps =
    props.required === true
      ? { required: true, requiredLabel: props.requiredLabel }
      : { required: false, requiredLabel: props.requiredLabel };

  const secure = props.secure === true;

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
      <TextFieldControl
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        multiline={props.multiline === true}
        secure={secure}
        revealed={revealed}
        onToggleReveal={() => setRevealed((r) => !r)}
        showPasswordLabel={props.secure === true ? props.showPasswordLabel : undefined}
        hidePasswordLabel={props.secure === true ? props.hidePasswordLabel : undefined}
        onFocus={() => {
          setFocused(true);
          props.onFocus?.();
        }}
        onBlur={() => {
          setFocused(false);
          props.onBlur?.();
        }}
        onSubmitEditing={props.onSubmitEditing}
        inputRef={props.ref}
        inputTestID={props.testID ? `${props.testID}-input` : undefined}
        leadingIcon={props.leadingIcon}
        passThrough={{
          inputMode: props.inputMode,
          returnKeyType: props.returnKeyType,
          autoCapitalize: props.autoCapitalize,
          autoCorrect: props.autoCorrect,
          spellCheck: props.spellCheck,
          maxLength: props.maxLength,
          autoComplete: props.autoComplete,
          importantForAutofill: props.importantForAutofill,
          textContentType: props.textContentType,
        }}
      />
    </Field>
  );
}

const styles = StyleSheet.create({
  input: { padding: 0, margin: 0 },
  readOnlyText: { alignSelf: 'stretch' },
  singleLine: { textAlignVertical: 'center' },
  multiline: { textAlignVertical: 'top' },
});
