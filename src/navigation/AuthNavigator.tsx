import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  ForgotWorkerIdRoute,
  LoginRoute,
  ResetSuccessRoute,
  SetNewPasswordRoute,
  SplashRoute,
  VerifyCodeRoute,
} from '../features/auth/navigation/AuthRoutes';
import type { AuthStackParamList } from './types';

const Stack = createNativeStackNavigator<AuthStackParamList>();

/**
 * The authentication stack: Splash, Login, and the three password-recovery
 * steps. It is NOT a second navigation root. It is one screen ("Auth") of the
 * root stack, which shows it only while the user is signed out, so it lives
 * inside the single NavigationContainer owned by `AppProviders`.
 *
 * Splash is the first route and is replaced by Login, so Back from Login does
 * not return to it. Language selection is not a route: it is the language
 * control and sheet on Login.
 */
export function AuthNavigator() {
  return (
    <Stack.Navigator
      initialRouteName="Splash"
      screenOptions={{ headerShown: false }}
    >
      <Stack.Screen name="Splash" component={SplashRoute} />
      <Stack.Screen name="Login" component={LoginRoute} />
      <Stack.Screen name="ForgotWorkerId" component={ForgotWorkerIdRoute} />
      <Stack.Screen name="VerifyCode" component={VerifyCodeRoute} />
      <Stack.Screen name="SetNewPassword" component={SetNewPasswordRoute} />
      <Stack.Screen name="ResetSuccess" component={ResetSuccessRoute} />
    </Stack.Navigator>
  );
}
