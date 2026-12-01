import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuthStore } from '../auth/authStore';
import { getCapturePorts } from '../observations/capture/ports';
import type { LocationWatchHandlers } from '../observations/capture/ports';

/**
 * "Follow my location" (Map tab only, foreground only). DEFAULT OFF: nothing is watched until the worker turns it on.
 *
 * The watch runs only while ALL of these hold: the worker turned it on, this tab is focused and the app is in the foreground.
 * Leaving the tab, sending the app to the background, signing out or leaving the screen STOPS the watch and turns Follow OFF again
 * (the worker turns it on again deliberately; it never resumes by itself). A problem while watching (permission lost, location
 * services off) also stops it and is handed to the screen, which shows the existing problem message with a Retry.
 *
 * Positions are handed to the screen in memory only: no trail, no log, no upload, nothing persisted here.
 */
export function useFollowMyLocation(handlers: LocationWatchHandlers) {
  const navigation = useNavigation();
  const [following, setFollowing] = useState(false);
  const [focused, setFocused] = useState(() => navigation.isFocused?.() ?? true);
  const [active, setActive] = useState(() => AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const signedIn = useAuthStore(s => s.signedIn);
  const wasSignedIn = useRef(signedIn);
  // The latest handlers, so a re-render never restarts the watch.
  const latest = useRef(handlers);
  latest.current = handlers;

  const supported = typeof getCapturePorts().location.watchLocation === 'function';

  // Focus and blur of this tab.
  useEffect(() => {
    const offFocus = navigation.addListener?.('focus', () => setFocused(true));
    const offBlur = navigation.addListener?.('blur', () => {
      setFocused(false);
      setFollowing(false);
    });
    return () => {
      offFocus?.();
      offBlur?.();
    };
  }, [navigation]);

  // The app going to the background.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      const isActive = state === 'active';
      setActive(isActive);
      if (!isActive) {
        setFollowing(false);
      }
    });
    return () => subscription.remove();
  }, []);

  // Sign-out (true -> false).
  useEffect(() => {
    if (wasSignedIn.current && !signedIn) {
      setFollowing(false);
    }
    wasSignedIn.current = signedIn;
  }, [signedIn]);

  // The watch itself.
  useEffect(() => {
    if (!following || !focused || !active) {
      return undefined;
    }
    const watch = getCapturePorts().location.watchLocation;
    if (!watch) {
      setFollowing(false);
      return undefined;
    }
    const stop = watch.call(getCapturePorts().location, {
      onPosition: result => latest.current.onPosition(result),
      onProblem: result => {
        setFollowing(false);
        latest.current.onProblem(result);
      },
    });
    return stop;
  }, [following, focused, active]);

  const toggle = useCallback((on: boolean) => setFollowing(on), []);
  return { following, supported, setFollowing: toggle };
}
