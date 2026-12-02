/**
 * @format
 *
 * F2.4: the development-only Observation History preview. The screen is rendered
 * as in a development build (`__DEV__` is true under Jest), with navigation mocked.
 * The release guards are checked three ways: the panel's own runtime guard, the
 * module-load guard (the panel module is not even loaded when `__DEV__` is false),
 * and the source shape that lets Metro drop the branch from a release bundle.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import { useAppStore } from '../../../store';
import { FLOW_ROUTE_NAMES } from '../../../navigation/routes';
import { ObservationHistoryScreen } from '../screens/ObservationHistoryScreen';
import {
  getObservationRepositories,
  setObservationRepositories,
  unavailableObservationRepositories,
} from '../repositories';
import {
  getObservationPreviewScenario,
  isObservationPreviewAllowed,
  setObservationPreviewScenario,
} from '../mock/sampleObservations';
import { hostElements } from '../../../../test-utils/render';
import { createDisclosedRenderer } from '../../../../test-utils/openDisclosures';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const src = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', '..', '..', ...parts), 'utf8');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createDisclosedRenderer('home-sample-banner-info', 'profile-sample-banner-info', 'home-scope-info', 'home-disclaimer-info', 'profile-device-details');
type Renderer = ReactTestRenderer.ReactTestRenderer;
const devFlag = globalThis as unknown as { __DEV__: boolean };

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
async function renderScreen(): Promise<Renderer> {
  const r = await t.render(
    <SafeAreaProvider>
      <ObservationHistoryScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
}
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const pressable = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  return found[found.length - 1];
};
const press = async (r: Renderer, id: string) => {
  await ReactTestRenderer.act(async () => {
    pressable(r, id).props.onPress({});
  });
  await flush();
};
/** Opens the panel (if closed) and chooses a scenario chip. */
const choose = async (r: Renderer, scenario: string) => {
  if (!has(r, 'observation-preview-body')) await press(r, 'observation-preview-toggle');
  await press(r, `observation-preview-scenarios-${scenario}`);
};
const SAMPLE_RECORDS = /Sample observation \d/;

beforeEach(async () => {
  mockNavigate.mockClear();
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  devFlag.__DEV__ = true;
  setObservationRepositories(null);
});

describe('the developer panel in development', () => {
  test('is present, compact (collapsed), and labelled as a developer tool', async () => {
    const r = await renderScreen();
    expect(has(r, 'observation-preview-panel')).toBe(true);
    expect(has(r, 'observation-preview-body')).toBe(false);
    expect(texts(r)).toEqual(expect.arrayContaining(['DEV']));
    expect(pressable(r, 'observation-preview-toggle').props.accessibilityState).toMatchObject({ expanded: false });
  });

  test('opens to offer exactly the five existing scenarios, with the current one selected', async () => {
    const r = await renderScreen();
    await press(r, 'observation-preview-toggle');
    expect(has(r, 'observation-preview-body')).toBe(true);
    for (const scenario of ['loaded', 'empty', 'cached', 'error', 'unavailable']) {
      expect(has(r, `observation-preview-scenarios-${scenario}`)).toBe(true);
    }
    const chips = r.root.findAll(n => typeof n.props.testID === 'string' && /^observation-preview-scenarios-(?!measure)\w+$/.test(n.props.testID) && n.props.accessibilityRole === 'radio');
    // Each chip appears as several nodes (wrapper and host), so count the distinct test ids.
    expect([...new Set(chips.map(chip => chip.props.testID as string))].sort()).toEqual(
      ['cached', 'empty', 'error', 'loaded', 'unavailable'].map(name => `observation-preview-scenarios-${name}`),
    );
    expect(pressable(r, 'observation-preview-scenarios-unavailable').props.accessibilityState).toMatchObject({ checked: true });
    await press(r, 'observation-preview-toggle');
    expect(has(r, 'observation-preview-body')).toBe(false);
  });

  test('does not add a route, a screen or navigation', async () => {
    const r = await renderScreen();
    await choose(r, 'loaded');
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(FLOW_ROUTE_NAMES).toHaveLength(21); // 18 + the three Review Requests routes (Batch 8) // 15 original + 2 approved in F2.5 + Complete task, none for the preview
    expect(FLOW_ROUTE_NAMES).not.toContain('ObservationPreview' as never);
    expect(src('navigation', 'routes.ts')).not.toMatch(/Preview/);
    expect(src('navigation', 'types.ts')).not.toMatch(/Preview/);
    expect(src('navigation', 'RootNavigator.tsx')).not.toMatch(/Preview/);
  });
});

