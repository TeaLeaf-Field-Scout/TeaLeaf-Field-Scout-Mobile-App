// DEBUG ONLY (part of the Design Kit; see DesignKitScreen).
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../components/common/AppText';
import { Checkbox, CheckboxView } from '../../components/selection/Checkbox';
import { ChoiceChipView } from '../../components/selection/ChoiceChip';
import { ChoiceChipGroup } from '../../components/selection/ChoiceChipGroup';
import type { ChoiceChipLayout, ChoiceOption } from '../../components/selection/ChoiceChipGroup';
import { SelectionRowView } from '../../components/selection/SelectionRow';
import { SelectionRowGroup } from '../../components/selection/SelectionRowGroup';
import type { SelectionRowOption } from '../../components/selection/SelectionRowGroup';
import type { SelectionRowItemGap } from '../../components/selection/selectionVisuals';
import { layout, semanticSpacing } from '../../theme';
import { Section } from './Section';

/**
 * All state here is local demonstration state. Nothing is stored, sent or
 * shared: the components are controlled, so each demo owns one `useState`.
 * Sample text is neutral. The Sinhala and Tamil samples are provisional text,
 * not product strings, and there are no catalogue, division or status values.
 */

// --- Checkbox ---------------------------------------------------------------

function LiveCheckbox({
  id,
  label,
  helper,
  initial = false,
}: {
  id: string;
  label: string;
  helper?: string;
  initial?: boolean;
}) {
  const [checked, setChecked] = useState(initial);
  return (
    <Checkbox
      testID={`kit-checkbox-${id}`}
      label={label}
      helper={helper}
      checked={checked}
      onCheckedChange={setChecked}
    />
  );
}

// --- Choice chips -----------------------------------------------------------

function LiveChips({
  id,
  options,
  initial,
  layout: chipLayout,
}: {
  id: string;
  options: readonly ChoiceOption[];
  initial?: string;
  layout?: ChoiceChipLayout;
}) {
  const [value, setValue] = useState<string | undefined>(initial);
  return (
    <ChoiceChipGroup
      testID={`kit-chips-${id}`}
      accessibilityLabel={`Sample choice group ${id}`}
      options={options}
      value={value}
      onValueChange={setValue}
      layout={chipLayout}
    />
  );
}

const WRAP_OPTIONS: ChoiceOption[] = [
  { value: 'a', label: 'Option A' },
  { value: 'b', label: 'Option B' },
  { value: 'c', label: 'Option C' },
  { value: 'd', label: 'Option D' },
  { value: 'e', label: 'Option E' },
];
const YES_NO: ChoiceOption[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];
const LANGUAGE_CHIPS: ChoiceOption[] = [
  { value: 'si', label: 'සිංහල' },
  { value: 'en', label: 'English' },
  { value: 'ta', label: 'தமிழ்' },
];
const MULTI_WORD: ChoiceOption[] = [
  { value: 'a', label: 'Two words' },
  { value: 'b', label: 'Another label' },
  { value: 'c', label: 'Third one here' },
];
const NATIVE_MULTI: ChoiceOption[] = [
  { value: 'si', label: 'සිංහල නියැදි පෙළ' },
  { value: 'ta', label: 'தமிழ் மாதிரி உரை' },
  { value: 'en', label: 'English' },
];
const WITH_DISABLED: ChoiceOption[] = [
  { value: 'a', label: 'Option A' },
  { value: 'b', label: 'Option B', disabled: true },
  { value: 'c', label: 'Option C' },
];
const LONG_WORD: ChoiceOption[] = [
  { value: 'a', label: 'Extraordinarily' },
  { value: 'b', label: 'Ok' },
];

// --- Selection rows ---------------------------------------------------------

function LiveRows({
  id,
  options,
  initial,
  itemGap,
}: {
  id: string;
  options: readonly SelectionRowOption[];
  initial?: string;
  itemGap?: SelectionRowItemGap;
}) {
  const [value, setValue] = useState<string | undefined>(initial);
  return (
    <SelectionRowGroup
      testID={`kit-rows-${id}`}
      accessibilityLabel={`Sample row group ${id}`}
      options={options}
      value={value}
      onValueChange={setValue}
      itemGap={itemGap}
    />
  );
}

