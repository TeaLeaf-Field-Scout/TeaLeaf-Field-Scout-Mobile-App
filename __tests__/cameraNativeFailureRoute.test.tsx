/**
 * @format
 * C6.5 (G8): the native camera library CANNOT LOAD, through the real navigator. Own file because it replaces the library
 * with a module that throws on import, which must not leak into other tests. Covers the route level of what
 * `cameraNativeFailure.test.tsx` covers for the loaders and the screen: the Photos step and the camera route both refuse
 * to enter an active capture flow, and nothing is created.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import i18n from '../src/i18n';
import { useAuthStore } from '../src/features/auth/authStore';
import { RootNavigator } from '../src/navigation/RootNavigator';
import type { RootStackParamList } from '../src/navigation/types';
import { setCapturePorts } from '../src/features/observations/capture/ports';
import { getCaptureState, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { hasCaptureController, resetCaptureControllerForTests } from '../src/services/camera/captureControllerRegistry';
import { resetCameraFsLoaderForTests } from '../src/services/camera/loadCameraFs';
import { resetCameraNativeLoadersForTests } from '../src/services/camera/loadCameraNative';
import { photoMetadataCount, resetPhotoMetadataStoreForTests } from '../src/services/camera/photoMetadataStore';
import { registerNativeCameraPort } from '../src/services/camera/registerNativeCameraPort';

// The camera library fails to load: every require of it throws (as in a build without the native module).
jest.mock('react-native-vision-camera', () => {
  throw new Error('native module react-native-vision-camera is not linked');
});

const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;

jest.setTimeout(30000);

type R = ReactTestRenderer.ReactTestRenderer;
const act = ReactTestRenderer.act;
const ref = createNavigationContainerRef<RootStackParamList>();
const mounted: R[] = [];

function Harness() {
  return (
    <SafeAreaProvider>
      <NavigationContainer ref={ref}>
        <RootNavigator />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
  });
}

async function render(): Promise<R> {
  let renderer!: R;
  await act(async () => {
    renderer = ReactTestRenderer.create(<Harness />);
  });
  mounted.push(renderer);
  return renderer;
}

const hasId = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const texts = (r: R) =>
  r.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')))
    .join(' | ');
const pressable = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function')[0];
const stackNames = () => (ref.getRootState()?.routes ?? []).map(route => route.name as string);

beforeEach(async () => {
  useAuthStore.setState({ signedIn: true });
  resetCaptureControllerForTests();
  resetCameraNativeLoadersForTests();
  resetCameraFsLoaderForTests();
  resetCaptureSession();
  resetPhotoMetadataStoreForTests();
  setCapturePorts(null);
  for (const value of Object.values(RNFS)) {
    if (typeof value === 'function') value.mockClear();
  }
  await i18n.changeLanguage('en');
});

afterEach(async () => {
  await act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
    await new Promise<void>(resolve => setTimeout(resolve, 50));
  });
  setCapturePorts(null);
  resetCaptureSession();
});

describe('the native camera library cannot load', () => {
  test('Photos step: the camera port answers "unavailable", the entry is disabled with the notice, and pressing it does not open the camera', async () => {
    startCaptureSession();
    expect(registerNativeCameraPort(setCapturePorts)).toBe(true); // registration itself never loads the library
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await settle();

    expect(hasId(r, 'capture-camera-notice-unavailable')).toBe(true);
    expect(r.root.findAll(n => n.props.testID === 'capture-open-camera' && typeof n.type === 'string')[0].props.accessibilityState.disabled).toBe(true);
    await act(async () => {
      pressable(r, 'capture-open-camera').props.onPress();
    });
    await settle();
    expect(stackNames()).toEqual(['MainTabs', 'CapturePhotos']);
    expect(hasCaptureController()).toBe(false);
  });

  test('camera route opened directly: "Camera unavailable" for a build without the camera, no shutter, no retry, nothing created', async () => {
    startCaptureSession();
    registerNativeCameraPort(setCapturePorts);
    const before = getCaptureState();
    const r = await render();
    await act(async () => {
      ref.navigate('Camera', { mode: 'specialized' });
    });
    await settle();

    expect(ref.getCurrentRoute()?.name).toBe('Camera');
    expect(hasId(r, 'camera-unavailable')).toBe(true);
    expect(texts(r)).toContain('The camera is not available in this version of the app.');
    expect(hasId(r, 'camera-shutter')).toBe(false); // a capture cannot be started
    expect(hasId(r, 'camera-try-again')).toBe(false); // a missing native module does not come back by retrying
    expect(hasCaptureController()).toBe(false);
    expect(getCaptureState()).toBe(before);
    expect(photoMetadataCount()).toBe(0);
    expect(RNFS.moveFile).not.toHaveBeenCalled();
    expect(RNFS.exists).not.toHaveBeenCalled(); // the file system is never even loaded

    await act(async () => {
      pressable(r, 'app-bar-back').props.onPress();
    });
    await settle();
    expect(stackNames()).toEqual(['MainTabs']);
  });

  test('the rest of the wizard is unaffected: the Photos step still shows its empty state and Next still works', async () => {
    startCaptureSession();
    registerNativeCameraPort(setCapturePorts);
    const r = await render();
    await act(async () => {
      ref.navigate('CapturePhotos');
    });
    await settle();
    expect(hasId(r, 'capture-photos-empty')).toBe(true);
    await act(async () => {
      pressable(r, 'capture-next').props.onPress();
    });
    await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CaptureDetails');
  });
});