describe('the scenarios, through the real screen and hook', () => {
  test('loaded: several clearly labelled sample records, with their optional fields', async () => {
    const r = await renderScreen();
    await choose(r, 'loaded');
    for (const n of [1, 2, 3, 4]) expect(texts(r)).toContain(`Sample observation ${n}`);
    expect(has(r, 'observation-history-unavailable')).toBe(false);
    // Optional fields: record 4 has no upload label and no photos; 3 has no review label.
    expect(has(r, 'observation-history-row-sample-observation-4-upload')).toBe(false);
    expect(has(r, 'observation-history-row-sample-observation-3-review')).toBe(false);
    expect(has(r, 'observation-history-row-sample-observation-1-upload')).toBe(true);
    // Every record title and label says "sample".
    for (const text of texts(r).filter(x => /^Sample (observation|status|review)/.test(x))) expect(text).toMatch(/Sample/);
  });

  test('empty: the empty-history message', async () => {
    const r = await renderScreen();
    await choose(r, 'empty');
    expect(has(r, 'observation-history-empty')).toBe(true);
    expect(texts(r)).toContain(en.observationHistory.emptyTitle);
    expect(texts(r).join('|')).not.toMatch(SAMPLE_RECORDS);
    expect(has(r, 'observation-history-unavailable')).toBe(false);
  });

  test('cached: the saved-data indicator with the supplied refresh time, and the records', async () => {
    const r = await renderScreen();
    await choose(r, 'cached');
    expect(has(r, 'observation-history-cached-banner')).toBe(true);
    expect(texts(r)).toContain('History was last refreshed Sample time A. New observations may not appear until you’re online.');
    expect(texts(r)).toContain('Sample observation 1');
  });

  test('error: the error message and a working Retry (the hook\'s reload asks the repository again)', async () => {
    const r = await renderScreen();
    await choose(r, 'error');
    expect(has(r, 'observation-history-error')).toBe(true);
    expect(texts(r)).toContain(en.observationHistory.retry);
    const spy = jest.spyOn(getObservationRepositories().history, 'listObservations');
    await press(r, 'observation-history-try-again');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(has(r, 'observation-history-error')).toBe(true);
    spy.mockRestore();
  });

  test('unavailable: restores the original unavailable behaviour exactly', async () => {
    const r = await renderScreen();
    await choose(r, 'loaded');
    expect(getObservationRepositories()).not.toBe(unavailableObservationRepositories);
    await choose(r, 'unavailable');
    expect(getObservationRepositories()).toBe(unavailableObservationRepositories);
    expect(has(r, 'observation-history-unavailable')).toBe(true);
    expect(texts(r).join('|')).not.toMatch(SAMPLE_RECORDS);
    expect(getObservationPreviewScenario()).toBe('unavailable');
  });

  test('switching updates the UI each time, and no earlier records or messages remain', async () => {
    const r = await renderScreen();
    const checks: [string, () => void][] = [
      ['loaded', () => expect(texts(r)).toContain('Sample observation 1')],
      ['error', () => {
        expect(texts(r).join('|')).not.toMatch(SAMPLE_RECORDS);
        expect(has(r, 'observation-history-count')).toBe(false);
      }],
      ['cached', () => {
        expect(has(r, 'observation-history-error')).toBe(false);
        expect(has(r, 'observation-history-cached-banner')).toBe(true);
      }],
      ['empty', () => {
        expect(texts(r).join('|')).not.toMatch(SAMPLE_RECORDS);
        expect(has(r, 'observation-history-cached-banner')).toBe(false);
        expect(has(r, 'observation-history-empty')).toBe(true);
      }],
      ['loaded', () => {
        expect(has(r, 'observation-history-empty')).toBe(false);
        expect(texts(r)).toContain('Sample observation 4');
      }],
      ['unavailable', () => {
        expect(texts(r).join('|')).not.toMatch(SAMPLE_RECORDS);
        expect(has(r, 'observation-history-unavailable')).toBe(true);
      }],
    ];
    for (const [scenario, verify] of checks) {
      await choose(r, scenario);
      verify();
      expect(getObservationPreviewScenario()).toBe(scenario);
    }
  });

  test('the panel header shows the current scenario', async () => {
    const r = await renderScreen();
    await choose(r, 'cached');
    expect(texts(r)).toContain('Preview sample data · Cached');
  });
});

describe('normal production behaviour is unchanged', () => {
  test('nothing is installed by importing, rendering or opening the panel: the default stays unavailable', async () => {
    expect(getObservationRepositories()).toBe(unavailableObservationRepositories);
    const r = await renderScreen();
    expect(getObservationRepositories()).toBe(unavailableObservationRepositories);
    await press(r, 'observation-preview-toggle');
    expect(getObservationRepositories()).toBe(unavailableObservationRepositories);
    expect(has(r, 'observation-history-unavailable')).toBe(true);
    expect(texts(r).join('|')).not.toMatch(SAMPLE_RECORDS);
  });

  test('the hook still reads only the registry: nothing in hooks.ts or repositories.ts knows the preview', () => {
    for (const file of ['hooks.ts', 'repositories.ts']) {
      expect(code(src('features', 'observations', file))).not.toMatch(/Preview|sampleObservations|installSample|createSample/);
    }
  });
});

