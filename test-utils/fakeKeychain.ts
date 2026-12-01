/**
 * Test double for the native react-native-keychain module. It reproduces the
 * behaviour observed on a device (M2-0 and the A2′ planning probes):
 * - a missing item is `false`;
 * - `setGenericPassword` silently overwrites (the code under test must not rely on it);
 * - a corrupted store throws a CorruptionException-shaped error for EVERY call;
 * - `getAllGenericPasswordServices` lists service names only.
 *
 * `resetGenericPassword` exists only so a test can prove production code never
 * calls it (every call is counted).
 *
 * Use with: jest.mock('react-native-keychain', () => require('../test-utils/fakeKeychain').keychainModule)
 */

export interface FakeItem {
  username: string;
  password: string;
}

export type FakeStoreMode = 'ok' | 'corrupted' | 'unavailable';

class FakeKeychainState {
  items = new Map<string, FakeItem>();
  mode: FakeStoreMode = 'ok';
  /** Writes that replaced an existing item. Production code must keep this at 0. */
  overwriteCount = 0;
  /** Every service passed to setGenericPassword, in order. */
  setCalls: string[] = [];
  resetCalls = 0;
  /** Services read with getGenericPassword (to prove the gate runs first). */
  readCalls: string[] = [];

  reset() {
    this.items.clear();
    this.mode = 'ok';
    this.overwriteCount = 0;
    this.setCalls = [];
    this.resetCalls = 0;
    this.readCalls = [];
  }

  /** Overwrites a stored value directly (simulates a damaged item). */
  corruptValue(service: string, item: FakeItem) {
    this.items.set(service, item);
  }

  /** A deep copy of the items, for "unchanged" assertions. */
  snapshot(): Record<string, FakeItem> {
    return Object.fromEntries([...this.items.entries()].map(([k, v]) => [k, { ...v }]));
  }
}

export const fakeKeychain = new FakeKeychainState();

function gate() {
  if (fakeKeychain.mode === 'corrupted') {
    const error = new Error('Unable to parse preferences proto.') as Error & { code: string };
    error.name = 'androidx.datastore.core.CorruptionException';
    error.code = 'E_INTERNAL_ERROR';
    throw error;
  }
  if (fakeKeychain.mode === 'unavailable') {
    throw new Error('Keystore is not available');
  }
}

interface Options {
  service?: string;
}

export const keychainModule = {
  // Live module object: `import * as` returns it as is, so tests can override a function.
  __esModule: true,
  async getGenericPassword(options?: Options) {
    gate();
    const service = options?.service ?? 'default';
    fakeKeychain.readCalls.push(service);
    const item = fakeKeychain.items.get(service);
    return item ? { service, username: item.username, password: item.password, storage: 'fake' } : false;
  },
  async hasGenericPassword(options?: Options) {
    gate();
    return fakeKeychain.items.has(options?.service ?? 'default');
  },
  async setGenericPassword(username: string, password: string, options?: Options) {
    gate();
    const service = options?.service ?? 'default';
    fakeKeychain.setCalls.push(service);
    if (fakeKeychain.items.has(service)) {
      fakeKeychain.overwriteCount += 1;
    }
    fakeKeychain.items.set(service, { username, password });
    return { service, storage: 'fake' };
  },
  async getAllGenericPasswordServices() {
    gate();
    return [...fakeKeychain.items.keys()];
  },
  async resetGenericPassword() {
    fakeKeychain.resetCalls += 1;
    return true;
  },
};
