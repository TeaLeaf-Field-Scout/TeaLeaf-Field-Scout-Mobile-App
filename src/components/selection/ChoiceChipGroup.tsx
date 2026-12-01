import React, { useCallback, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { ChoiceChip, ChoiceChipView } from './ChoiceChip';
import { ChoiceGroup } from './ChoiceGroup';
import type { ChoiceGroupHeader } from './ChoiceGroup';
import { CHIP_GROUP_GAP } from './selectionVisuals';

export interface ChoiceOption {
  /** Identifies the option. Unique within the group (the caller's responsibility). */
  value: string;
  /** Already translated by the caller. */
  label: string;
  disabled?: boolean;
  /** Spoken name when it differs from the visible label. */
  accessibilityLabel?: string;
}

/**
 * - `wrap`: chips hug their labels and wrap onto further rows (Figma "Options"
 *   rows such as the filters).
 * - `equal`: one row of equal-width chips (Figma's Yes/No and language rows).
 *   It is ADAPTIVE: a multi-word label wraps at its spaces inside its chip and
 *   the chips share the height of the tallest one, and the row falls back to
 *   `wrap` only when a single word cannot fit inside a chip. See
 *   `equalLayoutFits`.
 */
export type ChoiceChipLayout = 'wrap' | 'equal';

export type ChoiceChipGroupProps = ChoiceGroupHeader & {
  /** Supplied by the caller (scoped data or a versioned catalogue), never hardcoded here. */
  options: readonly ChoiceOption[];
  /**
   * Controlled: the selected option's `value`, always supplied by the parent. It is
   * required, so forgetting to wire it is a compile error; pass `undefined`
   * explicitly for "nothing selected". A value that matches no option also
   * selects nothing.
   */
  value: string | undefined;
  onValueChange: (value: string) => void;
  /** Default `wrap`. */
  layout?: ChoiceChipLayout;
  testID?: string;
};

/**
 * Breathing room, in dp, that a word must have inside its equal share before
 * the equal-width row is kept. It absorbs sub-pixel rounding, so a word that
 * only just fits cannot flip to being split.
 */
export const EQUAL_FIT_MARGIN = 1;

/**
 * The measuring layer is laid out in a row this wide, so every measured chip
 * has its natural, single-line width and never wraps. No word is anywhere near
 * this long.
 */
export const MEASURE_LAYER_WIDTH = 4096;

/**
 * The words of a label: the pieces between ordinary spaces, tabs and line
 * breaks, which are the places a label may wrap. Non-breaking spaces do not
 * separate words. Empty pieces are dropped.
 */
export function splitWords(label: string): string[] {
  return label.split(/[ \t\r\n]+/).filter((word) => word.length > 0);
}

/**
 * Whether an equal-width row can show every WORD inside its chip, so that no
 * word has to be split.
 *
 * `wordWidths` are the full chip widths (padding, border, the check and ONE
 * word), one per word of every option, measured in the Selected state, which is
 * the widest. The decision therefore does not change when the selection
 * changes. A label of several words may still need several lines in its chip:
 * that is allowed, because it wraps at its spaces.
 *
 * Unknown means "fits": before anything has been measured, the row keeps the
 * Figma equal-width look, so the common case never flashes another layout.
 */
export function equalLayoutFits(
  containerWidth: number,
  optionCount: number,
  wordWidths: readonly (number | undefined)[],
  gap: number = CHIP_GROUP_GAP,
): boolean {
  if (optionCount === 0 || containerWidth <= 0 || wordWidths.length === 0) {
    return true;
  }
  if (wordWidths.some((width) => width === undefined)) {
    return true;
  }
  const share = (containerWidth - gap * (optionCount - 1)) / optionCount;
  return (wordWidths as number[]).every((width) => width + EQUAL_FIT_MARGIN <= share);
}

/**
 * The height every chip of an equal-width row shares, so that the row does not
 * change height when the selection moves.
 *
 * `heights` are the heights of the chips measured in the Selected state at the
 * width of one share. The Selected state is the tallest a chip can be (its check
 * takes text width), so the largest of them is the row height in every state.
 * Unknown (anything not measured yet) gives `undefined`: the row simply takes
 * the height of its tallest chip until everything has been measured.
 */
export function equalRowHeight(heights: readonly (number | undefined)[]): number | undefined {
  if (heights.length === 0 || heights.some((height) => height === undefined)) {
    return undefined;
  }
  return Math.max(...(heights as number[]));
}

/**
 * Figma single-choice chip group ("Choice / ..." groups and the filter, Yes/No
 * and language "Options" rows): an optional label, the chips, and an optional
 * error.
 *
 * Controlled and presentational: it reports `onValueChange(value)` for an
 * enabled, unselected chip. Pressing the selected chip does nothing, and a
 * disabled chip never selects. It has no data of its own, fetches nothing and
 * stores nothing, and it does not decide which fields are required.
 *
 * Accessibility: the group is a `radiogroup` and each chip a `radio` (see
 * `ChoiceChip`). Label, required mark, error and the spoken "required" come
 * from `Field` / `FieldRequiredProps` (see `ChoiceGroup`). The layout
 * adaptation below changes only the arrangement, never the chips, their order,
 * their state or their semantics.
 *
 * PROVISIONAL RESPONSIVE ADAPTATION, not an approved Figma change. Figma draws
 * `equal` rows as equal-width one-line chips and says nothing about labels that
 * do not fit (large system fonts, narrow screens, long Sinhala or Tamil text).
 * An `equal` group measures every word of every label in an invisible layer.
 * - While every word fits inside its chip, the row stays equal-width. A label of
 *   several words wraps at its spaces inside its chip, the chips keep equal
 *   widths, and they share one height: that of the tallest chip in the row when
 *   it is Selected, so selecting a chip never changes the height of the row.
 * - When a single word cannot fit inside a chip, the whole group uses the
 *   `wrap` layout instead: chips hug their labels and wrap onto further rows.
 * Words are never split, and nothing is clipped, truncated or scrolled. A
 * single word that is wider than the whole row still has to break, which no
 * layout can avoid. When every label fits on one line the row looks exactly as
 * before. The design owner should confirm both behaviours.
 *
 * KNOWN LIMITATIONS, recorded for the design owner and not hidden:
 * - React Native cannot say "item N of M" for a radio, so a screen reader
 *   announces "radio button, selected / not selected" without the position.
 * - Figma also uses these chips as the status filters on the History and My
 *   Tasks lists. Following Figma's single-choice radio description, they are
 *   exposed as radios here. A filter may be better exposed as tabs or buttons;
 *   that would be a new design and is not invented here.
 * - The first frame of an `equal` group is drawn before the words have been
 *   measured, so a group that needs the fallback may show the equal-width row
 *   for a single frame.
 * - The words are the pieces between spaces. A line break that the platform
 *   allows elsewhere (for example after a hyphen) can only make a label fit
 *   more easily than measured.
 */
export function ChoiceChipGroup({
  options,
  value,
  onValueChange,
  layout = 'wrap',
  testID,
  ...header
}: ChoiceChipGroupProps) {
  const wantsEqual = layout === 'equal';
  const [width, setWidth] = useState(0);
  // Measured chip width per option, per word.
  const [measured, setMeasured] = useState<Record<string, (number | undefined)[]>>({});

  // Measured height per option: a Selected chip at the width of one share.
  const [rowHeights, setRowHeights] = useState<Record<string, number>>({});

  const onRowMeasured = useCallback((optionValue: string, next: number) => {
    setRowHeights((previous) =>
      previous[optionValue] !== undefined && Math.abs(previous[optionValue] - next) < 0.5
        ? previous
        : { ...previous, [optionValue]: next },
    );
  }, []);

  const onGroupLayout = useCallback((event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width;
    setWidth((previous) => (Math.abs(previous - next) < 0.5 ? previous : next));
  }, []);

  const onMeasured = useCallback((optionValue: string, wordIndex: number, next: number) => {
    setMeasured((previous) => {
      const known = previous[optionValue] ?? [];
      const current = known[wordIndex];
      if (current !== undefined && Math.abs(current - next) < 0.5) {
        return previous;
      }
      const widths = known.slice();
      widths[wordIndex] = next;
      return { ...previous, [optionValue]: widths };
    });
  }, []);

  const words = options.map((option) => splitWords(option.label));
  const equal =
    wantsEqual &&
    equalLayoutFits(
      width,
      options.length,
      options.flatMap((option, index) =>
        words[index].map((_, wordIndex) => measured[option.value]?.[wordIndex]),
      ),
    );
  const base = testID ?? 'choice-group';
  const share =
    options.length > 0 && width > 0
      ? (width - CHIP_GROUP_GAP * (options.length - 1)) / options.length
      : 0;
  const rowMinHeight = equal
    ? equalRowHeight(options.map((option) => rowHeights[option.value]))
    : undefined;

  return (
    <ChoiceGroup
      {...(header as ChoiceGroupHeader)}
      testID={testID}
      contentStyle={equal ? styles.equal : styles.wrap}
      onLayout={wantsEqual ? onGroupLayout : undefined}
    >
      {options.map((option) => {
        const chip = (
          <ChoiceChip
            label={option.label}
            selected={option.value === value}
            disabled={option.disabled}
            fullWidth={equal}
            accessibilityLabel={option.accessibilityLabel}
            onPress={() => onValueChange(option.value)}
            testID={testID ? `${testID}-${option.value}` : undefined}
          />
        );
        return equal ? (
          <View
            key={option.value}
            style={[styles.equalItem, rowMinHeight !== undefined ? { minHeight: rowMinHeight } : null]}
          >
            {chip}
          </View>
        ) : (
          <React.Fragment key={option.value}>{chip}</React.Fragment>
        );
      })}
      {wantsEqual ? (
        // Invisible, untouchable and hidden from screen readers. Only measured, always
        // in the Selected state: one chip per word (does it fit?), and one chip per label
        // at the width of a share (how tall is the row?).
        <View
          testID={`${base}-measure`}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.measureLayer}
        >
          {options.map((option, index) =>
            words[index].map((word, wordIndex) => (
              <View
                key={`${option.value}-${wordIndex}`}
                testID={`${base}-measure-${option.value}-${wordIndex}`}
                style={styles.measureItem}
                onLayout={(event) => onMeasured(option.value, wordIndex, event.nativeEvent.layout.width)}
              >
                <ChoiceChipView label={word} selected />
              </View>
            )),
          )}
          {share > 0
            ? options.map((option) => (
                <View
                  key={`row-${option.value}`}
                  testID={`${base}-measure-row-${option.value}`}
                  style={{ width: share }}
                  onLayout={(event) => onRowMeasured(option.value, event.nativeEvent.layout.height)}
                >
                  <ChoiceChipView label={option.label} selected fullWidth />
                </View>
              ))
            : null}
        </View>
      ) : null}
    </ChoiceGroup>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    alignSelf: 'stretch',
    gap: CHIP_GROUP_GAP,
  },
  // `stretch`: every chip in the row is as tall as the tallest one.
  equal: {
    flexDirection: 'row',
    alignItems: 'stretch',
    alignSelf: 'stretch',
    gap: CHIP_GROUP_GAP,
  },
  // Equal share of the row; `minWidth: 0` lets a long label wrap instead of widening the chip.
  equalItem: { flex: 1, minWidth: 0 },
  // Out of the layout (absolute), so it takes no space and adds no gap.
  measureLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: MEASURE_LAYER_WIDTH,
    flexDirection: 'row',
    alignItems: 'flex-start',
    opacity: 0,
  },
  measureItem: { alignSelf: 'flex-start' },
});
