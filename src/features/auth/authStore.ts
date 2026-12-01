import { create } from 'zustand';
import { requestOfflineUnlock, requestSignIn } from './authPort';
import type { SignInRequest, SignInResult } from './authPort';

/**
 * In-memory authentication state (Milestone 1).
 *
 * This store lives in memory and is lost when the app closes: it holds no token or session, and nothing here touches a disk. The ONLY
 * thing that survives a restart is the Worker ID of "Remember Worker ID", kept by the preferences port outside this feature and
 * restored through `hydrateRememberedWorkerId` (it pre-fills the field; it never signs anyone in).
 *
 * - The password is NEVER part of this state.
 * - `signedIn` becomes true in exactly one place: after the auth port reports
 *   `success`. With the release default adapter that cannot happen.
 * - The Worker ID is kept only while Remember Me is selected.
 */
export interface AuthState {
  signedIn: boolean;
  /** The Remember Me checkbox (a UI preference, not offline authorisation). */
  rememberMe: boolean;
  /** Retained only while `rememberMe` is true; otherwise always an empty string. */
  rememberedWorkerId: string;

  setRememberMe: (value: boolean) => void;
  /** Keeps the Worker ID only if Remember Me is selected; otherwise does nothing. */
  rememberWorkerId: (workerId: string) => void;
  /** Start-up restore of a remembered Worker ID: turns Remember on and pre-fills it, unless one is already set. Never signs in. */
  hydrateRememberedWorkerId: (workerId: string) => void;
  signIn: (request: SignInRequest) => Promise<SignInResult>;
  unlockOffline: () => Promise<SignInResult>;
  /** Back to the signed-out state. A remembered Worker ID is kept if Remember Me is on. */
  signOut: () => void;
  /** Forgets everything, including Remember Me. */
  reset: () => void;
}

const initial = {
  signedIn: false,
  rememberMe: false,
  rememberedWorkerId: '',
};

export const useAuthStore = create<AuthState>((set, get) => ({
  ...initial,

  setRememberMe: value =>
    set(state => ({
      rememberMe: value,
      rememberedWorkerId: value ? state.rememberedWorkerId : '',
    })),

  rememberWorkerId: workerId => {
    if (get().rememberMe) {
      set({ rememberedWorkerId: workerId });
    }
  },

  hydrateRememberedWorkerId: workerId => {
    if (get().rememberedWorkerId === '' && workerId.trim() !== '') {
      set({ rememberMe: true, rememberedWorkerId: workerId.trim() });
    }
  },

  signIn: async request => {
    const result = await requestSignIn(request);
    if (result.kind === 'success') {
      set({ signedIn: true });
    }
    return result;
  },

  unlockOffline: async () => {
    const result = await requestOfflineUnlock();
    if (result.kind === 'success') {
      set({ signedIn: true });
    }
    return result;
  },

  signOut: () => set({ signedIn: false }),

  reset: () => set({ ...initial }),
}));
