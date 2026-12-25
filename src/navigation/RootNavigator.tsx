import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuthStore } from '../features/auth/authStore';
import { CameraRouteScreen } from '../features/observations/camera/CameraRoute';
import { CapturedPhotosRouteScreen } from '../features/observations/camera/CapturedPhotosRoute';
import {
  CaptureDetailsScreen,
  CaptureLocationScreen,
  CapturePhotosScreen,
  CaptureReviewScreen,
} from '../features/observations/screens/CaptureStepScreens';
import { CorrectionDetailsScreen } from '../features/corrections/screens/CorrectionDetailsScreen';
import { ReviseObservationScreen } from '../features/corrections/screens/ReviseObservationScreen';
import { ReviewRequestsScreen } from '../features/corrections/screens/ReviewRequestsScreen';
import { DraftDetailsScreen } from '../features/drafts/screens/DraftDetailsScreen';
import { DraftsScreen } from '../features/drafts/screens/DraftsScreen';
import { ObservationDetailsScreen } from '../features/observations/screens/ObservationDetailsScreen';
import { ObservationHistoryScreen } from '../features/observations/screens/ObservationHistoryScreen';
import { ScopeSelectScreen } from '../features/scope/screens/ScopeSelectScreen';
import { HelpAboutScreen } from '../features/settings/screens/HelpAboutScreen';
import { SecurityScreen } from '../features/settings/screens/SecurityScreen';
import { SettingsScreen } from '../features/settings/screens/SettingsScreen';
import { SyncCenterScreen } from '../features/sync/screens/SyncCenterScreen';
import { ChangePasswordScreen } from '../features/profile/screens/ChangePasswordScreen';
import { ProfileScreen } from '../features/profile/screens/ProfileScreen';
import { StorageNetworkHelpScreen } from '../features/profile/screens/StorageNetworkHelpScreen';
import { CompleteTaskScreen } from '../features/tasks/screens/CompleteTaskScreen';
import { TaskDetailsScreen } from '../features/tasks/screens/TaskDetailsScreen';
import { AuthNavigator } from './AuthNavigator';
import { MainTabNavigator } from './MainTabNavigator';
import { FLOW_ROUTE_NAMES } from './routes';
import type { FlowRouteName } from './routes';
import { RoutePlaceholderScreen } from './screens/RoutePlaceholderScreen';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * The flow routes that have a real screen. No route is added here: each key is an
 * existing route in `FLOW_ROUTES`. TaskDetails (F01), Profile (D6), History (F2.3),
 * ChangePassword and StorageNetworkHelp (F2.5), the four capture routes (F3.2), and the eight former placeholders (UI
 * completion): Settings, Security and Help & about are real screens, and Select division, Drafts, Draft details, Sync
 * Center and Observation details are honest "not available in this version" screens (nothing is invented or simulated).
 */
const BUILT_SCREENS: Partial<Record<FlowRouteName, React.ComponentType>> = {
  ReviewRequests: ReviewRequestsScreen,
  CorrectionDetails: CorrectionDetailsScreen,
  ReviseObservation: ReviseObservationScreen,
  TaskDetails: TaskDetailsScreen,
  CompleteTask: CompleteTaskScreen,
  Profile: ProfileScreen,
  History: ObservationHistoryScreen,
  ChangePassword: ChangePasswordScreen,
  StorageNetworkHelp: StorageNetworkHelpScreen,
  CaptureLocation: CaptureLocationScreen,
  CapturePhotos: CapturePhotosScreen,
  CaptureDetails: CaptureDetailsScreen,
  CaptureReview: CaptureReviewScreen,
  ScopeSelect: ScopeSelectScreen,
  Drafts: DraftsScreen,
  DraftDetails: DraftDetailsScreen,
  SyncCenter: SyncCenterScreen,
  ObservationDetails: ObservationDetailsScreen,
  Settings: SettingsScreen,
  Security: SecurityScreen,
  HelpAbout: HelpAboutScreen,
};

