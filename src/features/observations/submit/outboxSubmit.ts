/**
 * Submit through the outbox (slice O4). Loaded only with the guarded Submit UI (`__DEV__`), and used only when an outbox store is
 * registered (debug builds with persistence). With no store the Submit flow is the in-memory chain, unchanged.
 *
 * What it does, in order: flush the draft; build the create body NOW (`capturedAt` is fixed here and never recomputed); hand the
 * observation to the outbox in one transaction (entry + operations + photo ownership + draft removal); tell the autosave the draft
 * is gone; run the entry. Progress and the result are READ from the entry, never guessed.
 */
import type { ChainFailure, ChainStepName } from '../../../services/api/p0Chain';
import type { FinalizedState } from '../../../services/api/finalizeAnswer';
import type { CaptureService } from '../../../services/api/captureService';
import { handOffToOutbox } from '../../outbox/handOff';
import type { OutboxEntry, OutboxRepository, OwnerScope } from '../../outbox/outboxTypes';
import { mapChainFailure } from './submitErrors';
import type { SubmitError } from './submitErrors';

/** What the Submit hook needs from the outbox side (tests pass their own). */
export interface OutboxSubmitDeps {
  repo: OutboxRepository;
  /** Runs the entries now and resolves when the pass is over. */
  trigger: () => Promise<void>;
  /** Manual retry of an entry that needs attention. */
  retry: (entryId: string) => Promise<'retried' | 'not_retryable' | 'unavailable'>;
  getSession: () => { subject: string; estateId: string; divisionId: string } | null;
  prepareCreateBody: CaptureService['prepareCreateBody'];
  /** Saves the draft now; true when it is safely on disk. */
  flushDraft: () => Promise<boolean>;
  /** Tells the autosave that this draft id now belongs to the outbox. */
  draftHandedOff: (draftId: string) => void;
  uuid: () => string;
  now: () => number;
  /** How often the entry is read while a pass runs (progress). */
  pollMs?: number;
}

export type SubmitPhaseName = 'creating' | 'uploading' | 'finalizing' | 'confirming';

/** The result of one Submit through the outbox. */
export type OutboxSubmitResult =
  | { kind: 'success'; finalized: FinalizedState }
  /** Kept safely on the phone; it goes on by itself (offline, waiting, paused). */
  | { kind: 'saved'; entryId: string }
  | { kind: 'error'; error: SubmitError; entryId: string | null };

export const scopeOfSession = (session: { subject: string; estateId: string; divisionId: string }): OwnerScope => ({
  owner: session.subject,
  estateId: session.estateId,
  divisionId: session.divisionId,
});

const own = (message: string, kind: SubmitError['kind'], canRetry: boolean): SubmitError => ({ kind, messageKey: message, step: 'create', canRetry, canEdit: false });

export const phaseOfEntry = (state: OutboxEntry['state']): SubmitPhaseName => {
  switch (state) {
    case 'created':
    case 'uploading':
      return 'uploading';
    case 'uploaded':
    case 'finalizing':
      return 'finalizing';
    case 'finalized':
      return 'confirming';
    default:
      return 'creating';
  }
};

const stepOfEntry = (state: OutboxEntry['state']): ChainStepName => {
  const phase = phaseOfEntry(state);
  return phase === 'creating' ? 'create' : phase === 'uploading' ? 'upload' : 'finalize';
};

/** The finalized ids of a `done` entry, in the shape the success screen shows. */
export function finalizedOf(entry: OutboxEntry): FinalizedState | null {
  if (entry.observationId === null || entry.revisionId === null || entry.imageIds === null || entry.imageIds.length === 0) return null;
  return {
    clientId: entry.clientId,
    state: 'finalized',
    observationId: entry.observationId,
    revisionId: entry.revisionId,
    revisionNumber: null,
    submittedAt: null,
    images: entry.imageIds.map(imageId => ({ clientImageId: entry.clientImageId, imageId })),
    source: 'receipt',
  };
}

/** What an entry means for the worker right now. Fixed values only: no code, path, coordinate or token is exposed. */
export function resultOfEntry(entry: OutboxEntry): OutboxSubmitResult {
  if (entry.state === 'done') {
    const finalized = finalizedOf(entry);
    if (finalized) return { kind: 'success', finalized };
    return { kind: 'error', entryId: entry.id, error: mapChainFailure(stepOfEntry(entry.state), { kind: 'mismatch' }) };
  }
  if (entry.state === 'needs_attention' || entry.state === 'conflict') {
    const failure: ChainFailure | undefined =
      entry.lastFailureClass === null || entry.lastFailureCode === null
        ? undefined
        : entry.lastFailureClass === 'local'
          ? { kind: 'local', reason: entry.lastFailureCode }
          : {
              kind: 'api',
              failure: {
                class: entry.lastFailureClass,
                code: entry.lastFailureCode,
                ...(entry.lastHttpStatus === null ? {} : { status: entry.lastHttpStatus }),
              } as never,
            };
    return { kind: 'error', entryId: entry.id, error: mapChainFailure(stepOfEntry(entry.state), failure) };
  }
  // queued / in progress / waiting for a retry / paused: it is kept on the phone and goes on by itself.
  return { kind: 'saved', entryId: entry.id };
}

