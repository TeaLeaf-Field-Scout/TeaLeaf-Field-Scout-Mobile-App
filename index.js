/**
 * @format
 */

// Must be first: installs crypto.getRandomValues (React Native has none), which
// the database key generator requires. It is never replaced by Math.random.
import 'react-native-get-random-values';
import { AppRegistry } from 'react-native';
import App from './src/app/App';
import { name as appName } from './app.json';
import { registerNativeLocationPort } from './src/services/location/nativeLocationDeps';
import { setCapturePorts } from './src/features/observations/capture/ports';
import { registerNativeCameraPort } from './src/services/camera/registerNativeCameraPort';
import { registerNativePhotoCheckPort } from './src/services/camera/registerNativePhotoCheckPort';
import { runStartupStagingDryRun } from './src/features/observations/camera/startupStagingScan';
import { registerNetInfoConnectivityPort } from './src/services/connectivity/netInfoConnectivityPort';

// Device GPS for the observation Location step (F3.3-C). Foreground only; asks nothing until
// the worker taps "Use my location".
registerNativeLocationPort();

// Camera availability for the observation Photos step (C6.3). It only reads the camera permission: it never asks for
// it, never opens the camera and never captures (photos are taken only on the camera screen).
registerNativeCameraPort(setCapturePorts);

// The technical photo quality check for the Photos step (Step 3, Image Quality Check). Registering it loads nothing: the image
// and file libraries load on the first check. It reads photo files only and never changes, moves or deletes one.
registerNativePhotoCheckPort(setCapturePorts);

// Real online/offline state. It makes no network request of its own (docs/CONNECTIVITY.md).
registerNetInfoConnectivityPort();

// DEBUG builds only (decision D-6): turns local draft persistence on, with the synthetic debug workspace. It turns the
// persistence flag on FIRST and synchronously, so photo files are deleted draft-aware from the very start (a release bundle
// drops this branch, and the flag cannot be turned on in a release build anyway).
// In a debug build the installer also starts the dry run once the draft stores are known (it needs the photo rows to tell a draft's
// file from an orphan); in a release build the plain call below does.
if (__DEV__) {
  require('./src/dev/db/installPersistence').installDebugPersistence();
} else {
  // BUG-03: a read-only DRY RUN that logs which staged photos nothing references. It deletes, moves and changes nothing, and it
  // does not wait: start-up is not delayed.
  runStartupStagingDryRun();
}

AppRegistry.registerComponent(appName, () => App);
