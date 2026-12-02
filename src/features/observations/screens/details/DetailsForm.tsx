import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../../../components/common/AppText';
import { CollapsibleDetails } from '../../../../components/disclosure/CollapsibleDetails';
import { TextField } from '../../../../components/forms/TextField';
import { SelectField } from '../../../../components/forms/SelectField';
import { InlineMessage } from '../../../../components/feedback/InlineMessage';
import { OptionPickerSheet } from '../../../../components/pickers/OptionPickerSheet';
import type { PickerOption } from '../../../../components/pickers/OptionPickerSheet';
import { Checkbox } from '../../../../components/selection/Checkbox';
import { ChoiceChipGroup } from '../../../../components/selection/ChoiceChipGroup';
import { spacing } from '../../../../theme';

/**
 * The Disease & Symptoms form (capture Step 4, phase 4): PRESENTATION ONLY.
 *
 * It is a CONTROLLED form. It owns no form data: every value comes in through `values` and every change goes out through
 * `onChange` as a patch of stable codes and raw text, so the capture session stays the one source of truth. The only local
 * state is which picker is open. It knows no catalogue and no translation: the catalogue options, the translated words and the
 * limits are all supplied by the screen that uses it. It does not validate: no message about a missing or wrong value is shown
 * (that is a later phase), and what the worker types is never rewritten.
 *
 * SHORT SCREEN. The required fields (suspected issue and severity, with the issue description when Other) are always on
 * screen; the rest is under "More details", which opens by itself when a field inside has a message or a required lesion
 * colour description is still empty.
 */

/** The fields that are chosen from a list in the picker sheet. */
export type DetailsPickerField = 'suspectedIssue' | 'leafSurface' | 'spreadPattern' | 'lesionColour';

/** What the form shows. Structurally the capture session's Step 4 entries; stable codes and raw text only. */
export interface DetailsFormValues {
  suspectedIssue: string | null;
  suspectedIssueOther: string;
  severity: string | null;
  symptoms: readonly string[];
  leafSurface: string | null;
  spreadPattern: string | null;
  lesionColour: string | null;
  lesionColourOther: string;
  affectedAreaInput: string;
  notes: string;
}

export type DetailsFormPatch = Partial<DetailsFormValues>;

/** One list of choices. `available` is false while there is no approved list (a pending catalogue). */
export interface DetailsFormCatalogue {
  available: boolean;
  options: readonly PickerOption[];
}

/** All words the form shows, already translated by the caller. */
export interface DetailsFormText {
  requiredLabel: string;
  select: string;
  suspectedIssue: string;
  suspectedIssueOther: string;
  severity: string;
  symptoms: string;
  symptomsUnavailableTitle: string;
  symptomsUnavailableBody: string;
  leafSurface: string;
  spreadPattern: string;
  lesionColour: string;
  lesionColourOther: string;
  affectedArea: string;
  notes: string;
  provisionalNote: string;
  /** The header of the optional fields. */
  moreDetails: string;
  pickerConfirm: string;
  pickerCancel: string;
  pickerClose: string;
  pickerEmpty: string;
  /** The label of the "clear" action of an optional picker. */
  pickerClear: string;
  /** The small count under a limited text field, for example "12 of 120 characters". */
  characterCount: (current: number, max: number) => string;
}

/** The fields that can show an inline error, and the ones that report being left (blurred). */
export type DetailsErrorField = 'suspectedIssue' | 'suspectedIssueOther' | 'severity' | 'lesionColourOther' | 'affectedAreaInput';
export type DetailsErrorMessages = Partial<Record<DetailsErrorField, string>>;
export type DetailsBlurField = 'suspectedIssueOther' | 'lesionColourOther' | 'affectedAreaInput';

