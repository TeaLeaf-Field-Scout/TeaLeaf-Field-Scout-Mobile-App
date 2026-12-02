import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import type { RootStackParamList } from '../../../navigation/types';
import { borderWidth, colors, radius, spacing } from '../../../theme';
import { RemovePhotoDialog } from '../../observations/camera/RemovePhotoDialog';
import { removeRevisionPhoto, revisionPhotoCap, useRevisionPhotos } from '../../observations/camera/revisionPhotos';
import { photoRequirementFor } from '../../../app/config/photoPolicy';
import { canReplace, keepOriginal, keptOriginals, newPhotoRoom, removeOriginal, setPendingReplace } from '../reviseDraft';
import type { ReviseDraft } from '../reviseDraft';

type Pending = { kind: 'original' | 'new'; id: string } | null;

/**
 * The photos of a revision (Batch 8; contract 8.11, 8.16 to 8.18). The ORIGINAL photos are server evidence with no file on this
 * phone: each is shown as a labelled tile, never deleted, and the revision only decides whether it is kept, replaced by a NEW photo
 * (new id) or, in the whole-set mode, left out. A request that names its images lets the worker replace only those.
 * The new photos come from the in-app camera (`forRevision`), with no quality check and no location.
 */
export function RevisionPhotosSection({ draft, targetPhotoIds }: { draft: ReviseDraft; targetPhotoIds?: readonly string[] }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const state = useRevisionPhotos();
  const [pending, setPending] = useState<Pending>(null);
  const added = state.kind === 'active' ? state.session.photos.items : [];
  const replacementIds = new Set(Object.values(draft.replacedBy));
  const additions = added.filter(photo => !replacementIds.has(photo.id));
  const whole = draft.editable.photos === 'whole';
  const room = newPhotoRoom(draft);
  const full = added.length >= revisionPhotoCap() || room === 0;
  // Replacing an original frees its place, so a replacement fits one photo later than an addition does.
  const replaceFull = added.length >= photoRequirementFor().max - (keptOriginals(draft).length - 1);

  const openCamera = (retakePhotoId?: string) =>
    navigation.navigate('Camera', { mode: 'normal', forRevision: true, ...(retakePhotoId ? { retakePhotoId } : null) });
  const replace = (originalId: string) => {
    setPendingReplace(originalId);
    openCamera();
  };
  const add = () => {
    setPendingReplace(null);
    openCamera();
  };

  return (
    <View testID="revise-photos" style={styles.group}>
      <AppText variant="headingCard" color="primary" accessibilityRole="header">
        {t('corrections.photos.title')}
      </AppText>
      <AppText variant="bodySmall" color="secondary" testID="revise-photos-note">
        {t('corrections.photos.originalNote')}
      </AppText>
      {!whole ? (
        <AppText variant="bodySmall" color="secondary" testID="revise-photos-named">
          {t('corrections.photos.namedHint')}
        </AppText>
      ) : null}

      {draft.original.photos.map((photo, index) => {
        const label = t('corrections.photos.originalLabel', { number: index + 1 });
        const replacedBy = draft.replacedBy[photo.id];
        const removed = draft.removed.includes(photo.id);
        const flagged = (targetPhotoIds ?? []).includes(photo.id);
        const newPhoto = replacedBy ? added.find(item => item.id === replacedBy) : undefined;
        return (
          <View key={photo.id} testID={`revise-photo-${photo.id}`} style={styles.item}>
            <View style={styles.thumbnail} accessible accessibilityLabel={label}>
              {newPhoto ? <Image source={{ uri: newPhoto.uri }} style={styles.image} accessibilityLabel={t('corrections.photos.replacedBy')} /> : <Icon name="image" color={colors.text.muted} />}
            </View>
            <View style={styles.itemBody}>
              <AppText variant="bodyDefault">{label}</AppText>
              {flagged ? (
                <AppText variant="bodySmall" color="secondary" testID={`revise-photo-${photo.id}-flagged`}>
                  {t('corrections.photos.flagged')}
                </AppText>
              ) : null}
              {replacedBy ? (
                <>
                  <AppText variant="bodySmall" color="secondary" testID={`revise-photo-${photo.id}-state`}>
                    {t('corrections.photos.replacedBy')}
                  </AppText>
                  <Button
                    testID={`revise-photo-${photo.id}-retake`}
                    variant="secondary"
                    label={t('corrections.photos.retake')}
                    accessibilityLabel={`${t('corrections.photos.retake')}: ${label}`}
                    onPress={() => openCamera(replacedBy)}
                  />
                  <Button
                    testID={`revise-photo-${photo.id}-undo`}
                    variant="tertiary"
                    label={t('corrections.photos.undo')}
                    accessibilityLabel={`${t('corrections.photos.undo')}: ${label}`}
                    onPress={() => setPending({ kind: 'new', id: replacedBy })}
                  />
                </>
              ) : removed ? (
                <>
                  <AppText variant="bodySmall" color="secondary" testID={`revise-photo-${photo.id}-state`}>
                    {t('corrections.photos.removed')}
                  </AppText>
                  <Button
                    testID={`revise-photo-${photo.id}-keep`}
                    variant="secondary"
                    label={t('corrections.photos.keep')}
                    accessibilityLabel={`${t('corrections.photos.keep')}: ${label}`}
                    onPress={() => keepOriginal(photo.id)}
                  />
                </>
              ) : (
                <>
                  {canReplace(draft, photo.id, targetPhotoIds) ? (
                    <Button
                      testID={`revise-photo-${photo.id}-replace`}
                      variant="secondary"
                      icon="camera"
                      label={t('corrections.photos.replace')}
                      accessibilityLabel={`${t('corrections.photos.replace')}: ${label}`}
                      disabled={replaceFull}
                      onPress={() => replace(photo.id)}
                    />
                  ) : null}
                  {whole ? (
                    <Button
                      testID={`revise-photo-${photo.id}-remove`}
                      variant="tertiary"
                      label={t('corrections.photos.remove')}
                      accessibilityLabel={`${t('corrections.photos.remove')}: ${label}`}
                      onPress={() => setPending({ kind: 'original', id: photo.id })}
                    />
                  ) : null}
                </>
              )}
            </View>
          </View>
        );
      })}

      {additions.map((photo, index) => {
        const label = t('corrections.photos.addedLabel', { number: index + 1 });
        return (
          <View key={photo.id} testID={`revise-new-photo-${index}`} style={styles.item}>
            <View style={styles.thumbnail}>
              <Image source={{ uri: photo.uri }} style={styles.image} accessible accessibilityLabel={label} />
            </View>
            <View style={styles.itemBody}>
              <AppText variant="bodyDefault">{label}</AppText>
              <Button
                testID={`revise-new-photo-${index}-retake`}
                variant="secondary"
                label={t('corrections.photos.retake')}
                accessibilityLabel={`${t('corrections.photos.retake')}: ${label}`}
                onPress={() => openCamera(photo.id)}
              />
              <Button
                testID={`revise-new-photo-${index}-remove`}
                variant="tertiary"
                label={t('corrections.photos.removeNew')}
                accessibilityLabel={`${t('corrections.photos.removeNew')}: ${label}`}
                onPress={() => setPending({ kind: 'new', id: photo.id })}
              />
            </View>
          </View>
        );
      })}

      {whole ? (
        <>
          <Button testID="revise-add-photo" variant="secondary" icon="camera" label={t('corrections.photos.add')} disabled={full} fullWidth onPress={add} />
          {full ? (
            <InlineMessage testID="revise-photos-max" tone="info" title={t('capture.photosMax', { max: photoRequirementFor().max })} />
          ) : null}
        </>
      ) : null}

      <RemovePhotoDialog
        visible={pending !== null}
        kind="other"
        body={t(pending?.kind === 'original' ? 'corrections.photos.removeOriginalBody' : 'corrections.photos.removeNewBody')}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending?.kind === 'original') removeOriginal(pending.id);
          if (pending?.kind === 'new') removeRevisionPhoto(pending.id).catch(() => undefined);
          setPending(null);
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
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  itemBody: { flex: 1, minWidth: 0, gap: spacing[4], alignItems: 'flex-start' },
});
