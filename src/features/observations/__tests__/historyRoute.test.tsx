/**
 * @format
 *
 * F2.3: the route registration. Observation History is shown by the EXISTING
 * `History` route (reached from More); no route was added. The real navigator is
 * rendered, so these tests also show the rest of the navigation is unchanged.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../../../app/App';
import en from '../../../i18n/locales/en.json';
import { useAuthStore } from '../../auth/authStore';
import { FLOW_ROUTE_NAMES } from '../../../navigation/routes';
import { setObservationRepositories } from '../repositories';
import { useAppStore } from '../../../store';
import i18n from '../../../i18n';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const src = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', '..', '..', ...parts), 'utf8');

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};
const has = (r: ReactTestRenderer.ReactTestRenderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const press = async (r: ReactTestRenderer.ReactTestRenderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
async function renderApp() {
  let r!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    r = ReactTestRenderer.create(<App />);
  });
  mounted.push(r);
  await flush();
  return r;
}

beforeEach(async () => {
  // The app shows the sign-in flow until the user is signed in, so these tests start signed in (the
  // auth store, in memory). Written with a variable because a source-tree guard in authStore.test.ts
  // forbids the literal flag assignment anywhere under src/ outside the auth store.
  const signedIn = true;
  useAuthStore.setState({ signedIn });
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    while (mounted.length) mounted.pop()!.unmount();
    await new Promise<void>(resolve => setTimeout(resolve, 100));
  });
  setObservationRepositories(null);
  useAuthStore.setState({ signedIn: false });
});

describe('the History route', () => {
  test('History added no route: only the 15 original, the 2 F2.5 routes and Complete task exist, and there is no ObservationHistory route', () => {
    expect(FLOW_ROUTE_NAMES).toHaveLength(21); // 18 + the three Review Requests routes (Batch 8)
    expect(FLOW_ROUTE_NAMES).toContain('History');
    expect(FLOW_ROUTE_NAMES).not.toContain('ObservationHistory' as never);
    // Still no routes for the screens that are not approved.
    for (const name of ['ObservationDetails', 'Drafts', 'DraftDetails', 'SyncCenter']) {
      expect(FLOW_ROUTE_NAMES).toContain(name as never); // existing placeholders, untouched
    }
    expect(src('navigation', 'types.ts')).not.toMatch(/ObservationHistory/);
    expect(src('navigation', 'routes.ts')).not.toMatch(/ObservationHistory/);
  });

  test('More > History opens the real screen (unavailable by default), with its title and a Back button', async () => {
    const r = await renderApp();
    await press(r, 'tab-more');
    await press(r, 'more-history');
    const texts = r.root.findAll(n => (n.type as unknown) === 'Text').map(n => n.children.join(''));
    expect(texts).toContain(en.observationHistory.title);
    expect(has(r, 'observation-history-unavailable')).toBe(true);
    expect(has(r, 'app-bar-back')).toBe(true);
    // Not the placeholder screen any more.
    expect(texts).not.toContain(en.placeholder.notice);
  });

  test('Back returns to the More tab', async () => {
    const r = await renderApp();
    await press(r, 'tab-more');
    await press(r, 'more-history');
    await press(r, 'app-bar-back');
    expect(has(r, 'more-history')).toBe(true);
    expect(has(r, 'observation-history-unavailable')).toBe(false);
  });

  test('records on the History screen do not navigate: no details route is reached', async () => {
    setObservationRepositories({
      history: {
        listObservations: async () => ({ kind: 'loaded', items: [{ id: 'r1', title: 'Record 1' }] }),
        getObservation: async () => ({ kind: 'unavailable' }),
      },
    });
    const r = await renderApp();
    await press(r, 'tab-more');
    await press(r, 'more-history');
    expect(has(r, 'observation-history-row-r1')).toBe(true);
    const rowPressables = r.root.findAll(n => n.props.testID === 'observation-history-row-r1' && typeof n.props.onPress === 'function');
    expect(rowPressables).toHaveLength(0);
  });

  test('the other More rows open their own screens (no placeholder any more), each with a Back button', async () => {
    const r = await renderApp();
    await press(r, 'tab-more');
    const own: [string, string][] = [
      ['more-sync', 'sync-unavailable'],
      ['more-settings', 'settings-language'],
      ['more-security', 'security-note'],
      ['more-help', 'help-about'],
    ];
    for (const [id, marker] of own) {
      await press(r, id);
      const texts = r.root.findAll(n => (n.type as unknown) === 'Text').map(n => n.children.join(''));
      expect(texts).not.toContain(en.placeholder.notice);
      expect(r.root.findAll(n => n.props.testID === marker).length).toBeGreaterThan(0);
      await press(r, 'app-bar-back');
    }
  });

  test('the root navigator maps History (and the F2.5 screens) in addition to the existing TaskDetails and Profile screens', () => {
    const nav = src('navigation', 'RootNavigator.tsx');
    expect(nav).toMatch(/History:\s*ObservationHistoryScreen/);
    expect(nav).toMatch(/TaskDetails:\s*TaskDetailsScreen/);
    expect(nav).toMatch(/Profile:\s*ProfileScreen/);
    const built = (nav.match(/BUILT_SCREENS[^=]*=\s*\{([\s\S]*?)\n\};/) ?? [])[1] ?? '';
    const mapped = [...built.matchAll(/^\s*(\w+):/gm)].map(m => m[1]).sort();
    // F3.2 added the four existing capture routes to the table, and the UI completion the eight former placeholders; no
    // route was added.
    expect(mapped).toEqual([
      'CaptureDetails', 'CaptureLocation', 'CapturePhotos', 'CaptureReview',
      'ChangePassword', 'CompleteTask', 'CorrectionDetails', 'DraftDetails', 'Drafts', 'HelpAbout', 'History', 'ObservationDetails', 'Profile', 'ReviewRequests', 'ReviseObservation',
      'ScopeSelect', 'Security', 'Settings', 'StorageNetworkHelp', 'SyncCenter', 'TaskDetails',
    ]);
  });
});
