// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see VerifyCodeScreen and ResetSuccessScreen).
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../components/common/AppText';
import { borderWidth, colors, radius, spacing } from '../theme';
import { useWorkerPreview } from './workerPreview';

/** The label every developer-only block carries. English only on purpose: a developer tool is not product text. */
export const DEV_ONLY_LABEL = 'Developer only';

/**
 * Wraps a block that only a debug build has. It draws the "Developer only" label above the block, and draws nothing at all while the
 * worker preview is on. The wrapped block keeps its own testIDs.
 */
export function DevOnly({ children, testID = 'dev-only' }: { children: React.ReactNode; testID?: string }) {
  const preview = useWorkerPreview();
  if (preview) {
    return null;
  }
  return (
    <View testID={testID} style={styles.box}>
      <AppText variant="labelField" color="secondary" testID={`${testID}-label`}>
        {DEV_ONLY_LABEL}
      </AppText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing[8],
    padding: spacing[12],
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderStyle: 'dashed',
    borderColor: colors.border.default,
  },
});
