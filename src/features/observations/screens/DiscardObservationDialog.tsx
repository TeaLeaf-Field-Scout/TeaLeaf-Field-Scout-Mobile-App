import React, { useEffect, useRef } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { borderWidth, colors, elevation, radius, semanticSpacing, spacing } from '../../../theme';

/**
 * The "Discard this observation?" confirmation, shared by every place that can discard an observation (the Capture tab and the
 * Review step). It follows the app's approved confirmation pattern (`RemovePhotoDialog`, `LogoutDialog`): a centred card on a
 * scrim with stacked full-width actions. There is no Figma frame for this exact dialog; the approved pattern is reused.
 *
 * It only asks and removes nothing itself. "Keep observation", the scrim and the Android Back button all call `onCancel`, which
 * leaves the session, its entries and its staged photos exactly as they were. `onConfirm` runs once per opening: a second press
 * while the first is being handled is ignored (a ref is set at once, before React re-renders).
 */
export interface DiscardObservationDialogProps {
  visible: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Other words for the same confirmation (the Drafts screens use it for "Discard this draft?"). Default: the observation wording. */
  strings?: { title: string; body: string; confirm: string; keep: string };
  testID?: string;
}

export function DiscardObservationDialog({ visible, onConfirm, onCancel, strings, testID = 'discard-dialog' }: DiscardObservationDialogProps) {
  const { t } = useTranslation();
  const confirmed = useRef(false);

  // A dialog that is opened again starts clean.
  useEffect(() => {
    if (visible) {
      confirmed.current = false;
    }
  }, [visible]);

  const confirm = () => {
    if (confirmed.current) {
      return;
    }
    confirmed.current = true;
    onConfirm();
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onCancel} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root} testID={testID}>
        <Pressable
          testID={`${testID}-scrim`}
          accessibilityRole="button"
          accessibilityLabel={strings?.keep ?? t('capture.discardDialog.keep')}
          onPress={onCancel}
          style={styles.scrim}
        />
        <View accessibilityViewIsModal style={styles.card}>
          <AppText variant="headingSubsection" accessibilityRole="header" testID={`${testID}-title`}>
            {strings?.title ?? t('capture.discardDialog.title')}
          </AppText>
          <AppText variant="bodyDefault" color="secondary" testID={`${testID}-body`}>
            {strings?.body ?? t('capture.discardDialog.body')}
          </AppText>
          <View style={styles.actions}>
            <Button testID={`${testID}-confirm`} variant="destructive" label={strings?.confirm ?? t('capture.discardDialog.confirm')} fullWidth onPress={confirm} />
            <Button testID={`${testID}-cancel`} variant="secondary" label={strings?.keep ?? t('capture.discardDialog.keep')} fullWidth onPress={onCancel} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing[32] },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay.scrim },
  card: {
    gap: semanticSpacing.screenMargin,
    padding: spacing[24],
    borderRadius: radius.dialog,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
    boxShadow: [elevation.overlay],
  },
  actions: { gap: spacing[8] },
});
