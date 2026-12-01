import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { OBSERVATION_MAX_PHOTOS } from '../../../app/config/photoPolicy';
import type { RootStackParamList } from '../../../navigation/types';
import { dispatchCapture, getCaptureState, useCaptureState } from '../capture/useCaptureSession';
import { startPhotoChecks } from '../capture/photoCheckRunner';
import type { PhotoCheckRun } from '../capture/photoCheckRunner';
import { firstUnreviewedIndex, reviewItems, summarizeReview } from '../capture/photoReviewModel';
import { activeCaptureSessionId, removeCapturedPhoto } from './cameraCaptureSink';
import { CapturedPhotosInactiveView, CapturedPhotosScreen } from './CapturedPhotosScreen';
import { indexAfterRemoval, resolveSelection, selectionAt } from './capturedPhotosModel';
import type { ReviewPhoto, Selection } from './capturedPhotosModel';
import { PhotoCheckingView } from './quality/PhotoCheckingView';
import type { CheckingRow } from './quality/PhotoCheckingView';
import { PhotoQualityReviewView } from './quality/PhotoQualityReviewView';
import { PhotosReviewedView } from './quality/PhotosReviewedView';

/**
 * The `CapturedPhotos` route (Camera module, phase C6.7): reads the observation session and hands plain props to
 * `CapturedPhotosScreen`, and turns the screen's actions into navigation and into the C6.6 removal. It is registered in
 * `RootNavigator` outside the placeholder registry `FLOW_ROUTES`, like `Camera`.
 *
 * NAVIGATION (the stack never holds two review screens or two cameras)
 * - Opened from the camera's Preview button, which REPLACES the camera (or pops back to this screen when it is already
 *   open below a camera): the stack is `Photos step, Captured photos`, and Back returns to the Photos step.
 * - Retake and Add more photos PUSH the camera on top: `Photos step, Captured photos, Camera`. A successful capture (or Back)
 *   returns here, with the same selection, because this screen stays mounted underneath.
 * - Removing the LAST photo replaces this screen with the camera, empty (Figma): `Photos step, Camera`. Back from there
 *   returns to the Photos step, so the worker is never stuck.
 *
 * STALE SAFETY. The observation this screen was opened for is fixed when it opens. If that observation is discarded or
 * replaced, the screen shows a "no longer active" message and offers only Back: it can never show or change the photos of
 * another observation. Every removal also carries that observation's id (C6.5.1), so it is refused if the session changed.
 *
 * PHOTO QUALITY REVIEW (Step 3, Image Quality Check, phase 3). "Check quality" turns this ONE route into a small flow of INTERNAL
 * VIEWS (no route is added): `gallery` (the review above) -> `checking` (the photo check runs, with progress) -> `review` (each
 * photo's result, one at a time, with its actions) -> `complete` ("Photos reviewed", then Continue to Step 4). The view is local
 * state; the RESULTS live in the capture session (`checks` and `reviews`), written only by the check runner and the worker's
 * explicit decisions, so a result is always tied to the right photo and is dropped with it.
 * - Back leaves a view for the gallery (cancelling a running check); only Back from the gallery leaves the route. The system
 *   Back button does the same.
 * - A retake returns here and the replaced photo is checked again automatically; a photo added later is checked when the
 *   worker checks again. Photos that were already reviewed keep their decisions.
 * - Continue (only when EVERY photo is reviewed) moves the wizard to Step 4 and replaces this route, so Back from Step 4
 *   returns to the Photos step.
 * - Nothing here deletes or replaces a photo except the existing Retake and Remove actions.
 *
 * SELECTION. Kept as an index plus the photo's id (see `capturedPhotosModel`): it follows a photo when others around it are
 * removed, and stays at the same POSITION when the photo is replaced by a retake. Photos are never reordered.
 */