export interface DetailsFormProps {
  values: DetailsFormValues;
  catalogues: {
    suspectedIssue: DetailsFormCatalogue;
    severity: DetailsFormCatalogue;
    symptoms: DetailsFormCatalogue;
    leafSurface: DetailsFormCatalogue;
    spreadPattern: DetailsFormCatalogue;
    lesionColour: DetailsFormCatalogue;
  };
  /** The code whose choice asks for a description (in the issue and in the lesion colour). */
  otherCode: string;
  limits: { otherDescription: number; notes: number; affectedAreaInput: number };
  text: DetailsFormText;
  onChange: (patch: DetailsFormPatch) => void;
  /**
   * Messages to show under fields, already translated. The form shows exactly what it is given: it decides nothing about what
   * is wrong or when to say so, and it never rewrites what was typed.
   */
  errors?: DetailsErrorMessages;
  /** Called when a text field is left, so the screen can decide when its message should appear. */
  onFieldBlur?: (field: DetailsBlurField) => void;
  /**
   * OPTIONAL (Batch 8, Review Requests): show ONLY these fields, all inline (no "More details" fold, no provisional note). The fields
   * left out are not drawn at all; the screen shows them read-only itself. Left out, the form is exactly what the capture wizard shows.
   */
  fields?: readonly (keyof DetailsFormValues)[];
  testID?: string;
}

const labelOf = (options: readonly PickerOption[], code: string | null): string | undefined => {
  if (code === null) {
    return undefined;
  }
  // A stored code that the list no longer offers is shown as it is, never hidden.
  return options.find(option => option.code === code)?.label ?? code;
};