/**
 * Debug-only Design Kit. It is loaded with `require` inside the `__DEV__`
 * check, not imported at the top of the file: Metro folds `__DEV__` to
 * `false` in release builds and drops the whole branch, so the Design Kit
 * never enters a release bundle. (A top-level `import` would keep it.)
 */
const DesignKitScreen = __DEV__
  ? (require('../dev/DesignKitScreen') as typeof import('../dev/DesignKitScreen'))
      .DesignKitScreen
  : null;

/**
 * Debug-only Developer tools list (the former debug rows of More, grouped, plus the worker-preview switch). Same guarded load.
 */
const DevToolsScreen = __DEV__
  ? (require('../dev/DevToolsScreen') as typeof import('../dev/DevToolsScreen'))
      .DevToolsScreen
  : null;

/**
 * Development-only authentication simulation (demo sign-in, simulated
 * connection, demo password recovery). Same pattern as the Design Kit: loaded
 * with `require` inside the `__DEV__` check, never imported at the top, so a
 * release bundle drops the whole branch. Without it the auth and recovery ports
 * keep their release defaults: every request is "unavailable" and nothing can
 * sign in.
 */
const installAuthDemo = __DEV__
  ? (require('../dev/auth/installAuthDemo') as typeof import('../dev/auth/installAuthDemo'))
      .installAuthDemo
  : null;
installAuthDemo?.();

/**
 * Development-only testing panel (simulated connection, sign-in and recovery
 * results, and screen-state previews). Same guarded load as above: in a release
 * bundle this is `null`, so the panel and its controls do not exist. It is only
 * drawn while signed out.
 */
const AuthDebugPanel = __DEV__
  ? (require('../dev/auth/AuthDebugPanel') as typeof import('../dev/auth/AuthDebugPanel'))
      .AuthDebugPanel
  : null;

/**
 * The single root of the app. One NavigationContainer (owned by AppProviders)
 * holds this one stack, and the auth state decides which screens exist in it
 * (the documented React Navigation authentication flow):
 *
 * - signed out: only `Auth` (Splash, Login, password recovery);
 * - signed in: the five tabs, every flow route in `FLOW_ROUTES`, and the Design Kit.
 *
 * `signedIn` is set in exactly one place, the auth store, after the auth port
 * reports success; with the release default port that never happens. While
 * signed out the signed-in routes are not registered, so no navigation action
 * can reach them. When it flips, React Navigation removes the other group's
 * screens, so Back cannot return to Login from the app, or to the app from Login.
 */
export function RootNavigator() {
  const signedIn = useAuthStore((s) => s.signedIn);

  return (
    <>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {signedIn ? (
          <>
            <Stack.Screen name="MainTabs" component={MainTabNavigator} />
            {FLOW_ROUTE_NAMES.map((name) => (
              <Stack.Screen
                key={name}
                name={name}
                // Routes with a real screen (see BUILT_SCREENS); every other route is still a placeholder.
                component={BUILT_SCREENS[name] ?? RoutePlaceholderScreen}
              />
            ))}
            {DesignKitScreen ? (
              <Stack.Screen name="DesignKit" component={DesignKitScreen} />
            ) : null}
            {DevToolsScreen ? (
              <Stack.Screen name="DevTools" component={DevToolsScreen} />
            ) : null}
            {/* The camera (Camera module, C4): registered outside FLOW_ROUTES, like the Design Kit. */}
            <Stack.Screen name="Camera" component={CameraRouteScreen} />
            {/* The captured photos review (Camera module, C6.7): outside FLOW_ROUTES as well. */}
            <Stack.Screen name="CapturedPhotos" component={CapturedPhotosRouteScreen} />
          </>
        ) : (
          <Stack.Screen name="Auth" component={AuthNavigator} />
        )}
      </Stack.Navigator>
      {AuthDebugPanel && !signedIn ? <AuthDebugPanel /> : null}
    </>
  );
}
