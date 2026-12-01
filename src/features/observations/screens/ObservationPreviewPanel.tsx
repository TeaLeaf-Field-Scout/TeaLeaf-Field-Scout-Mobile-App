import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { ChoiceChipGroup } from '../../../components/selection/ChoiceChipGroup';
import { borderWidth, colors, radius, spacing } from '../../../theme';
import {
  SAMPLE_OBSERVATION_SCENARIOS,
  getObservationPreviewScenario,
  isObservationPreviewAllowed,
  setObservationPreviewScenario,
} from '../mock/sampleObservations';
import type { SampleObservationScenario } from '../mock/sampleObservations';

/**
 * DEVELOPMENT ONLY. A compact, collapsible developer tool that lets a developer
 * see every Observation History state on a device with the existing sample data.
 * It is NOT a user feature: its text is not translated, and it looks like a
 * developer tool (dashed amber frame, "DEV" label) so nobody mistakes it for one.
 *
 * HOW IT IS KEPT OUT OF PRODUCTION: nothing imports this file at the top of a
 * module. `ObservationHistoryScreen` loads it with a `require` inside an
 * `__DEV__ ? ... : null` check, so a release bundle (where Metro folds `__DEV__`
 * to false) contains neither this panel nor the sample data it imports. As a
 * second line of defence the panel renders nothing unless
 * `isObservationPreviewAllowed()`, which is false outside development and also
 * while any real source is registered.
 *
 * It only calls `setObservationPreviewScenario`, which registers the sample set
 * through the existing registry (or restores the `unavailable` default), and then
 * tells the screen to `reload` through the existing hook, so no earlier answer
 * stays on screen. It stores nothing and touches no storage, network or global
 * state.
 */

const LABELS: Record<SampleObservationScenario, string> = {
  loaded: 'Loaded',
  empty: 'Empty',
  cached: 'Cached',
  error: 'Error',
  unavailable: 'Unavailable',
};

export interface ObservationPreviewPanelProps {
  /** Asks the screen to request its data again (the hook's `reload`). */
  onScenarioChanged: () => void;
}

export function ObservationPreviewPanel({ onScenarioChanged }: ObservationPreviewPanelProps) {
  const [open, setOpen] = useState(false);
  const [scenario, setScenario] = useState<SampleObservationScenario>(getObservationPreviewScenario());

  if (!isObservationPreviewAllowed()) {
    return null;
  }

  const choose = (next: string) => {
    const chosen = next as SampleObservationScenario;
    if (setObservationPreviewScenario(chosen)) {
      setScenario(chosen);
      onScenarioChanged();
    }
  };

  return (
    <View testID="observation-preview-panel" style={styles.panel}>
      <Pressable
        testID="observation-preview-toggle"
        accessibilityRole="button"
        accessibilityLabel="Developer preview of sample data"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(value => !value)}
        style={styles.header}
      >
        <AppText variant="labelField" style={styles.tag}>
          DEV
        </AppText>
        <AppText variant="bodySmall" color="secondary" style={styles.title}>
          Preview sample data · {LABELS[scenario]}
        </AppText>
        <View style={open ? styles.chevronOpen : undefined}>
          <Icon name="chevron-down" size="md" color={colors.status.warning} />
        </View>
      </Pressable>
      {open ? (
        <View testID="observation-preview-body" style={styles.body}>
          <AppText variant="caption" color="secondary">
            Developer tool. Sample data only: nothing is saved or sent, and it is not in release builds.
          </AppText>
          <ChoiceChipGroup
            testID="observation-preview-scenarios"
            accessibilityLabel="Preview scenario"
            options={SAMPLE_OBSERVATION_SCENARIOS.map(value => ({ value, label: LABELS[value] }))}
            value={scenario}
            onValueChange={choose}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // A developer tool, deliberately unlike the user-facing cards: dashed amber frame.
  panel: {
    borderWidth: borderWidth.default,
    borderStyle: 'dashed',
    borderColor: colors.status.warning,
    borderRadius: radius.control,
    backgroundColor: colors.status.warningSurface,
  },
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[8],
    paddingHorizontal: spacing[12],
  },
  tag: { color: colors.status.warning },
  title: { flex: 1, minWidth: 0 },
  chevronOpen: { transform: [{ rotate: '180deg' }] },
  body: { gap: spacing[8], paddingHorizontal: spacing[12], paddingBottom: spacing[12] },
});
