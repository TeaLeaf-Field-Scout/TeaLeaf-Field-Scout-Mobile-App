// DEBUG ONLY (part of the Design Kit; see DesignKitScreen).
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../../components/buttons/Button';
import { AppText } from '../../components/common/AppText';
import { Icon } from '../../components/common/Icon';
import type { IconName } from '../../components/common/Icon';
import { Field, useFieldContext } from '../../components/forms/Field';
import { FieldControl } from '../../components/forms/FieldControl';
import type { FieldState } from '../../components/forms/fieldState';
import { fieldVisuals } from '../../components/forms/fieldState';
import { SelectField } from '../../components/forms/SelectField';
import { TextField } from '../../components/forms/TextField';
import { colors, semanticSpacing } from '../../theme';
import { Section } from './Section';

type KitFieldType = 'text' | 'password' | 'select' | 'multiline';
const TYPES: KitFieldType[] = ['text', 'password', 'select', 'multiline'];
const STATES: FieldState[] = ['default', 'focused', 'error', 'disabled', 'readOnly'];

/** The value text inside a static control, coloured by the derived state. */
function StaticValue({ children }: { children: string }) {
  const { state } = useFieldContext();
  return (
    <AppText variant="bodyDefault" color={fieldVisuals[state].valueText}>
      {children}
    </AppText>
  );
}

/** A trailing icon (eye, chevron) coloured by the derived state. */
function StaticTrailing({ name }: { name: IconName }) {
  const { state } = useFieldContext();
  return (
    <Icon
      name={name}
      size="lg"
      color={state === 'disabled' ? colors.text.disabled : colors.text.primary}
    />
  );
}

/**
 * One Figma Field variant, built from the real primitives (`Field` +
 * `FieldControl`) with no debug prop: the state comes from the same flags a
 * screen would pass.
 */
function StaticField({ type, state }: { type: KitFieldType; state: FieldState }) {
  const flags = {
    disabled: state === 'disabled',
    readOnly: state === 'readOnly',
    focused: state === 'focused',
    error: state === 'error' ? 'Error message' : undefined,
  };

  return (
    <Field
      label="Label"
      required
      requiredLabel="required"
      readOnlyLabel="read only"
      helper="Helper text"
      testID={`kit-field-${type}-${state}`}
      {...flags}
    >
      {type === 'multiline' ? (
        <FieldControl multiline>
          <StaticValue>
            A longer value that can wrap onto more lines, for example a few
            words of notes.
          </StaticValue>
        </FieldControl>
      ) : (
        <FieldControl
          trailing={
            type === 'password' ? (
              <StaticTrailing name="eye" />
            ) : type === 'select' ? (
              <StaticTrailing name="chevron-down" />
            ) : undefined
          }
        >
          <StaticValue>{type === 'password' ? '••••••••' : 'Value'}</StaticValue>
        </FieldControl>
      )}
    </Field>
  );
}

