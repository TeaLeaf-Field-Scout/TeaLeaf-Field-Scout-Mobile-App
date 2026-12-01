import React, { useEffect, useRef } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { borderWidth, colors, elevation, radius, semanticSpacing, spacing } from '../../theme';
import { Button } from '../buttons/Button';
import { AppText } from '../common/AppText';

export interface ConfirmDialogProps {
  visible: boolean;
  /** All texts are already translated by the caller. */
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  testID: string;
}

/**
 * A confirmation of a destructive action, in the app's approved pattern (`RemovePhotoDialog`, `DiscardObservationDialog`):
 * a centred card on a scrim with stacked full-width actions. The scrim, the cancel button and Android Back all cancel.
 * `onConfirm` runs once per opening.
 */
export function ConfirmDialog({ visible, title, body, confirmLabel, cancelLabel, onConfirm, onCancel, testID }: ConfirmDialogProps) {
  const confirmed = useRef(false);
  useEffect(() => {
    if (visible) confirmed.current = false;
  }, [visible]);

  const confirm = () => {
    if (confirmed.current) return;
    confirmed.current = true;
    onConfirm();
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onCancel} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root} testID={testID}>
        <Pressable testID={`${testID}-scrim`} accessibilityRole="button" accessibilityLabel={cancelLabel} onPress={onCancel} style={styles.scrim} />
        <View accessibilityViewIsModal style={styles.card}>
          <AppText variant="headingSubsection" accessibilityRole="header" testID={`${testID}-title`}>
            {title}
          </AppText>
          <AppText variant="bodyDefault" color="secondary" testID={`${testID}-body`}>
            {body}
          </AppText>
          <View style={styles.actions}>
            <Button testID={`${testID}-confirm`} variant="destructive" label={confirmLabel} fullWidth onPress={confirm} />
            <Button testID={`${testID}-cancel`} variant="secondary" label={cancelLabel} fullWidth onPress={onCancel} />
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
