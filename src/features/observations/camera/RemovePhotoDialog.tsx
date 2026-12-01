import React, { useEffect, useRef } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { borderWidth, colors, elevation, radius, semanticSpacing, spacing } from '../../../theme';
import type { RemovalKind } from './capturedPhotosModel';

/**
 * The "Remove this photo?" confirmation (Camera module, phase C6.7; Figma "Photo Preview / Remove confirmation (3 photos)"
 * and "(last photo)"). A centred card on a scrim with stacked full-width actions: "Remove photo" (destructive) on top and
 * "Keep photo" below. It is FEATURE-LOCAL on purpose (no shared design-system component is added in this phase); its look
 * follows the app's existing confirmation dialog.
 *
 * It only asks: it removes nothing itself. `onConfirm` is called once per opening (a second press while the first is being
 * handled is ignored, set at once before React re-renders); the scrim, "Keep photo" and the Android Back button all cancel.
 * The wording differs for the LAST photo, because removing it opens the camera empty.
 */
export interface RemovePhotoDialogProps {
  visible: boolean;
  /** `last` when the photo is the only one: the body then says the camera will open empty. */
  kind: RemovalKind;
  onConfirm: () => void;
  onCancel: () => void;
  /** Replaces the observation wording, already translated (a Task's photos). */
  body?: string;
  testID?: string;
}

export function RemovePhotoDialog({ visible, kind, onConfirm, onCancel, body, testID = 'remove-photo-dialog' }: RemovePhotoDialogProps) {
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
          accessibilityLabel={t('photoPreview.removeDialog.keep')}
          onPress={onCancel}
          style={styles.scrim}
        />
        <View accessibilityViewIsModal style={styles.card}>
          <AppText variant="headingSubsection" accessibilityRole="header" testID={`${testID}-title`}>
            {t('photoPreview.removeDialog.title')}
          </AppText>
          <AppText variant="bodyDefault" color="secondary" testID={`${testID}-body`}>
            {body ?? t(kind === 'last' ? 'photoPreview.removeDialog.bodyLast' : 'photoPreview.removeDialog.body')}
          </AppText>
          <View style={styles.actions}>
            <Button testID={`${testID}-confirm`} variant="destructive" label={t('photoPreview.removeDialog.confirm')} fullWidth onPress={confirm} />
            <Button testID={`${testID}-cancel`} variant="secondary" label={t('photoPreview.removeDialog.keep')} fullWidth onPress={onCancel} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing[32] },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay.scrim },
  // Figma dialog: 24 dp padding, 16 dp gap, 16 dp radius, 1 dp border, overlay shadow.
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
