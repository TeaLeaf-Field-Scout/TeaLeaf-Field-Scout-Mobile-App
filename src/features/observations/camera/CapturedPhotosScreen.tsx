import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { InfoSheet } from '../../../components/disclosure/InfoSheet';
import { Icon } from '../../../components/common/Icon';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppBar } from '../../../components/navigation/AppBar';
import { borderWidth, colors, radius, spacing } from '../../../theme';
import { AuthLayout } from '../../auth/components/AuthLayout';
import { HomeEmptyState } from '../../home/components/HomeEmptyState';
import { CaptureStepper, NoCaptureSession } from '../screens/captureWizard';
import { CameraGlyph } from './cameraIcons';
import { clampIndex, nextIndex, pagerState, previousIndex, removalKind } from './capturedPhotosModel';
import type { ReviewPhoto, Selection } from './capturedPhotosModel';
import { PhotoFullScreenViewer } from './PhotoFullScreenViewer';
import { RemovePhotoDialog } from './RemovePhotoDialog';

/**
 * The "Captured photos (n)" screen (Camera module, phase C6.7; Figma "Photo Preview / ..." frames): the worker reviews the
 * photos of the CURRENT observation, one large and a strip of thumbnails, and can Retake or Remove the selected photo, add
 * more photos, or go back.
 *
 * PRESENTATIONAL. It receives the photos and the selection as props and calls back; it never reads the observation session,
 * never navigates and never deletes anything (the route does, see `CapturedPhotosRoute`). It owns only what is local to the
 * screen: whether the removal confirmation is open, and which photo files failed to load.
 *
 * DISPLAY RULES (decisions of 2026-11-20/21)
 * - The photos are shown AS STORED: no rotation, flip or other transform is applied, and the JPEG files are never touched.
 *   Whether the device shows them upright (the saved orientation is recorded in the photo metadata, not applied) is
 *   UNVERIFIED and needs a physical-device check (roadmap R10); it is the first screen that renders the saved files.
 * - The large preview uses `contain`: the WHOLE photo is shown, never cropped (it is evidence of a leaf). Thumbnails use
 *   `cover`. Both ask the image system for a DOWNSCALED decode (`resizeMethod="resize"`), so a long list does not hold full
 *   resolution bitmaps; only the selected photo is shown large.
 * - A photo file that cannot be shown gets a "Photo unavailable" placeholder (large and thumbnail); other photos are
 *   unaffected and nothing crashes.
 * - The capture mode label is "Specialized Capture": the observation wizard is the only entry and uses that mode.
 * - "Check quality" (Step 3, Image Quality Check) starts the technical photo check through `onCheckQuality`; the route owns the
 *   check, the progress view and the review. It is disabled only while an action (a removal) is running, and above it the
 *   screen says how many photos are already reviewed.
 * - Any number of photos is shown (the thumbnail strip scrolls and is virtualised); at `maxPhotos` "Add more" is disabled
 *   and says why.
 * - FULL SCREEN (C6.8): a small expand icon on the large photo opens the selected photo in a read-only full-screen viewer
 *   (`PhotoFullScreenViewer`). Opening or closing it changes nothing: the selection and the photo files stay as they are.
 */
export interface CapturedPhotosScreenProps {
  photos: readonly ReviewPhoto[];
  selection: Selection;
  /** An action (a removal) is running: the buttons are disabled so it cannot be repeated. */
  busy?: boolean;
  /** How many photos have finished their quality review (shown above the Check quality button). */
  reviewedCount?: number;
  /** The worker asked for the quality check of the photos. */
  onCheckQuality: () => void;
  onSelect: (index: number) => void;
  onRetake: () => void;
  /** The worker confirmed the removal of the selected photo. */
  onRemoveConfirmed: () => void;
  onAddMore: () => void;
  /** No further photo can be added once there are this many. Omit it for no limit. */
  maxPhotos?: number;
  onBack: () => void;
}

