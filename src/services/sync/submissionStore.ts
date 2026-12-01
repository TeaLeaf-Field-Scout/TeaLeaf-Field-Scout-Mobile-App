import { useSyncExternalStore } from 'react';

/**
 * The submission queue: versions, idempotency keys and queue states, behind one interface (owner decision 2026-12-01).
 *
 * IN MEMORY ONLY AND NOTHING IS SENT. There is no transport, no database and no file here: everything is lost when the app
 * closes, and the screens say so. A release build gets `unavailableSubmissionStore`, which refuses every request.
 * A persistent adapter (docs/LOCAL_DB_DESIGN.md, phase DB-3) and a transport replace the memory store later.
 *
 * - A submission is one record with an append-only list of revisions. A correction is the NEXT version (+1) of the same
 *   submission (contract 6.19, 6.20). An earlier revision is never changed: its payload is a frozen copy.
 * - Each revision made here gets one idempotency key, kept for every retry (contract 10.15, 10.16). Asking again for the same
 *   next version with the same payload returns that revision; a different payload is a conflict.
 * - shortcut: one queue item and one key per revision; per-photo upload operations need the transport contract.
 */

/** Upload Status of one revision (contract 9.1, without `draft`: a draft is not a submission yet). */
export type UploadStatus = 'queued' | 'uploading' | 'uploaded' | 'failed';

export type SubmissionKind = 'taskCompletion' | 'observation';

export interface SubmissionPhoto {
  id: string;
  uri: string;
}

export interface Revision<P = unknown> {
  /** Starts at 1 (contract 6.3). */
  version: number;
  /** Absent on a revision that was received from the server, not made here. */
  idempotencyKey?: string;
  /** Epoch milliseconds: when this revision was queued (or, for a received one, recorded here). */
  createdAt: number;
  payload: Readonly<P>;
  status: UploadStatus;
}

export interface Submission<P = unknown> {
  /** Local ID, never a server ID (contract 10.14). */
  localId: string;
  kind: SubmissionKind;
  /** What it is for: the assignment ID of a Task completion, the observation ID of an observation. */
  subjectId: string;
  /** Display text only. */
  title: string;
  /** Oldest first. */
  revisions: readonly Revision<P>[];
}

export interface SubmissionRequest<P> {
  kind: SubmissionKind;
  subjectId: string;
  title: string;
  payload: P;
  /** For a correction: the revision being corrected, as received. Absent for a first submission. */
  previous?: { version: number; payload: P };
}

export type EnqueueResult<P> =
  | { kind: 'queued' | 'alreadyQueued'; submission: Submission<P>; revision: Revision<P> }
  /** The request does not follow the latest version held here. Nothing was changed. */
  | { kind: 'conflict' }
  | { kind: 'unavailable' };

export interface SubmissionStore {
  readonly available: boolean;
  enqueue<P>(request: SubmissionRequest<P>): EnqueueResult<P>;
  /** The same array until something changes. */
  list(): readonly Submission[];
  /** Takes the next revision to send (marks it `uploading`). Nothing in the app calls it yet: there is no transport. */
  claimNext(): { submission: Submission; revision: Revision } | null;
  /** Moves one revision to another state. False, and nothing changes, when that move is not allowed. */
  setStatus(idempotencyKey: string, status: UploadStatus): boolean;
  /** Forgets everything (sign-out). */
  clear(): void;
  subscribe(listener: () => void): () => void;
}

const MOVES: Record<UploadStatus, readonly UploadStatus[]> = {
  queued: ['uploading'],
  uploading: ['uploaded', 'failed', 'queued'],
  failed: ['queued'],
  uploaded: [],
};

type RandomBytes = (bytes: Uint8Array) => unknown;

