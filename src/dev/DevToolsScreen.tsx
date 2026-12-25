// DEBUG ONLY. Never imported statically: loaded through `require` inside a `__DEV__` check (see RootNavigator and MoreScreen).
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../components/buttons/Button';
import { AppText } from '../components/common/AppText';
import { AppScreen } from '../components/navigation/AppScreen';
import { spacing } from '../theme';
import { CorrectionsDevEntry } from './corrections/CorrectionsDevEntry';
import { DbDevEntry } from './db/DbDevEntry';
import { DesignKitEntry } from './DesignKitEntry';
import { DevOnly } from './DevOnly';
import { setWorkerPreview, useWorkerPreview } from './workerPreview';

export const DEV_TOOLS_TITLE = 'Developer tools (debug)';

/**
 * The one place for every developer control that used to sit in More. English only on purpose: it is a developer tool, never
 * product text, and a release bundle does not contain it. Each group is labelled "Developer only" and says what it is for.
 *
 * Not here (they live where they are used, and obey the same worker-preview switch): the DEV pill and its authentication simulation
 * (sign-in screen), and the harness actions (Review & Submit, collapsed, at the bottom).
 */
export function DevToolsScreen() {
  const preview = useWorkerPreview();

  return (
    <AppScreen title={DEV_TOOLS_TITLE} back>
      <View testID="dev-tools-screen" style={styles.stack}>
        <AppText variant="bodySmall" color="secondary">
          Developer only. Nothing on this screen is part of the app, and none of it exists in a release build.
        </AppText>

        <View testID="dev-tools-preview" style={styles.group}>
          <AppText variant="headingSubsection">Worker preview</AppText>
          <AppText variant="bodySmall" color="secondary" testID="dev-tools-preview-note">
            {preview
              ? 'On: every developer control is hidden everywhere, including the DEV pill on the sign-in screen, the harness actions on Review & Submit and the Developer tools row in More. Turn it off here, or restart the app (nothing is stored).'
              : 'Off. Turn it on to see the app as a worker sees it: no developer control is drawn anywhere until you turn it off here or restart the app. Nothing is stored.'}
          </AppText>
          <Button
            testID="dev-tools-preview-toggle"
            variant="secondary"
            fullWidth
            label={preview ? 'Turn worker preview off' : 'Turn worker preview on'}
            onPress={() => setWorkerPreview(!preview)}
          />
        </View>

        <DevOnly testID="dev-tools-group-interface">
          <AppText variant="headingSubsection">Interface</AppText>
          <AppText variant="bodySmall" color="secondary">
            Visual comparison with the Figma Screen Kit.
          </AppText>
          <DesignKitEntry />
        </DevOnly>

        <DevOnly testID="dev-tools-group-storage">
          <AppText variant="headingSubsection">Storage and database</AppText>
          <AppText variant="bodySmall" color="secondary">
            Local encrypted database and draft checks. Synthetic references only; nothing is sent.
          </AppText>
          <DbDevEntry />
        </DevOnly>

        <DevOnly testID="dev-tools-group-corrections">
          <AppText variant="headingSubsection">Review requests</AppText>
          <AppText variant="bodySmall" color="secondary">
            Controls for the labelled fake corrections service. Synthetic requests only; nothing is sent.
          </AppText>
          <CorrectionsDevEntry />
        </DevOnly>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing[16] },
  group: { gap: spacing[8] },
});
