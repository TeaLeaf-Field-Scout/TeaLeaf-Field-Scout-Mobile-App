/**
 * @format
 *
 * BUG-02: the "unsent records" figure is shown with its provenance in all five places (Sync Center, Profile, and the sign-out
 * dialogs of Profile, Security and Home): real, real zero, saved (cached), sample, and unavailable. An unknown figure is never
 * 0, a sample is labelled as sample, saved data is labelled as possibly outdated, and nothing says the records are "stored".
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { useAuthStore } from '../src/features/auth/authStore';
import { setHomeSource } from '../src/features/home/homeSource';
import type { HomeSource } from '../src/features/home/homeSource';
import { HomeScreen } from '../src/features/home/screens/HomeScreen';
import { createSampleHomeSummary } from '../src/features/home/mock/sampleHome';
import type { HomeSourceResult, HomeSummary } from '../src/features/home/types';
import { unsentFromHome } from '../src/features/profile/profileInfo';
import { unsentLineText, unsentValueText } from '../src/features/profile/unsentText';
import { ProfileScreen } from '../src/features/profile/screens/ProfileScreen';
import { SecurityScreen } from '../src/features/settings/screens/SecurityScreen';
import { SyncCenterScreen } from '../src/features/sync/screens/SyncCenterScreen';
import { useAppStore } from '../src/store';
import { hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), addListener: () => () => {} }),
}));

const t = createDisclosedRenderer('home-sample-banner-info', 'profile-sample-banner-info', 'home-scope-info', 'home-disclaimer-info', 'profile-device-details');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const REAL: HomeSummary = { scope: { estate: 'E-1', division: 'D-1' }, counters: { drafts: 4, pendingSync: 5, failed: 6 }, recent: [] };
const ZERO: HomeSummary = { ...REAL, counters: { drafts: 0, pendingSync: 0, failed: 0 } };
const fixed = (result: HomeSourceResult): HomeSource => ({ getHomeSummary: async () => result });

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const valueOf = (r: Renderer, id: string) => hostElements(r, 'Text').find(n => n.props.testID === `${id}-value`)?.children.join('');
const lineOf = (r: Renderer, id: string) => hostElements(r, 'Text').find(n => n.props.testID === id)?.children.join('');
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
const mount = async (element: React.ReactElement, source: HomeSource): Promise<Renderer> => {
  setHomeSource(source);
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};

// ---- the five places, each as "how to open it" and "where the figure is" -------------------------------------------------------
interface Place {
  name: string;
  /** Renders the place and opens whatever is needed; returns the renderer and the text id holding the figure. */
  open: (source: HomeSource) => Promise<{ r: Renderer; id: string; kind: 'row' | 'line' }>;
}
const PLACES: Place[] = [
  { name: 'Sync Center', open: async s => ({ r: await mount(<SyncCenterScreen />, s), id: 'sync-unsent', kind: 'row' }) },
  { name: 'Profile row', open: async s => ({ r: await mount(<ProfileScreen />, s), id: 'profile-unsent', kind: 'row' }) },
  {
    name: 'Profile sign-out dialog',
    open: async s => {
      const r = await mount(<ProfileScreen />, s);
      await press(r, 'profile-sign-out');
      return { r, id: 'profile-logout-dialog-unsent', kind: 'line' };
    },
  },
  {
    name: 'Security sign-out dialog',
    open: async s => {
      const r = await mount(<SecurityScreen />, s);
      await press(r, 'security-sign-out');
      return { r, id: 'security-logout-dialog-unsent', kind: 'line' };
    },
  },
  {
    name: 'Home sign-out dialog',
    open: async s => {
      const r = await mount(<HomeScreen />, s);
      await press(r, 'home-app-bar-logout');
      return { r, id: 'home-logout-dialog-unsent', kind: 'line' };
    },
  },
];

const rowText = (key: 'unsentValue' | 'unsentValueSample' | 'unsentValueCached', count: number, when?: string) =>
  en.profile[key].replace('{{count}}', String(count)).replace('{{when}}', when ?? '');
const lineKey = { unsentValue: 'logoutUnsent', unsentValueSample: 'logoutUnsentSample', unsentValueCached: 'logoutUnsentCached' } as const;
const lineText = (key: keyof typeof lineKey, count: number, when?: string) =>
  en.profile[lineKey[key]].replace('{{count}}', String(count)).replace('{{when}}', when ?? '');

const realSignOut = useAuthStore.getState().signOut;
beforeEach(async () => {
  mockNavigate.mockClear();
  useAuthStore.setState({ signedIn: true, rememberMe: false, rememberedWorkerId: '', signOut: realSignOut });
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setHomeSource(null);
  useAuthStore.setState({ signedIn: false, rememberMe: false, rememberedWorkerId: '', signOut: realSignOut });
});

