import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { APP_NAME } from '../../../app/config/env';
import { colors, fontFiles, onPhoto, wordmarkColors } from '../../../theme';

export const WORDMARK_DARK_GREEN = wordmarkColors.darkGreen;
/** "Leaf" and the two lines use the exact Sign in button green. */
export const WORDMARK_GREEN = colors.action.primary;

/** On a dark photo (Splash and Login, 2026-11-23): "Tea" and "FIELD SCOUT" are white, "Leaf" and the two lines a light leaf green. */
export const WORDMARK_ON_DARK_TEXT = onPhoto.text;
export const WORDMARK_ON_DARK_ACCENT = onPhoto.accent;

/**
 * Sizes at scale 1, taken from the reference (dp). `Tea` + `Leaf` is Poppins
 * SemiBold; `FIELD SCOUT` is Poppins Medium in capitals, widely spaced, between
 * two short lines in the Sign in green.
 */
const TITLE_SIZE = 32;
const SUBTITLE_SIZE = 19;
const SUBTITLE_SPACING = 4.5;
const LINE_WIDTH = 34;
const LINE_HEIGHT = 3;
const LINE_GAP = 12;
const ROW_GAP = 6;

export interface BrandWordmarkProps {
  /** Multiplies every size. 1 follows the reference. */
  scale?: number;
  /** `onDark`: white and light green for a dark photo. Default `onLight` (the Figma colours). */
  tone?: 'onLight' | 'onDark';
  testID?: string;
}

/**
 * The TeaLeaf Field Scout wordmark, built from editable text and layout (not an
 * image). The brand name is fixed text and is not translated, so it always uses
 * the Latin Poppins files. The whole mark is one heading with the full name as
 * its spoken label; the pieces are hidden from screen readers.
 */
export function BrandWordmark({ scale = 1, tone = 'onLight', testID = 'brand-wordmark' }: BrandWordmarkProps) {
  const s = (n: number) => n * scale;
  const dark = tone === 'onDark';
  const spacing = s(SUBTITLE_SPACING);
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="header"
      accessibilityLabel={APP_NAME}
      style={[styles.root, { gap: s(ROW_GAP) }]}
    >
      <Text
        importantForAccessibility="no"
        maxFontSizeMultiplier={1.3}
        style={[styles.title, { fontSize: s(TITLE_SIZE), lineHeight: s(TITLE_SIZE * 1.3) }]}
      >
        <Text testID={`${testID}-tea`} style={[styles.tea, dark && { color: WORDMARK_ON_DARK_TEXT }]}>
          Tea
        </Text>
        <Text testID={`${testID}-leaf`} style={[styles.leaf, dark && { color: WORDMARK_ON_DARK_ACCENT }]}>
          Leaf
        </Text>
      </Text>
      <View style={[styles.subRow, { gap: s(LINE_GAP) }]}>
        <View
          testID={`${testID}-line-left`}
          style={[styles.line, { width: s(LINE_WIDTH), height: s(LINE_HEIGHT) }, dark && { backgroundColor: WORDMARK_ON_DARK_ACCENT }]}
        />
        <Text
          testID={`${testID}-subtitle`}
          importantForAccessibility="no"
          maxFontSizeMultiplier={1.3}
          style={[
            styles.subtitle,
            dark && { color: WORDMARK_ON_DARK_TEXT },
            {
              fontSize: s(SUBTITLE_SIZE),
              lineHeight: s(SUBTITLE_SIZE * 1.4),
              letterSpacing: spacing,
              // Android adds the spacing after the last letter too; pull it back so the
              // text stays centred between the two lines.
              marginRight: -spacing,
            },
          ]}
        >
          FIELD SCOUT
        </Text>
        <View
          testID={`${testID}-line-right`}
          style={[styles.line, { width: s(LINE_WIDTH), height: s(LINE_HEIGHT) }, dark && { backgroundColor: WORDMARK_ON_DARK_ACCENT }]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  title: { textAlign: 'center', includeFontPadding: false },
  tea: { fontFamily: fontFiles.Poppins[600], color: WORDMARK_DARK_GREEN },
  leaf: { fontFamily: fontFiles.Poppins[600], color: WORDMARK_GREEN },
  subRow: { flexDirection: 'row', alignItems: 'center' },
  subtitle: {
    fontFamily: fontFiles.Poppins[500],
    color: WORDMARK_DARK_GREEN,
    textTransform: 'uppercase',
    includeFontPadding: false,
  },
  line: { backgroundColor: WORDMARK_GREEN, borderRadius: 2 },
});
