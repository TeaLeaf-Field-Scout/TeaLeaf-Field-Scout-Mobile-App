import type { CameraFs } from '../../../services/camera/cameraFs';
import type { NativeLoad } from '../../../services/camera/loadCameraNative';
import { releaseRemovedFiles } from '../../../services/camera/photoFiles';
import type { StagedPhotoMetadata } from '../../../services/camera/photoMetadata';
import type { DraftStore, WriteOutcome } from '../../../services/drafts/draftTypes';
import { buildPersistedDraft, isBlankSession, snapshotKey } from './draftSessionCodec';
import type { CaptureSession, CaptureState } from './session';

/**
 * Autosave of the observation being captured (DB-2 step 6). It watches the capture store and saves the session as a draft.
 *
 * WHEN IT SAVES
 * - IMMEDIATELY (no delay) on: a step change, a photo added, removed or replaced, the app going to the background, and the
 *   session ending (reset: the last state is saved and KEPT; discard: the draft is removed).
 * - After a short quiet period (`debounceMs`) for every other accepted change, coalesced into ONE save of the latest state.
 * - Never for a session that holds nothing yet (a freshly started one), and never when persistence is off.
 *
 * ORDER (rules R1 to R4)
 * - A save is handed to the database queue at once, so saves happen in the order they were asked. The queue is the one in
 *   `SqlCipherDatabase`, so a delete asked for later by a cleanup path always runs after the save it must see.
 * - The row change commits FIRST. Only then are the files it no longer references released, through the draft-aware choke
 *   point (`releaseRemovedFiles`). A failed or unavailable write releases nothing.
 * - Reset (sign-out, teardown) never deletes a draft; only an explicit Discard does.
 *
 * WHAT THE SCREENS MAY SAY. `status()` says `saved` ONLY after a committed save. `unavailable`, `storageFull` and `failed` mean
 * the draft is NOT safely saved: the changes stay pending and are tried again at the next change, at the next background event
 * and at `flush()`. Nothing is dropped silently.
 */
export type SaveStatus =
  | { kind: 'off' }
  | { kind: 'none' }
  | { kind: 'pending' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: number }
  | { kind: 'unavailable' }
  | { kind: 'storageFull' }
  | { kind: 'failed' };

export interface AutosaveDeps {
  getState(): CaptureState;
  subscribe(listener: () => void): () => void;
  getDraftStore(): DraftStore;
  loadFs(): NativeLoad<CameraFs>;
  persistenceEnabled(): boolean;
  metadataOf(photoId: string): Readonly<StagedPhotoMetadata> | undefined;
  now(): number;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  /** Calls `listener(true)` when the app goes to the background (or becomes inactive). Returns the unsubscribe function. */
  subscribeBackground(listener: (background: boolean) => void): () => void;
  debounceMs?: number;
}

export interface DraftAutosave {
  start(): void;
  stop(): void;
  /** Saves the active session now (if anything changed) and resolves when every save asked so far has finished. */
  flush(): Promise<void>;
  status(): SaveStatus;
  subscribeStatus(listener: () => void): () => void;
  /** A restored session: remember what is already saved so it is not written again unchanged, and which photos are missing. */
  adopt(session: CaptureSession, missingPhotoIds: readonly string[]): void;
  /**
   * The draft was handed to the outbox (slice O4): its row and photo ownership moved in one transaction. From now on this autosave
   * never saves or discards that id again, so the draft cannot come back as an empty ghost.
   */
  handedOff(id: string): void;
}

const photoIds = (session: CaptureSession) => session.photos.items.map(item => item.id).join(',');

