import React, { useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, ToastAndroid, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { Spinner } from '../../../components/common/Spinner';
import { borderWidth, colors, radius, spacing, touchTargetMin } from '../../../theme';
import { CameraGlyph } from './cameraIcons';
import type { CameraGlyphName } from './cameraIcons';
import type { FlashControlState, ZoomOption } from './cameraScreenModel';
import type { CameraSettings } from './cameraSettings';
import type { PreviewButtonState } from './cameraState';

/**
 * The pieces drawn over the camera (Camera module, phase C4; icon-based controls in C6.8), following the approved Figma camera
 * screen: top bar (back, mode tag, retake tag), icon controls (flash, aspect ratio, HD, blur, leaf guide), the leaf guide with
 * its hint, the zoom selector, the "Preparing camera..." overlay and the bottom band (the photos control, shutter, Preview).
 * Everything is a plain, controlled component: it decides nothing. What is enabled, hidden or disabled comes from
 * `cameraScreenModel.ts`. Colours, sizes and spacing are theme tokens.
 *
 * LANGUAGE-INDEPENDENT LAYOUT (C6.8). The controls are ICONS of one fixed size (`CONTROL_SIZE`), so Sinhala and Tamil labels,
 * which are longer than English ones, cannot wrap, widen or misalign them. The words live in the ACCESSIBILITY label and hint
 * (translated), and a long press shows the label as a short message (Android toast) for sighted users. State is never shown by
 * colour alone: an ON control also shows a small check dot, flash shows a different glyph for off / auto / on, and every state
 * is in `accessibilityState` and in the label ("HD On").
 *
 * Touch targets: the icon controls are 44 dp and reach the 48 dp minimum through `hitSlop`. Disabled controls are dimmed and
 * announced as disabled to screen readers.
 */

const CONTROL_SIZE = 44;
// The aspect control stacks a smaller icon over a smaller caption; both must sit well inside the 44 dp circle.
const ASPECT_ICON = 16;
const ASPECT_CAPTION = 9;
// The flash AUTO mark: a small box inside the circle's lower right. Its far corner must stay clear of the border (see the test).
const AUTO_MARK_WIDTH = 8;
const AUTO_MARK_HEIGHT = 10;
const AUTO_MARK_INSET_RIGHT = 10;
const AUTO_MARK_INSET_BOTTOM = 8;
const CONTROL_HIT_SLOP = (touchTargetMin - CONTROL_SIZE) / 2 + 2;
const CHIP_HEIGHT = 32;
const SHUTTER_SIZE = 72;
const SHUTTER_INNER = 56;
const SIDE_BUTTON = 56;
const DISABLED_OPACITY = 0.4;

/** A short message for sighted users on a long press (the control's accessibility label). Android only; never throws. */
function showLabel(label: string): void {
  try {
    if (Platform.OS === 'android' && typeof ToastAndroid?.show === 'function') {
      ToastAndroid.show(label, ToastAndroid.SHORT);
    }
  } catch {
    // A missing toast must never break a control.
  }
}

interface IconButtonProps {
  testID: string;
  /** The translated accessibility label (also shown on a long press). It includes the state, e.g. "HD On". */
  label: string;
  hint?: string;
  active?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  children: React.ReactNode;
}

/** One round icon control on the dark preview. `active` is the filled (on) look, with a check dot so it is not colour alone. */
function CameraIconButton({ testID, label, hint, active = false, disabled = false, onPress, children }: IconButtonProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled || !onPress}
      onPress={onPress}
      onLongPress={() => showLabel(label)}
      hitSlop={CONTROL_HIT_SLOP}
      style={({ pressed }) => [styles.iconButton, active ? styles.iconButtonActive : null, pressed && !disabled ? styles.iconButtonPressed : null, disabled ? styles.dimmed : null]}>
      {children}
      {active ? <View testID={`${testID}-on`} style={styles.onDot} /> : null}
    </Pressable>
  );
}

export interface CameraTopBarProps {
  modeLabel: string;
  retaking: boolean;
  settings: CameraSettings;
  flash: FlashControlState;
  controlsOn: boolean;
  insetTop: number;
  onBack: () => void;
  onFlash: () => void;
  onAspect: () => void;
  onHd: () => void;
  onBlur: () => void;
  onLeafGuide: () => void;
  /**
   * Room kept free at the END of the bar (dp), for the side panel of the landscape layout, so the controls never sit under
   * it. Zero (the default) is the portrait layout, which is unchanged.
   */
  insetEnd?: number;
  /** Room kept free at the START of the bar (dp), for the side safe area (a notch or a navigation bar) in landscape. */
  insetStart?: number;
}