// Figma geometry (dp): photo slot 361 x 204, pager buttons 44, thumbnail tiles 72 with an 8 gap.
const SLOT_HEIGHT = 204;
const PAGER_BUTTON = 44;
const TILE = 72;
const TILE_GAP = 8;

interface PhotoImageProps {
  photo: ReviewPhoto;
  large: boolean;
  label?: string;
  onFailed: (id: string) => void;
}

/** One photo file as an Image: no transform, a downscaled decode, and a failure callback. */
function PhotoImage({ photo, large, label, onFailed }: PhotoImageProps) {
  return (
    <Image
      testID={large ? 'photo-preview-image' : undefined}
      source={{ uri: photo.uri }}
      style={large ? styles.largeImage : styles.tileImage}
      resizeMode={large ? 'contain' : 'cover'}
      resizeMethod="resize"
      accessible={large}
      accessibilityRole={large ? 'image' : undefined}
      accessibilityLabel={label}
      onError={() => onFailed(photo.id)}
    />
  );
}

export function CapturedPhotosScreen({
  photos,
  selection,
  busy = false,
  reviewedCount = 0,
  onCheckQuality,
  onSelect,
  onRetake,
  onRemoveConfirmed,
  onAddMore,
  maxPhotos,
  onBack,
}: CapturedPhotosScreenProps) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set());
  const stripRef = useRef<FlatList<ReviewPhoto>>(null);

  const count = photos.length;
  const atMaximum = maxPhotos !== undefined && count >= maxPhotos;
  // The route passes a resolved selection, but the screen never trusts an index: an out-of-range one is clamped into the
  // list (and photos with a bad index must never look like "no photos").
  const index = clampIndex(selection.index, count);
  const pager = pagerState(index, count);
  const selected = count > 0 ? photos[index] : undefined;

  const markFailed = useCallback((id: string) => {
    setFailedIds(previous => (previous.has(id) ? previous : new Set(previous).add(id)));
  }, []);

  // Keep the selected thumbnail in view (best effort: a list that cannot scroll there yet is not an error).
  useEffect(() => {
    if (count === 0) {
      return;
    }
    try {
      stripRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
    } catch {
      // not laid out yet
    }
  }, [index, count]);

  const header = <AppBar title={t('photoPreview.title', { count })} onBack={onBack} backLabel={t('nav.back')} testID="app-bar" />;

  if (selected === undefined) {
    return (
      <AuthLayout testID="photo-preview-screen" header={header}>
        <CaptureStepper step="photos" />
        <HomeEmptyState testID="photo-preview-empty" title={t('photoPreview.emptyTitle')} body={t('photoPreview.emptyBody')} />
        <Button testID="photo-preview-open-camera" label={t('photoPreview.emptyAction')} icon="camera" fullWidth onPress={onAddMore} />
      </AuthLayout>
    );
  }

  const selectedFailed = failedIds.has(selected.id);
  const pagerLabel = t('photoPreview.pager', { current: pager.current, total: pager.total });

  return (
    <AuthLayout
      testID="photo-preview-screen"
      header={header}
      footer={
        <View style={styles.footer}>
          <AppText variant="bodySmall" color="secondary" testID="photo-preview-quality-progress" accessibilityLiveRegion="polite">
            {t('photoQuality.gallery.progress', { reviewed: reviewedCount, total: count })}
          </AppText>
          <Button
            testID="photo-preview-check-quality"
            label={t('photoPreview.checkQuality')}
            fullWidth
            disabled={busy}
            accessibilityHint={t('photoQuality.gallery.checkHint')}
            onPress={onCheckQuality}
          />
        </View>
      }
    >
      <CaptureStepper step="photos" />
      <View style={styles.slot}>
        {selectedFailed ? (
          <View style={styles.unavailable} testID="photo-preview-unavailable">
            <Icon name="image" color={colors.text.inverse} />
            <AppText variant="bodyDefault" color="inverse" style={styles.centered}>
              {t('photoPreview.unavailableTitle')}
            </AppText>
            <AppText variant="bodySmall" color="inverse" style={styles.centered}>
              {t('photoPreview.unavailableBody')}
            </AppText>
          </View>
        ) : (
          <PhotoImage photo={selected} large label={t('photoPreview.imageLabel', { current: pager.current, total: pager.total })} onFailed={markFailed} />
        )}
        {!selectedFailed ? (
          <Pressable
            testID="photo-preview-fullscreen"
            accessibilityRole="button"
            accessibilityLabel={t('photoPreview.fullscreen')}
            accessibilityHint={t('photoPreview.fullscreenHint')}
            onPress={() => setViewing(true)}
            hitSlop={4}
            style={({ pressed }) => [styles.expand, pressed ? styles.expandPressed : null]}>
            <CameraGlyph name="expand" />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.pager}>
        <Pressable
          testID="photo-preview-previous"
          accessibilityRole="button"
          accessibilityLabel={t('photoPreview.previous')}
          accessibilityHint={t('photoPreview.previousHint')}
          accessibilityState={{ disabled: !pager.canPrevious }}
          disabled={!pager.canPrevious}
          onPress={() => {
            if (pager.canPrevious) onSelect(previousIndex(index, count));
          }}
          style={[styles.pagerButton, !pager.canPrevious ? styles.pagerButtonOff : null]}
        >
          <Icon name="chevron-left" color={pager.canPrevious ? colors.text.primary : colors.text.disabled} />
        </Pressable>
        <View style={styles.pagerCentre}>
          <AppText variant="labelField" testID="photo-preview-pager-label" accessibilityLiveRegion="polite" style={styles.pagerText}>
            {pagerLabel}
          </AppText>
          <InfoSheet testID="photo-preview-info" title={t('photoQuality.info')} triggerLabel={t('photoQuality.info')} closeLabel={t('capture.infoClose')}>
            <AppText variant="labelField" testID="photo-preview-mode">
              {t('photoPreview.mode')}
            </AppText>
            <AppText variant="bodyDefault" testID="photo-preview-note">
              {t('photoPreview.note')}
            </AppText>
          </InfoSheet>
        </View>
        <Pressable
          testID="photo-preview-next"
          accessibilityRole="button"
          accessibilityLabel={t('photoPreview.next')}
          accessibilityHint={t('photoPreview.nextHint')}
          accessibilityState={{ disabled: !pager.canNext }}
          disabled={!pager.canNext}
          onPress={() => {
            if (pager.canNext) onSelect(nextIndex(index, count));
          }}
          style={[styles.pagerButton, !pager.canNext ? styles.pagerButtonOff : null]}
        >
          <Icon name="chevron-right" color={pager.canNext ? colors.text.primary : colors.text.disabled} />
        </Pressable>
      </View>

      <FlatList
        ref={stripRef}
        testID="photo-preview-strip"
        horizontal
        data={photos}
        extraData={`${index}:${failedIds.size}`}
        keyExtractor={photo => photo.id}
        showsHorizontalScrollIndicator={false}
        initialNumToRender={12}
        windowSize={5}
        getItemLayout={(_data, at) => ({ length: TILE + TILE_GAP, offset: (TILE + TILE_GAP) * at, index: at })}
        onScrollToIndexFailed={() => undefined}
        ItemSeparatorComponent={Separator}
        renderItem={({ item, index: position }) => {
          const isSelected = position === index;
          return (
            <Pressable
              testID={`photo-preview-tile-${position}`}
              accessibilityRole="button"
              accessibilityLabel={t('photoPreview.tile', { current: position + 1, total: count })}
              accessibilityHint={t('photoPreview.tileHint')}
              accessibilityState={{ selected: isSelected }}
              onPress={() => onSelect(position)}
              style={[styles.tile, isSelected ? styles.tileSelected : null]}
            >
              {failedIds.has(item.id) ? <Icon name="image" color={colors.text.muted} /> : <PhotoImage photo={item} large={false} onFailed={markFailed} />}
            </Pressable>
          );
        }}
      />

      <View style={styles.actions}>
        <View style={styles.action}>
          <Button
            testID="photo-preview-retake"
            variant="secondary"
            icon="camera"
            label={t('photoPreview.retake')}
            accessibilityHint={t('photoPreview.retakeHint')}
            fullWidth
            disabled={busy}
            onPress={onRetake}
          />
        </View>
        <View style={styles.action}>
          <Button
            testID="photo-preview-remove"
            variant="destructive"
            icon="trash"
            label={t('photoPreview.remove')}
            accessibilityHint={t('photoPreview.removeHint')}
            fullWidth
            disabled={busy}
            onPress={() => setConfirming(true)}
          />
        </View>
      </View>

      <Button
        testID="photo-preview-add-more"
        variant="tertiary"
        icon="plus"
        label={t('photoPreview.addMore')}
        accessibilityHint={t('photoPreview.addMoreHint')}
        fullWidth
        disabled={busy || atMaximum}
        onPress={onAddMore}
      />
      {atMaximum ? (
        <AppText variant="bodySmall" color="secondary" testID="photo-preview-max">
          {t('capture.photosMax', { max: maxPhotos })}
        </AppText>
      ) : null}

      <PhotoFullScreenViewer
        visible={viewing}
        photo={selected}
        photoLabel={t('photoPreview.imageLabel', { current: pager.current, total: pager.total })}
        onClose={() => setViewing(false)}
      />

      <RemovePhotoDialog
        visible={confirming}
        kind={removalKind(count)}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          onRemoveConfirmed();
        }}
      />
    </AuthLayout>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

