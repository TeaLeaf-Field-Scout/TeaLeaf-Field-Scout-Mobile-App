import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { AppBar } from '../../../components/navigation/AppBar';
import { colors, radius, spacing } from '../../../theme';

/**
 * The three full-screen camera states from the approved Figma (v2.0, page 11), drawn with the design
 * system (App Bar, Button, tokens): "Camera access is off", "Camera unavailable" and "Photo couldn't be
 * saved". Each has an App Bar with Back, so the worker can always leave.
 *
 * "Save draft and exit" is in the Figma, but draft saving does not exist yet (pending). The button is
 * drawn ONLY when the owner passes a handler, so nothing pretends to save a draft.
 *
 * The Figma's small note "Photos and draft details are shown in this record." is NOT drawn: it refers to
 * drafts that do not exist yet.
 */

interface LayoutProps {
  testID: string;
  title: string;
  body: string;
  note?: string;
  onBack: () => void;
  children: React.ReactNode;
}

function StateLayout({ testID, title, body, note, onBack, children }: LayoutProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View testID={testID} style={styles.root}>
      <AppBar title={t('camera.title')} onBack={onBack} backLabel={t('nav.back')} testID={`${testID}-appbar`} />
      <View style={styles.content}>
        <View style={styles.iconCircle}>
          <Icon name="camera" size="xl" color={colors.status.warning} />
        </View>
        <AppText variant="headingSection" style={styles.centerText} accessibilityRole="header">
          {title}
        </AppText>
        <AppText variant="bodyDefault" color="secondary" style={styles.centerText}>
          {body}
        </AppText>
        {note ? (
          <AppText variant="bodySmall" color="muted" style={styles.note}>
            {note}
          </AppText>
        ) : null}
      </View>
      <View style={[styles.footer, { paddingBottom: spacing[16] + insets.bottom }]}>{children}</View>
    </View>
  );
}

export interface CameraAccessOffViewProps {
  /** False when the system prompt can no longer be shown: only the device Settings can help. */
  canAllow: boolean;
  /** True while the system prompt is open. */
  requesting: boolean;
  onAllow: () => void;
  onOpenSettings: () => void;
  onBack: () => void;
  onSaveDraftAndExit?: () => void;
}

export function CameraAccessOffView({ canAllow, requesting, onAllow, onOpenSettings, onBack, onSaveDraftAndExit }: CameraAccessOffViewProps) {
  const { t } = useTranslation();
  return (
    <StateLayout testID="camera-access-off" title={t('camera.accessOff.title')} body={t('camera.accessOff.body')} note={t('camera.accessOff.note')} onBack={onBack}>
      {canAllow ? <Button testID="camera-allow" label={t('camera.accessOff.allow')} fullWidth disabled={requesting} onPress={onAllow} /> : null}
      <Button
        testID="camera-open-settings"
        variant={canAllow ? 'secondary' : 'primary'}
        label={t('camera.accessOff.openSettings')}
        fullWidth
        onPress={onOpenSettings}
      />
      {onSaveDraftAndExit ? <Button testID="camera-save-draft" variant="tertiary" label={t('camera.saveDraftAndExit')} fullWidth onPress={onSaveDraftAndExit} /> : null}
    </StateLayout>
  );
}

export interface CameraUnavailableViewProps {
  /** False when a retry cannot help (the camera library is not part of this build). */
  canRetry: boolean;
  /** True when the library itself could not be loaded, so the usual "in use by another app" text would be wrong. */
  nativeMissing: boolean;
  onTryAgain: () => void;
  onBack: () => void;
  onSaveDraftAndExit?: () => void;
}

export function CameraUnavailableView({ canRetry, nativeMissing, onTryAgain, onBack, onSaveDraftAndExit }: CameraUnavailableViewProps) {
  const { t } = useTranslation();
  return (
    <StateLayout
      testID="camera-unavailable"
      title={t('camera.unavailable.title')}
      body={nativeMissing ? t('camera.unavailable.notInBuild') : t('camera.unavailable.body')}
      onBack={onBack}>
      {canRetry ? <Button testID="camera-try-again" label={t('camera.unavailable.tryAgain')} fullWidth onPress={onTryAgain} /> : null}
      {onSaveDraftAndExit ? <Button testID="camera-save-draft" variant="tertiary" label={t('camera.saveDraftAndExit')} fullWidth onPress={onSaveDraftAndExit} /> : null}
    </StateLayout>
  );
}

export interface PhotoSaveFailedViewProps {
  onRetake: () => void;
  onBackToPhotos: () => void;
  onBack: () => void;
}

export function PhotoSaveFailedView({ onRetake, onBackToPhotos, onBack }: PhotoSaveFailedViewProps) {
  const { t } = useTranslation();
  return (
    <StateLayout testID="camera-save-failed" title={t('camera.saveFailed.title')} body={t('camera.saveFailed.body')} onBack={onBack}>
      <Button testID="camera-retake" label={t('camera.saveFailed.retake')} fullWidth onPress={onRetake} />
      <Button testID="camera-back-to-photos" variant="tertiary" label={t('camera.saveFailed.backToPhotos')} fullWidth onPress={onBackToPhotos} />
    </StateLayout>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background.canvas },
  content: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: spacing[16], paddingTop: spacing[32], gap: spacing[12] },
  iconCircle: {
    width: spacing[64] + spacing[8],
    height: spacing[64] + spacing[8],
    borderRadius: radius.full,
    backgroundColor: colors.status.warningSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerText: { textAlign: 'center' },
  note: { textAlign: 'center', alignSelf: 'stretch' },
  footer: { paddingHorizontal: spacing[16], paddingTop: spacing[12], paddingBottom: spacing[16], gap: spacing[8] },
});
