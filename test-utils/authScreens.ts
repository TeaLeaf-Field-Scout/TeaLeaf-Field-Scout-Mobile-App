import ReactTestRenderer from 'react-test-renderer';
import i18n from '../src/i18n';
import { setAuthAdapter } from '../src/features/auth/authPort';
import { useAuthStore } from '../src/features/auth/authStore';
import { setConnectivitySource } from '../src/services/connectivity';
import {
  resetDemoConnectivity,
  setDemoConnectivity,
} from '../src/dev/auth/demoConnectivity';
import { useAppStore } from '../src/store';
import type { AppLanguage } from '../src/types';

type Renderer = ReactTestRenderer.ReactTestRenderer;

/** Fixed translator for one language, so expected text comes from the locale files. */
export const tr = (lang: AppLanguage = 'en') => i18n.getFixedT(lang);

/** Text of every Text element whose children are plain strings. */
export function leafTexts(r: Renderer): string[] {
  return r.root
    .findAll(n => (n.type as unknown) === 'Text')
    .filter(n => n.children.every(child => typeof child === 'string'))
    .map(n => n.children.join(''));
}

/**
 * The innermost element with this testID that has a press handler: for a Button
 * that is the Pressable (which ignores presses while disabled or busy), not the
 * Button wrapper that holds the caller's own handler.
 */
export function pressableById(r: Renderer, testID: string) {
  const matches = r.root.findAll(
    n => n.props.testID === testID && typeof n.props.onPress === 'function',
  );
  const match = matches[matches.length - 1];
  if (!match) {
    throw new Error(`No pressable with testID "${testID}"`);
  }
  return match;
}

/** Whether something is actually drawn with this testID (a native element, not a wrapper that rendered nothing). */
export function hasTestId(r: Renderer, testID: string): boolean {
  return (
    r.root.findAll(n => n.props.testID === testID && typeof n.type === 'string').length > 0
  );
}

/** Number of react-native-svg elements below a node (an icon is drawn). */
export function svgCount(node: { findAll: (p: (n: { type: unknown }) => boolean) => unknown[] }) {
  return node.findAll(n => typeof n.type === 'string' && (n.type as string).startsWith('RNSVG')).length;
}

/** The TextInput (host element) of a TextField with this testID. */
export function inputById(r: Renderer, testID: string) {
  const match = r.root.findAll(
    n => n.props.testID === `${testID}-input` && (n.type as unknown) === 'TextInput',
  )[0];
  if (!match) {
    throw new Error(`No input for "${testID}"`);
  }
  return match;
}

/** The element that carries a control's accessibility state (role, disabled, busy). */
export function a11yNode(r: Renderer, testID: string) {
  const match = r.root.findAll(
    n => n.props.testID === testID && n.props.accessibilityState !== undefined,
  )[0];
  if (!match) {
    throw new Error(`No accessible control with testID "${testID}"`);
  }
  return match;
}

/** Whether a Button is disabled, from its accessibility state. */
export function isDisabled(r: Renderer, testID: string): boolean {
  return a11yNode(r, testID).props.accessibilityState.disabled === true;
}

export function isBusy(r: Renderer, testID: string): boolean {
  return a11yNode(r, testID).props.accessibilityState.busy === true;
}

/** Types into a TextField. */
export async function type(r: Renderer, testID: string, text: string) {
  await ReactTestRenderer.act(() => {
    inputById(r, testID).props.onChangeText(text);
  });
}

export async function press(r: Renderer, testID: string) {
  await ReactTestRenderer.act(async () => {
    pressableById(r, testID).props.onPress({});
  });
}

/** Back to the starting state between tests: language, auth, ports, simulated connectivity. */
export async function resetAuthTestState() {
  await ReactTestRenderer.act(async () => {
    setAuthAdapter(null);
    setConnectivitySource(null);
    resetDemoConnectivity();
    useAuthStore.getState().reset();
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
}

/** Starts the simulated connectivity at online so a test can switch it. */
export function useSimulatedConnectivity() {
  setDemoConnectivity('online');
  return setDemoConnectivity;
}
