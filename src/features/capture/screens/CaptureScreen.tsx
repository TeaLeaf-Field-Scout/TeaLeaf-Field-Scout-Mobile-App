import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { CollapsibleDetails } from '../../../components/disclosure/CollapsibleDetails';
import { InfoSheet } from '../../../components/disclosure/InfoSheet';
import { AppScreen } from '../../../components/navigation/AppScreen';
import type { RootStackParamList } from '../../../navigation/types';
import { spacing } from '../../../theme';
import { CAPTURE_STEPS } from '../../observations/capture/session';
import {
  discardCaptureSession,
  useCaptureState,
} from '../../observations/capture/useCaptureSession';
import {
  CaptureStepper,
  NotSavedNotice,
  beginObservation,
  useCaptureStepSync,
} from '../../observations/screens/captureWizard';
import { DiscardObservationDialog } from '../../observations/screens/DiscardObservationDialog';
import { ProfileCard } from '../../profile/components/ProfileCard';

/**
 * Capture tab: the Start of an observation (Figma "Observation / Start").
 *
 * An independent observation is a SUSPECTED tea-leaf disease observation (not a diagnosis),
 * and opens Specialized Tea Leaf Capture only: there is no
 * capture-mode choice here (Normal Capture belongs to assigned Field Work Tasks,
 * which are not built). "Start observation" begins an IN-MEMORY session (the F3.1
 * foundation) and opens the existing `CaptureLocation` route. If a session is
 * already in progress the tab offers to continue it at its current step, or to
 * discard it, instead of starting a second one.
 *
 * LAYOUT. Purpose (its explanation behind the information button), "Not saved yet", then the primary action (Start, or
 * Continue / Discard). The six steps open in place under "How an observation works".
 *
 * HONESTY. An observation here is not saved and not submitted: the session lives
 * in memory and is gone when the app closes. The Figma banner "Saved as you go"
 * describes a capability that does not exist yet, so it is NOT used; a "Not saved"
 * notice says what is true instead. The Figma scope summary is not shown (the
 * scope belongs to the Home data source and is not part of this phase).
 */
export function CaptureScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const state = useCaptureState();
  const [discardOpen, setDiscardOpen] = useState(false);
  useCaptureStepSync('start');

  const session = state.kind === 'active' ? state.session : null;

  const start = () => beginObservation(navigation);
  const resume = () => beginObservation(navigation);

  const rows = CAPTURE_STEPS.map((step, index) => ({
    testID: `capture-step-${step}`,
    label: `${index + 1}. ${t(`capture.steps.${step}`)}`,
    value: t(`capture.stepHints.${step}`),
  }));

  return (
    <AppScreen title={t('tabs.capture')}>
      <CaptureStepper step="start" />
      {/* The approved purpose of an independent observation, then what that means. */}
      <View style={styles.purpose}>
        <AppText variant="headingSubsection" testID="capture-purpose" style={styles.purposeText}>
          {t('capture.purpose')}
        </AppText>
        <InfoSheet testID="capture-purpose-info" title={t('capture.purposeInfo')} triggerLabel={t('capture.purposeInfo')} closeLabel={t('capture.infoClose')}>
          <AppText variant="bodyDefault" testID="capture-purpose-detail">
            {t('capture.purposeDetail')}
          </AppText>
        </InfoSheet>
      </View>
      <NotSavedNotice />
      {session ? (
        <>
          <Button testID="capture-continue" icon="camera" label={t('capture.continue')} fullWidth onPress={resume} />
          <Button
            testID="capture-discard"
            variant="secondary"
            label={t('capture.discard')}
            fullWidth
            onPress={() => setDiscardOpen(true)}
          />
          <DiscardObservationDialog
            visible={discardOpen}
            onCancel={() => setDiscardOpen(false)}
            onConfirm={() => {
              discardCaptureSession();
              setDiscardOpen(false);
            }}
          />
        </>
      ) : (
        <Button testID="capture-start" icon="camera" label={t('capture.start')} variant="primary" fullWidth onPress={start} />
      )}
      <CollapsibleDetails testID="capture-how-it-works" label={t('capture.howItWorks')}>
        <ProfileCard testID="capture-what-youll-do" title={t('capture.whatYoullDo')} rows={rows} />
      </CollapsibleDetails>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  purpose: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  purposeText: { flex: 1, minWidth: 0 },
});