/** A random UUID (version 4) from the platform's secure source; never Math.random. */
export function randomUuid(fill?: RandomBytes): string {
  const bytes = new Uint8Array(16);
  const source = (globalThis as { crypto?: { getRandomValues?: RandomBytes } }).crypto;
  if (fill) {
    fill(bytes);
  } else if (source?.getRandomValues) {
    source.getRandomValues(bytes);
  } else {
    throw new Error('A secure random source is not available.');
  }
  bytes[6] = (bytes[6] % 16) + 64;
  bytes[8] = (bytes[8] % 64) + 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** A frozen copy: what the caller does with its own object afterwards cannot reach a stored revision. */
const snapshot = <T>(value: T): T => deepFreeze(JSON.parse(JSON.stringify(value)) as T);

export function createMemorySubmissionStore(deps: { newId?: () => string; now?: () => number } = {}): SubmissionStore {
  const newId = deps.newId ?? randomUuid;
  const now = deps.now ?? Date.now;
  let items: readonly Submission[] = [];
  const listeners = new Set<() => void>();
  const commit = (next: readonly Submission[]) => {
    items = next;
    listeners.forEach(listener => listener());
  };

  return {
    available: true,
    enqueue<P>(request: SubmissionRequest<P>): EnqueueResult<P> {
      const existing = items.find(item => item.kind === request.kind && item.subjectId === request.subjectId) as
        | Submission<P>
        | undefined;
      const base = request.previous?.version ?? 0;
      const payload = snapshot(request.payload);
      const latest = existing?.revisions[existing.revisions.length - 1];
      if (existing && latest) {
        if (latest.version === base + 1) {
          return JSON.stringify(latest.payload) === JSON.stringify(payload)
            ? { kind: 'alreadyQueued', submission: existing, revision: latest }
            : { kind: 'conflict' };
        }
        if (latest.version !== base) {
          return { kind: 'conflict' };
        }
      }
      const revision: Revision<P> = Object.freeze({
        version: base + 1,
        idempotencyKey: newId(),
        createdAt: now(),
        payload,
        status: 'queued' as const,
      });
      const earlier: readonly Revision<P>[] =
        existing?.revisions ??
        (request.previous
          ? [Object.freeze({ version: base, createdAt: now(), payload: snapshot(request.previous.payload), status: 'uploaded' as const })]
          : []);
      const submission: Submission<P> = Object.freeze({
        localId: existing?.localId ?? newId(),
        kind: request.kind,
        subjectId: request.subjectId,
        title: request.title,
        revisions: Object.freeze([...earlier, revision]),
      });
      commit(existing ? items.map(item => (item === existing ? submission : item)) : [...items, submission]);
      return { kind: 'queued', submission, revision };
    },
    list: () => items,
    claimNext() {
      for (const item of items) {
        // Revisions go in order: only the first one that is not yet uploaded may be taken.
        const next = item.revisions.find(revision => revision.status !== 'uploaded');
        if (next?.status === 'queued' && next.idempotencyKey && this.setStatus(next.idempotencyKey, 'uploading')) {
          const submission = items.find(candidate => candidate.localId === item.localId)!;
          return { submission, revision: submission.revisions.find(revision => revision.version === next.version)! };
        }
      }
      return null;
    },
    setStatus(idempotencyKey, status) {
      let moved = false;
      const next = items.map(item => {
        const index = item.revisions.findIndex(revision => revision.idempotencyKey === idempotencyKey);
        if (index === -1 || !MOVES[item.revisions[index].status].includes(status)) {
          return item;
        }
        moved = true;
        const revisions = item.revisions.map((revision, position) =>
          position === index ? Object.freeze({ ...revision, status }) : revision,
        );
        return Object.freeze({ ...item, revisions: Object.freeze(revisions) });
      });
      if (moved) {
        commit(next);
      }
      return moved;
    },
    clear() {
      if (items.length > 0) {
        commit([]);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const NONE: readonly Submission[] = [];

/** The release default: there is nowhere to keep a submission and nothing to send it with. */
export const unavailableSubmissionStore: SubmissionStore = {
  available: false,
  enqueue: () => ({ kind: 'unavailable' }),
  list: () => NONE,
  claimNext: () => null,
  setStatus: () => false,
  clear: () => {},
  subscribe: () => () => {},
};

let active: SubmissionStore | null = null;

/** In a DEBUG build the memory store; in a RELEASE build `unavailable`. `__DEV__` is read when first asked for. */
export function getSubmissionStore(): SubmissionStore {
  active ??= __DEV__ ? createMemorySubmissionStore() : unavailableSubmissionStore;
  return active;
}

/** Swap the store (tests now, a persistent adapter later). `null` restores the build default. */
export function setSubmissionStore(store: SubmissionStore | null): void {
  active = store;
}

export function useSubmissions(): readonly Submission[] {
  const store = getSubmissionStore();
  return useSyncExternalStore(store.subscribe, store.list, store.list);
}
