import { useCallback, useEffect, useRef, useState } from 'react';
import type { CaptureRequest } from '../../../services/camera/cameraAdapterTypes';
import { createCameraCaptureHandler } from '../../../services/camera/cameraCaptureHandler';
import { photoMatchesAspect } from '../../../services/camera/cameraMapping';
import { sweepEmptyCaptureTemps } from '../../../services/camera/captureTempCleanup';
import type { CameraCaptureHandler, CameraCaptureHandlerDeps } from '../../../services/camera/cameraCaptureHandler';
import {
  activeCaptureSessionId,
  deliverCapturedPhoto,
  deliverReplacementPhoto,
  startSessionPhotoCleanup,
} from './cameraCaptureSink';
import type { createCameraCaptureSink, createCapturedPhotoReplacer } from './cameraCaptureSink';
import type { AspectRatio } from './cameraSettings';
import { defaultAppStateSource } from './useCameraSession';
import type { AppStateSource } from './useCameraSession';

/**
 * Owns the capture handler of one camera screen visit (Camera module, phase C6.2) and gives the screen the
 * `onCapture` function it expects. The screen and the route stay free of pipeline details.
 *
 * LIFECYCLE
 * - The handler is created in an EFFECT, never in render: a handler's `dispose` is permanent, and React
 *   StrictMode runs mount, unmount, mount again. The first handler is disposed by the first cleanup and a
 *   second one is created, so exactly ONE handler is live at any time. Until it exists `onCapture` is
 *   `undefined`, which keeps the shutter disabled (the camera is not ready that early anyway).
 * - Leaving the screen (unmount) disposes the handler: a capture still running is cancelled, its late file is
 *   removed by the pipeline and nothing is delivered.
 * - Losing focus, or the app leaving the foreground, CANCELS the running capture (the same cleanup), but the
 *   handler stays usable when the screen comes back.
 *
 * DELIVERY
 * - Delivery goes through the capture sink (C6.1), so a photo is added to the observation session only when a
 *   session is active and the id is new; otherwise the sink throws and the handler removes the staged file.
 * - SESSION OWNERSHIP (C6.5.1): the session active when a capture STARTS owns it. That id is recorded here and handed to
 *   the sink at delivery, which refuses the photo if a different session is active by then (the observation was
 *   discarded and another started while the capture ran). The refusal is a thrown error, so the handler removes the
 *   staged file and the screen shows "Photo couldn't be saved".
 * - RETAKE (C6.6): when `retakePhotoId` is given, a capture REPLACES that photo instead of adding one (see
 *   `createCapturedPhotoReplacer`): the replacement keeps the original's position, and only after it succeeded is the
 *   original removed. Like the owner, the target is recorded when the capture STARTS. If anything fails, the
 *   original stays exactly as it was.
 * - DISCARD CLEANUP (C6.6): opening the camera starts (once) the cleanup that deletes a session's photos when that
 *   session is discarded or reset. That is before any photo can exist.
 * - A successful delivery calls `onDelivered` ONCE when it is given. A normal capture gives none: the camera STAYS OPEN so the
 *   worker can keep taking photos (C6.8 UX); only a retake returns to the review screen through it.
 * - EMPTY TEMPORARY FILES (defect D1): an interrupted native capture leaves a 0-byte file in the app cache. Opening the camera and
 *   the app returning to the foreground sweep such files (`sweepEmptyCaptureTemps`, which never touches a photo or a capture in
 *   progress); the handler also sweeps after a failed or cancelled capture.
 * - REPEATED TAPS share ONE run: while a capture is in progress, another call returns the same promise instead of
 *   starting a second capture, so a photo can never be delivered twice and `onDelivered` is called once.
 *   (The screen also locks its shutter; this is the second guard, below the handler's own single-flight.)
 *
 * - ASPECT CHECK (BUG-01): the shutter request carries the selected aspect ratio. After a successful delivery the saved photo's
 *   REAL width and height are compared with it (2% tolerance, either orientation). A mismatch is reported through
 *   `aspectMismatch` so the screen can say so; nothing is changed or cropped. A new capture clears it.
 *
 * `onCapture` never rejects: any failure is `false`, which the screen shows as "Photo couldn't be saved".
 */
export interface CameraCaptureOptions {
  /** Whether the camera screen is focused in the navigator. */
  screenFocused: boolean;
  /** Called once after a photo was captured, validated, staged and delivered to the session. Omit it to stay on the camera. */
  onDelivered?: () => void;
  /** When set, a capture replaces this photo (a retake) instead of adding a new one. */
  retakePhotoId?: string;
  /** Test seam: builds the handler. Defaults to the real handler. */
  createHandler?: (deps: CameraCaptureHandlerDeps) => CameraCaptureHandler;
  /** Test seam: the app foreground source. */
  appState?: AppStateSource;
  /** Test seam: the empty-temp-file sweep. Defaults to the real one. */
  sweepTemps?: () => Promise<unknown>;
  /** Where the photos go. Default: the observation in progress. Read once, when the screen mounts. */
  target?: CaptureTarget;
}

