/**
 * @format
 *
 * Batch 5: what is collapsed by default on Home, Profile and Disease & Symptoms, and what must stay visible. Synthetic data.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import { installHomeSample } from '../src/dev/home/installHomeSample';
import { setHomeSource } from '../src/features/home/homeSource';
import type { HomeSource } from '../src/features/home/homeSource';
import { HomeScreen } from '../src/features/home/screens/HomeScreen';
import { dispatchCapture, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { CaptureDetailsScreen } from '../src/features/observations/screens/CaptureStepScreens';
import { ProfileScreen } from '../src/features/profile/screens/ProfileScreen';
import { setConnectivityPort } from '../src/services/connectivity';
import { createFakeConnectivityPort } from '../test-utils/fakeConnectivity';
import { openDisclosures } from '../test-utils/openDisclosures';
import { createTestRenderer, hostElements } from '../test-utils/render';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), addListener: () => () => {} }),
}));

const t = createTestRenderer();
type R = ReactTestRenderer.ReactTestRenderer;
const flush = async () => {
  for (let i = 0; i < 8; i += 1) await ReactTestRenderer.act(async () => Promise.resolve());
};
const render = async (element: React.ReactElement) => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const texts = (r: R) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;

const synthetic: HomeSource = {
  getHomeSummary: async () => ({
    kind: 'loaded',
    summary: {
      scope: { estate: 'Synthetic estate', division: 'Synthetic division', lastVerified: 'Synthetic time' },
      counters: { drafts: 1, pendingSync: 2, failed: 1 },
      recent: [{ id: 'r1', title: 'Synthetic record', statusLabel: 'Synthetic status' }],
    },
  }),
};

beforeEach(async () => {
  await i18n.changeLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  setHomeSource(null);
  setConnectivityPort(null);
  resetCaptureSession();
});

describe('Home', () => {
  test('the Division, the counters and Log out are visible; the longer notes are one tap away', async () => {
    setHomeSource(synthetic);
    const r = await render(<HomeScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Estate Synthetic estate · Division Synthetic division', en.home.failed]));
    expect(has(r, 'home-app-bar-logout')).toBe(true);
    expect(has(r, 'home-scope-meta')).toBe(false);
    expect(has(r, 'home-disclaimer')).toBe(false);
    await openDisclosures(r, 'home-scope-info', 'home-disclaimer-info');
    expect(has(r, 'home-scope-meta')).toBe(true);
    expect(has(r, 'home-disclaimer')).toBe(true);
  });

  test('offline, "not rechecked" stays on screen', async () => {
    setHomeSource(synthetic);
    setConnectivityPort(createFakeConnectivityPort('offline').port);
    const r = await render(<HomeScreen />);
    expect(has(r, 'home-offline-banner')).toBe(true);
    expect(texts(r)).toContain('Scope last verified Synthetic time (offline — not rechecked)');
  });

  test('sample data stays labelled while it is shown', async () => {
    setHomeSource(null);
    installHomeSample();
    const r = await render(<ProfileScreen />);
    expect(texts(r)).toContain(en.home.sampleTitle);
    expect(has(r, 'profile-sample-banner-body')).toBe(false);
    await openDisclosures(r, 'profile-sample-banner-info');
    expect(texts(r)).toContain(en.home.sampleBody);
  });
});

describe('Profile', () => {
  test('Division and the read-only line are visible; device rows are collapsed', async () => {
    setHomeSource(synthetic);
    const r = await render(<ProfileScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.profile.readOnlyShort, 'Estate Synthetic estate · Division Synthetic division']));
    expect(has(r, 'profile-sign-out')).toBe(true);
    expect(has(r, 'profile-change-password')).toBe(true);
    expect(has(r, 'profile-device')).toBe(false);
    await openDisclosures(r, 'profile-device-details');
    expect(has(r, 'profile-device')).toBe(true);
    expect(has(r, 'profile-tokens-note')).toBe(true);
  });
});

describe('Disease & Symptoms', () => {
  const start = async () => {
    await ReactTestRenderer.act(async () => {
      startCaptureSession();
      for (const step of ['location', 'photos', 'details'] as const) dispatchCapture({ type: 'goToStep', step, now: 1 });
    });
  };
  const patch = async (values: Record<string, unknown>) => {
    await ReactTestRenderer.act(async () => {
      dispatchCapture({ type: 'detailsChanged', patch: values as never, now: 2 });
    });
  };

  test('the required fields are visible and the rest is under "More details"', async () => {
    await start();
    const r = await render(<CaptureDetailsScreen />);
    expect(has(r, 'details-form-severity')).toBe(true);
    expect(has(r, 'details-form-symptoms')).toBe(false);
    expect(has(r, 'details-form-notes')).toBe(false);
    await openDisclosures(r, 'details-form-more');
    expect(has(r, 'details-form-symptoms')).toBe(true);
  });

  test('it is open when a mandatory lesion colour description is still empty', async () => {
    await start();
    await patch({ lesionColour: 'OTHER' });
    const r = await render(<CaptureDetailsScreen />);
    expect(has(r, 'details-form-lesionColourOther')).toBe(true);
  });

  test('it opens when a field inside gets an error', async () => {
    await start();
    await patch({ affectedAreaInput: '12' });
    const r = await render(<CaptureDetailsScreen />);
    expect(has(r, 'details-form-affectedArea')).toBe(false);
    await openDisclosures(r, 'details-form-more');
    await t.unmountAll();
    await patch({ affectedAreaInput: '12.5' });
    // Coming back from Validation with Edit shows the messages, so the block opens by itself.
    const again = await render(<CaptureDetailsScreen />);
    await ReactTestRenderer.act(async () => {
      again.root.findAll(n => typeof n.props.onFieldBlur === 'function')[0].props.onFieldBlur('affectedAreaInput');
    });
    await flush();
    expect(has(again, 'details-form-affectedArea')).toBe(true);
  });
});