export function DetailsForm({ values, catalogues, otherCode, limits, text, onChange, errors, onFieldBlur, fields, testID = 'details-form' }: DetailsFormProps) {
  // Local state is only which picker is shown. The field is kept while the sheet closes, so it does not empty out mid-animation.
  const [picker, setPicker] = useState<{ field: DetailsPickerField; open: boolean } | null>(null);
  const openField = picker?.open ? picker.field : null;

  const select = (field: DetailsPickerField) => {
    const shared = {
      testID: `${testID}-${field}`,
      label: text[field],
      value: labelOf(catalogues[field].options, values[field]),
      placeholder: text.select,
      expanded: openField === field,
      onPress: () => setPicker({ field, open: true }),
      error: field === 'suspectedIssue' ? errors?.suspectedIssue : undefined,
    };
    // Only the suspected issue is required (marked, never validated here).
    return field === 'suspectedIssue' ? (
      <SelectField {...shared} required requiredLabel={text.requiredLabel} />
    ) : (
      <SelectField {...shared} />
    );
  };

  // A message, or a mandatory description still to be written, must never sit behind the closed header.
  const needsAttention =
    Boolean(errors?.lesionColourOther || errors?.affectedAreaInput) ||
    (values.lesionColour === otherCode && values.lesionColourOther.trim() === '');
  const count = (value: string, max: number) => (value.length > 0 ? text.characterCount(value.length, max) : undefined);
  const shown = (field: keyof DetailsFormValues) => fields === undefined || fields.includes(field);

  return (
    <View testID={testID} style={styles.form}>
      {shown('suspectedIssue') ? select('suspectedIssue') : null}
      {shown('suspectedIssueOther') && values.suspectedIssue === otherCode ? (
        <TextField
          testID={`${testID}-suspectedIssueOther`}
          label={text.suspectedIssueOther}
          value={values.suspectedIssueOther}
          maxLength={limits.otherDescription}
          onChangeText={next => onChange({ suspectedIssueOther: next })}
          onBlur={() => onFieldBlur?.('suspectedIssueOther')}
          error={errors?.suspectedIssueOther}
          helper={count(values.suspectedIssueOther, limits.otherDescription)}
          required
          requiredLabel={text.requiredLabel}
        />
      ) : null}

      {shown('severity') ? (
        <ChoiceChipGroup
          testID={`${testID}-severity`}
          label={text.severity}
          required
          requiredLabel={text.requiredLabel}
          error={errors?.severity}
          layout="equal"
          options={catalogues.severity.options.map(option => ({ value: option.code, label: option.label }))}
          value={values.severity ?? undefined}
          onValueChange={code => onChange({ severity: code })}
        />
      ) : null}

      <MoreFold subset={fields !== undefined} testID={`${testID}-more`} label={text.moreDetails} errorOpen={needsAttention}>
      {shown('symptoms') ? (
      <View testID={`${testID}-symptoms`} style={styles.group}>
        <AppText variant="labelField" accessibilityRole="header">
          {text.symptoms}
        </AppText>
        {catalogues.symptoms.available ? (
          catalogues.symptoms.options.map(option => {
            const checked = values.symptoms.includes(option.code);
            return (
              <Checkbox
                key={option.code}
                testID={`${testID}-symptoms-${option.code}`}
                label={option.label}
                checked={checked}
                onCheckedChange={next =>
                  onChange({
                    symptoms: next ? [...values.symptoms, option.code] : values.symptoms.filter(code => code !== option.code),
                  })
                }
              />
            );
          })
        ) : (
          <InlineMessage
            testID={`${testID}-symptoms-unavailable`}
            tone="info"
            title={text.symptomsUnavailableTitle}
            body={text.symptomsUnavailableBody}
          />
        )}
      </View>
      ) : null}

      {shown('leafSurface') ? select('leafSurface') : null}
      {shown('spreadPattern') ? select('spreadPattern') : null}
      {shown('lesionColour') ? select('lesionColour') : null}
      {shown('lesionColourOther') && values.lesionColour === otherCode ? (
        <TextField
          testID={`${testID}-lesionColourOther`}
          label={text.lesionColourOther}
          value={values.lesionColourOther}
          maxLength={limits.otherDescription}
          onChangeText={next => onChange({ lesionColourOther: next })}
          onBlur={() => onFieldBlur?.('lesionColourOther')}
          error={errors?.lesionColourOther}
          helper={count(values.lesionColourOther, limits.otherDescription)}
          required
          requiredLabel={text.requiredLabel}
        />
      ) : null}

      {shown('affectedAreaInput') ? (
      <TextField
        testID={`${testID}-affectedArea`}
        label={text.affectedArea}
        value={values.affectedAreaInput}
        inputMode="numeric"
        autoCorrect={false}
        maxLength={limits.affectedAreaInput}
        onChangeText={next => onChange({ affectedAreaInput: next })}
        onBlur={() => onFieldBlur?.('affectedAreaInput')}
        error={errors?.affectedAreaInput}
      />
      ) : null}

      {shown('notes') ? (
      <TextField
        testID={`${testID}-notes`}
        label={text.notes}
        value={values.notes}
        multiline
        maxLength={limits.notes}
        helper={count(values.notes, limits.notes)}
        onChangeText={next => onChange({ notes: next })}
      />
      ) : null}

      {fields === undefined ? (
      <AppText testID={`${testID}-provisional`} variant="bodySmall" color="secondary">
        {text.provisionalNote}
      </AppText>
      ) : null}
      </MoreFold>

      <OptionPickerSheet
        testID={`${testID}-picker`}
        visible={openField !== null}
        title={picker === null ? '' : text[picker.field]}
        options={picker === null ? [] : catalogues[picker.field].options}
        selectedCode={picker === null ? null : values[picker.field]}
        confirmLabel={text.pickerConfirm}
        cancelLabel={text.pickerCancel}
        closeLabel={text.pickerClose}
        emptyLabel={text.pickerEmpty}
        // Only the optional lists can be cleared; the required issue stays chosen once it is chosen.
        clearLabel={picker !== null && picker.field !== 'suspectedIssue' ? text.pickerClear : undefined}
        onClear={
          picker !== null && picker.field !== 'suspectedIssue'
            ? () => {
                onChange({ [picker.field]: null });
                setPicker({ field: picker.field, open: false });
              }
            : undefined
        }
        onConfirm={code => {
          if (picker !== null) {
            onChange({ [picker.field]: code });
            setPicker({ field: picker.field, open: false });
          }
        }}
        onCancel={() => setPicker(picker === null ? null : { field: picker.field, open: false })}
      />
    </View>
  );
}

/** The "More details" fold of the wizard; with a field subset (Review Requests) its content is simply shown. */
function MoreFold({ subset, children, ...fold }: { subset: boolean; children: React.ReactNode; testID: string; label: string; errorOpen: boolean }) {
  return subset ? <View style={styles.form}>{children}</View> : <CollapsibleDetails {...fold}>{children}</CollapsibleDetails>;
}

const styles = StyleSheet.create({
  form: { gap: spacing[16] },
  group: { gap: spacing[8] },
});
