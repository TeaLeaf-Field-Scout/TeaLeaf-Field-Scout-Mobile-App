import React, { useCallback, useEffect } from 'react';
import { AccessibilityInfo, Linking, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CaptureRequest } from '../../../services/camera/cameraAdapterTypes';
import { AppText } from '../../../components/common/AppText';
import { colors, radius, spacing } from '../../../theme';
import { CameraBottomBar, CameraTopBar, LeafGuide, PreparingOverlay, ZoomSelector } from './CameraControls';
import { CameraPreview } from './CameraPreview';
import { CameraAccessOffView, CameraUnavailableView, PhotoSaveFailedView } from './CameraStateViews';
import { permissionActions } from './cameraPermission';
import {
  controlsEnabled,
  fallbackZoom,
  flashControlState,
  shouldMountPreview,
  showPreparing,
  shutterEnabled,
  viewForState,
  zoomOptions,
} from './cameraScreenModel';
import type { CaptureMode } from './cameraSettings';
import { previewButtonState } from './cameraState';
import type { AspectMismatch } from './useCameraCapture';
import { useCameraSession } from './useCameraSession';
import type { CameraSessionOptions } from './useCameraSession';

/**
 * The camera screen (Camera module, phase C4), per the approved Figma. It composes: the session hook (C3),
 * the pure screen model, the clipped native preview, the controls and the three state views.
 *
 * DECISIONS APPLIED (approved 2026-11-20):
 * - D-C1: HD and Blur are optional settings, OFF by default. They are kept as UI state only and are NOT
 *   passed to the native library (it has no such option we have approved), so they cannot degrade leaf
 *   sharpness. They have NO effect on a photo yet; mapping them (if ever) is a later, decided step.
 * - D-C3: "Preparing camera..." on a dark area with a spinner; the controls stay disabled until the camera is
 *   ready; a missing camera or a start timeout ends in "Camera unavailable" with Try again.
 * - D-C4: flash Off / Auto / On, shown only when the device has a flash.
 * - D-C5: zoom levels the device cannot reach are disabled, never hidden.
 *
 * WHAT IS NOT HERE (later phases, by design):
 * - taking a photo: the shutter is enabled only when the owner passes `onCapture` (phase C5 supplies it);
 *   until then no photo and no file can be created from this screen;
 * - showing the photos / the Preview screen (`onPreview`, phase C6), saving a draft (`onSaveDraftAndExit`,
 *   pending decision);
 * - an entry point: nothing navigates here yet (the Photos step is wired in phase C6).
 *
 * The camera permission is requested HERE, the first time this screen opens with the permission not yet
 * asked: nothing at app start and no other screen touches it.
 */
export interface CameraScreenProps {
  mode: CaptureMode;
  photoCount: number;
  /** No further photo can be added once `photoCount` reaches this (a retake is still possible). Omit it for no limit. */
  maxPhotos?: number;
  /** True while one photo is being retaken (the Preview button is then hidden). */
  retaking: boolean;
  /** Whether the screen is focused in the navigator. */
  screenFocused: boolean;
  onBack: () => void;
  /**
   * Phase C5 supplies this. Resolve `false` (or throw) when the photo could not be taken or stored: the
   * screen then shows "Photo couldn't be saved". Any other result counts as success.
   */
  onCapture?: (request: CaptureRequest) => Promise<boolean | void>;
  /**
   * BUG-01: set when the latest saved photo does not have the selected aspect ratio (this phone could not take it in that
   * ratio). The screen then says so, with the real saved size; it hides when the worker changes the ratio.
   */
  aspectMismatch?: AspectMismatch | null;
  /** Phase C6 supplies this (the Preview / "Captured photos" screen). */
  onPreview?: () => void;
  /** The newest photo's `file://` URI (C6.8): shown as the thumbnail in the photos control. */
  lastPhotoUri?: string | null;
  /** Opens the captured photos from the photos control (C6.8). Omit it (for example while retaking) and the control is only an indicator. */
  onOpenPhotos?: () => void;
  /** Pending decision (draft saving does not exist yet): without it no such button is drawn. */
  onSaveDraftAndExit?: () => void;
  /** Defaults to the system Settings of this app. */
  onOpenSettings?: () => void;
  /** Test seams for the session hook. */
  sessionOptions?: Pick<CameraSessionOptions, 'permissionPort' | 'appState' | 'deviceWaitMs' | 'startWaitMs'>;
}

