/**
 * @format
 *
 * Batch 2, item 3 (AT-03): "Remember Worker ID" keeps ONLY the safe Worker ID (a non-secret identifier) on the phone, restored after a
 * restart; never a password, token or session, and never an offline permission. A memory port stands in for the disk; "restart" means
 * the in-memory auth store is reset and the screen is mounted again. All values are synthetic.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LoginScreen } from '../src/features/auth/screens/LoginScreen';
import { useRememberedIdHydration } from '../src/features/auth/useRememberedIdHydration';
import { useAuthStore } from '../src/features/auth/authStore';
import { setAuthAdapter } from '../src/features/auth/authPort';
import {
  MAX_WORKER_ID_LENGTH,
  REMEMBERED_WORKER_ID_STORAGE_KEY,
  createAsyncStorageRememberedWorkerIdPort,
  createMemoryRememberedWorkerIdPort,
  normalizeWorkerId,
  setRememberedWorkerIdPort,
} from '../src/services/preferences/rememberedWorkerId';
import { createTestRenderer } from '../test-utils/render';
import { inputById, press, resetAuthTestState, type, useSimulatedConnectivity } from '../test-utils/authScreens';

jest.setTimeout(60000);

const t = createTestRenderer();
const SECRET = 'synthetic-secret-pw-91';

const succeed = { signIn: async () => ({ kind: 'success' as const }), unlockOffline: async () => ({ kind: 'success' as const }) };
const fail = { signIn: async () => ({ kind: 'failed' as const }), unlockOffline: async () => ({ kind: 'failed' as const }) };

function LoginAfterStart() {
  useRememberedIdHydration();
  return <LoginScreen onForgotPassword={() => {}} />;
}

const flush = async () => {
  for (let i = 0; i < 8; i += 1) await ReactTestRenderer.act(async () => Promise.resolve());
};
const mount = async () => {
  const r = await t.render(<LoginAfterStart />);
  await flush();
  return r;
};
const field = (r: ReactTestRenderer.ReactTestRenderer) => inputById(r, 'login-worker-id').props.value as string;

/** A phone restart: memory is lost (the store resets, the screen unmounts); only the port's "disk" survives. */
const restart = async () => {
  await t.unmountAll();
  await ReactTestRenderer.act(async () => {
    useAuthStore.getState().reset();
  });
};

let disk: Map<string, string>;
let port: ReturnType<typeof createMemoryRememberedWorkerIdPort>;
beforeEach(() => {
  disk = new Map();
  port = createMemoryRememberedWorkerIdPort(disk);
  setRememberedWorkerIdPort(port);
  useSimulatedConnectivity()('online');
});
afterEach(async () => {
  setRememberedWorkerIdPort(null);
  await t.unmountAll();
  await resetAuthTestState();
  await AsyncStorage.clear();
});

const loginWith = async (r: ReactTestRenderer.ReactTestRenderer, id: string, remember: boolean | 'leave') => {
  if (remember !== 'leave' && useAuthStore.getState().rememberMe !== remember) await press(r, 'login-remember');
  await type(r, 'login-worker-id', id);
  await type(r, 'login-password', SECRET);
  await press(r, 'login-sign-in');
  await flush();
};

describe('the value: only a plain Worker ID', () => {
  test.each([
    ['W-0001', 'W-0001'],
    ['  W-0002  ', 'W-0002'],
    ['x'.repeat(MAX_WORKER_ID_LENGTH), 'x'.repeat(MAX_WORKER_ID_LENGTH)],
  ])('%p is kept as %p', (input, expected) => {
    expect(normalizeWorkerId(input)).toBe(expected);
  });

  test.each([['', 'empty'], ['   ', 'blank'], ['x'.repeat(MAX_WORKER_ID_LENGTH + 1), 'too long'], ['W-1\nW-2', 'control character'], [42, 'not text'], [null, 'null'], [undefined, 'undefined']])(
    '%p (%s) is not kept',
    (value: unknown, why: string) => {
      expect(why.length).toBeGreaterThan(0);
      expect(normalizeWorkerId(value)).toBeNull();
    },
  );

  test('the memory port saves, loads and clears, and refuses an invalid value', async () => {
    expect(await port.load()).toBeNull();
    expect(await port.save('W-0003')).toBe(true);
    expect(await port.load()).toBe('W-0003');
    expect(await port.save('   ')).toBe(false);
    expect(await port.load()).toBe('W-0003');
    expect(await port.clear()).toBe(true);
    expect(await port.load()).toBeNull();
  });

  test('the AsyncStorage adapter keeps exactly the bare ID under one key, and clears it', async () => {
    const real = createAsyncStorageRememberedWorkerIdPort();
    expect(await real.save('W-0004')).toBe(true);
    expect(await AsyncStorage.getItem(REMEMBERED_WORKER_ID_STORAGE_KEY)).toBe('W-0004');
    expect(await AsyncStorage.getAllKeys()).toEqual([REMEMBERED_WORKER_ID_STORAGE_KEY]);
    expect(await real.load()).toBe('W-0004');
    expect(await real.clear()).toBe(true);
    expect(await AsyncStorage.getItem(REMEMBERED_WORKER_ID_STORAGE_KEY)).toBeNull();
  });

  test('a storage failure never throws: a read gives nothing, a write or clear gives false', async () => {
    const real = createAsyncStorageRememberedWorkerIdPort();
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk'));
    jest.spyOn(AsyncStorage, 'removeItem').mockRejectedValueOnce(new Error('disk'));
    expect(await real.load()).toBeNull();
    expect(await real.save('W-0005')).toBe(false);
    expect(await real.clear()).toBe(false);
  });
});