export function createDraftAutosave(deps: AutosaveDeps): DraftAutosave {
  const debounceMs = deps.debounceMs ?? 600;
  const savedKeys = new Map<string, string>();
  /** Drafts this autosave has asked the store to save (or adopted): only these can exist on disk, so only these are discarded. */
  const attempted = new Set<string>();
  /** The content of the latest save handed to the store per draft (committed or still in flight), so the same content is never asked twice. */
  const asked = new Map<string, string>();
  const missing = new Set<string>();
  /** Drafts handed to the outbox: never saved or discarded again by this autosave. */
  const gone = new Set<string>();
  const listeners = new Set<() => void>();
  let state: SaveStatus = { kind: 'off' };
  let previous: CaptureState = deps.getState();
  let timer: unknown = null;
  let chain: Promise<unknown> = Promise.resolve();
  let unsubscribe: (() => void) | null = null;
  let unsubscribeBackground: (() => void) | null = null;
  let inFlight = 0;

  const setStatus = (next: SaveStatus) => {
    state = next;
    listeners.forEach(listener => listener());
  };
  const files = (): CameraFs | null => {
    const loaded = deps.loadFs();
    return loaded.ok ? loaded.value : null;
  };
  const clearTimer = () => {
    if (timer !== null) {
      deps.clearTimer(timer);
      timer = null;
    }
  };
  const build = (session: CaptureSession) => buildPersistedDraft(session, { metadataOf: deps.metadataOf, isMissing: id => missing.has(id) });

  /** Releases the files of a COMMITTED write, through the choke point. */
  const release = async (outcome: WriteOutcome) => {
    const fs = files();
    if (fs) {
      await releaseRemovedFiles(fs, outcome);
    }
  };

  const failureStatus = (outcome: WriteOutcome): SaveStatus =>
    outcome.status === 'unavailable' ? { kind: 'unavailable' } : outcome.status === 'storageFull' ? { kind: 'storageFull' } : { kind: 'failed' };

  /** Hands one save to the database queue RIGHT NOW (so order is the order of asking). */
  function saveNow(session: CaptureSession): void {
    clearTimer();
    if (isBlankSession(session) || gone.has(session.id)) {
      return;
    }
    const draft = build(session);
    if (draft === null) {
      setStatus({ kind: 'failed' }); // a photo that is not a staged file cannot be saved: never pretend
      return;
    }
    const key = snapshotKey(draft);
    if (savedKeys.get(draft.id) === key || asked.get(draft.id) === key) {
      return; // nothing changed since the last save that committed or is on its way
    }
    asked.set(draft.id, key);
    attempted.add(draft.id);
    inFlight += 1;
    setStatus({ kind: 'saving' });
    const run = deps
      .getDraftStore()
      .save(draft)
      .then(async outcome => {
        inFlight -= 1;
        if (outcome.status === 'saved') {
          savedKeys.set(draft.id, key);
          // "saved" is claimed only when nothing newer is waiting.
          setStatus(inFlight === 0 && timer === null ? { kind: 'saved', at: deps.now() } : { kind: 'pending' });
          await release(outcome);
        } else {
          if (asked.get(draft.id) === key) asked.delete(draft.id); // not committed: the same content may be tried again
          setStatus(failureStatus(outcome));
        }
      })
      .catch(() => {
        inFlight -= 1;
        if (asked.get(draft.id) === key) asked.delete(draft.id);
        setStatus({ kind: 'failed' });
      });
    chain = chain.then(() => run);
  }

  /** The explicit Discard: the draft row goes first (one transaction), then its files. */
  function discard(id: string): void {
    clearTimer();
    savedKeys.delete(id);
    asked.delete(id);
    missing.clear();
    if (gone.has(id) || !attempted.has(id)) {
      setStatus({ kind: 'none' }); // nothing of this session was ever saved: there is nothing to remove
      return;
    }
    attempted.delete(id);
    inFlight += 1;
    const run = deps
      .getDraftStore()
      .discard(id)
      .then(async outcome => {
        inFlight -= 1;
        if (outcome.status === 'saved') {
          setStatus({ kind: 'none' });
          await release(outcome);
        } else {
          setStatus(failureStatus(outcome)); // the draft is still saved; nothing was deleted
        }
      })
      .catch(() => {
        inFlight -= 1;
        setStatus({ kind: 'failed' });
      });
    chain = chain.then(() => run);
  }

  function onChange(): void {
    const before = previous;
    const next = deps.getState();
    previous = next;
    if (!deps.persistenceEnabled()) {
      setStatus({ kind: 'off' });
      return;
    }
    const sessionBefore = before.kind === 'active' ? before.session : null;
    const sessionNext = next.kind === 'active' ? next.session : null;

    // A session ended, or was replaced by another one.
    if (sessionBefore && (!sessionNext || sessionNext.id !== sessionBefore.id)) {
      if (!sessionNext && next.kind === 'discarded' && next.sessionId === sessionBefore.id) {
        discard(sessionBefore.id);
      } else {
        saveNow(sessionBefore); // reset: the last state is saved and KEPT (never deleted by a reset)
      }
    }
    if (!sessionNext) {
      return;
    }
    if (!sessionBefore || sessionBefore.id !== sessionNext.id) {
      saveNow(sessionNext);
      return;
    }
    if (sessionBefore.step !== sessionNext.step || photoIds(sessionBefore) !== photoIds(sessionNext)) {
      saveNow(sessionNext); // step change, photo added / removed / replaced: no delay
      return;
    }
    // Any other accepted change: wait for a quiet moment, then save the LATEST state once.
    clearTimer();
    setStatus({ kind: 'pending' });
    timer = deps.setTimer(() => {
      timer = null;
      const current = deps.getState();
      if (current.kind === 'active') {
        saveNow(current.session);
      }
    }, debounceMs);
  }

  return {
    start() {
      if (unsubscribe) {
        return;
      }
      previous = deps.getState();
      setStatus(deps.persistenceEnabled() ? { kind: 'none' } : { kind: 'off' });
      unsubscribe = deps.subscribe(onChange);
      unsubscribeBackground = deps.subscribeBackground(background => {
        if (!background || !deps.persistenceEnabled()) {
          return;
        }
        const current = deps.getState();
        if (current.kind === 'active') {
          saveNow(current.session); // the app may be killed in the background: save now, not after a delay
        }
      });
    },
    stop() {
      clearTimer();
      unsubscribe?.();
      unsubscribeBackground?.();
      unsubscribe = null;
      unsubscribeBackground = null;
    },
    async flush() {
      const current = deps.getState();
      if (deps.persistenceEnabled() && current.kind === 'active') {
        saveNow(current.session);
      }
      await chain;
    },
    status: () => state,
    subscribeStatus(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    handedOff(id) {
      clearTimer();
      gone.add(id);
      savedKeys.delete(id);
      asked.delete(id);
      attempted.delete(id);
      setStatus({ kind: 'none' });
    },
    adopt(session, missingPhotoIds) {
      missing.clear();
      missingPhotoIds.forEach(id => missing.add(id));
      const draft = build(session);
      if (draft !== null) {
        savedKeys.set(draft.id, snapshotKey(draft));
        asked.set(draft.id, snapshotKey(draft));
        attempted.add(draft.id);
      }
      previous = deps.getState();
      setStatus({ kind: 'saved', at: deps.now() });
    },
  };
}
