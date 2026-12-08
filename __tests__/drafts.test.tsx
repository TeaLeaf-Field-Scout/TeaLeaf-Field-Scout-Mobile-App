/**
 * @format
 *
 * BUG-05 (Batch 2, Stage 1): the Drafts list and detail screens read ONLY through the existing `DraftRepository` hooks
 * (`useObservationDrafts`, `useObservationDraftDetails`). There is one drafts architecture, no second port, no delete and no
 * resume, the release default is an honest "unavailable", and the development sample is labelled as sample.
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
import { createSampleObservationRepositories } from '../src/features/observations/mock/sampleObservations';
import { setObservationRepositories } from '../src/features/observations/repositories';
import type { DraftRepository } from '../src/features/observations/repositories';
import type { DraftDisplay } from '../src/features/observations/types';
import { hostElements } from '../test-utils/render';
import { createDisclosedRenderer } from '../test-utils/openDisclosures';

const mockNavigate = jest.fn();
let mockParams: { draftId: string } | undefined;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), popTo: jest.fn(), addListener: () => () => {} }),
  useRoute: () => ({ params: mockParams }),
}));

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string; existsSync(file: string): boolean };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const srcFile = (...parts: string[]) => path.join(__dirname, '..', 'src', ...parts);
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createDisclosedRenderer('draft-technical');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const DRAFT: DraftDisplay = { id: 'd-1', title: 'Draft one', meta: 'Step 4 of 6', updatedLabel: 'Edited today 08:55', photoCount: 3 };
const BARE: DraftDisplay = { id: 'd-2', title: 'Draft two' };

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
const repo = (over: Partial<DraftRepository> = {}): DraftRepository => ({
  listDrafts: jest.fn(async () => ({ kind: 'loaded' as const, items: [DRAFT, BARE] })),
  getDraft: jest.fn(async (id: string) => (id === DRAFT.id ? { kind: 'found' as const, item: DRAFT } : { kind: 'notFound' as const })),
  ...over,
});
const register = (drafts: DraftRepository) => setObservationRepositories({ drafts });

beforeEach(async () => {
  mockNavigate.mockClear();
  mockParams = { draftId: DRAFT.id };
  setObservationRepositories(null);
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setObservationRepositories(null);
});

describe('Drafts list over the repository', () => {
  test('lists each draft with title and supplied details, says "draft" to a screen reader, and opens its details', async () => {
    const drafts = repo();
    register(drafts);
    const r = await render(<DraftsScreen />);
    expect(drafts.listDrafts).toHaveBeenCalledTimes(1);
    expect(texts(r)).toEqual(expect.arrayContaining(['Draft one', 'Step 4 of 6 · Edited today 08:55', 'Draft two']));
    // Every row is a draft: no badge is drawn, the row's spoken label says it.
    expect(texts(r)).not.toContain(en.drafts.badge);
    expect(r.root.findAll(n => n.props.testID === 'draft-row-d-1')[0].props.accessibilityLabel).toContain(en.drafts.badgeSpoken);
    await press(r, 'draft-row-d-1');
    expect(mockNavigate).toHaveBeenCalledWith('DraftDetails', { draftId: 'd-1' });
  });

  test('a draft with no supplied details shows only its title: nothing is invented', async () => {
    register(repo({ listDrafts: jest.fn(async () => ({ kind: 'loaded' as const, items: [BARE] })) }));
    const r = await render(<DraftsScreen />);
    expect(texts(r)).toContain('Draft two');
    expect(texts(r).join('|')).not.toMatch(/Photos:|Step|Edited/);
  });

  test('loaded and empty is a real "No drafts"; it is not the unavailable state', async () => {
    register(repo({ listDrafts: jest.fn(async () => ({ kind: 'loaded' as const, items: [] })) }));
    const r = await render(<DraftsScreen />);
    expect(has(r, 'drafts-empty')).toBe(true);
    expect(has(r, 'drafts-unavailable')).toBe(false);
  });

  test('saved (cached) drafts are labelled as possibly outdated, with the refresh time the repository supplied', async () => {
    register(repo({ listDrafts: jest.fn(async () => ({ kind: 'cached' as const, items: [DRAFT], lastRefreshed: 'yesterday 17:00' })) }));
    const r = await render(<DraftsScreen />);
    expect(has(r, 'drafts-cached')).toBe(true);
    expect(texts(r)).toContain(en.drafts.cachedBody.replace('{{when}}', 'yesterday 17:00'));
    expect(has(r, 'draft-row-d-1')).toBe(true);
  });

  test('loading is shown while the repository has not answered', async () => {
    register(repo({ listDrafts: () => new Promise(() => {}) }));
    expect(has(await render(<DraftsScreen />), 'drafts-loading')).toBe(true);
  });

  test('an error shows a retry that asks the repository again', async () => {
    let calls = 0;
    const listDrafts = jest.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error('x');
      return { kind: 'loaded' as const, items: [] };
    });
    register(repo({ listDrafts }));
    const r = await render(<DraftsScreen />);
    expect(has(r, 'drafts-error')).toBe(true);
    await press(r, 'drafts-retry');
    expect(listDrafts).toHaveBeenCalledTimes(2);
    expect(has(r, 'drafts-empty')).toBe(true);
  });

  test('the way back to the Capture tab always works', async () => {
    const r = await render(<DraftsScreen />);
    await press(r, 'drafts-go-to-capture');
    expect(mockNavigate).toHaveBeenCalledWith('MainTabs', { screen: 'Capture' });
  });
});

describe('Draft details over the repository', () => {
  test('asks the repository for that ONE draft (getDraft) and never reads the list', async () => {
    const drafts = repo();
    register(drafts);
    const r = await render(<DraftDetailsScreen />);
    expect(drafts.getDraft).toHaveBeenCalledWith('d-1');
    expect(drafts.listDrafts).not.toHaveBeenCalled();
    expect(texts(r)).toEqual(
      expect.arrayContaining(['Draft one', en.drafts.localId, 'd-1', en.drafts.lastEdited, 'Edited today 08:55', en.drafts.summary, 'Step 4 of 6', en.drafts.photosLabel, '3']),
    );
  });

  test('a field the repository did not supply is left out', async () => {
    mockParams = { draftId: 'd-2' };
    register(repo({ getDraft: jest.fn(async () => ({ kind: 'found' as const, item: BARE })) }));
    const r = await render(<DraftDetailsScreen />);
    expect(has(r, 'draft-local-id')).toBe(true);
    for (const id of ['draft-edited', 'draft-summary', 'draft-photos']) expect(has(r, id)).toBe(false);
  });

  test('cached details are labelled as possibly outdated', async () => {
    register(repo({ getDraft: jest.fn(async () => ({ kind: 'cached' as const, item: DRAFT, lastRefreshed: 'yesterday' })) }));
    const r = await render(<DraftDetailsScreen />);
    expect(has(r, 'draft-details-cached')).toBe(true);
    expect(has(r, 'draft-card')).toBe(true);
  });

  test('not found, unavailable, loading and error are four different states', async () => {
    mockParams = { draftId: 'zzz' };
    register(repo());
    expect(has(await render(<DraftDetailsScreen />), 'draft-details-not-found')).toBe(true);
    await t.unmountAll();

    setObservationRepositories(null);
    const unavailable = await render(<DraftDetailsScreen />);
    expect(has(unavailable, 'draft-details-unavailable')).toBe(true);
    expect(has(unavailable, 'draft-details-not-found')).toBe(false);
    await t.unmountAll();

    register(repo({ getDraft: () => new Promise(() => {}) }));
    expect(has(await render(<DraftDetailsScreen />), 'draft-details-loading')).toBe(true);
    await t.unmountAll();

    let calls = 0;
    const getDraft = jest.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error('x');
      return { kind: 'found' as const, item: DRAFT };
    });
    register(repo({ getDraft }));
    const failing = await render(<DraftDetailsScreen />);
    expect(has(failing, 'draft-details-error')).toBe(true);
    await press(failing, 'draft-details-retry');
    expect(getDraft).toHaveBeenCalledTimes(2);
    expect(has(failing, 'draft-card')).toBe(true);
  });

  test('a missing route id is asked as an empty id and answered "not found"', async () => {
    mockParams = undefined;
    const drafts = repo();
    register(drafts);
    const r = await render(<DraftDetailsScreen />);
    expect(drafts.getDraft).toHaveBeenCalledWith('');
    expect(has(r, 'draft-details-not-found')).toBe(true);
  });

  test('"Drafts" goes back to the list', async () => {
    const r = await render(<DraftDetailsScreen />);
    await press(r, 'draft-details-to-drafts');
    expect(mockNavigate).toHaveBeenCalledWith('Drafts');
  });
});

describe('one architecture: the list and the details read the same registered repository', () => {
  test('one registration feeds both screens', async () => {
    const drafts = repo();
    register(drafts);
    await render(<DraftsScreen />);
    await t.unmountAll();
    await render(<DraftDetailsScreen />);
    expect(drafts.listDrafts).toHaveBeenCalledTimes(1);
    expect(drafts.getDraft).toHaveBeenCalledTimes(1);
  });

  test('the screens use the existing hooks, and the separate source and hook are gone', () => {
    const list = code(fs.readFileSync(srcFile('features', 'drafts', 'screens', 'DraftsScreen.tsx'), 'utf8'));
    const detail = code(fs.readFileSync(srcFile('features', 'drafts', 'screens', 'DraftDetailsScreen.tsx'), 'utf8'));
    expect(list).toMatch(/useObservationDrafts\(\)/);
    expect(detail).toMatch(/useObservationDraftDetails\(/);
    expect(fs.existsSync(srcFile('features', 'drafts', 'draftsSource.ts'))).toBe(false);
    expect(fs.existsSync(srcFile('features', 'drafts', 'useDrafts.ts'))).toBe(false);
    for (const text of [list, detail]) {
      expect(text).not.toMatch(/draftsSource|useDrafts\b|DraftsSource|setDraftsSource|getObservationRepositories|setObservationRepositories/);
    }
  });
});

describe('what the screens must NOT offer', () => {
  test('no Delete and no Continue editing / Resume, in any state', async () => {
    const forbiddenTestIds = /delete|resume|continue-editing|save-draft/i;
    const forbiddenText = /delete|continue editing|resume/i;
    const setups: Array<() => void> = [
      () => register(repo()),
      () => register(repo({ listDrafts: jest.fn(async () => ({ kind: 'cached' as const, items: [DRAFT], lastRefreshed: 'x' })) })),
      () => setObservationRepositories(null),
    ];
    for (const setup of setups) {
      setup();
      for (const element of [<DraftsScreen key="l" />, <DraftDetailsScreen key="d" />]) {
        const r = await render(element);
        const ids = r.root.findAll(n => typeof n.props.testID === 'string' && typeof n.type === 'string').map(n => n.props.testID as string);
        expect(ids.filter(id => forbiddenTestIds.test(id))).toEqual([]);
        expect(texts(r).filter(text => forbiddenText.test(text))).toEqual([]);
        await t.unmountAll();
      }
    }
  });

  // DB-2 step 9 (owner-approved): the Drafts screens may call exactly two explicit actions, Resume and Discard (with a confirmation). Nothing else.
  const ALLOWED_ACTIONS = /\b(resumeDraft|discardSavedDraft)\(/g;

  test('the screens contain no delete, save or resume code beyond the two named actions (resumeDraft, discardSavedDraft)', () => {
    for (const file of ['DraftsScreen.tsx', 'DraftDetailsScreen.tsx']) {
      const text = code(fs.readFileSync(srcFile('features', 'drafts', 'screens', file), 'utf8')).replace(ALLOWED_ACTIONS, 'allowedAction(');
      expect(text).not.toMatch(/\b(delete|remove|save|resume|restore|hydrate)[A-Z]?\w*\s*\(/);
      expect(text).not.toMatch(/Continue editing|Delete draft/);
    }
  });
});

describe('honesty', () => {
  test('RELEASE default: nothing registered shows "unavailable" (not "No drafts") and no record', async () => {
    const list = await render(<DraftsScreen />);
    expect(has(list, 'drafts-unavailable')).toBe(true);
    expect(has(list, 'drafts-empty')).toBe(false);
    expect(texts(list)).toEqual(expect.arrayContaining([en.drafts.unavailableTitle, en.drafts.unavailableBody]));
    expect(texts(list).join('|')).not.toMatch(/Sample/);
    expect(list.root.findAll(n => typeof n.props.testID === 'string' && /^draft-row-/.test(n.props.testID)).length).toBe(0);
  });

  test('DEV sample drafts are labelled as sample data in every row and in the detail', async () => {
    setObservationRepositories(createSampleObservationRepositories({ scenario: 'loaded' }));
    const list = await render(<DraftsScreen />);
    expect(texts(list).join('|')).toMatch(/Sample draft 1/);
    expect(texts(list).filter(text => /Sample data, not a real draft/.test(text)).length).toBe(2);
    await t.unmountAll();
    mockParams = { draftId: 'sample-draft-1' };
    const detail = await render(<DraftDetailsScreen />);
    expect(texts(detail)).toEqual(expect.arrayContaining(['Sample draft 1', 'Sample data, not a real draft']));
  });

  test('the Drafts screens do not claim that anything is saved or stored on the device', async () => {
    register(repo());
    const r = await render(<DraftsScreen />);
    expect(texts(r).join('|')).not.toMatch(/stored|saved on|on this device/i);
  });
});

describe('translations', () => {
  const KEYS = ['unavailableTitle', 'unavailableBody', 'loading', 'emptyTitle', 'emptyBody', 'errorTitle', 'errorBody', 'retry', 'badge', 'badgeSpoken', 'localId', 'lastEdited', 'cachedTitle', 'cachedBody', 'photosLabel', 'summary',
    // DB-2 step 9 (Drafts with real data, Resume and Discard, save status):
    'rowTitle', 'updatedAt', 'unreadableTitle', 'unreadableMeta', 'missingPhotos', 'resume', 'discard', 'discardTitle', 'discardBody', 'discardConfirm', 'discardKeep',
    'resumeSessionActive', 'resumeUnreadable', 'resumeUnavailable', 'resumeFailed', 'discardFailed', 'discardStorageFull', 'saving', 'savedShort', 'savedBody', 'savingBody',
    'storageFullShort', 'storageFullBody', 'failedShort', 'failedBody'];
  const REMOVED = ['delete', 'deleteTitle', 'deleteBody', 'keep', 'deleteFailedTitle', 'deleteFailedBody', 'currentStep', 'detailTitle', 'openDraft'];
  const holes = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(',');

  test('English, Sinhala and Tamil have exactly the same drafts and draftDetails keys, with the same placeholders', () => {
    for (const locale of [si, ta]) {
      expect(Object.keys(locale.drafts).sort()).toEqual(Object.keys(en.drafts).sort());
      expect(Object.keys(locale.draftDetails).sort()).toEqual(Object.keys(en.draftDetails).sort());
      for (const key of KEYS) {
        expect(holes((locale.drafts as Record<string, string>)[key])).toBe(holes((en.drafts as Record<string, string>)[key]));
      }
    }
    expect(Object.keys(en.drafts).sort()).toEqual([...KEYS].sort());
  });

  test('the delete strings are gone in all three languages (the flow is not offered)', () => {
    for (const locale of [en, si, ta]) {
      for (const key of REMOVED) expect(Object.keys(locale.drafts)).not.toContain(key);
    }
  });
});