describe('Remember ON: save, restore after a restart, keep after logout', () => {
  test('a successful login with Remember ON saves ONLY the Worker ID', async () => {
    setAuthAdapter(succeed);
    const r = await mount();
    await loginWith(r, 'W-1001', true);
    expect(disk.get(REMEMBERED_WORKER_ID_STORAGE_KEY)).toBe('W-1001');
    expect([...disk.keys()]).toEqual([REMEMBERED_WORKER_ID_STORAGE_KEY]);
    expect(JSON.stringify([...disk])).not.toContain(SECRET);
    expect(JSON.stringify([...disk])).not.toMatch(/password|token|session|code/i);
  });

  test('after a restart the stored ID pre-fills the field and Remember is back on; nobody is signed in and offline access is not granted', async () => {
    setAuthAdapter(succeed);
    const first = await mount();
    await loginWith(first, 'W-1002', true);
    await restart();
    setAuthAdapter(null); // the release default: no sign-in is possible
    const r = await mount();
    expect(field(r)).toBe('W-1002');
    expect(useAuthStore.getState().rememberMe).toBe(true);
    expect(useAuthStore.getState().rememberedWorkerId).toBe('W-1002');
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect((await useAuthStore.getState().unlockOffline()).kind).toBe('unavailable'); // restoring it is not an offline permission
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('after logout the ID stays (memory and storage) and the field is pre-filled on the next open', async () => {
    setAuthAdapter(succeed);
    const r = await mount();
    await loginWith(r, 'W-1003', true);
    await ReactTestRenderer.act(async () => {
      useAuthStore.getState().signOut();
    });
    await t.unmountAll();
    expect(await port.load()).toBe('W-1003');
    const again = await mount();
    expect(field(again)).toBe('W-1003');
  });

  test('a newer successful login replaces the stored ID', async () => {
    setAuthAdapter(succeed);
    const r = await mount();
    await loginWith(r, 'W-1004', true);
    await ReactTestRenderer.act(async () => {
      useAuthStore.getState().signOut();
    });
    await t.unmountAll();
    const again = await mount();
    await loginWith(again, 'W-1005', 'leave');
    expect(disk.get(REMEMBERED_WORKER_ID_STORAGE_KEY)).toBe('W-1005');
  });

  test('typing in the field before the restore finishes is never overwritten', async () => {
    await port.save('W-1006');
    const r = await t.render(<LoginScreen onForgotPassword={() => {}} />); // no restore yet
    await type(r, 'login-worker-id', 'W-typed');
    await ReactTestRenderer.act(async () => {
      useAuthStore.getState().hydrateRememberedWorkerId('W-1006');
    });
    expect(field(r)).toBe('W-typed');
  });
});

describe('Remember OFF and failed logins', () => {
  test('turning Remember OFF clears the stored ID at once (and the memory copy)', async () => {
    await port.save('W-2001');
    const r = await mount();
    expect(useAuthStore.getState().rememberMe).toBe(true);
    await press(r, 'login-remember');
    await flush();
    expect(useAuthStore.getState().rememberMe).toBe(false);
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
    expect(disk.size).toBe(0);
    expect(await port.load()).toBeNull();
  });

  test('nothing is stored when Remember is OFF, even after a successful login', async () => {
    setAuthAdapter(succeed);
    const r = await mount();
    await loginWith(r, 'W-2002', false);
    expect(useAuthStore.getState().signedIn).toBe(true);
    expect(disk.size).toBe(0);
  });

  test('turning Remember ON alone stores nothing until a login succeeds', async () => {
    const r = await mount();
    await press(r, 'login-remember');
    await type(r, 'login-worker-id', 'W-2003');
    await flush();
    expect(disk.size).toBe(0);
  });

  test('a FAILED login with Remember ON does not change what is stored (a new ID is not saved, an old one is not lost)', async () => {
    await port.save('W-OLD');
    setAuthAdapter(fail);
    const r = await mount();
    await loginWith(r, 'W-NEW', true);
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(disk.get(REMEMBERED_WORKER_ID_STORAGE_KEY)).toBe('W-OLD');
  });

  test('a failed login with nothing stored stores nothing', async () => {
    setAuthAdapter(fail);
    const r = await mount();
    await loginWith(r, 'W-2004', true);
    expect(disk.size).toBe(0);
  });

  test('an offline unlock keeps nothing (it has no typed Worker ID)', async () => {
    useSimulatedConnectivity()('offline');
    setAuthAdapter(succeed);
    const r = await mount();
    await press(r, 'login-unlock-offline');
    await flush();
    expect(disk.size).toBe(0);
  });
});

describe('where it lives', () => {
  test('the stored value never holds a password, and the in-memory auth store still has no password or token field', async () => {
    setAuthAdapter(succeed);
    const r = await mount();
    await loginWith(r, 'W-3001', true);
    const state = useAuthStore.getState();
    expect(Object.keys(state).some(key => /password|token|session/i.test(key))).toBe(false);
    expect(JSON.stringify(state)).not.toContain(SECRET);
    expect(await port.load()).toBe('W-3001');
  });
});
