package com.tealeaf.fieldscout

import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "TeaLeafFieldScoutFoundation"

  /**
   * Never restore saved fragment state. react-native-screens requires this: its screen fragments cannot be
   * recreated by Android, so a relaunch of this activity with saved state (a configuration change such as a font
   * size change, or the process being recreated after Android killed it in the background) throws
   * "IllegalStateException: Screen fragments should never be restored" and the app crashes.
   * Passing null starts a clean activity instead; React Native state is rebuilt from JavaScript.
   * See the react-native-screens installation notes for Android:
   * https://github.com/software-mansion/react-native-screens/issues/17#issuecomment-424704067
   */
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
