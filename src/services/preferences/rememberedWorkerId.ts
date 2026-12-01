import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Remember Worker ID (PDF v1.9 AT-03). When "Remember Worker ID" is ON at a successful login, ONLY the Worker ID is kept on the phone,
 * so it is restored after a restart.
 *
 * WHAT IS STORED: the Worker ID text and nothing else. It is a non-secret identifier. It is NEVER a password, token, session, code,
 * or anything that grants access, and it is NEVER an offline permission (PDF s4, s6.1, glossary): restoring it only pre-fills the
 * Worker ID field. The value is checked before it is saved (`normalizeWorkerId`): a value that is empty, too long or has control
 * characters is not stored.
 *
 * WHERE: a small port (`RememberedWorkerIdPort`) so screens never touch storage. The default adapter uses AsyncStorage, which is
 * already installed for the language preference and is the right kind of store for a non-secret value. Anything secret would need the
 * protected store instead. Tests use `createMemoryRememberedWorkerIdPort()`.
 *
 * Every call is safe: a failed read means "nothing remembered" and a failed write or clear returns false; nothing throws.
 */

export const REMEMBERED_WORKER_ID_STORAGE_KEY = 'tealeaf.preference.rememberedWorkerId';
export const MAX_WORKER_ID_LENGTH = 64;

export interface RememberedWorkerIdPort {
  /** The remembered Worker ID, or null when none is stored (or it cannot be read). */
  load(): Promise<string | null>;
  /** Keeps the Worker ID. Returns false when it is not a valid Worker ID or the write failed. */
  save(workerId: string): Promise<boolean>;
  /** Forgets it. Returns false when the removal failed. */
  clear(): Promise<boolean>;
}

/** The Worker ID to keep, or null if the text is not a plain identifier (empty, longer than 64, or with control characters). */
export function normalizeWorkerId(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const id = value.trim();
  // eslint-disable-next-line no-control-regex
  if (id.length === 0 || id.length > MAX_WORKER_ID_LENGTH || /[\u0000-\u001F\u007F]/.test(id)) {
    return null;
  }
  return id;
}

/** The default adapter: AsyncStorage, one key, the bare Worker ID text. */
export function createAsyncStorageRememberedWorkerIdPort(): RememberedWorkerIdPort {
  return {
    async load() {
      try {
        return normalizeWorkerId(await AsyncStorage.getItem(REMEMBERED_WORKER_ID_STORAGE_KEY));
      } catch {
        return null;
      }
    },
    async save(workerId) {
      const id = normalizeWorkerId(workerId);
      if (id === null) {
        return false;
      }
      try {
        await AsyncStorage.setItem(REMEMBERED_WORKER_ID_STORAGE_KEY, id);
        return true;
      } catch {
        return false;
      }
    },
    async clear() {
      try {
        await AsyncStorage.removeItem(REMEMBERED_WORKER_ID_STORAGE_KEY);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** An in-memory adapter for tests (and a stand-in anywhere storage is not wanted). `store` is the whole "disk", so a test can inspect it. */
export function createMemoryRememberedWorkerIdPort(store: Map<string, string> = new Map()): RememberedWorkerIdPort & { store: Map<string, string> } {
  return {
    store,
    async load() {
      return normalizeWorkerId(store.get(REMEMBERED_WORKER_ID_STORAGE_KEY));
    },
    async save(workerId) {
      const id = normalizeWorkerId(workerId);
      if (id === null) {
        return false;
      }
      store.set(REMEMBERED_WORKER_ID_STORAGE_KEY, id);
      return true;
    },
    async clear() {
      store.delete(REMEMBERED_WORKER_ID_STORAGE_KEY);
      return true;
    },
  };
}

let active: RememberedWorkerIdPort | null = null;

export function getRememberedWorkerIdPort(): RememberedWorkerIdPort {
  if (!active) {
    active = createAsyncStorageRememberedWorkerIdPort();
  }
  return active;
}

/** Registers a port (tests), or restores the default adapter when given `null`. */
export function setRememberedWorkerIdPort(next: RememberedWorkerIdPort | null): void {
  active = next;
}
