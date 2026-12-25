/**
 * @format
 */

import { setAuthAdapter } from '../src/features/auth/authPort';
import { useAuthStore } from '../src/features/auth/authStore';
import { setSignInGate } from '../src/features/auth/signInGate';
import { clearSession, getAccessToken, getSession, SessionRejected, setSession, subscribeSession } from '../src/features/auth/sessionPort';

const TOKEN = 'TOKEN-SYNTHETIC-session-do-not-leak';
const NEW = {
  accessToken: TOKEN,
  expiresAt: 2_000_000,
  estateId: '0a1b2c3d-1111-4a11-8a11-000000000001',
  divisionId: '0a1b2c3d-2222-4a22-8a22-000000000001',
  userLabel: 'dev-user-1',
  subject: 'subject-synthetic-1',
};

describe('session port (in memory)', () => {
  afterEach(() => {
    clearSession();
    setAuthAdapter(null);
    setSignInGate(null);
    useAuthStore.getState().reset();
  });

  it('starts empty', () => {
    expect(getSession()).toBeNull();
    expect(getAccessToken(0)).toBeNull();
  });

  it('holds the public part and gives the token only through getAccessToken', () => {
    setSession(NEW);
    expect(getSession()).toEqual({ expiresAt: 2_000_000, estateId: NEW.estateId, divisionId: NEW.divisionId, userLabel: 'dev-user-1', subject: 'subject-synthetic-1' });
    expect(JSON.stringify(getSession())).not.toContain(TOKEN);
    expect(Object.keys(getSession() as object)).not.toContain('accessToken');
    expect(getAccessToken(1_000_000)).toBe(TOKEN);
  });

  it('gives no token once it has expired', () => {
    setSession(NEW);
    expect(getAccessToken(2_000_000)).toBeNull();
    expect(getAccessToken(3_000_000)).toBeNull();
  });

  it('the public view cannot be changed from outside', () => {
    setSession(NEW);
    expect(Object.isFrozen(getSession())).toBe(true);
    try {
      (getSession() as { estateId: string }).estateId = 'x';
    } catch {
      // A frozen object throws in strict mode and ignores the write otherwise; either way it must not change.
    }
    expect(getSession()?.estateId).toBe(NEW.estateId);
  });

  it.each([
    ['an empty token', { accessToken: '' }],
    ['a non-uuid estate', { estateId: 'estate-1' }],
    ['a non-uuid division', { divisionId: '123' }],
    ['no expiry', { expiresAt: NaN }],
    ['an empty subject', { subject: '  ' }],
  ])('refuses %s and holds nothing (the earlier session is dropped too)', (_name, patch) => {
    setSession(NEW);
    expect(() => setSession({ ...NEW, ...patch })).toThrow(SessionRejected);
    expect(getSession()).toBeNull();
    expect(getAccessToken(0)).toBeNull();
  });

  it('the refusal never repeats a value', () => {
    try {
      setSession({ ...NEW, estateId: 'SECRET-LOOKING-VALUE' });
    } catch (error) {
      expect(String((error as Error).message)).not.toContain('SECRET');
      expect(String((error as Error).message)).not.toContain(TOKEN);
    }
  });

  it('tells subscribers when it changes', () => {
    const listener = jest.fn();
    const off = subscribeSession(listener);
    setSession(NEW);
    clearSession();
    clearSession(); // already empty: no announcement
    off();
    setSession(NEW);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('is cleared at sign-out', async () => {
    setAuthAdapter({ signIn: async () => ({ kind: 'success' }), unlockOffline: async () => ({ kind: 'success' }) });
    await useAuthStore.getState().signIn({ workerId: 'w', password: 'p' });
    setSession(NEW);
    expect(useAuthStore.getState().signedIn).toBe(true);
    useAuthStore.getState().signOut();
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(getSession()).toBeNull();
    expect(getAccessToken(0)).toBeNull();
  });

  it('is cleared by reset', () => {
    setSession(NEW);
    useAuthStore.getState().reset();
    expect(getSession()).toBeNull();
  });

  it('is cleared when the sign-in gate refuses the worker (restart required): not signed in, no session left', async () => {
    setSession(NEW);
    setSignInGate(async () => 'restartRequired');
    setAuthAdapter({ signIn: async () => ({ kind: 'success' }), unlockOffline: async () => ({ kind: 'success' }) });
    const result = await useAuthStore.getState().signIn({ workerId: 'w', password: 'p' });
    expect(result.kind).toBe('restartRequired');
    expect(useAuthStore.getState().signedIn).toBe(false);
    expect(getSession()).toBeNull();
  });
});
