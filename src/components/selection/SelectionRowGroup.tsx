import React from 'react';
import { StyleSheet } from 'react-native';
import { ChoiceGroup } from './ChoiceGroup';
import { SelectionRow } from './SelectionRow';
import { rowGroupGap } from './selectionVisuals';
import type { SelectionRowItemGap } from './selectionVisuals';

export interface SelectionRowOption {
  /** Identifies the option. Unique within the group (the caller's responsibility). */
  value: string;
  /** Already translated by the caller. */
  title: string;
  /** Already translated by the caller. */
  subtitle?: string;
  /** Spoken name when it differs from the title (and subtitle). */
  accessibilityLabel?: string;
}

export interface SelectionRowGroupProps {
  /**
   * The spoken name of the group, already translated. The group has no visible
   * label, error or required mark (the rows sit under a screen or sheet heading).
   */
  accessibilityLabel: string;
  /**
   * Supplied by the caller: scoped data or a versioned catalogue, never
   * hardcoded here.
   */
  options: readonly SelectionRowOption[];
  /**
   * Controlled: the selected option's `value`, always supplied by the parent. It is
   * required, so forgetting to wire it is a compile error; pass `undefined`
   * explicitly for "nothing selected". A value that matches no option also
   * selects nothing.
   */
  value: string | undefined;
  onValueChange: (value: string) => void;
  /**
   * The gap between the rows, in dp. Default 12. Figma uses 16 for the Division
   * list and 10 for the disease and language sheets (10 is a provisional,
   * Figma-specific exception: it is not on the spacing scale).
   */
  itemGap?: SelectionRowItemGap;
  testID?: string;
}

/**
 * Figma single-choice list of Selection Rows (division, disease, lesion colour
 * and language pickers): the rows, one under the other, and nothing else.
 *
 * Controlled and presentational: it reports `onValueChange(value)` for an
 * unselected row. Pressing the selected row does nothing, so one row is always
 * the only selected one and a selection is never cleared by tapping it again.
 * It has no data of its own, fetches nothing and stores nothing.
 *
 * Accessibility: the group is a `radiogroup` named by `accessibilityLabel`, and
 * each row a `radio` (see `SelectionRow`). It reuses the same internal
 * `ChoiceGroup` as `ChoiceChipGroup`, in its unlabelled form, so it takes no
 * visible label, error or required mark in this stage.
 *
 * KNOWN LIMITATION: React Native cannot say "item N of M" for a radio, so a
 * screen reader announces "radio button, selected / not selected" without the
 * position.
 */
export function SelectionRowGroup({
  accessibilityLabel,
  options,
  value,
  onValueChange,
  itemGap = rowGroupGap.default,
  testID,
}: SelectionRowGroupProps) {
  return (
    <ChoiceGroup
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      contentStyle={[styles.list, { gap: itemGap }]}
    >
      {options.map((option) => (
        <SelectionRow
          key={option.value}
          title={option.title}
          subtitle={option.subtitle}
          selected={option.value === value}
          accessibilityLabel={option.accessibilityLabel}
          onPress={() => onValueChange(option.value)}
          testID={testID ? `${testID}-${option.value}` : undefined}
        />
      ))}
    </ChoiceGroup>
  );
}

const styles = StyleSheet.create({
  // One row under the other, each as wide as the group.
  list: { flexDirection: 'column', alignSelf: 'stretch' },
});