function FieldStateMatrix() {
  return (
    <>
      {TYPES.map((type) => (
        <View key={type} style={styles.group}>
          <AppText variant="headingCard">{type}</AppText>
          {STATES.map((state) => (
            <View key={state} style={styles.cell}>
              <AppText variant="caption" color="secondary">
                {state}
              </AppText>
              <StaticField type={type} state={state} />
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

/** Clearly fake options, only to show the Select trigger changing its value. */
const SAMPLE_OPTIONS = ['Sample option A', 'Sample option B', 'Sample option C'];

/**
 * Live, controlled fields. The error toggle shows that typed values survive an
 * error appearing and disappearing. The Select only cycles sample text: the
 * real component has no options and opens no picker.
 */
function LiveFields() {
  const [text, setText] = useState('');
  const [password, setPassword] = useState('');
  const [notes, setNotes] = useState('');
  const [sinhala, setSinhala] = useState('සිංහල නියැදි පෙළ');
  const [tamil, setTamil] = useState('தமிழ் மாதிரி உரை');
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [showError, setShowError] = useState(false);
  const [tapCount, setTapCount] = useState(0);

  const error = (message: string) => (showError ? message : undefined);

  return (
    <View style={styles.group}>
      <Button
        label={showError ? 'Clear the errors' : 'Show errors on all fields'}
        variant="secondary"
        onPress={() => setShowError((v) => !v)}
        testID="kit-toggle-errors"
      />
      <TextField
        label="Text field (sample)"
        required
        requiredLabel="required"
        helper="Helper text under the control"
        placeholder="Type here"
        value={text}
        onChangeText={setText}
        error={error('Sample error message')}
        returnKeyType="next"
        testID="kit-live-text"
      />
      <TextField
        label="Password field (sample)"
        secure
        showPasswordLabel="Show password"
        hidePasswordLabel="Hide password"
        value={password}
        onChangeText={setPassword}
        error={error('Sample error message')}
        testID="kit-live-password"
      />
      <SelectField
        label="Select field (sample)"
        required
        requiredLabel="required"
        helper="Cycles sample text only: no picker exists"
        placeholder="Not selected"
        value={selected}
        onPress={() =>
          setSelected((current) => {
            const next = (SAMPLE_OPTIONS.indexOf(current ?? '') + 1) % SAMPLE_OPTIONS.length;
            return SAMPLE_OPTIONS[next];
          })
        }
        error={error('Sample error message')}
        testID="kit-live-select"
      />
      <TextField
        label="Notes (optional, sample)"
        multiline
        placeholder="Multiline"
        value={notes}
        onChangeText={setNotes}
        testID="kit-live-notes"
      />

      <AppText variant="headingCard">Sinhala and Tamil values (prefilled)</AppText>
      <TextField
        label="සිංහල ක්ෂේත්‍රය"
        helper="උපකාරක පෙළ"
        value={sinhala}
        onChangeText={setSinhala}
        testID="kit-live-si"
      />
      <TextField
        label="தமிழ் புலம்"
        helper="உதவி உரை"
        value={tamil}
        onChangeText={setTamil}
        testID="kit-live-ta"
      />

      <AppText variant="headingCard">Disabled and ReadOnly</AppText>
      <TextField
        label="Disabled"
        helper="Not editable"
        value="Sample value"
        onChangeText={() => undefined}
        disabled
        testID="kit-live-disabled"
      />
      <TextField
        label="ReadOnly"
        helper="Selectable text, not an input: long press to select and copy"
        value="Sample read-only value (long press to select and copy this text)"
        onChangeText={() => undefined}
        readOnly
        readOnlyLabel="read only"
        testID="kit-live-readonly"
      />
      <TextField
        label="ReadOnly multiline"
        value={'Line one of a read-only note.\nLine two is here, and this note is long enough to wrap onto a further line so that the height can grow.'}
        onChangeText={() => undefined}
        multiline
        readOnly
        readOnlyLabel="read only"
        testID="kit-live-readonly-multi"
      />
      <SelectField
        label="Select (enabled)"
        placeholder="Not selected"
        value={undefined}
        onPress={() => setTapCount((n) => n + 1)}
        helper={`Taps: ${tapCount}`}
        testID="kit-live-select-enabled"
      />
      <SelectField
        label="Select (disabled)"
        placeholder="Not selected"
        value="Sample option A"
        disabled
        onPress={() => setTapCount((n) => n + 1)}
        testID="kit-live-select-disabled"
      />
      <SelectField
        label="Select (read only)"
        placeholder="Not selected"
        value="Sample option B"
        readOnly
        readOnlyLabel="read only"
        onPress={() => setTapCount((n) => n + 1)}
        testID="kit-live-select-readonly"
      />

      <AppText variant="headingCard">Long label and helper (wrapping)</AppText>
      <TextField
        label="A very long field label that has to wrap onto a second line instead of being cut off"
        helper="A long helper sentence that also wraps onto several lines so that nothing is ever truncated, even with large system fonts."
        value=""
        onChangeText={() => undefined}
        testID="kit-live-long"
      />
    </View>
  );
}

export function FormFieldsSection() {
  return (
    <>
      <Section title="Fields: types and states" figma="Field 24:359 (4 types × 5 states)">
        <FieldStateMatrix />
      </Section>

      <Section title="Fields: live and controlled" figma="Field 24:359 (interaction)">
        <LiveFields />
      </Section>

      <Section title="Fields: keyboard test area" figma="Details / Keyboard Open 41:3125">
        <AppText variant="bodySmall" color="secondary">
          Focus the last field below with the keyboard open: it should stay
          visible above the keyboard.
        </AppText>
        <View style={styles.spacer} />
        <TextField
          label="Last field (sample)"
          value=""
          onChangeText={() => undefined}
          placeholder="Tap me with the keyboard open"
          testID="kit-live-last"
        />
        <View style={styles.spacerSmall} />
      </Section>

      <Section title="Fields: provisional / assumptions" figma="not specified in Figma">
        <AppText variant="bodySmall" color="secondary">
          Placeholder text is muted (approved). An error wins over focus
          (approved). The Select pressed background reuses the pale surface used
          by pressed Secondary buttons. Cursor and selection use the brand green.
          React Native has no invalid or required accessibility state, so the
          spoken label carries "required" and the hint carries the error.
        </AppText>
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: semanticSpacing.listItemGap },
  cell: { gap: semanticSpacing.fieldGap },
  spacer: { height: 480 },
  spacerSmall: { height: 24 },
});
