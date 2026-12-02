import type { AuthStackParamList, MainTabParamList, RootStackParamList } from './types';

/**
 * Registry of the routes that are placeholders in Milestone 1, with the i18n
 * key of each title. One list drives the navigator, so a route cannot be added
 * without a title in every language (a test checks this).
 */
export const FLOW_ROUTES = {
  ScopeSelect: 'routes.scopeSelect',
  CaptureLocation: 'routes.captureLocation',
  CapturePhotos: 'routes.capturePhotos',
  CaptureDetails: 'routes.captureDetails',
  CaptureReview: 'routes.captureReview',
  Drafts: 'routes.drafts',
  DraftDetails: 'routes.draftDetails',
  SyncCenter: 'routes.syncCenter',
  History: 'routes.history',
  ObservationDetails: 'routes.observationDetails',
  ReviewRequests: 'routes.reviewRequests',
  CorrectionDetails: 'routes.correctionDetails',
  ReviseObservation: 'routes.reviseObservation',
  TaskDetails: 'routes.taskDetails',
  CompleteTask: 'routes.completeTask',
  Profile: 'routes.profile',
  Settings: 'routes.settings',
  Security: 'routes.security',
  HelpAbout: 'routes.helpAbout',
  ChangePassword: 'routes.changePassword',
  StorageNetworkHelp: 'routes.storageNetworkHelp',
} as const satisfies Partial<Record<keyof RootStackParamList, string>>;

export type FlowRouteName = keyof typeof FLOW_ROUTES;

export const FLOW_ROUTE_NAMES = Object.keys(FLOW_ROUTES) as FlowRouteName[];

/** The five tabs and the i18n key of each label. */
export const TAB_LABEL_KEYS = {
  Home: 'tabs.home',
  Capture: 'tabs.capture',
  Tasks: 'tabs.tasks',
  Map: 'tabs.map',
  More: 'tabs.more',
} as const satisfies Record<keyof MainTabParamList, string>;

/** Authentication flow route names, in the order the flow starts. */
export const AUTH_ROUTE_NAMES: (keyof AuthStackParamList)[] = [
  'Splash',
  'Login',
  'ForgotWorkerId',
  'VerifyCode',
  'SetNewPassword',
  'ResetSuccess',
];
