/**
 * @format
 */

import {
  requestOfflineUnlock,
  requestSignIn,
  setAuthAdapter,
  unavailableAuthAdapter,
} from '../src/features/auth/authPort';
import type { AuthAdapter } from '../src/features/auth/authPort';
import { useAuthStore } from '../src/features/auth/authStore';
import {
  DEMO_AUTH_MARKER,
  getDemoSignInOutcome,
  installDemoAuth,
  resetDemoSignInOutcome,
  setDemoSignInOutcome,
} from '../src/dev/auth/demoAuthAdapter';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const sourceFiles = walk(SRC).filter(f => /\.(ts|tsx)$/.test(f));
/** Source text without comments, so a comment that names a forbidden thing is not a use of it. */
const read = (file: string) =>
  fs
    .readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
const inDev = (file: string) => file.includes(`${path.join('src', 'dev')}`);
const SECRET = 'correct-horse-battery-staple-SECRET';

const success: AuthAdapter = {
  signIn: async () => ({ kind: 'success' }),
  unlockOffline: async () => ({ kind: 'success' }),
};
const failing: AuthAdapter = {
  signIn: async () => ({ kind: 'failed' }),
  unlockOffline: async () => ({ kind: 'failed' }),
};

beforeEach(() => {
  setAuthAdapter(null);
  resetDemoSignInOutcome();
  useAuthStore.getState().reset();
});

afterAll(() => {
  setAuthAdapter(null);
  useAuthStore.getState().reset();
});

describe('auth port: the default fails closed', () => {
  test('the default adapter answers "unavailable" to sign-in and to offline unlock', async () => {
    await expect(requestSignIn({ workerId: 'W-0001', password: SECRET })).resolves.toEqual({
      kind: 'unavailable',
    });
    await expect(requestOfflineUnlock()).resolves.toEqual({ kind: 'unavailable' });
    expect(unavailableAuthAdapter.signIn).toBeDefined();
  });

  test('the store stays signed out when the default adapter is in place', async () => {
    const store = useAuthStore.getState();
    await expect(store.signIn({ workerId: 'W-0001', password: SECRET })).resolves.toEqual({
      kind: 'unavailable',
    });
    await expect(store.unlockOffline()).resolves.toEqual({ kind: 'unavailable' });
    expect(useAuthStore.getState().signedIn).toBe(false);
  });

  test('passing null restores the unavailable default', async () => {
    setAuthAdapter(success);
    setAuthAdapter(null);
    await expect(requestSignIn({ workerId: 'a', password: 'b' })).resolves.toEqual({
      kind: 'unavailable',
    });
  });
});

describe('auth store', () => {
  test('starts signed out with Remember Me off and no remembered Worker ID', () => {
    const s = useAuthStore.getState();
    expect(s.signedIn).toBe(false);
    expect(s.rememberMe).toBe(false);
    expect(s.rememberedWorkerId).toBe('');
  });

  test('signedIn becomes true only after the adapter reports success', async () => {
    setAuthAdapter(failing);
    await useAuthStore.getState().signIn({ workerId: 'W-0001', password: SECRET });
    expect(useAuthStore.getState().signedIn).toBe(false);

    setAuthAdapter(success);
    await expect(
      useAuthStore.getState().signIn({ workerId: 'W-0001', password: SECRET }),
    ).resolves.toEqual({ kind: 'success' });
    expect(useAuthStore.getState().signedIn).toBe(true);
  });

  test('offline unlock follows the same rule', async () => {
    setAuthAdapter(failing);
    await useAuthStore.getState().unlockOffline();
    expect(useAuthStore.getState().signedIn).toBe(false);

    setAuthAdapter(success);
    await useAuthStore.getState().unlockOffline();
    expect(useAuthStore.getState().signedIn).toBe(true);
  });

  test('signOut signs out; reset forgets everything', async () => {
    setAuthAdapter(success);
    await useAuthStore.getState().signIn({ workerId: 'W-0001', password: SECRET });
    useAuthStore.getState().setRememberMe(true);
    useAuthStore.getState().rememberWorkerId('W-0001');

    useAuthStore.getState().signOut();
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(useAuthStore.getState().rememberedWorkerId).toBe('W-0001');

    useAuthStore.getState().reset();
    expect(useAuthStore.getState().rememberMe).toBe(false);
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
  });

  test('the password is never part of the state, before or after a sign-in', async () => {
    setAuthAdapter(success);
    await useAuthStore.getState().signIn({ workerId: 'W-0001', password: SECRET });
    const state = useAuthStore.getState();
    expect(Object.keys(state).sort()).toEqual(
      [
        'signedIn',
        'rememberMe',
        'rememberedWorkerId',
        'setRememberMe',
        'rememberWorkerId',
        'hydrateRememberedWorkerId',
        'signIn',
        'unlockOffline',
        'signOut',
        'reset',
      ].sort(),
    );
    expect(JSON.stringify(state)).not.toContain(SECRET);
    expect(Object.keys(state).some(k => /password/i.test(k))).toBe(false);
  });
});