function openSystemSettings(): void {
  Linking.openSettings().catch(() => undefined);
}

/** Tells a screen reader that the photo was saved. Never throws (a missing announcer must not break capture). */
function announcePhotoSaved(message: string): void {
  try {
    if (typeof AccessibilityInfo?.announceForAccessibility === 'function') {
      AccessibilityInfo.announceForAccessibility(message);
    }
  } catch {
    // Best effort.
  }
}

export function CameraScreen({
  mode,
  photoCount,
  maxPhotos,
  retaking,
  screenFocused,
  onBack,
  onCapture,
  aspectMismatch,
  onPreview,
  lastPhotoUri,
  onOpenPhotos,
  onSaveDraftAndExit,
  onOpenSettings = openSystemSettings,
  sessionOptions,
}: CameraScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // Landscape: the window is wider than it is tall. The top controls stay at the top, and the zoom levels, photos, shutter and
  // Preview move to a panel on the right, so the shutter is under the thumb and nothing is squeezed under the preview.
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const session = useCameraSession({ mode, screenFocused, ...sessionOptions });
  const { state, phase, dispatch, requestPermission } = session;

  const view = viewForState(phase, state);
  const settings = state.settings;

  // The first time, ask for the camera permission (the system prompt). A refusal then shows "Camera access is off".
  useEffect(() => {
    if (phase === 'needsPermission' && !state.requestAttempted && !state.requestInFlight) {
      requestPermission().catch(() => undefined);
    }
  }, [phase, state.requestAttempted, state.requestInFlight, requestPermission]);

  // If the selected zoom level is not reachable on this device, fall back (1x if possible).
  useEffect(() => {
    if (session.capabilities === null) {
      return;
    }
    const target = fallbackZoom(settings.zoom, session.zoomLevels);
    if (target !== settings.zoom) {
      dispatch({ type: 'zoomSelected', zoom: target });
    }
  }, [session.capabilities, session.zoomLevels, settings.zoom, dispatch]);

  const handleShutter = useCallback(async () => {
    if (!onCapture) {
      return;
    }
    dispatch({ type: 'captureStarted' });
    try {
      const result = await onCapture({ flash: settings.flash, aspect: settings.aspect });
      dispatch(result === false ? { type: 'captureFailed' } : { type: 'captureSucceeded' });
      if (result !== false) {
        // The camera stays open after a photo (C6.8), so a screen reader is told it was saved; the counter and the thumbnail update too.
        announcePhotoSaved(t('camera.photoAdded'));
      }
    } catch {
      dispatch({ type: 'captureFailed' });
    }
  }, [onCapture, dispatch, settings.flash, settings.aspect, t]);

  const dismissFailure = useCallback(() => dispatch({ type: 'captureFailureDismissed' }), [dispatch]);

  if (view === 'accessOff') {
    const actions = state.permission ? permissionActions(state.permission) : { allowCamera: false };
    return (
      <CameraAccessOffView
        canAllow={actions.allowCamera}
        requesting={state.requestInFlight}
        onAllow={() => {
          requestPermission().catch(() => undefined);
        }}
        onOpenSettings={onOpenSettings}
        onBack={onBack}
        onSaveDraftAndExit={onSaveDraftAndExit}
      />
    );
  }
  if (view === 'unavailable') {
    return (
      <CameraUnavailableView
        canRetry={session.canRetry}
        nativeMissing={session.nativeFailure !== null}
        onTryAgain={session.retry}
        onBack={onBack}
        onSaveDraftAndExit={onSaveDraftAndExit}
      />
    );
  }
  if (view === 'saveFailed') {
    return <PhotoSaveFailedView onRetake={dismissFailure} onBackToPhotos={onBack} onBack={onBack} />;
  }

  const controlsOn = controlsEnabled(phase);
  const atMaximum = !retaking && maxPhotos !== undefined && photoCount >= maxPhotos;
  return (
    <View testID="camera-screen" style={styles.root}>
      {shouldMountPreview(phase, state) ? (
        <CameraPreview
          style={StyleSheet.absoluteFill}
          active={session.active}
          settings={settings}
          {...session.previewHandlers}
        />
      ) : null}
      {settings.leafGuide ? <LeafGuide showHint={photoCount === 0} /> : null}
      {showPreparing(phase, state) ? <PreparingOverlay /> : null}
      <CameraTopBar
        modeLabel={t(mode === 'specialized' ? 'camera.modeSpecialized' : 'camera.modeNormal')}
        retaking={retaking}
        settings={settings}
        flash={flashControlState(session.capabilities, phase)}
        controlsOn={controlsOn}
        insetTop={insets.top}
        onBack={onBack}
        onFlash={() => dispatch({ type: 'flashToggled' })}
        onAspect={() => dispatch({ type: 'aspectToggled' })}
        onHd={() => dispatch({ type: 'hdToggled' })}
        onBlur={() => dispatch({ type: 'blurToggled' })}
        onLeafGuide={() => dispatch({ type: 'leafGuideToggled' })}
        insetStart={landscape ? insets.left : 0}
        insetEnd={landscape ? SIDE_PANEL_WIDTH + insets.right : 0}
      />
      <View testID={landscape ? 'camera-side-panel' : 'camera-bottom-panel'} style={landscape ? [styles.side, { width: SIDE_PANEL_WIDTH + insets.right, paddingTop: insets.top }] : styles.bottom} pointerEvents="box-none">
        {aspectMismatch && aspectMismatch.requested === settings.aspect ? (
          <View testID="camera-aspect-warning" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.warning}>
            <AppText variant="bodySmall" color="inverse">
              {t('camera.aspectMismatch', { requested: aspectMismatch.requested, width: aspectMismatch.width, height: aspectMismatch.height })}
            </AppText>
          </View>
        ) : null}
        {atMaximum ? (
          <View testID="camera-max-warning" accessibilityLiveRegion="polite" style={styles.warning}>
            <AppText variant="bodySmall" color="inverse">
              {t('capture.photosMax', { max: maxPhotos })}
            </AppText>
          </View>
        ) : null}
        <ZoomSelector
          vertical={landscape}
          options={zoomOptions(settings.zoom, session.zoomLevels, controlsOn)}
          onSelect={zoom => dispatch({ type: 'zoomSelected', zoom })}
        />
        <CameraBottomBar
          vertical={landscape}
          insetEnd={landscape ? insets.right : 0}
          photoCount={photoCount}
          previewButton={previewButtonState(photoCount, retaking)}
          shutterEnabled={shutterEnabled(phase, onCapture !== undefined) && !atMaximum}
          insetBottom={insets.bottom}
          onShutter={() => {
            handleShutter().catch(() => undefined);
          }}
          onPreview={onPreview}
          lastPhotoUri={lastPhotoUri}
          onOpenPhotos={onOpenPhotos}
        />
      </View>
    </View>
  );
}

/** The width of the landscape side panel (dp), not counting the side safe area: it holds the 56 dp side buttons and the 72 dp shutter. */
const SIDE_PANEL_WIDTH = 104;

const styles = StyleSheet.create({
  // The dark camera area (design system token). The native preview, when mounted, fills it.
  root: { flex: 1, backgroundColor: colors.background.inverse },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: spacing[12] },
  // Landscape: a full-height panel on the right, on the same dark backdrop as the bottom band.
  warning: { marginHorizontal: spacing[16], padding: spacing[12], borderRadius: radius.control, backgroundColor: colors.overlay.scrim },
  side: { position: 'absolute', top: 0, right: 0, bottom: 0, gap: spacing[8], backgroundColor: colors.background.inverse },
});
