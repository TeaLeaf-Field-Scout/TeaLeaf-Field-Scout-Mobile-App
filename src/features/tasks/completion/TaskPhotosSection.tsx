import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import type { RootStackParamList } from '../../../navigation/types';
import { borderWidth, colors, radius, spacing } from '../../../theme';
import { RemovePhotoDialog } from '../../observations/camera/RemovePhotoDialog';
import type { PhotoRule } from './completionRules';
import { removeTaskPhoto, taskPhotoCap, useTaskPhotos } from '../../observations/camera/taskPhotos';

/** The photos of a Task completion: take (in-app camera), retake and remove. No quality check and no location. */
export function TaskPhotosSection({ rule, error }: { rule: Extract<PhotoRule, { kind: 'required' | 'optional' }>; error?: string }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const state = useTaskPhotos();
  const [removing, setRemoving] = useState<string | null>(null);
  const photos = state.kind === 'active' ? state.session.photos.items : [];
  const cap = taskPhotoCap();
  const full = photos.length >= cap;

  const openCamera = (retakePhotoId?: string) =>
    navigation.navigate('Camera', { mode: 'normal', forTask: true, ...(retakePhotoId ? { retakePhotoId } : null) });

  return (
    <View testID="complete-task-photos" style={styles.group}>
      <AppText variant="headingCard" accessibilityRole="header">
        {t('tasks.complete.photosTitle')}
      </AppText>
      <AppText variant="bodyDefault" testID="complete-task-photos-count">
        {rule.kind === 'required'
          ? t('tasks.complete.photosRequired', { done: photos.length, min: rule.minimum })
          : t('tasks.complete.photosOptional', { count: photos.length })}
      </AppText>
      {photos.map((photo, index) => {
        const label = t('tasks.complete.photoLabel', { number: index + 1 });
        return (
          <View key={photo.id} testID={`complete-task-photo-${index}`} style={styles.item}>
            <Image source={{ uri: photo.uri }} style={styles.thumbnail} accessible accessibilityLabel={label} />
            <View style={styles.itemBody}>
              <AppText variant="bodyDefault">{label}</AppText>
              <Button
                testID={`complete-task-photo-retake-${index}`}
                variant="secondary"
                label={t('tasks.complete.retake')}
                accessibilityLabel={`${t('tasks.complete.retake')}: ${label}`}
                onPress={() => openCamera(photo.id)}
              />
              <Button
                testID={`complete-task-photo-remove-${index}`}
                variant="tertiary"
                label={t('tasks.complete.remove')}
                accessibilityLabel={`${t('tasks.complete.remove')}: ${label}`}
                onPress={() => setRemoving(photo.id)}
              />
            </View>
          </View>
        );
      })}
      <Button
        testID="complete-task-take-photo"
        variant="secondary"
        icon="camera"
        label={t('tasks.complete.takePhoto')}
        disabled={full}
        fullWidth
        onPress={() => openCamera()}
      />
      {full ? (
        <AppText variant="bodyDefault" color="secondary" testID="complete-task-photos-max">
          {t('capture.photosMax', { max: cap })}
        </AppText>
      ) : null}
      {error ? <InlineMessage testID="complete-task-photos-error" tone="error" title={error} /> : null}
      <RemovePhotoDialog
        visible={removing !== null}
        kind="other"
        body={t('tasks.complete.removeBody')}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing !== null) {
            removeTaskPhoto(removing).catch(() => undefined);
          }
          setRemoving(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing[12] },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[12] },
  thumbnail: {
    width: 96,
    height: 96,
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surface,
  },
  itemBody: { flex: 1, minWidth: 0, gap: spacing[4], alignItems: 'flex-start' },
});