export function CameraTopBar({ modeLabel, retaking, settings, flash, controlsOn, insetTop, onBack, onFlash, onAspect, onHd, onBlur, onLeafGuide, insetEnd = 0, insetStart = 0 }: CameraTopBarProps) {
  const { t } = useTranslation();
  const state = (on: boolean) => t(on ? 'camera.stateOn' : 'camera.stateOff');
  const flashGlyph: CameraGlyphName = settings.flash === 'off' ? 'flash-off' : settings.flash === 'on' ? 'flash-on' : 'flash-auto';
  return (
    <View
      style={[
        styles.topBar,
        { paddingTop: insetTop + spacing[8] },
        insetEnd > 0 || insetStart > 0 ? { paddingLeft: spacing[16] + insetStart, paddingRight: spacing[16] + insetEnd } : null,
      ]}
      pointerEvents="box-none">
      <View style={styles.topRow}>
        <Pressable
          testID="camera-back"
          accessibilityRole="button"
          accessibilityLabel={t('nav.back')}
          onPress={onBack}
          hitSlop={4}
          style={({ pressed }) => [styles.backButton, pressed ? styles.iconButtonPressed : null]}>
          <Icon name="chevron-left" size="lg" color={colors.text.inverse} />
        </Pressable>
        <View testID="camera-mode-tag" style={styles.tag}>
          <AppText variant="labelStatus" color="inverse" numberOfLines={1} style={styles.tagText}>
            {modeLabel}
          </AppText>
        </View>
        {retaking ? (
          <View testID="camera-retaking-tag" style={[styles.tag, styles.tagActive]}>
            <Icon name="rotate-ccw" size="sm" color={colors.text.inverse} />
            <AppText variant="labelStatus" color="inverse" numberOfLines={1} style={styles.tagText}>
              {t('camera.retaking')}
            </AppText>
          </View>
        ) : null}
      </View>
      <View style={styles.controlRow}>
        {flash.visible ? (
          <CameraIconButton
            testID="camera-flash"
            label={t('camera.flashChip', { mode: t(`camera.flash.${settings.flash}`) })}
            hint={t('camera.flashHint')}
            active={settings.flash === 'on'}
            disabled={!flash.enabled}
            onPress={onFlash}>
            <CameraGlyph name={flashGlyph} />
            {settings.flash === 'auto' ? (
              // "A" is the universal camera mark for automatic flash; it is a symbol, not a translated word.
              <View testID="camera-flash-auto-mark" style={styles.autoMark}>
                <AppText variant="caption" color="inverse" style={styles.autoMarkText}>
                  A
                </AppText>
              </View>
            ) : null}
          </CameraIconButton>
        ) : null}
        {/* The aspect ratio is a REAL control (C6.8): each tap switches to the next ratio (4:3 -> 16:9 -> 4:3) and the small caption
            UNDER the main icon always shows the selected one. The caption is the same digits in every language; the words (label
            and hint) are translated and carry the selected ratio. It works only while the camera is ready, like HD and Blur. */}
        <CameraIconButton
          testID="camera-aspect"
          label={t('camera.aspectLabelValue', { ratio: settings.aspect })}
          hint={t('camera.aspectHint')}
          disabled={!controlsOn}
          onPress={onAspect}>
          <View testID="camera-aspect-stack" style={styles.aspectStack}>
            <CameraGlyph name="aspect" size={ASPECT_ICON} />
            <AppText testID="camera-aspect-ratio" variant="caption" color="inverse" style={styles.aspectRatio}>
              {settings.aspect}
            </AppText>
          </View>
        </CameraIconButton>
        <CameraIconButton
          testID="camera-hd"
          label={t('camera.hdChip', { state: state(settings.hd) })}
          hint={t('camera.hdHint')}
          active={settings.hd}
          disabled={!controlsOn}
          onPress={onHd}>
          {/* "HD" is an abbreviation used in every language, so it stays text. */}
          <AppText variant="labelStatus" color="inverse" style={styles.hdText}>
            HD
          </AppText>
        </CameraIconButton>
        <CameraIconButton
          testID="camera-blur"
          label={t('camera.blurChip', { state: state(settings.blur) })}
          hint={t('camera.blurHint')}
          active={settings.blur}
          disabled={!controlsOn}
          onPress={onBlur}>
          <CameraGlyph name="blur" />
        </CameraIconButton>
        <CameraIconButton
          testID="camera-leaf"
          label={t('camera.leafLabel', { state: state(settings.leafGuide) })}
          hint={t('camera.leafToggleHint')}
          active={settings.leafGuide}
          disabled={!controlsOn}
          onPress={onLeafGuide}>
          <CameraGlyph name="leaf-guide" />
        </CameraIconButton>
      </View>
    </View>
  );
}