/** One holder of photos the camera can deliver to. */
export interface CaptureTarget {
  activeSessionId: () => string | null;
  deliver: ReturnType<typeof createCameraCaptureSink>;
  replace: ReturnType<typeof createCapturedPhotoReplacer>;
  /** Starts (once) the cleanup of a session's files when that session is thrown away. */
  startCleanup: () => void;
}

const observationTarget: CaptureTarget = {
  activeSessionId: () => activeCaptureSessionId(),
  deliver: (photo, owner) => deliverCapturedPhoto(photo, owner),
  replace: (photo, owner, replaceId) => deliverReplacementPhoto(photo, owner, replaceId),
  startCleanup: () => startSessionPhotoCleanup(),
};

/** The last saved photo did not have the selected aspect ratio: what was asked for and what was actually saved. */
export interface AspectMismatch {
  requested: AspectRatio;
  width: number;
  height: number;
}

export interface CameraCapture {
  /** `undefined` until the handler exists. Stable between renders while the handler is the same. */
  onCapture: ((request: CaptureRequest) => Promise<boolean>) | undefined;
  /** Set when the photo saved by the latest capture does not have the selected aspect ratio; `null` otherwise. */
  aspectMismatch: AspectMismatch | null;
}

export function useCameraCapture(options: CameraCaptureOptions): CameraCapture {
  const { screenFocused } = options;
  const appState = options.appState ?? defaultAppStateSource;
  const target = useRef(options.target ?? observationTarget).current;

  // The latest callbacks, read at call time, so changing them never recreates the handler.
  const onDeliveredRef = useRef(options.onDelivered);
  onDeliveredRef.current = options.onDelivered;
  const createRef = useRef(options.createHandler ?? createCameraCaptureHandler);
  createRef.current = options.createHandler ?? createCameraCaptureHandler;
  const sweepRef = useRef(options.sweepTemps ?? sweepEmptyCaptureTemps);
  sweepRef.current = options.sweepTemps ?? sweepEmptyCaptureTemps;
  const sweep = useCallback(() => {
    Promise.resolve()
      .then(() => sweepRef.current())
      .catch(() => undefined);
  }, []);

  const [handler, setHandler] = useState<CameraCaptureHandler | null>(null);
  const [aspectMismatch, setAspectMismatch] = useState<AspectMismatch | null>(null);
  // The aspect selected when the capture in progress started, and the real size of the photo it delivered.
  const requestedAspect = useRef<AspectRatio | undefined>(undefined);
  const lastSaved = useRef<{ width: number; height: number } | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  // The session that owns the capture in progress (null: none was active when it started, so nothing can receive it).
  const owner = useRef<string | null>(null);
  // The photo the capture in progress replaces (a retake), recorded when it STARTS; undefined for a normal capture.
  const retake = useRef<string | undefined>(undefined);
  const retakeLatest = useRef(options.retakePhotoId);
  retakeLatest.current = options.retakePhotoId;

  // One handler per mount; disposed on unmount (and by StrictMode's simulated unmount).
  useEffect(() => {
    target.startCleanup();
    sweep(); // empty temp files from an earlier interrupted capture (before any capture of this visit can start)
    const created = createRef.current({
      sweepTemps: () => sweepRef.current(),
      onPhotoCaptured: async photo => {
        const replaceId = retake.current;
        if (replaceId === undefined) {
          target.deliver(photo, owner.current);
        } else {
          await target.replace(photo, owner.current, replaceId);
        }
        lastSaved.current = { width: photo.width, height: photo.height };
      },
    });
    setHandler(created);
    return () => {
      created.dispose();
      inFlight.current = null;
    };
  }, [sweep, target]);

  // Losing focus abandons a running capture.
  useEffect(() => {
    if (!screenFocused) {
      handler?.cancel();
    }
  }, [handler, screenFocused]);

  // So does the app leaving the foreground.
  useEffect(() => {
    if (!handler) {
      return undefined;
    }
    return appState.subscribe(next => {
      if (next !== 'active') {
        handler.cancel();
      } else {
        sweep(); // back in the foreground: remove an interrupted capture's empty file (never while a capture runs)
      }
    });
  }, [handler, appState, sweep]);

  const onCapture = useCallback(
    (request: CaptureRequest): Promise<boolean> => {
      if (!handler) {
        return Promise.resolve(false);
      }
      const running = inFlight.current;
      if (running !== null) {
        return running;
      }
      owner.current = target.activeSessionId(); // recorded once per capture, never by a repeated tap
      retake.current = retakeLatest.current;
      requestedAspect.current = request.aspect;
      lastSaved.current = null;
      setAspectMismatch(null);
      const run: Promise<boolean> = handler
        .handleCapture(request)
        .then(delivered => {
          if (delivered) {
            const asked = requestedAspect.current;
            const saved = lastSaved.current;
            if (asked !== undefined && saved !== null && !photoMatchesAspect(asked, saved)) {
              setAspectMismatch({ requested: asked, width: saved.width, height: saved.height });
            }
            onDeliveredRef.current?.();
          }
          return delivered;
        })
        .catch(() => false)
        .finally(() => {
          if (inFlight.current === run) {
            inFlight.current = null;
          }
        });
      inFlight.current = run;
      return run;
    },
    [handler, target],
  );

  return { onCapture: handler ? onCapture : undefined, aspectMismatch };
}