async function readEntry(deps: OutboxSubmitDeps, scope: OwnerScope, entryId: string): Promise<OutboxEntry | null> {
  const got = await deps.repo.getEntry(scope, entryId);
  return got.status === 'ok' ? got.value : null;
}

/** Runs the pass and reports progress by READING the entry state. */
async function runAndWatch(deps: OutboxSubmitDeps, scope: OwnerScope, entryId: string, run: () => Promise<unknown>, onPhase: (phase: SubmitPhaseName) => void): Promise<OutboxSubmitResult> {
  let finished = false;
  let reading = false;
  const timer = setInterval(() => {
    if (reading || finished) return;
    reading = true;
    readEntry(deps, scope, entryId)
      .then(entry => {
        if (entry && !finished) onPhase(phaseOfEntry(entry.state));
      })
      .catch(() => undefined)
      .then(() => {
        reading = false;
      });
  }, deps.pollMs ?? 400);
  try {
    await run();
  } finally {
    finished = true;
    clearInterval(timer);
  }
  const entry = await readEntry(deps, scope, entryId);
  if (!entry) return { kind: 'error', entryId, error: own('submit.error.outboxFailed', 'unavailable', true) };
  return resultOfEntry(entry);
}

/** First press: hand the observation over, then run it. */
export async function submitViaOutbox(
  deps: OutboxSubmitDeps,
  session: Parameters<CaptureService['createPendingSubmission']>[0],
  onPhase: (phase: SubmitPhaseName) => void,
): Promise<OutboxSubmitResult> {
  const who = deps.getSession();
  if (!who) return { kind: 'error', entryId: null, error: mapChainFailure('create', { kind: 'local', reason: 'noScope' }) };
  const scope = scopeOfSession(who);
  if (!(await deps.flushDraft())) return { kind: 'error', entryId: null, error: own('submit.error.draftNotSaved', 'unavailable', true) };

  const photo = session.photos.items[0];
  const entryId = deps.uuid();
  const clientId = deps.uuid();
  const clientImageId = deps.uuid();
  const keys = { create: deps.uuid(), upload: deps.uuid(), finalize: deps.uuid() };
  const prepared = await deps.prepareCreateBody(session, clientImageId);
  if (!prepared.ok) return { kind: 'error', entryId: null, error: mapChainFailure('create', { kind: 'local', reason: prepared.reason }) };

  const handed = await handOffToOutbox(deps.repo, {
    scope,
    entryId,
    clientId,
    clientImageId,
    photoId: photo.id,
    draftId: session.id,
    bodyJson: JSON.stringify(prepared.body),
    photoSha256: prepared.photo.sha256,
    keys,
    createdAt: deps.now(),
  });
  if (handed.status === 'cap_reached') return { kind: 'error', entryId: null, error: own('submit.error.outboxFull', 'unavailable', true) };
  if (handed.status !== 'ok') return { kind: 'error', entryId: null, error: own(handed.status === 'storageFull' ? 'submit.error.storageFull' : 'submit.error.outboxFailed', 'unavailable', true) };

  deps.draftHandedOff(session.id);
  return runAndWatch(deps, scope, entryId, deps.trigger, onPhase);
}

/** A later press for an entry that already exists: a manual retry (the same key and body; a fresh key only after a definite error, which the entry already holds). */
export async function retryViaOutbox(deps: OutboxSubmitDeps, entryId: string, onPhase: (phase: SubmitPhaseName) => void): Promise<OutboxSubmitResult> {
  const who = deps.getSession();
  if (!who) return { kind: 'error', entryId, error: mapChainFailure('create', { kind: 'local', reason: 'noScope' }) };
  const scope = scopeOfSession(who);
  const current = await readEntry(deps, scope, entryId);
  if (!current) return { kind: 'error', entryId, error: own('submit.error.outboxFailed', 'unavailable', true) };
  const needsManual = current.state === 'needs_attention' || current.state === 'conflict';
  return runAndWatch(deps, scope, entryId, () => (needsManual ? deps.retry(entryId) : deps.trigger()), onPhase);
}

/** The entry this draft was handed to, if any (the screen was left and came back). */
export async function findEntryOfDraft(deps: OutboxSubmitDeps, draftId: string): Promise<OutboxEntry | null> {
  const who = deps.getSession();
  if (!who) return null;
  const list = await deps.repo.listEntries(scopeOfSession(who));
  if (list.status !== 'ok') return null;
  return list.value.entries.find(entry => entry.draftOriginId === draftId) ?? null;
}