/**
 * What the route shows when the review cannot be used: there is no observation in progress (`noSession`, the existing
 * wizard message) or the observation the screen was opened for is gone (`stale`). No photo is shown and no action is offered,
 * so a stale screen can never change another observation.
 */
export function CapturedPhotosInactiveView({ kind, onBack }: { kind: 'noSession' | 'stale'; onBack: () => void }) {
  const { t } = useTranslation();
  return (
    <AuthLayout
      testID="photo-preview-screen"
      header={<AppBar title={t('photoPreview.title', { count: 0 })} onBack={onBack} backLabel={t('nav.back')} testID="app-bar" />}
    >
      {kind === 'noSession' ? (
        <NoCaptureSession />
      ) : (
        <>
          <InlineMessage testID="photo-preview-stale" tone="warning" title={t('photoPreview.staleTitle')} body={t('photoPreview.staleBody')} />
          <Button testID="photo-preview-stale-back" variant="secondary" label={t('nav.back')} fullWidth onPress={onBack} />
        </>
      )}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing[8] },
  // Figma "Photo Slot": 204 dp high, dark; the photo is shown whole inside it.
  slot: { height: SLOT_HEIGHT, borderRadius: radius.card, overflow: 'hidden', backgroundColor: colors.background.inverse },
  largeImage: { width: '100%', height: '100%' },
  // The expand control sits on the photo's corner: a 44 dp circle on a scrim, reachable at 48 dp through hitSlop.
  expand: {
    position: 'absolute',
    right: spacing[8],
    bottom: spacing[8],
    width: 44,
    height: 44,
    borderRadius: radius.full,
    borderWidth: borderWidth.default,
    borderColor: colors.text.inverse,
    backgroundColor: colors.overlay.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandPressed: { backgroundColor: colors.action.primaryPressed },
  unavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[8], padding: spacing[16] },
  centered: { textAlign: 'center' },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pagerCentre: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing[8] },
  pagerText: { flexShrink: 1 },
  pagerButton: {
    width: PAGER_BUTTON,
    height: PAGER_BUTTON,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surface,
  },
  pagerButtonOff: { backgroundColor: colors.background.surfaceSubtle },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: radius.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surface,
  },
  tileSelected: { borderWidth: borderWidth.strong, borderColor: colors.brand.primary },
  tileImage: { width: '100%', height: '100%' },
  separator: { width: TILE_GAP },
  actions: { flexDirection: 'row', gap: spacing[8] },
  action: { flex: 1 },
});
