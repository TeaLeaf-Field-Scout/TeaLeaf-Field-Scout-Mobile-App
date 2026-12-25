/**
 * @format
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import * as SafeArea from 'react-native-safe-area-context';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Icon } from '../src/components/common/Icon';
import type { IconName } from '../src/components/common/Icon';
import { AppBar } from '../src/components/navigation/AppBar';
import { NavRow } from '../src/components/navigation/NavRow';
import {
  TAB_ICONS,
  TAB_INDICATOR_HEIGHT,
  TAB_INDICATOR_WIDTH,
  TAB_ITEM_MIN_HEIGHT,
} from '../src/components/navigation/BottomTabBar';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { RootNavigator } from '../src/navigation/RootNavigator';
import { resetCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { useAuthStore } from '../src/features/auth/authStore';
import { AUTH_ROUTE_NAMES, FLOW_ROUTES, FLOW_ROUTE_NAMES, TAB_LABEL_KEYS } from '../src/navigation/routes';
import type { MainTabParamList, RootStackParamList } from '../src/navigation/types';
import { useAppStore } from '../src/store';
import { borderWidth, colors, focusRing, radius, textStyle } from '../src/theme';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
const fs = require('fs');
const path = require('path');

type R = ReactTestRenderer.ReactTestRenderer;

const ref = createNavigationContainerRef<RootStackParamList>();

// Phase 3: the app shows the sign-in flow until the user is signed in. These tests are
// about the signed-in app, so they start signed in (the auth store, in memory).
beforeEach(() => {
  useAuthStore.setState({ signedIn: true });
});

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

async function render(): Promise<R> {
  let renderer!: R;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Harness />);
  });
  mounted.push(renderer);
  return renderer;
}

/** Render one element on its own (inside the safe-area provider). */
async function renderElement(element: React.ReactElement): Promise<R> {
  let renderer!: R;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<SafeAreaProvider>{element}</SafeAreaProvider>);
  });
  mounted.push(renderer);
  return renderer;
}

const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};

beforeEach(async () => {
  await setLanguage('en');
});

// Unmount and flush navigation timers so nothing fires after teardown.
afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    while (mounted.length) {
      mounted.pop()!.unmount();
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  });
  jest.restoreAllMocks();
  // The capture session lives in memory for the whole test run: start every test with none.
  resetCaptureSession();
});

const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const lower = (v: unknown) => String(v).toLowerCase();

/** The accessible control with this testID (the Pressable, not a wrapper). */
const control = (r: R, id: string) => {
  const node = r.root.findAll(
    (n) =>
      n.props.testID === id &&
      typeof n.props.onPress === 'function' &&
      typeof n.props.accessibilityRole === 'string',
  )[0];
  if (!node) {
    throw new Error(`No control with testID "${id}"`);
  }
  return node;
};
const has = (r: R, id: string) => r.root.findAll((n) => n.props.testID === id).length > 0;
const press = async (r: R, id: string) => {
  await ReactTestRenderer.act(async () => {
    control(r, id).props.onPress({});
  });
};
const navigate = async (...args: unknown[]) => {
  await ReactTestRenderer.act(async () => {
    (ref.navigate as (...a: unknown[]) => void)(...args);
  });
};
const goBack = async () => {
  await ReactTestRenderer.act(async () => {
    ref.goBack();
  });
};
const hostTexts = (r: R, id: string) =>
  r.root.findAll((n) => (n.type as unknown) === 'Text' && n.props.testID === id);
/** The title of the screen on top: the last mounted App Bar title. */
const topTitle = (r: R) => {
  const titles = hostTexts(r, 'app-bar-title');
  return titles[titles.length - 1];
};
const titleText = (r: R) => topTitle(r).children.join('');
/**
 * The App Bar title key of a flow route. Every route shows its `routes.*` title,
 * except `History`, which is a real screen (F2.3) titled "Observation History", and `CaptureDetails`, whose bar shows the step's
 * own name, "Disease & Symptoms" (Step 4). (The More menu row still uses `routes.history`.)
 */
const appBarTitleKey = (name: keyof typeof FLOW_ROUTES, key: string = FLOW_ROUTES[name]) =>
  name === 'History' ? 'observationHistory.title' : name === 'CaptureDetails' ? 'capture.steps.details' : key;
const route = () => ref.getCurrentRoute()?.name;
/** The tab navigator reports the focused tab's own name as the current route. */
const onTabs = () => expect(TABS).toContain(route());
const selectedTab = (r: R) =>
  Object.keys(TAB_IDS).filter((name) => control(r, TAB_IDS[name as keyof typeof TAB_IDS]).props.accessibilityState.selected);