/** The leaf guide square and its hint (Figma: "Position the affected leaf inside the guide."). Never blocks touches. */
export function LeafGuide({ showHint = true }: { showHint?: boolean }) {
  const { t } = useTranslation();
  return (
    <View testID="camera-leaf-guide" style={styles.guideWrap} pointerEvents="none">
      {/* The words are for the first photo; the square stays. The Leaf Guide control keeps them as its spoken hint. */}
      {showHint ? (
        <View style={styles.hint}>
          <Icon name="sprout" size="sm" color={colors.text.inverse} />
          <AppText variant="labelStatus" color="inverse" style={styles.hintText}>
            {t('camera.leafHint')}
          </AppText>
        </View>
      ) : null}
      <View style={styles.guideSquare} />
    </View>
  );
}

/** "Preparing camera..." on the dark preview area, with a clear loading indicator (decision D-C3). */
export function PreparingOverlay() {
  const { t } = useTranslation();
  return (
    <View testID="camera-preparing" style={styles.preparing} pointerEvents="none" accessibilityLiveRegion="polite">
      <Spinner size="xl" color={colors.text.inverse} />
      <AppText variant="bodyLarge" color="inverse" style={styles.centerText}>
        {t('camera.preparing')}
      </AppText>
    </View>
  );
}

export interface ZoomSelectorProps {
  options: ZoomOption[];
  onSelect: (level: ZoomOption['level']) => void;
  /** Stack the levels in a column (the landscape side panel). Default: one row (portrait). */
  vertical?: boolean;
}

