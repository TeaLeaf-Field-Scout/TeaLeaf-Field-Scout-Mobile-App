import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import { setCapturePorts } from '../../features/observations/capture/ports';
import { setLocationPermissionLevelReader } from '../../features/observations/capture/locationPermissionLevel';
import type { LocationPermissionLevel } from '../../features/observations/capture/locationPermissionLevel';
import { createNativeLocationPort } from './NativeLocationPort';
import type { AndroidPermissionOutcome, NativeLocationDeps } from './NativeLocationPort';

/**
 * The real native bindings for `createNativeLocationPort` (F3.3-C): React Native's
 * `PermissionsAndroid` on Android and `@react-native-community/geolocation` for the
 * position. Foreground only. Nothing else in the app imports either library.
 *
 * The Android LOCATION MANAGER provider is selected (not Google Play Services), so the
 * app does not depend on Play Services being present.
 */

const outcome = (value: string | undefined): AndroidPermissionOutcome =>
  value === PermissionsAndroid.RESULTS.GRANTED
    ? 'granted'
    : value === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
      ? 'never_ask_again'
      : 'denied';

let configured = false;
const configure = () => {
  if (configured) {
    return;
  }
  Geolocation.setRNConfiguration({
    skipPermissionRequests: false,
    authorizationLevel: 'whenInUse',
    locationProvider: 'android',
  });
  configured = true;
};

export function createNativeLocationDeps(): NativeLocationDeps {
  return {
    platform: Platform.OS,
    now: () => Date.now(),
    androidPermissions: {
      isGranted: permission =>
        PermissionsAndroid.check(
          permission === 'precise'
            ? PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
            : PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        ),
      request: async () => {
        const result = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        ]);
        return {
          precise: outcome(result[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]),
          approximate: outcome(result[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION]),
        };
      },
    },
    requestIosAuthorization: () =>
      new Promise<void>((resolve, reject) => {
        configure();
        Geolocation.requestAuthorization(
          () => resolve(),
          error => reject(error),
        );
      }),
    getCurrentPosition: (options, onSuccess, onError) => {
      configure();
      Geolocation.getCurrentPosition(onSuccess, onError, options);
    },
    watchPosition: (options, onSuccess, onError) => {
      configure();
      return Geolocation.watchPosition(onSuccess, onError, options);
    },
    clearWatch: id => Geolocation.clearWatch(id),
  };
}

/**
 * The CURRENT location permission level, for the approximate-location guidance (P5). READ-ONLY: it only calls
 * `PermissionsAndroid.check` (which never shows a prompt) and never requests anything. Android only: coarse without fine is
 * `approximate`. Other platforms, and any failure, are `unknown` (no guidance is shown for it).
 */
export async function readNativeLocationPermissionLevel(): Promise<LocationPermissionLevel> {
  if (Platform.OS !== 'android') {
    return 'unknown';
  }
  const permissions = createNativeLocationDeps().androidPermissions;
  if (!permissions) {
    return 'unknown';
  }
  const precise = await permissions.isGranted('precise');
  if (precise) {
    return 'precise';
  }
  return (await permissions.isGranted('approximate')) ? 'approximate' : 'none';
}

/** Registers the device-GPS adapter as the capture `LocationPort`. Called once at app start. */
export function registerNativeLocationPort(): void {
  setCapturePorts({ location: createNativeLocationPort(createNativeLocationDeps()) });
  setLocationPermissionLevelReader(readNativeLocationPermissionLevel);
}
