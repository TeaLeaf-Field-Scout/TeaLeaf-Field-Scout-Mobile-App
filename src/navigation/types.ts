import type { NavigatorScreenParams } from '@react-navigation/native';
import type { CaptureMode } from '../features/observations/camera/cameraSettings';

/**
 * Typed route map for the whole app (Milestone 1: structure only).
 *
 * Every screen except the five tab screens is a placeholder in this
 * milestone. The routes exist so later milestones add behaviour, not routing.
 * Route names are the navigation contract: no route carries business data.
 * The `*Id` params are opaque identifiers owned by the milestone that adds the
 * entry point; nothing here defines a schema or an API shape.
 */

/** The five bottom tabs (requirements document section 5.1). */
export type MainTabParamList = {
  Home: undefined;
  Capture: undefined;
  Tasks: undefined;
  Map: undefined;
  More: undefined;
};

export type RootStackParamList = {
  /**
   * The authentication flow. Registered ONLY while the user is signed out; the
   * signed-in screens below are registered only while signed in (the documented
   * React Navigation authentication pattern: one root, one container).
   */
  Auth: NavigatorScreenParams<AuthStackParamList> | undefined;

  MainTabs: NavigatorScreenParams<MainTabParamList>;

  /** Scope / division selection (reached from Home). */
  ScopeSelect: undefined;

  /** Observation capture wizard steps, in order (Capture tab). */
  CaptureLocation: undefined;
  CapturePhotos: undefined;
  /** `showErrors`: set when the worker comes back from the Validation view with Edit, so the required-field messages show. */
  CaptureDetails: { showErrors?: boolean } | undefined;
  CaptureReview: undefined;

  /**
   * The camera (Camera module, phase C4). A full-screen route registered in the root stack OUTSIDE the
   * placeholder registry `FLOW_ROUTES`. Nothing navigates to it yet (the Photos step entry is phase C6).
   * `mode` defaults to Normal; `retakePhotoId` is an opaque id that only marks a retake.
   */
  /** `forTask`: the photos belong to the Task completion in progress, not to the observation. */
  /** `forRevision`: the photos belong to the Review Requests revision in progress (Batch 8), not to the observation or a Task. */
  Camera: { mode?: CaptureMode; retakePhotoId?: string; forTask?: boolean; forRevision?: boolean } | undefined;

  /**
   * The "Captured photos (n)" review screen (Camera module, phase C6.7): the photos of the observation in progress,
   * with Retake, Remove and Add more. Registered in the root stack OUTSIDE the placeholder registry `FLOW_ROUTES`,
   * like `Camera`. It takes no parameters; it is opened from the camera screen's button that shows the captured photos.
   */
  CapturedPhotos: undefined;

  /** Drafts (reached from Home). */
  Drafts: undefined;
  DraftDetails: { draftId: string };

  /** Sync Center (reached from Home and More). */
  SyncCenter: undefined;

  /** History (reached from More). */
  History: undefined;
  ObservationDetails: { observationId: string };

  /** Review Requests (Batch 8), reached from More: the list, one request, and the revision of its observation. */
  ReviewRequests: undefined;
  CorrectionDetails: { correctionId: string };
  ReviseObservation: { correctionId: string };

  /** A task opened from My Tasks. */
  TaskDetails: { taskId: string };
  /** The completion screen of a Task assignment, reached from its Task Details. */
  CompleteTask: { taskId: string };

  /** More menu destinations. */
  Profile: undefined;
  Settings: undefined;
  Security: undefined;
  HelpAbout: undefined;

  /** Profile sub-screens (F2.5), both reached from Profile. No parameters. */
  ChangePassword: undefined;
  StorageNetworkHelp: undefined;

  /** Debug builds only. Not registered in release builds. */
  DesignKit: undefined;
  /** Debug builds only: the developer tools list (Design Kit, database check, review requests check, worker preview). Not registered in release builds. */
  DevTools: undefined;
};

/**
 * Authentication flow (Milestone 1). It is the `Auth` screen of the root stack,
 * shown while signed out. Route names are the navigation contract: no route
 * carries credentials, codes or passwords.
 */
export type AuthStackParamList = {
  Splash: undefined;
  Login: undefined;
  ForgotWorkerId: undefined;
  /**
   * `requestFailed` is set when the code request itself could not be made, so
   * "Try again" goes back and asks again instead of retrying verification.
   */
  VerifyCode: { requestFailed?: boolean } | undefined;
  SetNewPassword: undefined;
  ResetSuccess: undefined;
};

declare global {
  namespace ReactNavigation {
    // Makes `useNavigation()` and `navigate()` typed app-wide.
    interface RootParamList extends RootStackParamList {}
  }
}