/** Zoom 0.5x / 1x / 2x. Levels the device cannot reach are DISABLED, never hidden (decision D-C5). */
export function ZoomSelector({ options, onSelect, vertical = false }: ZoomSelectorProps) {
  const { t } = useTranslation();
  return (
    <View
      testID="camera-zoom"
      accessibilityRole="radiogroup"
      accessibilityLabel={t('camera.zoomGroup')}
      style={[styles.zoomPill, vertical ? styles.zoomPillVertical : null]}>
      {options.map(option => (
        <Pressable
          key={option.level}
          testID={`camera-zoom-${option.level}`}
          accessibilityRole="radio"
          accessibilityLabel={t('camera.zoomOption', { level: option.level })}
          accessibilityHint={!option.enabled ? t('camera.zoomUnavailable') : undefined}
          accessibilityState={{ selected: option.selected, disabled: !option.enabled }}
          disabled={!option.enabled}
          onPress={() => onSelect(option.level)}
          hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
          style={[styles.zoomOption, option.selected ? styles.zoomOptionSelected : null, !option.enabled ? styles.dimmed : null]}>
          <AppText variant="labelStatus" color={option.selected ? 'primary' : 'inverse'}>
            {`${option.level}×`}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

export interface CameraBottomBarProps {
  photoCount: number;
  previewButton: PreviewButtonState;
  shutterEnabled: boolean;
  insetBottom: number;
  onShutter: () => void;
  onPreview?: () => void;
  /** The newest photo's `file://` URI, shown as the thumbnail. Null/undefined: no photo (or none to show). */
  lastPhotoUri?: string | null;
  /** Opens the captured photos (the review). Omit to make the thumbnail a plain indicator (for example while retaking). */
  onOpenPhotos?: () => void;
  /**
   * The landscape layout: the controls are stacked in a column (photos, shutter, Preview from top to bottom) for the side
   * panel, instead of one row under the preview. `insetBottom` is then the bottom safe area, and `insetEnd` the side one.
   */
  vertical?: boolean;
  insetEnd?: number;
}

/**
 * The photos control on the camera (C6.8): a THUMBNAIL of the newest photo with the photo count as a badge. Only this one
 * small image is decoded here (`resizeMethod="resize"` asks the image system for a decode at the 56 dp size, never the full
 * 1440 x 1920 bitmap), and never the other photos. If the file cannot be shown, a photos icon replaces it. With no photos it
 * is an empty-state box with the photos icon.
 */
function PhotosControl({ photoCount, lastPhotoUri, onOpenPhotos }: Pick<CameraBottomBarProps, 'photoCount' | 'lastPhotoUri' | 'onOpenPhotos'>) {
  const { t } = useTranslation();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const label = t('camera.openPhotos', { count: photoCount });
  const showImage = photoCount > 0 && typeof lastPhotoUri === 'string' && lastPhotoUri.length > 0 && failedUri !== lastPhotoUri;
  const interactive = photoCount > 0 && onOpenPhotos !== undefined;

  const content =
    photoCount === 0 ? (
      <View testID="camera-thumbnail-empty" style={styles.thumbEmpty}>
        <CameraGlyph name="photos" color={colors.text.inverse} />
      </View>
    ) : (
      <View style={styles.thumb}>
        {showImage ? (
          <Image
            testID="camera-thumbnail-image"
            source={{ uri: lastPhotoUri as string }}
            style={styles.thumbImage}
            resizeMode="cover"
            resizeMethod="resize"
            fadeDuration={0}
            accessible={false}
            onError={() => setFailedUri(lastPhotoUri as string)}
          />
        ) : (
          <View testID="camera-thumbnail-fallback" style={styles.thumbFallback}>
            <CameraGlyph name="photos" color={colors.text.primary} size="lg" />
          </View>
        )}
        <View style={styles.badge}>
          <AppText testID="camera-photo-count" variant="caption" color="inverse">
            {String(photoCount)}
          </AppText>
        </View>
      </View>
    );

  return (
    <Pressable
      testID="camera-thumbnail"
      accessibilityRole={interactive ? 'button' : 'image'}
      accessibilityLabel={label}
      accessibilityHint={interactive ? t('camera.openPhotosHint') : undefined}
      accessibilityState={{ disabled: !interactive }}
      disabled={!interactive}
      onPress={onOpenPhotos}
      hitSlop={4}>
      {content}
    </Pressable>
  );
}

/** The band under the preview: the photos control (left), shutter (centre), Preview (right). Icons only, no translated text. */
export function CameraBottomBar({ photoCount, previewButton, shutterEnabled, insetBottom, onShutter, onPreview, lastPhotoUri, onOpenPhotos, vertical = false, insetEnd = 0 }: CameraBottomBarProps) {
  const { t } = useTranslation();
  const previewEnabled = previewButton === 'enabled' && onPreview !== undefined;
  return (
    <View
      testID="camera-bottom-bar"
      style={
        vertical
          ? [styles.bandVertical, { paddingBottom: insetBottom + spacing[16], paddingRight: spacing[8] + insetEnd }]
          : [styles.band, { paddingBottom: insetBottom + spacing[16] }]
      }>
      <View style={styles.bandSide}>
        <PhotosControl photoCount={photoCount} lastPhotoUri={lastPhotoUri} onOpenPhotos={onOpenPhotos} />
      </View>
      <Pressable
        testID="camera-shutter"
        accessibilityRole="button"
        accessibilityLabel={t('camera.shutter')}
        accessibilityState={{ disabled: !shutterEnabled }}
        disabled={!shutterEnabled}
        onPress={onShutter}
        style={[styles.shutterOuter, !shutterEnabled ? styles.dimmed : null]}>
        <View style={styles.shutterInner} />
      </Pressable>
      <View style={styles.bandSide}>
        {previewButton === 'hidden' ? (
          <View testID="camera-preview-button-hidden" style={styles.sideSpacer} />
        ) : (
          <Pressable
            testID="camera-preview-button"
            accessibilityRole="button"
            accessibilityLabel={t('camera.preview')}
            accessibilityHint={!previewEnabled ? t('camera.previewDisabledHint') : undefined}
            accessibilityState={{ disabled: !previewEnabled }}
            disabled={!previewEnabled}
            onPress={onPreview}
            onLongPress={() => showLabel(t('camera.preview'))}
            style={[styles.previewButton, previewEnabled ? styles.previewButtonOn : styles.dimmed]}>
            <Icon name="chevron-right" size="lg" color={colors.text.inverse} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dimmed: { opacity: DISABLED_OPACITY },
  iconButton: {
    width: CONTROL_SIZE,
    height: CONTROL_SIZE,
    borderRadius: radius.full,
    borderWidth: borderWidth.default,
    borderColor: colors.text.inverse,
    backgroundColor: colors.overlay.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonActive: { backgroundColor: colors.action.primary },
  iconButtonPressed: { backgroundColor: colors.action.primaryPressed },
  // A small dot at the corner marks an ON control, so the state does not rely on the fill colour alone.
  onDot: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: spacing[8],
    height: spacing[8],
    borderRadius: radius.full,
    backgroundColor: colors.text.inverse,
  },
  autoMark: {
    position: 'absolute',
    right: AUTO_MARK_INSET_RIGHT,
    bottom: AUTO_MARK_INSET_BOTTOM,
    width: AUTO_MARK_WIDTH,
    height: AUTO_MARK_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The letter is centred in its own box, with no extra font padding, so it is never cut off by the box or the circle.
  autoMarkText: { fontWeight: '700', fontSize: 9, lineHeight: AUTO_MARK_HEIGHT, textAlign: 'center', includeFontPadding: false },
  aspectStack: { alignItems: 'center', justifyContent: 'center', gap: 1 },
  aspectRatio: { fontSize: ASPECT_CAPTION, lineHeight: ASPECT_CAPTION + 2, letterSpacing: 0, includeFontPadding: false, opacity: 0.85 },
  hdText: { letterSpacing: 0, includeFontPadding: false },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: spacing[16], gap: spacing[8] },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  // The five controls share ONE row, spread evenly between the screen margins (the row sits inside the bar's 16 dp side padding), so
  // they are balanced and centred at every screen width. Each control keeps one fixed size in every language; the row never wraps.
  controlRow: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch' },
  backButton: {
    width: touchTargetMin,
    height: touchTargetMin,
    borderRadius: radius.full,
    borderWidth: borderWidth.default,
    borderColor: colors.text.inverse,
    backgroundColor: colors.overlay.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[4],
    height: CHIP_HEIGHT,
    paddingHorizontal: spacing[12],
    borderRadius: radius.full,
    borderWidth: borderWidth.default,
    borderColor: colors.text.inverse,
    backgroundColor: colors.overlay.scrim,
  },
  tagText: { flexShrink: 1 },
  tagActive: { backgroundColor: colors.action.primary },
  guideWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing[12] },
  guideSquare: {
    width: '72%',
    aspectRatio: 1,
    borderWidth: borderWidth.strong,
    borderColor: colors.text.inverse,
    borderRadius: radius.card,
  },
  // The hint never touches the screen edges, whatever the language: it keeps a margin and wraps to two lines at most.
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[8],
    maxWidth: '90%',
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[4],
    borderRadius: radius.card,
    backgroundColor: colors.overlay.scrim,
  },
  hintText: { flexShrink: 1, textAlign: 'center' },
  preparing: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing[16] },
  centerText: { textAlign: 'center' },
  zoomPill: {
    flexDirection: 'row',
    alignSelf: 'center',
    gap: spacing[4],
    padding: spacing[4],
    borderRadius: radius.full,
    backgroundColor: colors.overlay.scrim,
  },
  zoomPillVertical: { flexDirection: 'column', alignSelf: 'center' },
  zoomOption: {
    minWidth: touchTargetMin,
    height: CHIP_HEIGHT,
    paddingHorizontal: spacing[8],
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomOptionSelected: { backgroundColor: colors.text.inverse },
  band: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[24],
    paddingTop: spacing[16],
    backgroundColor: colors.background.inverse,
  },
  // The landscape side panel: the same three controls, one under the other.
  bandVertical: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing[8],
    paddingTop: spacing[8],
    backgroundColor: colors.background.inverse,
  },
  bandSide: { width: SIDE_BUTTON + spacing[24], alignItems: 'center', justifyContent: 'center' },
  sideSpacer: { width: SIDE_BUTTON, height: SIDE_BUTTON },
  thumbEmpty: {
    width: SIDE_BUTTON,
    height: SIDE_BUTTON,
    borderRadius: radius.sm,
    borderWidth: borderWidth.default,
    borderStyle: 'dashed',
    borderColor: colors.text.inverse,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: DISABLED_OPACITY + 0.2,
  },
  thumb: {
    width: SIDE_BUTTON,
    height: SIDE_BUTTON,
    borderRadius: radius.sm,
    borderWidth: borderWidth.default,
    borderColor: colors.text.inverse,
    backgroundColor: colors.background.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImage: { width: '100%', height: '100%', borderRadius: radius.sm },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -spacing[8],
    right: -spacing[8],
    minWidth: spacing[20],
    height: spacing[20],
    paddingHorizontal: spacing[4],
    borderRadius: radius.full,
    backgroundColor: colors.action.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuter: {
    width: SHUTTER_SIZE,
    height: SHUTTER_SIZE,
    borderRadius: radius.full,
    borderWidth: borderWidth.strong,
    borderColor: colors.text.inverse,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: SHUTTER_INNER, height: SHUTTER_INNER, borderRadius: radius.full, backgroundColor: colors.text.inverse },
  previewButton: {
    width: SIDE_BUTTON,
    height: SIDE_BUTTON,
    borderRadius: radius.full,
    borderWidth: borderWidth.default,
    borderColor: colors.text.inverse,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewButtonOn: { backgroundColor: colors.action.primary },
});
