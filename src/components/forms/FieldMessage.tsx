import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, semanticSpacing } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';

export interface FieldMessageProps {
  /** `helper`: supporting text. `error`: icon + Medium text in the error colour. */
  tone: 'helper' | 'error';
  text: string;
  testID?: string;
}

/**
 * The helper or error row under a control (Figma "Helper row").
 *
 * An error is never colour alone: it always has the 16 dp icon, the Medium
 * weight and the error colour (Figma's "three cues"). Used by `Field`, and
 * reusable for other groups that report an error the same way.
 */
export function FieldMessage({ tone, text, testID }: FieldMessageProps) {
  if (tone === 'helper') {
    return (
      <View style={styles.row} testID={testID}>
        <AppText variant="helperDefault" color="secondary" style={styles.text}>
          {text}
        </AppText>
      </View>
    );
  }

  return (
    <View style={styles.row} testID={testID}>
      <View style={styles.icon}>
        <Icon name="alert-circle" size="sm" color={colors.status.error} />
      </View>
      <AppText
        variant="helperError"
        style={[styles.text, { color: colors.status.error }]}
      >
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    // Figma: 6 dp between the icon and the text, `field-gap` above the row.
    gap: 6,
    marginTop: semanticSpacing.fieldGap,
  },
  // Centre the 16 dp icon on the first 20 dp line.
  icon: { marginTop: 2 },
  text: { flex: 1 },
});
