/**
 * @format
 *
 * DB-2 step 8 (ruling D2-3): "Save as draft & sign out" appears ONLY when the database is available; otherwise the old
 * "Discard" wording stays, so no screen says saved when nothing was saved. A save that does not commit keeps the worker signed in.
 */
const mockSave = jest.fn<Promise<boolean>, []>();
jest.mock('../src/features/observations/capture/draftPersistence', () => ({
  ...jest.requireActual('../src/features/observations/capture/draftPersistence'),
  saveActiveDraftNow: () => mockSave(),
}));

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../src/i18n';
import en from '../src/i18n/locales/en.json';
import { useAuthStore } from '../src/features/auth/authStore';
import { LogoutDialog } from '../src/features/profile/components/LogoutDialog';
import { getCaptureState, resetCaptureSession, startCaptureSession } from '../src/features/observations/capture/useCaptureSession';
import { setDraftStores, unavailableDraftStore, unavailablePhotoStore } from '../src/services/drafts/draftStoreHolder';
import { setPersistenceEnabled } from '../src/services/drafts/persistenceFlag';
import { useAppStore } from '../src/store';
import { createTestRenderer, hostElements } from '../test-utils/render';

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;
const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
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
const open = () => t.render(<SafeAreaProvider><LogoutDialog visible onCancel={() => undefined} /></SafeAreaProvider>);
const realStores = () => setDraftStores({ drafts: { ...unavailableDraftStore }, photos: { ...unavailablePhotoStore } });

beforeEach(async () => {
  mockSave.mockReset();
  resetCaptureSession();
  useAuthStore.setState({ signedIn: true });
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
});
afterEach(async () => {
  await t.unmountAll();
  setDraftStores(null);
  setPersistenceEnabled(false);
  resetCaptureSession();
  useAuthStore.setState({ signedIn: false });
});

describe('sign-out with an observation in progress', () => {
  test('database available: the draft wording, a save-as-draft button, no "Discard"', async () => {
    setPersistenceEnabled(true);
    realStores();
    startCaptureSession();
    const r = await open();
    const all = texts(r);
    expect(all).toContain(en.localData.signOut.title);
    expect(all).toContain(en.localData.signOut.body);
    expect(all).toContain(en.localData.signOut.confirm);
    expect(all).toContain(en.profile.logoutContinue);
    expect(all).not.toContain(en.profile.logoutDiscard);
    expect(all).not.toContain(en.profile.logoutActiveBody);
    expect(has(r, 'logout-dialog-discard')).toBe(false);
  });

  test('database NOT available (release, locked): the old "Discard" wording stays and nothing says saved', async () => {
    startCaptureSession();
    const r = await open();
    const all = texts(r);
    expect(all).toContain(en.profile.logoutActiveBody);
    expect(all).toContain(en.profile.logoutDiscard);
    expect(all).not.toContain(en.localData.signOut.confirm);
    expect(all.join(' ')).toMatch(/has not been saved/i); // it still says the observation is NOT saved
    expect(all.join(' ')).not.toMatch(/will be saved/i);
    setPersistenceEnabled(true); // flag on, stores still unavailable (workspace locked): same wording
    const again = await open();
    expect(texts(again)).toContain(en.profile.logoutDiscard);
  });

  test('a committed save signs out, and the session is RESET (the draft is kept, not discarded)', async () => {
    setPersistenceEnabled(true);
    realStores();
    startCaptureSession();
    mockSave.mockResolvedValue(true);
    const r = await open();
    await press(r, 'logout-dialog-save-draft');
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(getCaptureState().kind).toBe('idle'); // reset, not "discarded"
  });

  test('a save that did not commit keeps the worker signed in, says so, and removes nothing', async () => {
    setPersistenceEnabled(true);
    realStores();
    startCaptureSession();
    mockSave.mockResolvedValue(false);
    const r = await open();
    await press(r, 'logout-dialog-save-draft');
    expect(useAuthStore.getState().signedIn).toBe(true);
    expect(getCaptureState().kind).toBe('active');
    expect(texts(r)).toContain(en.localData.signOut.failedTitle);
    expect(has(r, 'logout-dialog-draft-failed')).toBe(true);
    // The worker can try again.
    mockSave.mockResolvedValue(true);
    await press(r, 'logout-dialog-save-draft');
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('pressing twice while the save runs saves once', async () => {
    setPersistenceEnabled(true);
    realStores();
    startCaptureSession();
    let release: (value: boolean) => void = () => undefined;
    mockSave.mockReturnValue(new Promise<boolean>(resolve => { release = resolve; }));
    const r = await open();
    const found = () => r.root.findAll(n => n.props.testID === 'logout-dialog-save-draft' && typeof n.props.onPress === 'function');
    await ReactTestRenderer.act(async () => {
      found()[found().length - 1].props.onPress({});
      found()[found().length - 1].props.onPress({});
    });
    release(true);
    await flush();
    expect(mockSave).toHaveBeenCalledTimes(1);
  });

  test('no observation in progress: the plain sign-out is unchanged', async () => {
    setPersistenceEnabled(true);
    realStores();
    const r = await open();
    expect(texts(r)).toContain(en.profile.logoutBody);
    expect(has(r, 'logout-dialog-save-draft')).toBe(false);
  });
});