export function CapturedPhotosRouteScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const capture = useCaptureState();

  // The observation this screen was opened for (null: it was opened with no observation in progress).
  const [owner] = useState<string | null>(() => activeCaptureSessionId());
  const activeId = capture.kind === 'active' ? capture.session.id : null;
  const photos = useMemo<readonly ReviewPhoto[]>(
    () => (capture.kind === 'active' ? capture.session.photos.items.map(item => ({ id: item.id, uri: item.uri })) : []),
    [capture],
  );

  const [stored, setStored] = useState<Selection>({ index: 0, id: null });
  const selection = useMemo(() => resolveSelection(photos, stored), [photos, stored]);
  // Keep the remembered selection in step with what is really selected (a retake gives the position a new id).
  useEffect(() => {
    if (selection.index !== stored.index || selection.id !== stored.id) {
      setStored(selection);
    }
  }, [selection, stored]);

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // A double tap on Retake / Add more must open ONE camera: locked until this screen has focus again.
  const opening = useRef(false);
  useEffect(() => {
    const target = navigation as unknown as { addListener?: (type: 'focus', listener: () => void) => (() => void) | undefined };
    if (typeof target.addListener !== 'function') {
      return undefined;
    }
    const unsubscribe = target.addListener('focus', () => {
      opening.current = false;
    });
    return typeof unsubscribe === 'function' ? unsubscribe : undefined;
  }, [navigation]);

  const goBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('MainTabs', { screen: 'Capture' });
    }
  }, [navigation]);

  const openCamera = useCallback(
    (retakePhotoId?: string) => {
      if (opening.current) {
        return;
      }
      opening.current = true;
      navigation.navigate('Camera', retakePhotoId === undefined ? { mode: 'specialized' } : { mode: 'specialized', retakePhotoId });
    },
    [navigation],
  );

  const removeSelected = useCallback(() => {
    const target = photos[selection.index];
    if (target === undefined || busyRef.current) {
      return;
    }
    busyRef.current = true;
    setBusy(true);
    const removedIndex = selection.index;
    const countBefore = photos.length;
    removeCapturedPhoto(target.id, { expectedSessionId: owner })
      .then(result => {
        if (!mountedRef.current || result.kind !== 'removed') {
          return; // refused: nothing changed (a changed session shows the stale view by itself)
        }
        if (countBefore - 1 === 0) {
          // The only photo is gone: the camera opens empty, in place of this screen (Back returns to the Photos step).
          navigation.replace('Camera', { mode: 'specialized' });
        } else {
          setStored({ index: indexAfterRemoval(removedIndex, countBefore), id: null });
        }
      })
      .catch(() => undefined)
      .finally(() => {
        busyRef.current = false;
        if (mountedRef.current) {
          setBusy(false);
        }
      });
  }, [navigation, owner, photos, selection.index]);

  // ---- the quality review flow (internal views) -------------------------------------------------------------------------
  type QualityView = 'gallery' | 'checking' | 'review' | 'complete';
  const [view, setView] = useState<QualityView>('gallery');
  const viewRef = useRef<QualityView>('gallery');
  viewRef.current = view;
  const [reviewIndex, setReviewIndex] = useState(0);
  const runRef = useRef<PhotoCheckRun | null>(null);
  const leavingRef = useRef(false);

  const items = useMemo(() => (capture.kind === 'active' ? reviewItems(capture.session) : []), [capture]);
  const summary = useMemo(() => summarizeReview(items), [items]);
  const currentIndex = items.length === 0 ? 0 : Math.min(reviewIndex, items.length - 1);
  const current = items[currentIndex];
  const currentReport = useMemo(() => {
    if (capture.kind !== 'active' || current === undefined) {
      return null;
    }
    const check = capture.session.checks[current.id];
    return check !== undefined && check.kind === 'completed' ? check.report : null;
  }, [capture, current]);

  const cancelRun = useCallback(() => {
    runRef.current?.cancel();
    runRef.current = null;
  }, []);
  // A check never outlives this screen.
  useEffect(() => () => cancelRun(), [cancelRun]);

  /** Where the review goes next, from the session as it is NOW (never from a stale render). */
  const showNext = useCallback((from: number) => {
    const state = getCaptureState();
    const fresh = state.kind === 'active' ? reviewItems(state.session) : [];
    if (fresh.length === 0) {
      setView('gallery');
      return;
    }
    const next = firstUnreviewedIndex(fresh, from);
    if (next === -1) {
      setView('complete');
    } else {
      setReviewIndex(next);
      setView('review');
    }
  }, []);

  const startRun = useCallback((options: Parameters<typeof startPhotoChecks>[0], onFinished?: () => void) => {
    if (runRef.current !== null) {
      return; // one check at a time: a second press while one is running does nothing
    }
    const run = startPhotoChecks(options);
    runRef.current = run;
    run.done
      .then(result => {
        if (runRef.current === run) {
          runRef.current = null;
        }
        if (mountedRef.current && !result.cancelled) {
          onFinished?.();
        }
      })
      .catch(() => {
        if (runRef.current === run) {
          runRef.current = null;
        }
      });
  }, []);

  const checkQuality = useCallback(() => {
    if (items.length === 0 || runRef.current !== null) {
      return;
    }
    if (summary.allReviewed) {
      setView('complete');
      return;
    }
    if (summary.allChecked) {
      showNext(0);
      return;
    }
    setView('checking');
    startRun({}, () => {
      if (viewRef.current === 'checking') {
        showNext(0);
      }
    });
  }, [items.length, showNext, startRun, summary.allChecked, summary.allReviewed]);

  // A photo shown for review that has no check yet (a retake, or a photo added later) is checked now.
  const currentId = current?.id;
  const currentStatus = current?.status;
  useEffect(() => {
    if (view === 'review' && currentId !== undefined && currentStatus === 'notChecked' && runRef.current === null) {
      startRun({ photoIds: [currentId] });
    }
  }, [view, currentId, currentStatus, startRun]);

  const retryCurrent = useCallback(() => {
    if (current !== undefined) {
      startRun({ photoIds: [current.id] });
    }
  }, [current, startRun]);

  const decide = useCallback(
    (kind: 'used' | 'overridden' | 'acknowledged') => {
      if (current === undefined) {
        return;
      }
      const result = dispatchCapture({ type: 'photoReviewed', photoId: current.id, photoUri: current.uri, kind, now: Date.now() });
      if (result.accepted) {
        showNext(currentIndex + 1);
      }
    },
    [current, currentIndex, showNext],
  );

  const leaveView = useCallback(() => {
    cancelRun();
    setView('gallery');
  }, [cancelRun]);

  // The system Back button leaves an internal view for the gallery instead of leaving the route.
  useEffect(() => {
    const target = navigation as unknown as {
      addListener?: (
        type: 'beforeRemove',
        listener: (event: { data?: { action?: { type?: string } }; preventDefault: () => void }) => void,
      ) => (() => void) | undefined;
    };
    if (typeof target.addListener !== 'function') {
      return undefined;
    }
    const unsubscribe = target.addListener('beforeRemove', event => {
      const actionType = event.data?.action?.type;
      if (leavingRef.current || viewRef.current === 'gallery' || (actionType !== 'GO_BACK' && actionType !== 'POP')) {
        return;
      }
      event.preventDefault();
      leaveView();
    });
    return typeof unsubscribe === 'function' ? unsubscribe : undefined;
  }, [navigation, leaveView]);

  // If every photo is gone while a view other than the gallery is open, fall back to the gallery (which shows the empty state).
  useEffect(() => {
    if (view !== 'gallery' && items.length === 0) {
      cancelRun();
      setView('gallery');
    }
  }, [view, items.length, cancelRun]);

  const continueToDetails = useCallback(() => {
    if (!summary.allReviewed || leavingRef.current) {
      return;
    }
    leavingRef.current = true;
    dispatchCapture({ type: 'goToStep', step: 'details', now: Date.now() });
    navigation.replace('CaptureDetails');
  }, [navigation, summary.allReviewed]);

  if (owner === null) {
    return <CapturedPhotosInactiveView kind="noSession" onBack={goBack} />;
  }
  if (activeId !== owner) {
    return <CapturedPhotosInactiveView kind="stale" onBack={goBack} />;
  }

  if (view === 'checking') {
    const rows: CheckingRow[] = items.map((item, position) => ({
      id: item.id,
      number: position + 1,
      status: item.status === 'running' ? 'running' : item.status === 'notChecked' ? 'waiting' : item.status,
    }));
    return <PhotoCheckingView rows={rows} onCancel={leaveView} onBack={leaveView} />;
  }
  if (view === 'review' && current !== undefined) {
    return (
      <PhotoQualityReviewView
        key={current.id}
        photo={{ id: current.id, uri: current.uri }}
        index={currentIndex}
        total={items.length}
        reviewedCount={summary.reviewed}
        status={current.status}
        report={currentReport}
        onDecide={decide}
        onRetake={() => openCamera(current.id)}
        onRetry={retryCurrent}
        onBack={leaveView}
      />
    );
  }
  if (view === 'complete') {
    return (
      <PhotosReviewedView
        summary={{
          total: summary.total,
          passed: summary.passed,
          needsImprovement: summary.needsImprovement,
          failed: summary.failed,
          unableToCheck: summary.unableToCheck,
          overridden: summary.overridden,
          acknowledged: summary.acknowledged,
        }}
        canContinue={summary.allReviewed}
        onContinue={continueToDetails}
        onBack={leaveView}
      />
    );
  }

  return (
    <CapturedPhotosScreen
      photos={photos}
      reviewedCount={summary.reviewed}
      onCheckQuality={checkQuality}
      selection={selection}
      busy={busy}
      onSelect={index => setStored(selectionAt(photos, index))}
      onRetake={() => {
        const target = photos[selection.index];
        if (target !== undefined) {
          openCamera(target.id);
        }
      }}
      onRemoveConfirmed={removeSelected}
      onAddMore={() => openCamera()}
      maxPhotos={OBSERVATION_MAX_PHOTOS}
      onBack={goBack}
    />
  );
}