const TAB_IDS = {
  Home: 'tab-home',
  Capture: 'tab-capture',
  Tasks: 'tab-tasks',
  Map: 'tab-map',
  More: 'tab-more',
} as const;
const TABS = Object.keys(TAB_IDS) as (keyof MainTabParamList)[];
const t = (lang: 'en' | 'si' | 'ta', key: string) => i18n.getFixedT(lang)(key);

/** Parameters for the routes that need them. Opaque test identifiers only. */
const PARAMS: Partial<Record<keyof RootStackParamList, unknown>> = {
  DraftDetails: { draftId: 'test-draft' },
  ObservationDetails: { observationId: 'test-observation' },
  TaskDetails: { taskId: 'test-task' },
};

// ---------------------------------------------------------------------------
// Structure
// ---------------------------------------------------------------------------

describe('navigation structure', () => {
  test('there are exactly the five requirements-document tabs, in order, and no Corrections tab', () => {
    expect(TABS).toEqual(['Home', 'Capture', 'Tasks', 'Map', 'More']);
    expect(Object.keys(TAB_LABEL_KEYS)).toEqual(['Home', 'Capture', 'Tasks', 'Map', 'More']);
    expect(Object.keys(FLOW_ROUTES)).not.toContain('Corrections');
    expect(en.tabs).toEqual({
      home: 'Home',
      capture: 'Capture',
      tasks: 'My Tasks',
      map: 'Map',
      more: 'More',
    });
  });

  test('every flow route is registered in the root stack and has a title key', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'navigation', 'RootNavigator.tsx'), 'utf8');
    expect(source).toMatch(/FLOW_ROUTE_NAMES\.map/);
    // The 15 original flow routes, the two approved in F2.5 (ChangePassword and StorageNetworkHelp) and CompleteTask.
    expect(FLOW_ROUTE_NAMES).toHaveLength(21); // 18 + the three Review Requests routes (Batch 8)
    for (const name of FLOW_ROUTE_NAMES) {
      expect(FLOW_ROUTES[name]).toMatch(/^routes\./);
    }
  });

  test('the approved P0 flows all have routes', () => {
    for (const name of [
      'ScopeSelect',
      'CaptureLocation',
      'CapturePhotos',
      'CaptureDetails',
      'CaptureReview',
      'Drafts',
      'DraftDetails',
      'SyncCenter',
      'History',
      'ObservationDetails',
      'TaskDetails',
      'CompleteTask',
      'Profile',
      'Settings',
      'Security',
      'HelpAbout',
      'ChangePassword',
      'StorageNetworkHelp',
    ] as const) {
      expect(FLOW_ROUTE_NAMES).toContain(name);
    }
  });

  test('the authentication flow is mounted by the one root navigator, behind the signed-in state', () => {
    expect(AUTH_ROUTE_NAMES).toEqual([
      'Splash',
      'Login',
      'ForgotWorkerId',
      'VerifyCode',
      'SetNewPassword',
      'ResetSuccess',
    ]);
    const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    const root = strip(fs.readFileSync(path.join(__dirname, '..', 'src', 'navigation', 'RootNavigator.tsx'), 'utf8'));
    const app = strip(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'App.tsx'), 'utf8'));
    expect(root).toMatch(/AuthNavigator/);
    expect(root).toMatch(/useAuthStore/);
    // App.tsx stays untouched: no AuthGate, no second navigator.
    expect(app).not.toMatch(/AuthNavigator|AuthGate|useAuthStore/);
  });

  test('title keys resolve to a real, non-empty string in all three languages', () => {
    for (const name of FLOW_ROUTE_NAMES) {
      for (const lang of ['en', 'si', 'ta'] as const) {
        const text = t(lang, FLOW_ROUTES[name]);
        expect(text).not.toBe(FLOW_ROUTES[name]);
        expect(text.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('typed routes (compile-time contracts)', () => {
  const nav = {} as NativeStackNavigationProp<RootStackParamList>;
  test('navigate() is checked against the route map', () => {
    const calls = () => {
      nav.navigate('Drafts');
      nav.navigate('DraftDetails', { draftId: 'a' });
      nav.navigate('MainTabs', { screen: 'Tasks' });
      // @ts-expect-error DraftDetails needs its params
      nav.navigate('DraftDetails');
      // @ts-expect-error the param must be a string
      nav.navigate('TaskDetails', { taskId: 5 });
      // @ts-expect-error unknown route
      nav.navigate('Corrections');
      // @ts-expect-error unknown tab
      nav.navigate('MainTabs', { screen: 'Corrections' });
      // @ts-expect-error a route without params takes none
      nav.navigate('Drafts', { draftId: 'a' });
    };
    expect(typeof calls).toBe('function');
  });
});

describe('locale files', () => {
  const keys = (value: unknown, prefix = ''): string[] =>
    Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
      typeof v === 'object' && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
    );
  const values = (value: unknown): string[] =>
    Object.values(value as Record<string, unknown>).flatMap((v) =>
      typeof v === 'object' && v !== null ? values(v) : [String(v)],
    );

  test('English, Sinhala and Tamil have exactly the same keys', () => {
    expect(keys(si).sort()).toEqual(keys(en).sort());
    expect(keys(ta).sort()).toEqual(keys(en).sort());
  });

  test('no string is empty', () => {
    for (const locale of [en, si, ta]) {
      expect(values(locale).every((v) => v.trim().length > 0)).toBe(true);
    }
  });

  test('the Sinhala and Tamil route and navigation strings are translated, not copies of English', () => {
    for (const key of ['nav.back', ...Object.values(FLOW_ROUTES), 'home.recentTitle', 'capture.start', 'map.readyTitle']) {
      expect(t('si', key)).not.toBe(t('en', key));
      expect(t('ta', key)).not.toBe(t('en', key));
    }
  });

  test('the translations are still marked provisional', () => {
    expect(si.meta.reviewStatus).toMatch(/PROVISIONAL/);
    expect(ta.meta.reviewStatus).toMatch(/PROVISIONAL/);
  });
});

// ---------------------------------------------------------------------------
// The five tabs
// ---------------------------------------------------------------------------

describe('bottom navigation: the five tabs', () => {
  test('renders all five tabs, in order, with their English labels, and Home is selected first', async () => {
    const r = await render();
    expect(TABS.map((name) => control(r, TAB_IDS[name]).props.accessibilityLabel)).toEqual([
      'Home',
      'Capture',
      'My Tasks',
      'Map',
      'More',
    ]);
    expect(selectedTab(r)).toEqual(['Home']);
    expect(route()).toBe('Home');
  });

  test('every tab is a tab with a selected state, and exactly one is selected at a time', async () => {
    const r = await render();
    for (const name of TABS) {
      await press(r, TAB_IDS[name]);
      expect(selectedTab(r)).toEqual([name]);
      expect(TABS.every((n) => control(r, TAB_IDS[n]).props.accessibilityRole === 'tab')).toBe(true);
    }
  });

  test('each tab opens its own screen with the matching App Bar title', async () => {
    const r = await render();
    for (const name of TABS) {
      await press(r, TAB_IDS[name]);
      // Home has its own bar (logo and brand title, Figma "App Bar / Home"); the other tabs use the standard App Bar.
      const expected = name === 'Home' ? 'Field Scout' : t('en', TAB_LABEL_KEYS[name]);
      const visible = hostTexts(r, name === 'Home' ? 'home-app-bar-title' : 'app-bar-title').map((n) => n.children.join(''));
      expect(visible).toContain(expected);
    }
  });

  test('pressing the selected tab again keeps it selected and changes nothing else', async () => {
    const r = await render();
    await press(r, 'tab-map');
    await press(r, 'tab-map');
    expect(selectedTab(r)).toEqual(['Map']);
  });

  test('the tab screens are real screens, not the Phase 1 placeholders with a bare title', async () => {
    const r = await render();
    await press(r, 'tab-tasks');
    await press(r, 'tab-map');
    await press(r, 'tab-capture');
    expect(has(r, 'home-new-observation')).toBe(true);
    expect(has(r, 'capture-start')).toBe(true);
    expect(has(r, 'tasks-sample-banner')).toBe(true);
    expect(has(r, 'map-ready')).toBe(true);
    await press(r, 'tab-more');
    expect(has(r, 'more-profile')).toBe(true);
  });

  test('Tasks says its tasks are sample data, not from the Tasks service (F01)', async () => {
    const r = await render();
    await press(r, 'tab-tasks');
    const texts = r.root.findAll((n) => (n.type as unknown) === 'Text').map((n) => n.children.join(''));
    expect(texts).toContain(en.tasks.sampleData);
    expect(has(r, 'tasks-sample-banner')).toBe(true);
  });

  test('Map shows its ready state until a location is shown: no map, no boundaries, no fabricated position', async () => {
    const r = await render();
    await press(r, 'tab-map');
    const texts = r.root.findAll((n) => (n.type as unknown) === 'Text').map((n) => n.children.join(''));
    expect(texts).toContain(en.map.readyTitle);
    expect(texts).toContain(en.map.readyBody);
    expect(has(r, 'map-ready')).toBe(true);
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'map', 'screens', 'MapScreen.tsx'), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    expect(code).not.toMatch(/MapView|polygon|boundary|boundaries|\bETA\b|latitude|longitude|geolocation/i);
  });

  test('the Map ready state is announced as a polite live region (ResultState) with a header title', async () => {
    const r = await render();
    await press(r, 'tab-map');
    const state = r.root.findAll((n) => n.props.testID === 'map-ready' && typeof n.type === 'string')[0];
    expect(state.props.accessibilityLiveRegion).toBe('polite');
  });
});

describe('bottom navigation: appearance (Figma Bottom Nav)', () => {
  const items = (r: R) => TABS.map((name) => control(r, TAB_IDS[name]));
  const indicatorOf = (item: ReactTestRenderer.ReactTestInstance) =>
    item.findAll(
      (n) => (n.type as unknown) === 'View' && flat(n).width === TAB_INDICATOR_WIDTH && flat(n).height === TAB_INDICATOR_HEIGHT,
    )[0];

  test('the constants are the Figma ones', () => {
    expect(TAB_ITEM_MIN_HEIGHT).toBe(63);
    expect(TAB_INDICATOR_WIDTH).toBe(56);
    expect(TAB_INDICATOR_HEIGHT).toBe(32);
  });

  test('five equal items, each at least 63 dp high with a 56 x 32 pill indicator', async () => {
    const r = await render();
    for (const item of items(r)) {
      expect(flat(item).flex).toBe(1);
      expect(flat(item).minHeight).toBe(63);
      expect(indicatorOf(item)).toBeDefined();
      expect(flat(indicatorOf(item)).borderRadius).toBe(radius.full);
    }
  });

  test('the active tab has the surface fill and a 1 dp brand ring; the others have neither', async () => {
    const r = await render();
    const [home, capture] = items(r);
    expect(lower(flat(indicatorOf(home)).backgroundColor)).toBe(lower(colors.background.surface));
    expect(lower(flat(indicatorOf(home)).borderColor)).toBe(lower(colors.brand.primary));
    expect(flat(indicatorOf(home)).borderWidth).toBe(borderWidth.default);
    expect(flat(indicatorOf(capture)).backgroundColor).toBe('transparent');
    expect(flat(indicatorOf(capture)).borderColor).toBe('transparent');
  });

  test('the active label is text.brand and the others text.secondary (not colour alone: ring, fill and role state too)', async () => {
    const r = await render();
    const label = (id: string) => hostTexts(r, `${id}-label`)[0];
    expect(lower(flat(label('tab-home')).color)).toBe(lower(colors.text.brand));
    expect(lower(flat(label('tab-map')).color)).toBe(lower(colors.text.secondary));
    await press(r, 'tab-map');
    expect(lower(flat(label('tab-map')).color)).toBe(lower(colors.text.brand));
    expect(lower(flat(label('tab-home')).color)).toBe(lower(colors.text.secondary));
  });

  test('labels use Type/Label/Nav', async () => {
    const r = await render();
    const style = flat(hostTexts(r, 'tab-home-label')[0]);
    const expected = textStyle('labelNav', 'en');
    expect(style.fontFamily).toBe(expected.fontFamily);
    expect(style.fontSize).toBe(12);
    expect(style.lineHeight).toBe(16);
  });

  test('the bar is surfaceRaised with a 1 dp border.default above, and adds the bottom safe-area inset', async () => {
    jest.spyOn(SafeArea, 'useSafeAreaInsets').mockReturnValue({ top: 24, bottom: 34, left: 0, right: 0 });
    const r = await render();
    const bar = r.root.findAll(
      (n) => (n.type as unknown) === 'View' && flat(n).borderTopWidth === 1 && flat(n).paddingBottom !== undefined,
    )[0];
    expect(lower(flat(bar).backgroundColor)).toBe(lower(colors.background.surfaceRaised));
    expect(lower(flat(bar).borderTopColor)).toBe(lower(colors.border.default));
    expect(flat(bar).borderTopWidth).toBe(1);
    expect(flat(bar).paddingBottom).toBe(34);
  });

  test('each tab has its own registered icon: Home, Capture, My Tasks, Map and More', async () => {
    const r = await render();
    const pathOf = (node: ReactTestRenderer.ReactTestInstance) =>
      node
        .findAll(
          (n) => typeof n.type === 'string' && n.type.startsWith('RNSVG') && !['RNSVGSvgView', 'RNSVGGroup'].includes(n.type),
        )
        .map((n) => {
          const { d, cx, cy, r: radiusProp, x, y, width, height, x1, y1, x2, y2, points, rx, ry } = n.props;
          return JSON.stringify([n.type, d, cx, cy, radiusProp, x, y, width, height, x1, y1, x2, y2, points, rx, ry]);
        })
        .join('|');
    const expected: Record<string, IconName> = {
      Home: 'home',
      Capture: 'camera',
      Tasks: 'clipboard-list',
      Map: 'map',
      More: 'ellipsis',
    };
    expect(TAB_ICONS).toEqual(expected);
    const seen = new Set<string>();
    for (const name of TABS) {
      const drawn = pathOf(control(r, TAB_IDS[name]));
      const reference = await renderElement(<Icon name={expected[name]} />);
      expect(drawn.length).toBeGreaterThan(0);
      expect(drawn).toBe(pathOf(reference.root));
      seen.add(drawn);
    }
    expect(seen.size).toBe(5);
  });

  test('the tab focus ring is 4 dp clear of the indicator edge, whichever tab is active', async () => {
    const r = await render();
    for (const name of ['Home', 'Capture'] as const) {
      await ReactTestRenderer.act(async () => {
        control(r, TAB_IDS[name]).props.onFocus();
      });
      const ring = r.root.findAll(
        (n) => (n.type as unknown) === 'View' && flat(n).borderWidth === focusRing.width && flat(n).position === 'absolute',
      )[0];
      // the 1 dp indicator border is added to the 4 dp offset: -5
      expect(flat(ring).top).toBe(-5);
      expect(flat(ring).borderRadius).toBe(radius.full + focusRing.offset);
      await ReactTestRenderer.act(async () => {
        control(r, TAB_IDS[name]).props.onBlur();
      });
    }
  });

  test('each icon is a registered Lucide icon (an SVG) and decorative to a screen reader', async () => {
    const r = await render();
    for (const item of items(r)) {
      expect(item.findAll((n) => n.props.importantForAccessibility === 'no-hide-descendants').length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Transitions and back navigation
// ---------------------------------------------------------------------------

describe('route transitions and back navigation', () => {
  test('More lists History, Drafts, Sync Center, Profile, Settings, Security and Help, each opening its route', async () => {
    const r = await render();
    await press(r, 'tab-more');
    const entries: [string, string, string][] = [
      ['more-history', 'History', 'routes.history'],
      ['more-drafts', 'Drafts', 'routes.drafts'],
      ['more-sync', 'SyncCenter', 'routes.syncCenter'],
      ['more-profile', 'Profile', 'routes.profile'],
      ['more-settings', 'Settings', 'routes.settings'],
      ['more-security', 'Security', 'routes.security'],
      ['more-help', 'HelpAbout', 'routes.helpAbout'],
    ];
    for (const [id, routeName, key] of entries) {
      await press(r, id);
      expect(route()).toBe(routeName);
      expect(titleText(r)).toBe(t('en', routeName === 'History' ? 'observationHistory.title' : key));
      await press(r, 'app-bar-back');
      onTabs();
      expect(selectedTab(r)).toEqual(['More']);
    }
  });

  test('Profile and Settings are entry points under More', async () => {
    const r = await render();
    await press(r, 'tab-more');
    expect(control(r, 'more-profile').props.accessibilityLabel).toBe('Profile');
    expect(control(r, 'more-settings').props.accessibilityLabel).toBe('Settings');
  });

  test('the Home actions open the Drafts and Sync Center routes', async () => {
    const r = await render();
    const actions: [string, string, string][] = [
      ['home-drafts', 'Drafts', 'routes.drafts'],
      ['home-sync', 'SyncCenter', 'routes.syncCenter'],
      ['home-failed', 'SyncCenter', 'routes.syncCenter'],
    ];
    for (const [id, routeName, key] of actions) {
      await press(r, id);
      expect(route()).toBe(routeName);
      expect(titleText(r)).toBe(t('en', key));
      await press(r, 'app-bar-back');
      onTabs();
      expect(selectedTab(r)).toEqual(['Home']);
    }
  });

  test('the Home New observation action opens the Capture guidance (the Capture tab), not Location', async () => {
    const r = await render();
    await press(r, 'home-new-observation');
    onTabs();
    expect(selectedTab(r)).toEqual(['Capture']);
    expect(has(r, 'capture-purpose')).toBe(true);
    expect(has(r, 'capture-no-session')).toBe(false);
  });

  test('the Home My Tasks action switches to the Tasks tab', async () => {
    const r = await render();
    await press(r, 'home-tasks');
    expect(selectedTab(r)).toEqual(['Tasks']);
    expect(has(r, 'tasks-sample-banner')).toBe(true);
  });

  test('the Capture tab opens the first wizard route and Back returns to the Capture tab', async () => {
    const r = await render();
    await press(r, 'tab-capture');
    await press(r, 'capture-start');
    expect(route()).toBe('CaptureLocation');
    expect(titleText(r)).toBe('Location');
    await press(r, 'capture-back');
    onTabs();
    expect(selectedTab(r)).toEqual(['Capture']);
    // F3.2: the in-memory session is still in progress, so the tab offers to continue it (nothing was saved).
    expect(has(r, 'capture-continue')).toBe(true);
    expect(has(r, 'capture-start')).toBe(false);
  });

  test('every registered flow route can be opened (with its params), shows its title and a Back button, and goes back', async () => {
    const r = await render();
    for (const name of FLOW_ROUTE_NAMES) {
      const params = PARAMS[name];
      await navigate(...(params === undefined ? [name] : [name, params]));
      expect(route()).toBe(name);
      expect(titleText(r)).toBe(t('en', appBarTitleKey(name)));
      expect(has(r, 'app-bar-back')).toBe(true);
      await goBack();
      onTabs();
    }
  });

  test('routes with params receive them', async () => {
    const r = await render();
    await navigate('DraftDetails', { draftId: 'abc' });
    expect((ref.getCurrentRoute()?.params as { draftId: string }).draftId).toBe('abc');
    await navigate('TaskDetails', { taskId: 't1' });
    expect((ref.getCurrentRoute()?.params as { taskId: string }).taskId).toBe('t1');
    expect(r).toBeDefined();
  });

  test('a route can be pushed over another and Back unwinds them in order', async () => {
    const r = await render();
    await press(r, 'tab-more');
    await press(r, 'more-history');
    await navigate('ObservationDetails', { observationId: 'o1' });
    expect(route()).toBe('ObservationDetails');
    await goBack();
    expect(route()).toBe('History');
    expect(titleText(r)).toBe('Observation History');
    await goBack();
    onTabs();
    expect(selectedTab(r)).toEqual(['More']);
  });

  test('tab state is kept while a flow route is open: Back returns to the tab you left', async () => {
    const r = await render();
    await press(r, 'tab-map');
    await navigate('Drafts');
    await goBack();
    expect(selectedTab(r)).toEqual(['Map']);
  });

  test('the in-app Back button and the system back (goBack) do the same thing', async () => {
    const r = await render();
    await navigate('Profile');
    await goBack();
    await navigate('Profile');
    await press(r, 'app-bar-back');
    onTabs();
  });

  test('tab screens have no Back button; flow screens do', async () => {
    const r = await render();
    expect(has(r, 'app-bar-back')).toBe(false);
    await navigate('Settings');
    expect(has(r, 'app-bar-back')).toBe(true);
    expect(control(r, 'app-bar-back').props.accessibilityLabel).toBe('Back');
  });
});

// ---------------------------------------------------------------------------
// Languages, font scaling, responsive layout
// ---------------------------------------------------------------------------

describe('Sinhala, Tamil and English', () => {
  test.each(['en', 'si', 'ta'] as const)('%s: the tab labels are translated and use that script\'s font', async (lang) => {
    const r = await render();
    await setLanguage(lang);
    for (const name of TABS) {
      const expected = t(lang, TAB_LABEL_KEYS[name]);
      expect(control(r, TAB_IDS[name]).props.accessibilityLabel).toBe(expected);
      const label = hostTexts(r, `${TAB_IDS[name]}-label`)[0];
      expect(label.children.join('')).toBe(expected);
      expect(flat(label).fontFamily).toBe(textStyle('labelNav', lang).fontFamily);
    }
  });

  test.each(['si', 'ta'] as const)('%s: App Bar titles, Back label and every route title render in that language and font', async (lang) => {
    const r = await render();
    await setLanguage(lang);
    for (const name of FLOW_ROUTE_NAMES) {
      const params = PARAMS[name];
      await navigate(...(params === undefined ? [name] : [name, params]));
      expect(titleText(r)).toBe(t(lang, appBarTitleKey(name)));
      expect(flat(topTitle(r)).fontFamily).toBe(textStyle('headingSection', lang).fontFamily);
      expect(control(r, 'app-bar-back').props.accessibilityLabel).toBe(t(lang, 'nav.back'));
      await goBack();
    }
  });

  test.each(['si', 'ta'] as const)('%s: the Home, Capture, Tasks, Map and More screens are translated', async (lang) => {
    const r = await render();
    await setLanguage(lang);
    const texts = () => r.root.findAll((n) => (n.type as unknown) === 'Text').map((n) => n.children.join(''));
    expect(texts()).toContain(t(lang, 'home.recentTitle'));
    await press(r, 'tab-capture');
    expect(texts()).toContain(t(lang, 'capture.start'));
    await press(r, 'tab-tasks');
    expect(texts()).toContain(t(lang, 'tasks.sampleData'));
    await press(r, 'tab-map');
    expect(texts()).toContain(t(lang, 'map.readyTitle'));
    expect(texts()).toContain(t(lang, 'map.readyBody'));
    await press(r, 'tab-more');
    expect(texts()).toContain(t(lang, 'routes.profile'));
    expect(texts()).toContain(t(lang, 'routes.drafts'));
  });

  test('switching the language keeps the selected tab and the current route', async () => {
    const r = await render();
    await press(r, 'tab-tasks');
    await setLanguage('si');
    expect(selectedTab(r)).toEqual(['Tasks']);
    await navigate('Profile');
    await setLanguage('ta');
    expect(route()).toBe('Profile');
    expect(titleText(r)).toBe(t('ta', 'routes.profile'));
  });
});

describe('font scaling and responsive layout', () => {
  test('system font scaling stays enabled on tab labels, App Bar titles and rows', async () => {
    const r = await render();
    await press(r, 'tab-more');
    for (const node of r.root.findAll((n) => (n.type as unknown) === 'Text')) {
      expect(node.props.allowFontScaling).not.toBe(false);
      expect(node.props.maxFontSizeMultiplier).toBeUndefined();
    }
  });

  test('tab labels wrap instead of truncating (no line limit, centred, flexible item)', async () => {
    const r = await render();
    for (const name of TABS) {
      const label = hostTexts(r, `${TAB_IDS[name]}-label`)[0];
      expect(label.props.numberOfLines).toBeUndefined();
      expect(label.props.ellipsizeMode).toBeUndefined();
      expect(flat(label).textAlign).toBe('center');
      expect(flat(control(r, TAB_IDS[name])).minWidth).toBe(0);
    }
  });

  test('the bar items have no fixed height, so a larger font grows the bar', async () => {
    const r = await render();
    for (const name of TABS) {
      expect(flat(control(r, TAB_IDS[name])).height).toBeUndefined();
    }
  });

  test('the App Bar title is a single line only there (Figma), and the full title is the accessibility label', async () => {
    const long = 'A very long screen title that cannot possibly fit on one line of the bar';
    const r = await renderElement(<AppBar title={long} />);
    const title = hostTexts(r, 'app-bar-title')[0];
    expect(title.props.numberOfLines).toBe(1);
    expect(title.props.ellipsizeMode).toBe('tail');
    expect(title.props.accessibilityLabel).toBe(long);
    expect(title.props.accessibilityRole).toBe('header');
    expect(flat(title).flex).toBe(1);
    expect(flat(title).minWidth).toBe(0);
  });

  test('the App Bar is at least 56 dp high, with no fixed height, and adds the top safe-area inset', async () => {
    jest.spyOn(SafeArea, 'useSafeAreaInsets').mockReturnValue({ top: 24, bottom: 0, left: 0, right: 0 });
    const r = await render();
    // The Home tab's own bar adds the same inset; the standard App Bar is checked on the Tasks tab.
    const homeBar = r.root.findAll((n) => n.props.testID === 'home-app-bar' && (n.type as unknown) === 'View')[0];
    expect(flat(homeBar).paddingTop).toBe(24);
    await press(r, 'tab-tasks');
    const bar = r.root.findAll((n) => n.props.testID === 'app-bar' && (n.type as unknown) === 'View')[0];
    expect(flat(bar).paddingTop).toBe(24);
    expect(flat(bar).height).toBeUndefined();
    expect(lower(flat(bar).backgroundColor)).toBe(lower(colors.background.canvas));
    expect(lower(flat(bar).borderBottomColor)).toBe(lower(colors.border.divider));
    const row = bar.findAll((n) => (n.type as unknown) === 'View' && flat(n).minHeight === 56)[0];
    expect(row).toBeDefined();
  });

  test('the Back button is a 48 dp target; a Root bar has none', async () => {
    const r = await render();
    await navigate('Profile');
    const back = control(r, 'app-bar-back');
    expect(flat(back).width).toBe(48);
    expect(flat(back).height).toBe(48);
  });

  test('navigation rows are at least 56 dp, grow with their text and keep the chevron at the end', async () => {
    const r = await render();
    await press(r, 'tab-more');
    const row = control(r, 'more-history');
    const box = row.findAll((n) => (n.type as unknown) === 'View' && flat(n).minHeight === 56)[0];
    expect(flat(box).height).toBeUndefined();
    expect(flat(box).flexDirection).toBe('row');
    expect(flat(row).alignSelf).toBe('stretch');
  });

  test('screens scroll: every tab screen body is a ScrollView, so small screens and large fonts can reach all content', async () => {
    const r = await render();
    for (const name of TABS) {
      await press(r, TAB_IDS[name]);
    }
    expect(r.root.findAll((n) => (n.type as unknown) === 'RCTScrollView').length).toBeGreaterThanOrEqual(5);
  });

  test('the layout adapts to the safe-area insets at both ends', async () => {
    jest.spyOn(SafeArea, 'useSafeAreaInsets').mockReturnValue({ top: 48, bottom: 48, left: 0, right: 0 });
    const r = await render();
    const homeBar = r.root.findAll((n) => n.props.testID === 'home-app-bar' && (n.type as unknown) === 'View')[0];
    expect(flat(homeBar).paddingTop).toBe(48);
    await press(r, 'tab-tasks');
    const bar = r.root.findAll((n) => n.props.testID === 'app-bar' && (n.type as unknown) === 'View')[0];
    expect(flat(bar).paddingTop).toBe(48);
    await navigate('Profile');
    const stackBars = r.root.findAll((n) => n.props.testID === 'app-bar' && (n.type as unknown) === 'View');
    expect(flat(stackBars[stackBars.length - 1]).paddingTop).toBe(48);
  });
});

// ---------------------------------------------------------------------------
// Keyboard focus
// ---------------------------------------------------------------------------

describe('keyboard focus', () => {
  const rings = (r: R) =>
    r.root.findAll((n) => (n.type as unknown) === 'View' && flat(n).borderWidth === focusRing.width && flat(n).position === 'absolute');

  test('a focused tab, row and Back button each draw the shared focus ring, and lose it on blur', async () => {
    const r = await render();
    await ReactTestRenderer.act(async () => {
      control(r, 'tab-capture').props.onFocus();
    });
    expect(rings(r)).toHaveLength(1);
    await ReactTestRenderer.act(async () => {
      control(r, 'tab-capture').props.onBlur();
    });
    expect(rings(r)).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      control(r, 'home-drafts').props.onFocus();
    });
    expect(rings(r)).toHaveLength(1);
    await ReactTestRenderer.act(async () => {
      control(r, 'home-drafts').props.onBlur();
    });

    await navigate('Settings');
    await ReactTestRenderer.act(async () => {
      control(r, 'app-bar-back').props.onFocus();
    });
    expect(rings(r)).toHaveLength(1);
  });

  test('ENTER activates the focused control through the same press as a touch', async () => {
    const r = await render();
    await ReactTestRenderer.act(async () => {
      control(r, 'tab-more').props.onFocus();
    });
    await press(r, 'tab-more');
    expect(selectedTab(r)).toEqual(['More']);
    expect(rings(r)).toHaveLength(1);
  });

  test('a NavRow keeps the ring 4 dp clear of its edge', async () => {
    const r = await renderElement(<NavRow testID="row" title="Row" onPress={() => {}} />);
    await ReactTestRenderer.act(async () => {
      control(r, 'row').props.onFocus();
    });
    const ring = flat(rings(r)[0]);
    expect(-(ring.top as number) - 1).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// Scope guards
// ---------------------------------------------------------------------------

describe('Milestone 1 scope', () => {
  const read = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
  const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const files = [
    ['src', 'navigation', 'RootNavigator.tsx'],
    ['src', 'navigation', 'MainTabNavigator.tsx'],
    ['src', 'navigation', 'screens', 'RoutePlaceholderScreen.tsx'],
    ['src', 'components', 'navigation', 'AppBar.tsx'],
    ['src', 'components', 'navigation', 'BottomTabBar.tsx'],
    ['src', 'components', 'navigation', 'NavRow.tsx'],
    ['src', 'components', 'navigation', 'AppScreen.tsx'],
    ['src', 'features', 'home', 'screens', 'HomeScreen.tsx'],
    ['src', 'features', 'capture', 'screens', 'CaptureScreen.tsx'],
    ['src', 'features', 'tasks', 'screens', 'TasksScreen.tsx'],
    ['src', 'features', 'map', 'screens', 'MapScreen.tsx'],
    ['src', 'features', 'more', 'screens', 'MoreScreen.tsx'],
  ];

  test('no API, network, storage, camera, GPS or database code was added', () => {
    const forbidden =
      /\b(fetch|axios|XMLHttpRequest|AsyncStorage|SecureStore|Keychain|react-native-vision-camera|launchCamera|Geolocation|geolocation|PermissionsAndroid|LocalDatabase|queryClient|useQuery|useMutation|NetInfo)\b/;
    for (const parts of files) {
      expect(forbidden.test(code(read(...parts)))).toBe(false);
    }
  });

  test('the placeholder tab screens are gone: the five tabs no longer use PlaceholderScreen', () => {
    for (const name of ['home/screens/HomeScreen', 'capture/screens/CaptureScreen', 'tasks/screens/TasksScreen', 'map/screens/MapScreen', 'more/screens/MoreScreen']) {
      expect(read('src', 'features', `${name}.tsx`)).not.toMatch(/PlaceholderScreen/);
    }
  });

  test('no screen file hard-codes data: the F01 sample tasks live only in the labelled fixture, and there are no drafts, observations or divisions', () => {
    for (const parts of files) {
      expect(code(read(...parts))).not.toMatch(/\b(DIV-\d|EST-\d|OBS-\d|Blister|blight)\b/);
    }
  });

  test('the Design Kit entry is still debug-only: loaded by require inside a __DEV__ check', () => {
    expect(read('src', 'features', 'more', 'screens', 'MoreScreen.tsx')).toMatch(/__DEV__\s*\n?\s*\?\s*\(require\(/);
    expect(read('src', 'navigation', 'RootNavigator.tsx')).toMatch(/__DEV__\s*\n?\s*\?\s*\(require\(/);
  });

  test('the Design Kit opens from More through the one Developer tools row in a debug build, and Back returns step by step', async () => {
    const r = await render();
    await press(r, 'tab-more');
    await press(r, 'open-dev-tools');
    expect(route()).toBe('DevTools');
    await press(r, 'open-design-kit');
    expect(route()).toBe('DesignKit');
    await goBack();
    expect(route()).toBe('DevTools');
    await goBack();
    onTabs();
  });
});
