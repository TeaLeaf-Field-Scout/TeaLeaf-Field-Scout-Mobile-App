import React, { useCallback } from 'react';
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { photoRequirementFor } from '../../../app/config/photoPolicy';
import type { RootStackParamList } from '../../../navigation/types';
import { useCaptureState } from '../capture/useCaptureSession';
import { revisionPhotoCap, revisionPhotoTarget, useRevisionPhotos } from './revisionPhotos';
import { taskPhotoCap, taskPhotoTarget, useTaskPhotos } from './taskPhotos';
import { CameraScreen } from './CameraScreen';
import { useCameraCapture } from './useCameraCapture';

/**
 * The `Camera` route (Camera module, phases C4 and C6.2): reads the route parameters and the capture session and
 * hands them to `CameraScreen`. It is registered in `RootNavigator` (outside the placeholder registry
 * `FLOW_ROUTES`, like the Design Kit), so the existing route-count contract is untouched.
 *
 * - `mode` comes from the route (`normal` by default; the capture session has no mode yet);
 * - `retakePhotoId` marks a retake: a capture then REPLACES that photo (C6.6) instead of adding one;
 * - the photo count is the capture session's photos (0 when no session is active);
 * - CAPTURE (C6.2): `useCameraCapture` owns the capture handler of this visit and gives the screen its `onCapture`.
 *   A photo is delivered to the observation session through the capture sink (C6.1). After a normal capture the camera STAYS
 *   OPEN (C6.8 UX): the worker keeps taking photos and opens the review when they choose, from the photos control (the
 *   thumbnail of the newest photo) or the Preview button. Only a RETAKE returns, to the review it came from. A failure shows
 *   "Photo couldn't be saved" and changes nothing.
 *   Leaving the screen, losing focus or backgrounding the app cancels a capture in progress and nothing is delivered;
 * - PREVIEW (C6.7) opens the "Captured photos (n)" screen: it REPLACES this camera, or, when that screen is already open
 *   below this camera (Retake / Add more photos), pops back to it, so the stack never holds two review screens;
 * - nothing navigates HERE yet: the Photos step entry is a later phase (C6.4). `onSaveDraftAndExit` is still not
 *   passed (draft saving does not exist), so no draft button is drawn.
 */
export function CameraRouteScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Camera'>>();
  const focused = useIsFocused();
  const forTask = route.params?.forTask === true;
  // The photos of a Review Requests revision (Batch 8): a third holder, like the Task's. The worker reviews them on the revise screen below.
  const forRevision = route.params?.forRevision === true;
  const observation = useCaptureState();
  const taskPhotos = useTaskPhotos();
  const revisionPhotos = useRevisionPhotos();
  const capture = forRevision ? revisionPhotos : forTask ? taskPhotos : observation;
  const photos = capture.kind === 'active' ? capture.session.photos.items : [];
  const photoCount = photos.length;
  // Only the NEWEST photo's URI is handed to the screen (one small thumbnail), never the whole list.
  const lastPhotoUri = photos.length > 0 ? photos[photos.length - 1].uri : null;
  const retaking = route.params?.retakePhotoId !== undefined;

  const goBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    }
  }, [navigation]);

  const openPreview = useCallback(() => {
    if (navigation.getState().routes.some(entry => entry.name === 'CapturedPhotos')) {
      navigation.popTo('CapturedPhotos');
    } else {
      navigation.replace('CapturedPhotos');
    }
  }, [navigation]);

  // A retake returns to the review it came from; a normal capture leaves the camera open.
  const { onCapture, aspectMismatch } = useCameraCapture({
    screenFocused: focused,
    onDelivered: retaking || forRevision ? goBack : undefined,
    retakePhotoId: route.params?.retakePhotoId,
    target: forRevision ? revisionPhotoTarget : forTask ? taskPhotoTarget : undefined,
  });

  return (
    <CameraScreen
      mode={route.params?.mode ?? 'normal'}
      photoCount={photoCount}
      maxPhotos={forRevision ? revisionPhotoCap() : forTask ? taskPhotoCap() : photoRequirementFor().max}
      retaking={retaking}
      screenFocused={focused}
      onBack={goBack}
      onCapture={onCapture}
      aspectMismatch={aspectMismatch}
      // A Task's photos are reviewed on its completion form, which is the screen underneath.
      onPreview={forTask || forRevision ? goBack : openPreview}
      lastPhotoUri={lastPhotoUri}
      onOpenPhotos={retaking ? undefined : forTask || forRevision ? goBack : openPreview}
    />
  );
}
