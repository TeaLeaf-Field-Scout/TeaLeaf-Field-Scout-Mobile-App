/**
 * @format
 *
 * Batch 6: what the remaining screens keep one tap away, and what must stay visible. Synthetic data only.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import { ResetSuccessScreen } from '../src/features/auth/screens/ResetSuccessScreen';
import { PhotoQualityReviewView } from '../src/features/observations/camera/quality/PhotoQualityReviewView';
import { StorageNetworkHelpScreen } from '../src/features/profile/screens/StorageNetworkHelpScreen';
import { SettingsScreen } from '../src/features/settings/screens/SettingsScreen';
import { createTestRenderer, hostElements } from '../test-utils/render';
import { openDisclosures } from '../test-utils/openDisclosures';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), addListener: () => () => {} }),
}));

const globals = globalThis as unknown as { __DEV__: boolean };
const realDev = globals.__DEV__;
const t = createTestRenderer();
type R = ReactTestRenderer.ReactTestRenderer;
const render = (element: React.ReactElement) => t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
const texts = (r: R) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: R, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;

beforeEach(async () => {
  await i18n.changeLanguage('en');
});
afterEach(async () => {
  globals.__DEV__ = realDev;
  await t.unmountAll();
});

const review = (status: 'passed' | 'failed') => (
  <PhotoQualityReviewView
    photo={{ id: 'p', uri: 'file:///synthetic/p.jpg' }}
    index={0}
    total={2}
    reviewedCount={0}
    status={status}
    report={null}
    onDecide={() => {}}
    onRetake={() => {}}
    onRetry={() => {}}
    onBack={() => {}}
  />
);

describe('photo quality review', () => {
  test('a passed photo: result and actions visible, "Why" closed, the technical-check note one tap away', async () => {
    const r = await render(review('passed'));
    expect(has(r, 'photo-quality-heading')).toBe(true);
    expect(has(r, 'photo-quality-action-usePhoto')).toBe(true);
    expect(has(r, 'photo-quality-mode')).toBe(false);
    await openDisclosures(r, 'photo-quality-info');
    expect(texts(r)).toContain(en.photoQuality.review.criteriaNote);
  });

  test('a failed photo opens "Why" by itself', async () => {
    const r = await render(review('failed'));
    expect(has(r, 'photo-quality-mode')).toBe(true);
  });
});

describe('help and settings', () => {
  test('storage help is five closed headings', async () => {
    const r = await render(<StorageNetworkHelpScreen />);
    for (const topic of ['a', 'b', 'c', 'd', 'e']) {
      expect(has(r, `storage-help-${topic}-title`)).toBe(true);
      expect(has(r, `storage-help-${topic}-body`)).toBe(false);
    }
  });

  test('Settings shows the language list and no empty "other settings" notice', async () => {
    const r = await render(<SettingsScreen />);
    expect(has(r, 'settings-language')).toBe(true);
    expect(has(r, 'settings-other')).toBe(false);
  });
});

describe('demonstration notices', () => {
  test.each([
    [true, true],
    [false, false],
  ])('debug build %s: the notice is shown %s', async (dev, shown) => {
    globals.__DEV__ = dev;
    const r = await render(<ResetSuccessScreen onBack={() => {}} onBackToSignIn={() => {}} />);
    expect(has(r, 'reset-success-demo-notice')).toBe(shown);
  });
});