describe('Remember Me in the store is in memory; the restart copy is the preferences port (batch 2, item 3)', () => {
  test('the Worker ID is kept while Remember Me is selected', () => {
    const s = useAuthStore.getState();
    s.setRememberMe(true);
    s.rememberWorkerId('W-0001');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('W-0001');
  });

  test('the Worker ID is not kept when Remember Me is off', () => {
    useAuthStore.getState().rememberWorkerId('W-0001');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
  });

  test('turning Remember Me off forgets the Worker ID', () => {
    const s = useAuthStore.getState();
    s.setRememberMe(true);
    s.rememberWorkerId('W-0001');
    s.setRememberMe(false);
    expect(useAuthStore.getState().rememberMe).toBe(false);
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
    // And it is not silently brought back by turning the box on again.
    useAuthStore.getState().setRememberMe(true);
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
  });

  test('the auth feature uses no storage, Keychain, database or workspace code', () => {
    const files = sourceFiles.filter(f => f.includes(path.join('features', 'auth')));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = read(file);
      expect(text).not.toMatch(
        /keychain|op-sqlite|sqlcipher|AsyncStorage|MMKV|localStorage|services\/(storage|workspace)/i,
      );
    }
  });
});

describe('development demo adapter', () => {
  test('is registered only on request, and then answers with the selected outcome', async () => {
    await expect(requestSignIn({ workerId: 'a', password: 'b' })).resolves.toEqual({
      kind: 'unavailable',
    });

    installDemoAuth();
    expect(getDemoSignInOutcome()).toBe('success');
    await expect(requestSignIn({ workerId: 'a', password: 'b' })).resolves.toEqual({
      kind: 'success',
    });

    setDemoSignInOutcome('failed');
    await expect(requestSignIn({ workerId: 'a', password: 'b' })).resolves.toEqual({
      kind: 'failed',
    });
    await expect(requestOfflineUnlock()).resolves.toEqual({ kind: 'failed' });
  });

  test('signs the store in through the normal path', async () => {
    installDemoAuth();
    await useAuthStore.getState().signIn({ workerId: 'a', password: 'b' });
    expect(useAuthStore.getState().signedIn).toBe(true);
  });
});

describe('release safety of the source tree', () => {
  const production = sourceFiles.filter(f => !inDev(f));

  test('no production file imports anything from src/dev', () => {
    for (const file of production) {
      expect(read(file)).not.toMatch(/from\s+['"][^'"]*\/dev\//);
    }
  });

  test('the demo marker and the demo adapter exist only under src/dev', () => {
    expect(DEMO_AUTH_MARKER).toBe('TEALEAF_DEMO_AUTH_DEV_ONLY');
    for (const file of production) {
      const text = read(file);
      expect(text).not.toContain('TEALEAF_DEMO_AUTH_DEV_ONLY');
      expect(text).not.toMatch(/demoAuthAdapter|installDemoAuth/);
      // The development installer is named in exactly one production file, the root
      // navigator, and only through the guarded `__DEV__ ? require(...) : null` load.
      if (file.endsWith('RootNavigator.tsx')) {
        expect(text).toMatch(/__DEV__\s*\n?\s*\?\s*\(require\(['"]\.\.\/dev\/auth\/installAuthDemo['"]\)/);
      } else {
        expect(text).not.toMatch(/installAuthDemo/);
      }
    }
  });

  test('production code never registers an auth adapter', () => {
    for (const file of production.filter(f => !f.endsWith('authPort.ts'))) {
      expect(read(file)).not.toMatch(/setAuthAdapter\(/);
    }
  });

  test('only the auth store marks the user as signed in', () => {
    for (const file of production.filter(f => !f.endsWith('authStore.ts'))) {
      expect(read(file)).not.toMatch(/signedIn\s*:\s*true/);
    }
  });

  test('the default adapter has no success path', () => {
    const text = read(path.join(SRC, 'features', 'auth', 'authPort.ts'));
    const block = text.slice(text.indexOf('export const unavailableAuthAdapter'));
    expect(block.split('let adapter')[0]).not.toContain("'success'");
  });
});
