import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { ImageLoadEvent } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../../components/common/AppText';
import { borderWidth, colors, radius, spacing, touchTargetMin } from '../../../theme';
import { CameraGlyph } from './cameraIcons';
import type { ReviewPhoto } from './capturedPhotosModel';

/**
 * The full-screen photo viewer (Camera module, C6.8 UX): the worker opens the SELECTED photo of the review screen to check leaf
 * details and disease visibility.
 *
 * - READ ONLY. It shows the photo file and changes nothing: no retake, removal, edit, copy or new file, and the photo list is not
 *   touched. Closing it returns to the review screen with the same photo selected (the selection lives in the route, not here).
 * - CLOSING. An obvious close button (an X, labelled) and the Android Back button both close it (`onRequestClose`).
 * - INSPECTING. The photo is shown WHOLE first (`contain`, no cropping). The zoom button then shows it LARGER (2.5 times the
 *   screen width) inside a native two-way scroll area, so the worker can pan over the leaf. Pinch zoom would need a gesture
 *   library the project does not have (and new dependencies are not allowed), so this uses plain scrolling.
 * - MEMORY. Nothing is decoded until it opens, only this one photo is decoded, and it is unmounted (released) when it closes.
 *   `resizeMethod="resize"` asks the image system for a decode sized to what is on screen, not necessarily the full bitmap.
 * - NO TRANSFORM. Like the review screen, the photo is shown as stored (no rotation or flip).
 */
export const FULLSCREEN_ZOOM_FACTOR = 2.5;
const DEFAULT_ASPECT = 3 / 4; // the camera's portrait photos (1440 x 1920) until the real size is known

export interface PhotoFullScreenViewerProps {
  visible: boolean;
  photo: ReviewPhoto | undefined;
  /** The accessibility label of the photo, e.g. "Photo 2 of 5". */
  photoLabel: string;
  onClose: () => void;
  testID?: string;
}

export function PhotoFullScreenViewer({ visible, photo, photoLabel, onClose, testID = 'photo-viewer' }: PhotoFullScreenViewerProps) {
  const { t } = useTranslation();
  if (!visible || photo === undefined) {
    return null;
  }
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <ViewerBody photo={photo} photoLabel={photoLabel} onClose={onClose} testID={testID} closeLabel={t('photoPreview.fullscreenClose')} />
    </Modal>
  );
}

interface BodyProps {
  photo: ReviewPhoto;
  photoLabel: string;
  closeLabel: string;
  onClose: () => void;
  testID: string;
}

function ViewerBody({ photo, photoLabel, closeLabel, onClose, testID }: BodyProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [zoomed, setZoomed] = useState(false);
  const [aspect, setAspect] = useState(DEFAULT_ASPECT);
  const [failed, setFailed] = useState(false);

  // A different photo always opens fitted to the screen.
  useEffect(() => {
    setZoomed(false);
    setFailed(false);
  }, [photo.id]);

  const onLoad = (event: ImageLoadEvent) => {
    const source = event?.nativeEvent?.source;
    if (source && source.width > 0 && source.height > 0) {
      setAspect(source.width / source.height);
    }
  };

  const zoomedWidth = window.width * FULLSCREEN_ZOOM_FACTOR;
  const zoomedHeight = zoomedWidth / aspect;

  return (
    <View testID={testID} style={styles.root}>
      {failed ? (
        <View testID={`${testID}-unavailable`} style={styles.center}>
          <CameraGlyph name="photos" size="xl" />
          <AppText variant="bodyDefault" color="inverse" style={styles.centerText}>
            {t('photoPreview.unavailableTitle')}
          </AppText>
        </View>
      ) : zoomed ? (
        <ScrollView testID={`${testID}-scroll`} style={styles.fill} contentContainerStyle={styles.zoomVertical} nestedScrollEnabled>
          <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={styles.zoomHorizontal}>
            <Image
              testID={`${testID}-image`}
              source={{ uri: photo.uri }}
              style={{ width: zoomedWidth, height: zoomedHeight }}
              resizeMode="contain"
              resizeMethod="resize"
              accessible
              accessibilityRole="image"
              accessibilityLabel={photoLabel}
              onLoad={onLoad}
              onError={() => setFailed(true)}
            />
          </ScrollView>
        </ScrollView>
      ) : (
        <Image
          testID={`${testID}-image`}
          source={{ uri: photo.uri }}
          style={styles.fill}
          resizeMode="contain"
          resizeMethod="resize"
          accessible
          accessibilityRole="image"
          accessibilityLabel={photoLabel}
          onLoad={onLoad}
          onError={() => setFailed(true)}
        />
      )}

      <View style={[styles.bar, { top: insets.top + spacing[8] }]} pointerEvents="box-none">
        <Pressable
          testID={`${testID}-close`}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
          hitSlop={4}
          style={({ pressed }) => [styles.button, pressed ? styles.buttonPressed : null]}>
          <CameraGlyph name="close" size="lg" />
        </Pressable>
        {!failed ? (
          <Pressable
            testID={`${testID}-zoom`}
            accessibilityRole="button"
            accessibilityLabel={t(zoomed ? 'photoPreview.zoomOut' : 'photoPreview.zoomIn')}
            accessibilityState={{ selected: zoomed }}
            onPress={() => setZoomed(previous => !previous)}
            hitSlop={4}
            style={({ pressed }) => [styles.button, zoomed ? styles.buttonOn : null, pressed ? styles.buttonPressed : null]}>
            <CameraGlyph name={zoomed ? 'zoom-out' : 'zoom-in'} size="lg" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // A full-screen black stage: the photo is evidence, so nothing competes with it.
  root: { flex: 1, backgroundColor: colors.background.inverse },
  fill: { flex: 1, width: '100%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[8], padding: spacing[24] },
  centerText: { textAlign: 'center' },
  zoomVertical: { flexGrow: 1, justifyContent: 'center' },
  zoomHorizontal: { flexGrow: 1, alignItems: 'center' },
  bar: { position: 'absolute', left: spacing[16], right: spacing[16], flexDirection: 'row', justifyContent: 'space-between' },
  button: {
    width: touchTargetMin,
    height: touchTargetMin,
    borderRadius: radius.full,
    borderWidth: borderWidth.default,
    borderColor: colors.text.inverse,
    backgroundColor: colors.overlay.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonOn: { backgroundColor: colors.action.primary },
  buttonPressed: { backgroundColor: colors.action.primaryPressed },
});