const ROWS_SUBTITLE: SelectionRowOption[] = [
  { value: 'a', title: 'Sample item one', subtitle: 'Supporting detail' },
  { value: 'b', title: 'Sample item two', subtitle: 'Supporting detail' },
  { value: 'c', title: 'Sample item three', subtitle: 'Supporting detail' },
];
const ROWS_TITLE_ONLY: SelectionRowOption[] = [
  { value: 'a', title: 'Sample item A' },
  { value: 'b', title: 'Sample item B' },
  { value: 'c', title: 'Sample item C' },
  { value: 'd', title: 'Sample item D' },
];
const ROWS_LANGUAGE: SelectionRowOption[] = [
  { value: 'en', title: 'English', subtitle: 'English' },
  { value: 'si', title: 'සිංහල', subtitle: 'Sinhala' },
  { value: 'ta', title: 'தமிழ்', subtitle: 'Tamil' },
];
const ROWS_LONG: SelectionRowOption[] = [
  {
    value: 'en',
    title: 'A long title that has to wrap onto a second line when the screen is narrow',
    subtitle: 'A long supporting sentence that also wraps onto several lines, so nothing is ever cut off.',
  },
  {
    value: 'si',
    title: 'සිංහල නියැදි පෙළ සහ සිංහල නියැදි පෙළ සහ තවත් දිගු පෙළක්',
    subtitle: 'සිංහල නියැදි පෙළ සහ සිංහල නියැදි පෙළ, පේළි කිහිපයකට බෙදෙන දිගු නියැදියක්.',
  },
  {
    value: 'ta',
    title: 'தமிழ் மாதிரி உரை மற்றும் தமிழ் மாதிரி உரை மற்றும் மேலும் நீண்ட உரை',
    subtitle: 'தமிழ் மாதிரி உரை மற்றும் தமிழ் மாதிரி உரை, பல வரிகளாகப் பிரியும் நீண்ட மாதிரி.',
  },
];

const LONG_CHECKBOX = {
  en: {
    label: 'A long checkbox label that has to wrap onto several lines on a narrow screen',
    helper: 'A long supporting sentence that also wraps, so nothing is ever cut off.',
  },
  si: { label: 'සිංහල නියැදි පෙළ සහ සිංහල නියැදි පෙළ', helper: 'සිංහල නියැදි පෙළ සහ සිංහල නියැදි පෙළ, පේළි කිහිපයකට බෙදෙන.' },
  ta: { label: 'தமிழ் மாதிரி உரை மற்றும் தமிழ் மாதிரி உரை', helper: 'தமிழ் மாதிரி உரை மற்றும் தமிழ் மாதிரி உரை, பல வரிகளாகப் பிரியும்.' },
} as const;

const LANGUAGES = ['en', 'si', 'ta'] as const;

function Caption({ children }: { children: string }) {
  return <AppText variant="headingCard">{children}</AppText>;
}