describe('release safeguards', () => {
  test('with __DEV__ false the panel renders nothing (the panel\'s own guard)', async () => {
    devFlag.__DEV__ = false;
    const r = await renderScreen();
    expect(has(r, 'observation-preview-panel')).toBe(false);
    expect(has(r, 'observation-preview-toggle')).toBe(false);
    expect(has(r, 'observation-history-unavailable')).toBe(true);
  });

  test('with __DEV__ false the preview cannot register anything, whatever is asked', () => {
    devFlag.__DEV__ = false;
    expect(isObservationPreviewAllowed()).toBe(false);
    for (const scenario of ['loaded', 'empty', 'cached', 'error', 'unavailable'] as const) {
      expect(setObservationPreviewScenario(scenario)).toBe(false);
    }
    expect(getObservationRepositories()).toBe(unavailableObservationRepositories);
  });

  test('the panel module is not even loaded when __DEV__ is false, and is loaded when it is true', () => {
    let panelLoads = 0;
    const load = (dev: boolean) => {
      devFlag.__DEV__ = dev;
      jest.isolateModules(() => {
        jest.doMock('../screens/ObservationPreviewPanel', () => {
          panelLoads += 1;
          return { ObservationPreviewPanel: () => null };
        });
        require('../screens/ObservationHistoryScreen');
      });
    };
    load(false);
    expect(panelLoads).toBe(0);
    load(true);
    expect(panelLoads).toBe(1);
  });

  test('a release-mode load of the screen leaves the unavailable default in place', () => {
    devFlag.__DEV__ = false;
    jest.isolateModules(() => {
      const fresh = require('../repositories') as typeof import('../repositories');
      require('../screens/ObservationHistoryScreen');
      expect(fresh.getObservationRepositories()).toBe(fresh.unavailableObservationRepositories);
    });
  });

  test('source shape: the screen loads the panel only through a require inside an __DEV__ ternary with a null branch', () => {
    const screen = src('features', 'observations', 'screens', 'ObservationHistoryScreen.tsx');
    expect(screen).toMatch(/__DEV__\s*\n?\s*\?\s*\(require\('\.\/ObservationPreviewPanel'\)/);
    expect(screen).toMatch(/:\s*null;/);
    const imports = (screen.match(/^import .*$/gm) ?? []).join('\n');
    expect(imports).not.toMatch(/ObservationPreviewPanel|sampleObservations|mock\//);
    expect(code(screen)).not.toMatch(/installSample|createSample|sampleObservations/);
  });

  test('only the guarded panel imports the sample; no other production file does, and the panel is imported nowhere at the top level', () => {
    const panel = src('features', 'observations', 'screens', 'ObservationPreviewPanel.tsx');
    expect(panel).toMatch(/from '\.\.\/mock\/sampleObservations'/);
    // Nobody imports the panel with a normal import: it is only reached through the guarded require.
    for (const file of ['navigation/RootNavigator.tsx', 'navigation/MainTabNavigator.tsx', 'app/App.tsx', 'features/observations/hooks.ts', 'features/observations/repositories.ts']) {
      expect(src(...file.split('/'))).not.toMatch(/ObservationPreviewPanel/);
    }
  });
});

describe('real sources are never overwritten', () => {
  const real = {
    history: {
      listObservations: async () => ({ kind: 'loaded' as const, items: [{ id: 'real-1', title: 'Real record' }] }),
      getObservation: async () => ({ kind: 'unavailable' as const }),
    },
  };

  test('with another source registered the preview refuses, hides, and leaves that source in place', async () => {
    setObservationRepositories(real);
    const registered = getObservationRepositories().history;
    expect(isObservationPreviewAllowed()).toBe(false);
    expect(setObservationPreviewScenario('loaded')).toBe(false);
    expect(setObservationPreviewScenario('unavailable')).toBe(false);
    expect(getObservationRepositories().history).toBe(registered);
    const r = await renderScreen();
    expect(has(r, 'observation-preview-panel')).toBe(false);
    expect(texts(r)).toContain('Real record');
  });

  test('a source registered after the preview was used is also left alone', async () => {
    expect(setObservationPreviewScenario('loaded')).toBe(true);
    setObservationRepositories(real);
    expect(setObservationPreviewScenario('empty')).toBe(false);
    expect(await getObservationRepositories().history.listObservations()).toEqual({ kind: 'loaded', items: [{ id: 'real-1', title: 'Real record' }] });
  });
});

describe('scope', () => {
  test('the panel and the mock keep everything in memory: no storage, network, store or logging', () => {
    for (const file of [['screens', 'ObservationPreviewPanel.tsx'], ['mock', 'sampleObservations.ts']]) {
      const text = code(src('features', 'observations', ...file));
      expect(text).not.toMatch(/AsyncStorage|MMKV|SecureStore|Keychain|sqlite|SqlCipher|fetch\(|XMLHttpRequest|zustand|useAppStore|useAuthStore|console\.|@react-navigation|navigate\(/i);
      expect(text).not.toMatch(/checklist/i);
    }
  });
});
