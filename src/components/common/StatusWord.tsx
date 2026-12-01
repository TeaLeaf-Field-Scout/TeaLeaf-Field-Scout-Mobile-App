import React from 'react';
import type { TextProps } from 'react-native';
import { AppText } from './AppText';
import type { AppTextProps } from './AppText';

/**
 * Turns a number into a short word ("Good", "Fair", "Poor") so a worker reads a word first and the number only when they ask.
 *
 * GENERIC. It owns no thresholds and no words: the CALLER passes both (a constant, already translated), so the same component
 * serves any measure. It never rounds or adjusts the number before comparing, and it never invents a band: a value that is not a
 * finite number gets `unknownWord`, and a value above the last band gets `overflowWord` (or the last band's word if none is given).
 *
 * `thresholds` must be in ascending order of `max`. The first band whose `max` is greater than or equal to the value wins
 * (upper bound inclusive).
 */

export interface StatusThreshold {
  /** Inclusive upper bound of this band. */
  readonly max: number;
  /** The word for this band. Already translated. */
  readonly word: string;
}

export interface StatusWordResult {
  /** The word to show. */
  word: string;
  /** Index of the band that matched, or -1 for unknown, or `thresholds.length` for overflow. */
  band: number;
  /** The raw number, unchanged, for the details; `undefined` when it is not a usable number. */
  value: number | undefined;
}

/** The pure lookup the component uses. Exported so a caller can also reason about the band (for example to decide a warning). */
export function statusWordFor(
  value: unknown,
  thresholds: readonly StatusThreshold[],
  unknownWord: string,
  overflowWord?: string,
): StatusWordResult {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return { word: unknownWord, band: -1, value: undefined };
  }
  for (let index = 0; index < thresholds.length; index += 1) {
    if (value <= thresholds[index].max) {
      return { word: thresholds[index].word, band: index, value };
    }
  }
  const last = thresholds.length > 0 ? thresholds[thresholds.length - 1].word : unknownWord;
  return { word: overflowWord ?? last, band: thresholds.length, value };
}

export interface StatusWordProps extends Omit<TextProps, 'children'> {
  value: unknown;
  thresholds: readonly StatusThreshold[];
  /** Shown when the value is missing or not a positive finite number. */
  unknownWord: string;
  /** Shown when the value is above the last band. Defaults to the last band's word. */
  overflowWord?: string;
  /** Optional text that is read together with the word (for example "plus or minus 7 metres"), so the number stays available. */
  detailLabel?: string;
  variant?: AppTextProps['variant'];
  color?: AppTextProps['color'];
}

export function StatusWord({ value, thresholds, unknownWord, overflowWord, detailLabel, variant, color, ...rest }: StatusWordProps) {
  const result = statusWordFor(value, thresholds, unknownWord, overflowWord);
  return (
    <AppText
      variant={variant}
      color={color}
      accessibilityLabel={detailLabel ? `${result.word}. ${detailLabel}` : undefined}
      {...rest}
    >
      {result.word}
    </AppText>
  );
}
