/**
 * @format
 *
 * UI completion: the eight routes that used to be placeholders (My Division, Drafts, Draft details, Sync Center,
 * Observation details, Settings, Security, Help & about). They are frontend-only: they show what this build really has and say
 * plainly what is not available, so nothing here may claim that saving, syncing or a backend works.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { DraftDetailsScreen } from '../src/features/drafts/screens/DraftDetailsScreen';
import { DraftsScreen } from '../src/features/drafts/screens/DraftsScreen';
import { useAuthStore } from '../src/features/auth/authStore';
import { ObservationDetailsScreen } from '../src/features/observations/screens/ObservationDetailsScreen';
import { ScopeSelectScreen } from '../src/features/scope/screens/ScopeSelectScreen';
import { HelpAboutScreen } from '../src/features/settings/screens/HelpAboutScreen';
import { SecurityScreen } from '../src/features/settings/screens/SecurityScreen';
import { SettingsScreen } from '../src/features/settings/screens/SettingsScreen';
import { SyncCenterScreen } from '../src/features/sync/screens/SyncCenterScreen';
import { useAppStore } from '../src/store';
import { hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, popTo: jest.fn(), addListener: () => () => {} }),
  useRoute: () => ({ params: undefined }),
}));

const t = createDisclosedRenderer('help-steps', 'security-details', 'draft-technical', 'storage-help-a', 'storage-help-b', 'storage-help-c', 'storage-help-d', 'storage-help-e');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const render = async (element: React.ReactElement): Promise<Renderer> => {
  const r = await t.render(<SafeAreaProvider>{element}</SafeAreaProvider>);
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
  await flush();
};
const setLanguage = async (language: 'en' | 'si' | 'ta') => {
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage(language);
    await i18n.changeLanguage(language);
  });
};

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  await setLanguage('en');
});
afterEach(async () => {
  await t.unmountAll();
  useAuthStore.setState({ signedIn: false });
  await setLanguage('en');
});

const SCREENS: [string, React.ComponentType, string][] = [
  ['Drafts', DraftsScreen, en.routes.drafts],
  ['DraftDetails', DraftDetailsScreen, en.routes.draftDetails],
  ['SyncCenter', SyncCenterScreen, en.routes.syncCenter],
  ['ScopeSelect', ScopeSelectScreen, en.routes.scopeSelect],
  ['ObservationDetails', ObservationDetailsScreen, en.routes.observationDetails],
  ['Settings', SettingsScreen, en.routes.settings],
  ['Security', SecurityScreen, en.routes.security],
  ['HelpAbout', HelpAboutScreen, en.routes.helpAbout],
];

describe.each(SCREENS)('%s', (_name, Screen, title) => {
  test('shows its own title and a Back button that goes back, and is not the placeholder', async () => {
    const r = await render(<Screen />);
    expect(texts(r)).toContain(title);
    expect(texts(r)).not.toContain(en.placeholder.notice);
    await press(r, 'app-bar-back');
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  test('claims nothing that is not true of this build', async () => {
    const r = await render(<Screen />);
    expect(texts(r).join('|')).not.toMatch(
      /synced successfully|sync complete|uploaded successfully|saved successfully|submitted successfully|last synced|all (records|observations) (are )?(saved|synced)|backed up|encrypted|biometric/i,
    );
  });

  test.each([
    ['si', si],
    ['ta', ta],
  ] as const)('in %s no translation key is shown instead of text', async (language, locale) => {
    await setLanguage(language);
    const r = await render(<Screen />);
    const keyLike = texts(r).filter(text => /^[a-z][A-Za-z]*(\.[A-Za-z_]+)+$/.test(text));
    expect(keyLike).toEqual([]);
    expect(locale.routes.drafts.length).toBeGreaterThan(0);
  });
});

describe('Drafts and Draft details', () => {
  test('Drafts says saving drafts is not available, lists nothing, and offers the way to the Capture tab', async () => {
    const r = await render(<DraftsScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.drafts.unavailableTitle, en.drafts.unavailableBody]));
    expect(has(r, 'drafts-unavailable')).toBe(true);
    await press(r, 'drafts-go-to-capture');
    expect(mockNavigate).toHaveBeenCalledWith('MainTabs', { screen: 'Capture' });
  });

  test('Draft details says there is no draft to show, and goes to the Drafts list', async () => {
    const r = await render(<DraftDetailsScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.draftDetails.unavailableTitle, en.draftDetails.unavailableBody]));
    await press(r, 'draft-details-to-drafts');
    expect(mockNavigate).toHaveBeenCalledWith('Drafts');
  });
});

describe('Sync Center, My Division and Observation details', () => {
  test('Sync Center says nothing is uploaded, shows "Not available" for what it cannot know, and has no sync action', async () => {
    const r = await render(<SyncCenterScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.sync.unavailableTitle, en.sync.unavailableBody, en.sync.statusTitle, en.sync.lastSync]));
    expect(texts(r).filter(text => text === en.profile.notAvailable)).toHaveLength(2);
    const buttons = r.root.findAll(n => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && n.props.testID !== 'app-bar-back');
    expect(buttons).toHaveLength(0);
  });

  test('My Division says the division is not available, shows no division, and offers no choice', async () => {
    const r = await render(<ScopeSelectScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.scope.unavailableTitle, en.scope.unavailableBody]));
    expect(has(r, 'scope-current')).toBe(false);
    expect(r.root.findAll(n => n.props.accessibilityRole === 'radio')).toHaveLength(0);
  });

  test('Observation details says the record is not available and shows no invented record', async () => {
    const r = await render(<ObservationDetailsScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.observationDetails.unavailableTitle, en.observationDetails.unavailableBody]));
  });
});

describe('Settings', () => {
  const rows = (r: Renderer) => hostElements(r, 'View').filter(n => n.props.accessibilityRole === 'radio');

  test('lists the three languages, each in its own script, with the current one selected', async () => {
    const r = await render(<SettingsScreen />);
    expect(rows(r).map(n => n.props.accessibilityLabel)).toEqual(['සිංහල, Sinhala', 'English, English', 'தமிழ், Tamil']);
    expect(rows(r).filter(n => n.props.accessibilityState?.checked).map(n => n.props.accessibilityLabel)).toEqual(['English, English']);
  });

  test('choosing a language changes the app language at once, and the screen follows', async () => {
    const r = await render(<SettingsScreen />);
    await press(r, 'settings-language-options-si');
    expect(useAppStore.getState().language).toBe('si');
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage('si');
    });
    expect(texts(r)).toContain(si.settings.languageTitle);
    expect(texts(r)).toContain(si.routes.settings);
    expect(rows(r).filter(n => n.props.accessibilityState?.checked).map(n => n.props.accessibilityLabel)).toEqual(['සිංහල, Sinhala']);
  });

  test('it says the choice is not remembered after the app closes, and shows no other setting as if it worked', async () => {
    const r = await render(<SettingsScreen />);
    expect(texts(r)).toContain(en.settings.languageNote);
    expect(has(r, 'settings-other')).toBe(false);
    expect(r.root.findAll(n => n.props.accessibilityRole === 'switch')).toHaveLength(0);
  });
});

describe('Security', () => {
  test('shows only what is true: session active, offline unlock not available, and the in-memory note', async () => {
    const r = await render(<SecurityScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.security.noteTitle, en.security.noteBody, en.profile.sessionActive, en.profile.offlineUnlock]));
    expect(r.root.findAll(n => n.props.testID === 'security-offline-unlock')[0].props.accessibilityLabel).toBe(
      `${en.profile.offlineUnlock}: ${en.profile.notAvailable}`,
    );
  });

  test('Change password opens its screen', async () => {
    const r = await render(<SecurityScreen />);
    await press(r, 'security-change-password');
    expect(mockNavigate).toHaveBeenCalledWith('ChangePassword');
  });

  test('Sign out asks first, Stay signed in changes nothing, and Sign out signs out', async () => {
    useAuthStore.setState({ signedIn: true });
    const r = await render(<SecurityScreen />);
    await press(r, 'security-sign-out');
    expect(has(r, 'security-logout-dialog')).toBe(true);
    await press(r, 'security-logout-dialog-cancel');
    expect(useAuthStore.getState().signedIn).toBe(true);
    await press(r, 'security-sign-out');
    await press(r, 'security-logout-dialog-confirm');
    expect(useAuthStore.getState().signedIn).toBe(false);
  });
});

describe('Help & about', () => {
  test('says what the app is for, lists the five capture steps after Start, and names the build type', async () => {
    const r = await render(<HelpAboutScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining(['TeaLeaf Field Scout', en.help.purpose, en.help.stepsTitle, en.help.buildDevelopment]));
    for (const step of ['location', 'photos', 'details', 'validation', 'review'] as const) {
      expect(texts(r)).toContain(`${['location', 'photos', 'details', 'validation', 'review'].indexOf(step) + 1}. ${en.capture.steps[step]}: ${en.capture.stepHints[step]}`);
    }
  });

  test('gives the approved support guidance (the estate administrator) with no invented contact', async () => {
    const r = await render(<HelpAboutScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.storageHelp.dTitle, en.storageHelp.dBody]));
    expect(texts(r).join('|')).not.toMatch(/@|\+?\d[\d ()-]{7,}|https?:/);
  });

  test('the Storage & network help row opens that screen', async () => {
    const r = await render(<HelpAboutScreen />);
    await press(r, 'help-storage-network');
    expect(mockNavigate).toHaveBeenCalledWith('StorageNetworkHelp');
  });
});

describe('translations', () => {
  const flatten = (value: unknown, prefix = ''): string[] =>
    value !== null && typeof value === 'object'
      ? Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k))
      : [prefix];

  test('every new key exists in all three languages', () => {
    for (const ns of ['drafts', 'draftDetails', 'sync', 'scope', 'observationDetails', 'settings', 'security', 'help'] as const) {
      const keys = flatten(en[ns]).sort();
      expect(flatten(si[ns]).sort()).toEqual(keys);
      expect(flatten(ta[ns]).sort()).toEqual(keys);
    }
  });
});
