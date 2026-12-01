import React, { createContext, useContext } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, semanticSpacing } from '../../theme';
import { AppText } from '../common/AppText';
import { deriveFieldState } from './fieldState';
import type { FieldState } from './fieldState';
import { FieldMessage } from './FieldMessage';

/**
 * `requiredLabel` is the translated word spoken for a required field
 * ("required"). React Native has no native "required" state, so the label
 * carries it. Marking a field `required` without that label does not compile.
 */
export type FieldRequiredProps =
  | { required?: false; requiredLabel?: string }
  | { required: true; requiredLabel: string };

export type FieldProps = FieldRequiredProps & {
  label: string;
  helper?: string;
  /** Replaces the helper while the field is in the Error state. */
  error?: string;
  disabled?: boolean;
  readOnly?: boolean;
  /**
   * Translated words spoken for a ReadOnly field ("read only"). A read-only
   * field is plain selectable text, so nothing else tells a screen reader that
   * it cannot be edited. Screens should pass it whenever they use `readOnly`.
   */
  readOnlyLabel?: string;
  /** Reported by `TextField` / `SelectField`; also used by the Design Kit. */
  focused?: boolean;
  /** One `FieldControl`. */
  children: React.ReactNode;
  testID?: string;
};

interface FieldContextValue {
  state: FieldState;
  /** Spoken label: the label plus the translated "required". */
  accessibilityLabel: string;
  /** Spoken hint: the error in the Error state, otherwise the helper. */
  accessibilityHint?: string;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/** State and accessibility text of the enclosing `Field`. */
export function useFieldContext(): FieldContextValue {
  const value = useContext(FieldContext);
  if (!value) {
    throw new Error('FieldControl must be rendered inside a Field.');
  }
  return value;
}

/**
 * Figma Field shell (Screen Kit 24:359): label (+ required mark), a control,
 * then helper or error text.
 *
 * It derives the field state once (Disabled, ReadOnly, Error, Focused,
 * Default) and shares it with its `FieldControl`, so the two cannot disagree.
 * Validation rules live outside: this only presents the `error` it is given.
 */
export function Field({
  label,
  helper,
  error,
  disabled,
  readOnly,
  readOnlyLabel,
  focused,
  required,
  requiredLabel,
  children,
  testID,
}: FieldProps) {
  const state = deriveFieldState({ disabled, readOnly, error, focused });
  const showError = state === 'error';
  const message = showError ? error : helper;
  const requiredText = required && requiredLabel ? `${label}, ${requiredLabel}` : label;
  const accessibilityLabel =
    state === 'readOnly' && readOnlyLabel ? `${requiredText}, ${readOnlyLabel}` : requiredText;

  return (
    <FieldContext.Provider
      value={{ state, accessibilityLabel, accessibilityHint: message }}
    >
      <View testID={testID} style={styles.root}>
        {/* The control speaks the label itself, so the visible one is hidden. */}
        <View
          style={styles.labelRow}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <AppText
            variant="labelField"
            color={state === 'disabled' ? 'disabled' : 'primary'}
            style={styles.label}
          >
            {label}
          </AppText>
          {required ? (
            <AppText
              variant="labelField"
              style={{ color: colors.status.error }}
              testID="field-required-mark"
            >
              *
            </AppText>
          ) : null}
        </View>

        {children}

        {/*
          Always mounted so a newly shown error is announced (polite live
          region). The helper is already in the control's hint, so it is hidden
          from screen readers to avoid reading it twice.
        */}
        <View
          testID="field-message"
          accessibilityLiveRegion="polite"
          importantForAccessibility={showError ? 'auto' : 'no-hide-descendants'}
          accessibilityElementsHidden={!showError}
        >
          {message ? (
            <FieldMessage tone={showError ? 'error' : 'helper'} text={message} />
          ) : null}
        </View>
      </View>
    </FieldContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch' },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: semanticSpacing.fieldGap,
  },
  // A long label wraps and leaves room for the required mark instead of pushing it off the screen.
  label: { flexShrink: 1 },
});