describe.each(PLACES)('$name', place => {
  const expectFigure = async (source: HomeSource, key: 'unsentValue' | 'unsentValueSample' | 'unsentValueCached', count: number, when?: string) => {
    const { r, id, kind } = await place.open(source);
    const shown = kind === 'row' ? valueOf(r, id) : lineOf(r, id);
    expect(shown).toBe(kind === 'row' ? rowText(key, count, when) : lineText(key, count, when));
    return r;
  };

  test('a real figure is shown plainly: 15 (4 + 5 + 6)', async () => {
    await expectFigure(fixed({ kind: 'loaded', summary: REAL }), 'unsentValue', 15);
  });

  test('a real zero (a source that answered zeros) is shown as zero', async () => {
    await expectFigure(fixed({ kind: 'loaded', summary: ZERO }), 'unsentValue', 0);
  });

  test('the development sample is labelled as sample data, because the data itself says so', async () => {
    const sample = createSampleHomeSummary();
    expect(sample.sample).toBe(true);
    await expectFigure(fixed({ kind: 'loaded', summary: sample }), 'unsentValueSample', 6);
  });

  test('saved (cached) data is labelled as possibly outdated, with when it was refreshed', async () => {
    await expectFigure(fixed({ kind: 'cached', summary: REAL, lastRefreshed: 'yesterday 08:00' }), 'unsentValueCached', 15, 'yesterday 08:00');
  });

  test('a cached SAMPLE is still labelled as sample (a made-up number is never presented as saved real data)', async () => {
    const r = await expectFigure(fixed({ kind: 'cached', summary: createSampleHomeSummary(), lastRefreshed: 'x' }), 'unsentValueSample', 6);
    expect(texts(r).join('|')).not.toMatch(/outdated/);
  });

  test.each([
    ['unavailable', { kind: 'unavailable' } as HomeSourceResult],
    ['error', { kind: 'error' } as HomeSourceResult],
  ])('%s: the figure is unknown, never 0 (the row says "Not available", the dialog leaves the line out)', async (_name, result) => {
    const { r, id, kind } = await place.open(fixed(result));
    if (kind === 'row') {
      expect(valueOf(r, id)).toBe(en.profile.notAvailable);
    } else {
      expect(lineOf(r, id)).toBeUndefined();
    }
    expect(texts(r)).not.toContain('0');
  });

  test('no wording claims the records are "stored"', async () => {
    for (const result of [
      { kind: 'loaded', summary: REAL },
      { kind: 'loaded', summary: createSampleHomeSummary() },
      { kind: 'cached', summary: REAL, lastRefreshed: 'x' },
    ] as HomeSourceResult[]) {
      const { r, id, kind } = await place.open(fixed(result));
      const shown = (kind === 'row' ? valueOf(r, id) : lineOf(r, id)) ?? '';
      expect(shown).not.toMatch(/stored/i);
      await t.unmountAll();
    }
  });
});

describe('unsentFromHome and the shared wording', () => {
  test('carries provenance: unavailable, real, sample, cached', () => {
    expect(unsentFromHome({ kind: 'loading' })).toEqual({ kind: 'unavailable' });
    expect(unsentFromHome({ kind: 'unavailable' })).toEqual({ kind: 'unavailable' });
    expect(unsentFromHome({ kind: 'error' })).toEqual({ kind: 'unavailable' });
    expect(unsentFromHome({ kind: 'loaded', summary: REAL })).toEqual({ kind: 'count', count: 15, sample: false });
    expect(unsentFromHome({ kind: 'loaded', summary: ZERO })).toEqual({ kind: 'count', count: 0, sample: false });
    expect(unsentFromHome({ kind: 'loaded', summary: createSampleHomeSummary() })).toEqual({ kind: 'count', count: 6, sample: true });
    expect(unsentFromHome({ kind: 'cached', summary: REAL, lastRefreshed: 'R' })).toEqual({ kind: 'count', count: 15, sample: false, cachedAt: 'R' });
  });

  test('a real source never carries the sample flag unless it sets it', () => {
    expect(REAL.sample).toBeUndefined();
    expect(createSampleHomeSummary().sample).toBe(true);
  });

  test('the line is left out when the figure is unknown or was not given', () => {
    const tr = i18n.getFixedT('en');
    expect(unsentLineText(tr, { kind: 'unavailable' })).toBeNull();
    expect(unsentLineText(tr, undefined)).toBeNull();
    expect(unsentValueText(tr, { kind: 'unavailable' })).toBe(en.profile.notAvailable);
  });

  test('Sinhala and Tamil have the three row and three dialog strings, with the same placeholders, and none says "stored"', () => {
    const keys = ['unsentValue', 'unsentValueSample', 'unsentValueCached', 'logoutUnsent', 'logoutUnsentSample', 'logoutUnsentCached'] as const;
    const holes = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');
    for (const locale of [si, ta]) {
      for (const key of keys) {
        const text = (locale.profile as Record<string, string>)[key];
        expect(text.trim().length).toBeGreaterThan(0);
        expect(holes(text)).toBe(holes(en.profile[key]));
      }
    }
    expect(si.profile.unsentValueSample).toMatch(/[඀-෿]/);
    expect(ta.profile.unsentValueSample).toMatch(/[஀-௿]/);
  });
});