export function SelectionSection() {
  return (
    <>
      <Section title="Checkbox" figma="Checkbox 71:277 (Unchecked, Checked)">
        <Caption>States (static)</Caption>
        <View style={styles.stack}>
          <CheckboxView testID="kit-checkbox-static-unchecked" label="Unchecked" helper="Helper text" checked={false} />
          <CheckboxView testID="kit-checkbox-static-checked" label="Checked" helper="Helper text" checked />
          <CheckboxView testID="kit-checkbox-static-pressed" label="Pressed (provisional fill)" checked={false} pressed />
          <View style={styles.ringRoom}>
            <CheckboxView testID="kit-checkbox-static-focused" label="Focused (ring around the row)" checked={false} focused />
          </View>
        </View>

        <Caption>Interactive</Caption>
        <View style={styles.stack}>
          <LiveCheckbox id="helper" label="With helper text" helper="Supporting text under the label" />
          <LiveCheckbox id="title-only" label="Label only, no helper" />
          <LiveCheckbox id="remember" label="Remember me" helper="Keep my Worker ID for next time" />
        </View>

        <Caption>Wrapping and languages (280 dp wide)</Caption>
        <View style={styles.narrow}>
          {LANGUAGES.map((language) => (
            <LiveCheckbox
              key={language}
              id={`long-${language}`}
              label={LONG_CHECKBOX[language].label}
              helper={LONG_CHECKBOX[language].helper}
            />
          ))}
        </View>
      </Section>

      <Section title="Choice chip" figma="Choice Chip 25:223 (Default, Selected, Disabled)">
        <Caption>States (static)</Caption>
        <View style={styles.chipRow}>
          <ChoiceChipView testID="kit-chip-static-default" label="Default" selected={false} />
          <ChoiceChipView testID="kit-chip-static-selected" label="Selected" selected />
          <ChoiceChipView testID="kit-chip-static-disabled" label="Disabled" selected={false} disabled />
          <ChoiceChipView testID="kit-chip-static-pressed" label="Pressed" selected={false} pressed />
        </View>
        <View style={[styles.chipRow, styles.ringRoom]}>
          <ChoiceChipView testID="kit-chip-static-focused" label="Focused" selected={false} focused />
          <ChoiceChipView testID="kit-chip-static-focused-selected" label="Focused selected" selected focused />
        </View>

        <Caption>Single choice, wrapping row</Caption>
        <LiveChips id="wrap" options={WRAP_OPTIONS} initial="b" />

        <Caption>Single choice with a disabled option</Caption>
        <LiveChips id="disabled" options={WITH_DISABLED} initial="a" />

        <Caption>Equal width: Yes / No</Caption>
        <LiveChips id="yesno" options={YES_NO} initial="yes" layout="equal" />

        <Caption>Equal width: language names (own scripts)</Caption>
        <LiveChips id="language" options={LANGUAGE_CHIPS} initial="en" layout="equal" />

        <Caption>Equal width: multi-word labels wrap at spaces</Caption>
        <LiveChips id="multi" options={MULTI_WORD} initial="b" layout="equal" />

        <Caption>Equal width: Sinhala and Tamil multi-word labels</Caption>
        <LiveChips id="native" options={NATIVE_MULTI} initial="si" layout="equal" />

        <Caption>Narrow (280 dp): equal where every word fits</Caption>
        <View style={styles.narrow}>
          <LiveChips id="narrow-yesno" options={YES_NO} initial="no" layout="equal" />
          <LiveChips id="narrow-multi" options={MULTI_WORD.slice(0, 2)} initial="b" layout="equal" />
        </View>

        <Caption>Narrow (280 dp): falls back to wrapping when a word cannot fit</Caption>
        <View style={styles.narrow}>
          <LiveChips id="narrow-language" options={LANGUAGE_CHIPS} initial="en" layout="equal" />
          <LiveChips id="narrow-long" options={LONG_WORD} initial="b" layout="equal" />
        </View>
      </Section>

      <Section title="Selection row" figma="Selection Row 25:235 (Selected=No, Selected=Yes)">
        <Caption>States (static)</Caption>
        <View style={styles.stack}>
          <SelectionRowView testID="kit-row-static-unselected" title="Unselected" subtitle="Supporting detail" selected={false} />
          <SelectionRowView testID="kit-row-static-selected" title="Selected" subtitle="Supporting detail" selected />
          <SelectionRowView testID="kit-row-static-title-only" title="Title only, unselected" selected={false} />
          <SelectionRowView testID="kit-row-static-title-only-selected" title="Title only, selected" selected />
          <SelectionRowView testID="kit-row-static-pressed" title="Pressed (provisional fill)" subtitle="Supporting detail" selected={false} pressed />
          <View style={styles.ringRoom}>
            <SelectionRowView testID="kit-row-static-focused" title="Focused" subtitle="Ring around the whole row" selected={false} focused />
          </View>
        </View>

        <Caption>Single selection, item gap 12 (default)</Caption>
        <LiveRows id="gap12" options={ROWS_SUBTITLE} initial="a" />

        <Caption>Single selection, item gap 16</Caption>
        <LiveRows id="gap16" options={ROWS_SUBTITLE} initial="b" itemGap={16} />

        <Caption>Title only, item gap 10</Caption>
        <LiveRows id="gap10" options={ROWS_TITLE_ONLY} initial="b" itemGap={10} />

        <Caption>Language list: native-script titles, item gap 10</Caption>
        <LiveRows id="language" options={ROWS_LANGUAGE} initial="en" itemGap={10} />

        <Caption>Long labels wrap in English, Sinhala and Tamil</Caption>
        <LiveRows id="long" options={ROWS_LONG} initial="si" />

        <Caption>Narrow (280 dp)</Caption>
        <View style={styles.narrow}>
          <LiveRows id="narrow" options={ROWS_SUBTITLE.slice(0, 2)} initial="a" />
        </View>
      </Section>

      <Section title="Selection: provisional / assumptions" figma="not specified in Figma">
        <AppText variant="bodySmall" color="secondary">
          Every demonstration above is controlled by local state in this debug
          screen. Nothing is stored or sent. The Remember me sample is only a
          label: the checkbox has no meaning of its own. Sinhala and Tamil
          samples are provisional text, not product strings.
        </AppText>
        <AppText variant="bodySmall" color="secondary">
          Provisional adaptations, none an approved Figma change: the check
          stroke is thinner than Figma's fixed 2 dp (the shared Icon scales it);
          the checkbox box radius is 6 dp (not on the radius scale); pressed
          fills use the surface colour by analogy with the secondary button;
          labels wrap and rows and chips grow where Figma clips or uses one
          line; the equal-width chip row keeps equal widths while every word
          fits and otherwise falls back to wrapping; a 10 dp row gap is a
          Figma-specific exception.
        </AppText>
        <AppText variant="bodySmall" color="secondary">
          Not implemented: a disabled checkbox or selection row (Figma has
          none), and the extra check-circle that Figma draws beside the selected
          language row, which is a screen-level question for the design owner.
          Chips are exposed as radios, including the status filters Figma uses
          them for; a filter may be better as tabs or buttons, which is not
          designed here.
        </AppText>
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  stack: { gap: semanticSpacing.listItemGap },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: semanticSpacing.inlineGap },
  // Room around a focused sample so its ring is not clipped by the section.
  ringRoom: { padding: semanticSpacing.inlineGap },
  // The minimum tested component width (page 6:4), to prove wrapping.
  narrow: { width: layout.minComponentWidth, gap: semanticSpacing.listItemGap },
});
