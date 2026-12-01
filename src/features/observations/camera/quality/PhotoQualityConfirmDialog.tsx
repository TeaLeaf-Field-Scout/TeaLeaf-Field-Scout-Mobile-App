import React, { useEffect, useRef } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../../components/buttons/Button';
import { AppText } from '../../../../components/common/AppText';
import { borderWidth, colors, elevation, radius, semanticSpacing, spacing } from '../../../../theme';

/**
 * The explicit confirmation a photo needs before it is kept despite its check result (Step 3, Image Quality Check):
 * - `override`: the photo FAILED the check and the worker wants to keep it;
 * - `acknowledge`: the check did NOT RUN (Unable to Check) and the worker wants to continue without it.
 * FEATURE-LOCAL, like `RemovePhotoDialog`, and built the same way: it only asks. `onConfirm` is called once per opening, and
 * the scrim, "Go back" and the Android Back button all cancel. Neither choice deletes or edits the photo.
 */
export type QualityConfirmKind = 'override' | 'acknowledge';

export interface PhotoQualityConfirmDialogProps {
  visible: boolean;
  kind: QualityConfirmKind;
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
}

export function PhotoQualityConfirmDialog({ visible, kind, onConfirm, onCancel, testID = 'photo-quality-confirm' }: PhotoQualityConfirmDialogProps) {
  const { t } = useTranslation();
  const confirmed = useRef(false);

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
          accessibilityLabel={t(`photoQuality.confirm.${kind}.cancel`)}
          onPress={onCancel}
          style={styles.scrim}
        />
        <View accessibilityViewIsModal style={styles.card}>
          <AppText variant="headingSubsection" accessibilityRole="header" testID={`${testID}-title`}>
            {t(`photoQuality.confirm.${kind}.title`)}
          </AppText>
          <AppText variant="bodyDefault" color="secondary" testID={`${testID}-body`}>
            {t(`photoQuality.confirm.${kind}.body`)}
          </AppText>
          <View style={styles.actions}>
            <Button testID={`${testID}-confirm`} variant="primary" label={t(`photoQuality.confirm.${kind}.confirm`)} fullWidth onPress={confirm} />
            <Button testID={`${testID}-cancel`} variant="secondary" label={t(`photoQuality.confirm.${kind}.cancel`)} fullWidth onPress={onCancel} />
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
