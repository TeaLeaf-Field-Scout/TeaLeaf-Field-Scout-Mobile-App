import { fromReceipt } from '../../services/api/captureService';
import type { CaptureService } from '../../services/api/captureService';
import type { ApiFailure } from '../../services/api/apiErrors';
import {
  OUTBOX_BACKOFF_BASE_MS,
  OUTBOX_BACKOFF_CAP_MS,
  OUTBOX_BACKOFF_JITTER,
  OUTBOX_LEASE_MS,
  OUTBOX_MAX_AGE_NOT_CREATED_MS,
  OUTBOX_MAX_ATTEMPTS,
} from './outboxConfig';
import type { EntryPatch, OutboxEntry, OutboxOperation, OutboxRepository, OutboxState, OutboxStep, OwnerScope, ResumeState } from './outboxTypes';
import { OutboxStoreRejected } from './sqlOperationStore';
import type { SqlOperationStore } from './sqlOperationStore';

/**
 * The outbox runner (slice O3): sends the queued entries to the Capture service, one step at a time, with every fact it needs
 * on disk.
 *
 * WHEN IT RUNS (foreground only): `trigger('foreground' | 'session' | 'manual' | 'due')`, `retry(entryId)` and a timer that fires
 * when a persisted `next_attempt_at` (or the lease of a `sending` step) falls due. Nothing runs in the background.
 *
 * SINGLE FLIGHT: one pass at a time (a trigger during a pass is folded into one more pass afterwards), and one worker per entry
 * (`inFlight`), so rapid re-triggers and a manual retry during a pass never send twice.
 *
 * WHO IT SENDS FOR: only the entries of the signed-in session (the repository is asked with the session subject, estate and
 * division; another user's entries are never returned). An entry of the same user in another estate or division is moved to
 * `paused_scope`. With no access token nothing is sent: the entry records `notSent` / `no_session` and waits (the pause and the
 * resume belong to slice O5).
 *
 * NO SECOND OBSERVATION: a step that is `sending` after a crash or a lost answer is never simply resent. The receipt is read
 * first (`reconcile`): 404 means nothing reached the server for a create (send the saved create again); otherwise the receipt says
 * which step landed, and the entry continues from there. Lost-answer rules reused from the capture service: `fromReceipt` (a
 * finalized receipt with every id is the truth), the receipt-first reading of `getReceipt`, and the service's own retry loops and
 * `Idempotency-Key` handling (the key and body come from the persisted rows through the store).
 *
 * Failures use the existing classes (`apiErrors`): definite -> needs_attention; stateConflict -> receipt first; auth, notSent,
 * retryable, generic -> back to the rest state with a persisted, jittered, capped exponential backoff. After
 * `OUTBOX_MAX_ATTEMPTS` total attempts the entry needs attention and waits for a manual retry.
 *
 * Nothing here logs, and no token, URL, path or body is put in an entry.
 */
export type RunTrigger = 'foreground' | 'session' | 'manual' | 'due';

export interface OutboxRunnerDeps {
  repo: OutboxRepository;
  store: SqlOperationStore;
  service: Pick<CaptureService, 'createFromSaved' | 'uploadPhoto' | 'finalizeSubmission' | 'getReceipt'>;
  /** The signed-in session, or null. `subject` is the owner of the entries. */
  getSession: () => { subject: string; estateId: string; divisionId: string } | null;
  /** The access token, or null (none, or expired). Checked before every send. */
  accessToken: () => string | null;
  now: () => number;
  /** A number in [0, 1). */
  random: () => number;
  /** Runs once an entry is `done` (a confirmed finalized receipt): the photo file and its row are removed (slice O4). 'failed' means try again next pass. */
  afterDone?: (entry: OutboxEntry) => Promise<'released' | 'nothing' | 'failed'>;
  /** O5: tells the app why the session was lost (one word, never a token or a claim). Called when entries are paused for sign-in. */
  reportLoss?: (reason: 'expired' | 'rejected' | 'revoked') => void;
  /** O5: the loss is over (a usable session of the same owner and scope is back and paused entries were resumed). */
  clearLoss?: () => void;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface OutboxRunner {
  trigger(reason: RunTrigger): Promise<void>;
  /** Manual retry of an entry that needs attention or has a conflict. */
  retry(entryId: string): Promise<'retried' | 'not_retryable' | 'unavailable'>;
  setForeground(on: boolean): void;
  /** The next moment something falls due, or null. */
  nextDueAt(): number | null;
}

const ORDER: readonly OutboxState[] = ['queued', 'creating', 'created', 'uploading', 'uploaded', 'finalizing', 'finalized'];
const REST: Partial<Record<OutboxState, ResumeState>> = {
  queued: 'queued',
  creating: 'queued',
  created: 'created',
  uploading: 'created',
  uploaded: 'uploaded',
  finalizing: 'uploaded',
};
const IN_FLIGHT: readonly OutboxState[] = ['creating', 'uploading', 'finalizing'];
const TERMINAL_OR_WAITING: readonly OutboxState[] = ['done', 'paused_signin', 'paused_revoked', 'paused_scope', 'needs_attention', 'conflict'];

type Next = 'continue' | 'stop';

/**
 * O5: what a failed answer means for the session. Decided from the failure CLASS and CODE only (never a message, never a token).
 * - `signin`: no usable token here (`notSent` / `no_session`, reason `expired`) or the server rejected it (`auth` with the sign-in action,
 *   reason `rejected`): the entry pauses as `paused_signin`.
 * - `revoked`: `auth.device_revoked`: the entry pauses as `paused_revoked`.
 * - `forbidden`: the other `auth` refusals (not allowed): the entry needs attention with the code kept, no backoff, no retry loop.
 * - `null`: not an auth matter (including `auth.unavailable`, which is `retryable` and keeps the backoff).
 */
export type AuthLoss =
  | { kind: 'signin'; reason: 'expired' | 'rejected' }
  | { kind: 'revoked'; reason: 'revoked' }
  | { kind: 'forbidden' };

export function authLossOf(failure: { class: string; code: string; action?: string }): AuthLoss | null {
  if (failure.class === 'notSent' && failure.code === 'no_session') return { kind: 'signin', reason: 'expired' };
  if (failure.class !== 'auth') return null;
  if (failure.code === 'auth.device_revoked') return { kind: 'revoked', reason: 'revoked' };
  if (failure.action === 'notAllowed') return { kind: 'forbidden' };
  if (failure.action === 'signInAgain') return { kind: 'signin', reason: 'rejected' };
  return null;
}

export function createOutboxRunner(deps: OutboxRunnerDeps): OutboxRunner {
  const { repo, store, service } = deps;
  const setTimer = deps.setTimer ?? ((callback: () => void, ms: number) => setTimeout(callback, ms));
  const clearTimer = deps.clearTimer ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let foreground = true;
  let running: Promise<void> | null = null;
  let rerun = false;
  let loadedFor: string | null = null;
  let timer: unknown = null;
  let lastDue: number | null = null;
  const inFlight = new Set<string>();

  const scopeOf = (): OwnerScope | null => {
    const session = deps.getSession();
    return session ? { owner: session.subject, estateId: session.estateId, divisionId: session.divisionId } : null;
  };
  const ownScope = (entry: OutboxEntry): OwnerScope => ({ owner: entry.ownerUser, estateId: entry.estateId, divisionId: entry.divisionId });

  /** Persisted backoff: capped exponential with jitter (see `outboxConfig.ts`); a server `Retry-After` is a floor. */
  function backoffMs(attempts: number, retryAfterMs?: number): number {
    const n = Math.max(1, attempts);
    const raw = Math.min(OUTBOX_BACKOFF_CAP_MS, OUTBOX_BACKOFF_BASE_MS * 2 ** (n - 1));
    return Math.round(Math.max(raw * (1 - OUTBOX_BACKOFF_JITTER * deps.random()), retryAfterMs ?? 0));
  }

  const failurePatch = (failure: ApiFailure | { class: string; code: string }, status?: number): EntryPatch => ({
    lastFailureClass: failure.class,
    lastFailureCode: failure.code,
    lastHttpStatus: status ?? (failure as ApiFailure).status ?? null,
  });

  /** Entries whose finished-work (the photo release, slice O4) already ran in this process. */
  const released = new Set<string>();

  /** A `done` entry gives up its photo (confirmed finalized receipt only). Safe to repeat; a crash between `done` and this is caught by the next pass. */
  async function finished(scope: OwnerScope, entryId: string): Promise<void> {
    if (!deps.afterDone || released.has(entryId)) return;
    const entry = await reload(scope, entryId);
    if (!entry || entry.state !== 'done') return;
    try {
      const outcome = await deps.afterDone(entry);
      if (outcome !== 'failed') released.add(entryId);
    } catch {
      // The entry stays done; the next pass tries again.
    }
  }

  async function sync(entryId: string): Promise<void> {
    await store.flush().catch(() => undefined);
    await store.refresh(entryId);
  }

  async function reload(scope: OwnerScope, entryId: string): Promise<OutboxEntry | null> {
    const got = await repo.getEntry(scope, entryId);
    return got.status === 'ok' ? got.value : null;
  }

  const op = (entryId: string, step: OutboxStep): OutboxOperation | undefined => store.operationsOf(entryId).find(o => o.step === step);

  async function toNeedsAttention(scope: OwnerScope, entry: OutboxEntry, patch: EntryPatch): Promise<void> {
    if (entry.state === 'needs_attention') return;
    await repo.updateEntry(scope, entry.id, { to: 'needs_attention', patch: { ...patch, nextAttemptAt: null }, now: deps.now() });
    await sync(entry.id);
  }

  /** O5: set when a pass has met a lost session; the rest of that pass sends nothing and pauses what is left. */
  let lossInPass: 'signin' | 'revoked' | null = null;
  /** O5: a sign-in happened (`trigger('session')`): the next pass with a usable token resumes this owner's paused entries. */
  let resumeRequested = false;

  /**
   * O5: the entry waits for a sign-in (or, for a revoked device, for the device to be allowed again). It goes straight from where it
   * is to `paused_signin` / `paused_revoked` and remembers its rest state; nothing is deleted or reset, the saved keys and bodies stay.
   * `giveBack` is true only when a send was begun for this answer: `beginSend` counted it, and a lost session is not the entry's fault,
   * so the count goes back by one. The `expectedFrom` check keeps this single-flight.
   */
  async function pauseForLoss(
    scope: OwnerScope,
    entry: OutboxEntry,
    loss: AuthLoss & { kind: 'signin' | 'revoked' },
    failure: { class: string; code: string; status?: number },
    giveBack: boolean,
  ): Promise<void> {
    const fresh = (await reload(scope, entry.id)) ?? entry;
    const rest = REST[fresh.state];
    lossInPass = loss.kind;
    if (!rest) return;
    const patch: EntryPatch = {
      ...failurePatch(failure),
      nextAttemptAt: null,
      ...(giveBack ? { attemptsTotal: Math.max(0, fresh.attemptsTotal - 1) } : {}),
    };
    const moved = await repo.updateEntry(scope, fresh.id, {
      to: loss.kind === 'revoked' ? 'paused_revoked' : 'paused_signin',
      resumeTo: rest,
      expectedFrom: fresh.state,
      patch,
      now: deps.now(),
    });
    await sync(fresh.id);
    if (moved.status === 'ok') deps.reportLoss?.(loss.reason);
  }

  /** O5: acts on an auth answer. True when it was one (the caller stops); false when it is not an auth matter. */
  async function handleAuth(scope: OwnerScope, entry: OutboxEntry, failure: ApiFailure, giveBack: boolean): Promise<boolean> {
    const loss = authLossOf(failure);
    if (!loss) return false;
    if (loss.kind === 'forbidden') {
      // Not allowed: no retry loop and no backoff. The code stays in `lastFailureCode`; the attempt is NOT given back.
      const current = (await reload(scope, entry.id)) ?? entry;
      await toNeedsAttention(scope, current, failurePatch(failure));
      return true;
    }
    await pauseForLoss(scope, entry, loss, failure, giveBack);
    return true;
  }

  /** O5: a pass that has met a lost session pauses the remaining entries without sending (no count, no failure of their own). */
  async function pauseWithoutSending(scope: OwnerScope, entry: OutboxEntry, kind: 'signin' | 'revoked'): Promise<void> {
    if (inFlight.has(entry.id)) return;
    const fresh = await reload(scope, entry.id);
    const rest = fresh ? REST[fresh.state] : undefined;
    if (!fresh || !rest) return;
    await repo.updateEntry(scope, fresh.id, {
      to: kind === 'revoked' ? 'paused_revoked' : 'paused_signin',
      resumeTo: rest,
      expectedFrom: fresh.state,
      patch: { nextAttemptAt: null },
      now: deps.now(),
    });
  }

  /** O5: after a sign-in, this owner's entries in this scope that waited for it go back to the state they paused from. */
  async function resumePaused(scope: OwnerScope, entries: readonly OutboxEntry[]): Promise<void> {
    for (const entry of entries) {
      if ((entry.state !== 'paused_signin' && entry.state !== 'paused_revoked') || entry.pauseReason === null) continue;
      await repo.updateEntry(scope, entry.id, { to: entry.pauseReason, expectedFrom: entry.state, patch: { nextAttemptAt: null }, now: deps.now() });
    }
    deps.clearLoss?.();
  }

  async function pauseScope(entry: OutboxEntry): Promise<void> {
    const rest = REST[entry.state];
    if (!rest) return;
    await repo.updateEntry(ownScope(entry), entry.id, { to: 'paused_scope', resumeTo: rest, expectedFrom: entry.state, now: deps.now() });
  }

  /** Steps through the legal states toward `target` (forward along the happy path, or back out of an in-flight state). */
  async function moveTo(scope: OwnerScope, entryId: string, target: OutboxState, patch: EntryPatch = {}): Promise<boolean> {
    for (let i = 0; i < 8; i += 1) {
      const entry = await reload(scope, entryId);
      if (!entry) return false;
      if (entry.state === target) {
        if (Object.keys(patch).length > 0) await repo.updateEntry(scope, entryId, { patch, now: deps.now() });
        return true;
      }
      const from = ORDER.indexOf(entry.state);
      const to = ORDER.indexOf(target);
      let next: OutboxState | undefined;
      if (from === -1 || to === -1) return false;
      if (to > from) next = ORDER[from + 1];
      else if (REST[entry.state] && REST[entry.state] !== entry.state) next = REST[entry.state];
      if (!next) return false;
      const moved = await repo.updateEntry(scope, entryId, { to: next, expectedFrom: entry.state, patch: next === target ? patch : {}, now: deps.now() });
      if (moved.status !== 'ok') return false;
    }
    return false;
  }

  async function settleOps(scope: OwnerScope, entryId: string, results: Partial<Record<OutboxStep, 'done' | 'retry'>>): Promise<void> {
    await store.refresh(entryId); // statuses as they are on disk (an answer may just have been recorded)
    for (const operation of store.operationsOf(entryId)) {
      const result = results[operation.step];
      if (!result) continue;
      if (operation.status === 'sending') {
        await repo.recordResult(scope, entryId, operation.step, { kind: result }, deps.now());
      } else if (result === 'done' && operation.status === 'pending') {
        // The receipt proves the server holds this step although the answer to it was a conflict (so it was recorded as "not done").
        // The only way from pending to done is a send record, so one is written (it counts as one attempt) and closed at once.
        const begun = await repo.beginSend(scope, entryId, operation.step, null, deps.now());
        if (begun.status === 'ok') await repo.recordResult(scope, entryId, operation.step, { kind: 'done' }, deps.now());
      }
    }
  }

  /** Receipt first: what a `sending` step, or an in-flight state left by a crash, really did. Never creates a second observation. */
  async function reconcile(scope: OwnerScope, entry: OutboxEntry): Promise<Next> {
    const read = await service.getReceipt(entry.clientId);
    await store.flush().catch(() => undefined);
    if (!read.ok) {
      const failure = read.failure;
      // O5: a receipt read counted no attempt, so nothing is given back.
      if (await handleAuth(scope, entry, failure, false)) return 'stop';
      if (failure.code === 'not_found') {
        if (op(entry.id, 'create')?.status !== 'done') {
          // Nothing reached the server: the saved create (same key, same body) is sent again.
          await settleOps(scope, entry.id, { create: 'retry', upload: 'retry', finalize: 'retry' });
          const moved = await moveTo(scope, entry.id, 'queued', { nextAttemptAt: null });
          await sync(entry.id);
          return moved ? 'continue' : 'stop';
        }
        await toNeedsAttention(scope, entry, failurePatch(failure));
        return 'stop';
      }
      await repo.updateEntry(scope, entry.id, { patch: { ...failurePatch(failure), nextAttemptAt: deps.now() + backoffMs(entry.attemptsTotal, failure.retryAfterMs) }, now: deps.now() });
      await sync(entry.id);
      return 'stop';
    }

    const r = read.receipt;
    const facts: EntryPatch = {
      generation: r.generation,
      manifestVersion: r.manifestVersion,
      submissionVersion: r.submissionVersion,
      serverExpiresAt: r.expiresAt === null ? null : Date.parse(r.expiresAt) || null,
      restartAllowed: r.restartAllowed,
    };

    if (r.state === 'finalized') {
      const done = fromReceipt(entry.clientId, r);
      if (!done) {
        await toNeedsAttention(scope, entry, { lastFailureClass: 'local', lastFailureCode: 'receipt_inconsistent' });
        return 'stop';
      }
      await settleOps(scope, entry.id, { create: 'done', upload: 'done', finalize: 'done' });
      await repo.updateEntry(scope, entry.id, {
        patch: { ...facts, observationId: done.observationId, revisionId: done.revisionId, imageIds: done.images.map(i => i.imageId), finalizedAt: deps.now(), nextAttemptAt: null, lastFailureClass: null, lastFailureCode: null, lastHttpStatus: null },
        now: deps.now(),
      });
      const moved = await moveTo(scope, entry.id, 'finalized');
      if (moved) {
        await repo.markDone(scope, entry.id, deps.now());
        await finished(scope, entry.id);
      }
      await sync(entry.id);
      return 'stop';
    }

    if (r.state === 'quarantined' || r.state === 'expired') {
      const code = r.state === 'quarantined' ? 'submission_quarantined' : 'submission_expired';
      const patch = { ...facts, ...failurePatch({ class: 'stateConflict', code }), nextAttemptAt: null };
      const toConflict = await repo.updateEntry(scope, entry.id, { to: 'conflict', patch, now: deps.now() });
      if (toConflict.status !== 'ok') await toNeedsAttention(scope, entry, patch);
      await sync(entry.id);
      return 'stop';
    }

    // evidence_pending: the create landed. The image says whether the upload did.
    const image = r.images.find(i => i.clientImageId === entry.clientImageId);
    if (image?.status !== 'validated' && image?.status !== 'declared') {
      await toNeedsAttention(scope, entry, { lastFailureClass: 'local', lastFailureCode: 'receipt_inconsistent' });
      return 'stop';
    }
    const validated = image.status === 'validated';
    await settleOps(scope, entry.id, { create: 'done', upload: validated ? 'done' : 'retry', finalize: 'retry' });
    const moved = await moveTo(scope, entry.id, validated ? 'uploaded' : 'created', { ...facts, nextAttemptAt: null });
    await sync(entry.id);
    if (!moved) {
      const current = await reload(scope, entry.id);
      if (current) await toNeedsAttention(scope, current, { lastFailureClass: 'local', lastFailureCode: 'receipt_inconsistent' });
      return 'stop';
    }
    return 'continue';
  }

  /** Back to the rest state with a persisted backoff, or to needs_attention at the attempt cap. */
  async function settleRetry(scope: OwnerScope, entry: OutboxEntry, failure: ApiFailure): Promise<void> {
    const fresh = (await reload(scope, entry.id)) ?? entry;
    const patch = failurePatch(failure);
    if (fresh.attemptsTotal >= OUTBOX_MAX_ATTEMPTS) {
      await toNeedsAttention(scope, fresh, patch);
      return;
    }
    const rest = REST[fresh.state] ?? 'queued';
    const when = deps.now() + backoffMs(fresh.attemptsTotal, failure.retryAfterMs);
    if (fresh.state === rest) await repo.updateEntry(scope, fresh.id, { patch: { ...patch, nextAttemptAt: when }, now: deps.now() });
    else await repo.updateEntry(scope, fresh.id, { to: rest, expectedFrom: fresh.state, patch: { ...patch, nextAttemptAt: when }, now: deps.now() });
    await sync(entry.id);
  }

  type StepOutcome =
    | { ok: true }
    | { ok: false; kind: 'local'; reason: string }
    | { ok: false; kind: 'api'; failure: ApiFailure }
    | { ok: false; kind: 'receipt'; failure: ApiFailure };

  /** Runs one service call. A refusal of the store (changed body, attempt cap, busy, no database) is a stop, never a send. */
  async function call(run: () => Promise<StepOutcome>): Promise<StepOutcome | { stop: true; rejection?: OutboxStoreRejected['reason'] }> {
    try {
      return await run();
    } catch (error) {
      return { stop: true, rejection: error instanceof OutboxStoreRejected ? error.reason : undefined };
    }
  }

  async function runStep(scope: OwnerScope, entry: OutboxEntry): Promise<Next> {
    const key = store.sessionKeyOf(entry);
    const table = {
      queued: { busy: 'creating', done: 'created', run: () => service.createFromSaved(key) },
      created: { busy: 'uploading', done: 'uploaded', run: () => service.uploadPhoto({ id: key }) },
      uploaded: { busy: 'finalizing', done: 'finalized', run: () => service.finalizeSubmission({ id: key }) },
    } as const;
    const plan = table[entry.state as keyof typeof table];
    if (!plan) return 'stop';

    const claimed = await repo.updateEntry(scope, entry.id, { to: plan.busy, expectedFrom: entry.state, patch: { nextAttemptAt: null }, now: deps.now() });
    if (claimed.status !== 'ok') return 'stop';

    const outcome = await call(async () => (await plan.run()) as unknown as StepOutcome);
    await store.flush().catch(() => undefined);
    if ('stop' in outcome) {
      await store.refresh(entry.id);
      return 'stop'; // the entry stays in its in-flight state: the next pass reads the receipt first
    }
    if (outcome.ok) {
      const patch = { nextAttemptAt: null, lastFailureClass: null, lastFailureCode: null, lastHttpStatus: null } satisfies EntryPatch;
      const moved = await repo.updateEntry(scope, entry.id, { to: plan.done, expectedFrom: plan.busy, patch, now: deps.now() });
      await sync(entry.id);
      if (moved.status !== 'ok') return 'stop';
      if (plan.done === 'finalized') {
        await repo.markDone(scope, entry.id, deps.now());
        await finished(scope, entry.id);
        await sync(entry.id);
        return 'stop';
      }
      return 'continue';
    }
    if (outcome.kind === 'local') {
      const current = (await reload(scope, entry.id)) ?? entry;
      await toNeedsAttention(scope, current, { lastFailureClass: 'local', lastFailureCode: outcome.reason });
      return 'stop';
    }
    if (outcome.kind === 'receipt') {
      // Accepted, but the receipt could not be read: the entry stays in its state; the next pass reads the receipt first.
      // O5: a lost session here pauses the entry (the accepted step was counted rightly, and the receipt read counted nothing).
      if (await handleAuth(scope, entry, outcome.failure, false)) return 'stop';
      await repo.updateEntry(scope, entry.id, { patch: { ...failurePatch(outcome.failure), nextAttemptAt: deps.now() + backoffMs(entry.attemptsTotal, outcome.failure.retryAfterMs) }, now: deps.now() });
      await sync(entry.id);
      return 'stop';
    }
    const failure = outcome.failure;
    const current = (await reload(scope, entry.id)) ?? entry;
    // O5: a lost or refused session is not a failure of the entry. `beginSend` counted this send before it went out, so it is given back.
    if (await handleAuth(scope, current, failure, true)) return 'stop';
    if (failure.class === 'definite') {
      await toNeedsAttention(scope, current, failurePatch(failure));
      return 'stop';
    }
    if (failure.class === 'stateConflict') {
      await repo.updateEntry(scope, entry.id, { patch: failurePatch(failure), now: deps.now() });
      return reconcile(scope, current);
    }
    await settleRetry(scope, current, failure);
    return 'stop';
  }

  /** When this entry may next be worked on (0 = now). A `sending` step waits for its lease. */
  function dueAt(entry: OutboxEntry, manual: boolean): number {
    const sending = store.operationsOf(entry.id).find(o => o.status === 'sending');
    if (sending) return sending.updatedAt + OUTBOX_LEASE_MS[sending.step];
    return manual ? 0 : (entry.nextAttemptAt ?? 0);
  }

  async function work(id: string, manual: boolean): Promise<void> {
    const scope = scopeOf();
    if (!scope) return;
    const first = await repo.getEntry(scope, id);
    if (first.status !== 'ok') return;
    if (first.value.ownerUser !== scope.owner || first.value.estateId !== scope.estateId || first.value.divisionId !== scope.divisionId) {
      await pauseScope(first.value);
      return;
    }
    await store.refresh(id);
    for (let guard = 0; guard < 8; guard += 1) {
      const entry = await reload(scope, id);
      if (!entry || TERMINAL_OR_WAITING.includes(entry.state)) return;
      if (entry.state === 'finalized') {
        await repo.markDone(scope, id, deps.now());
        await finished(scope, id);
        return;
      }
      if (entry.attemptsTotal >= OUTBOX_MAX_ATTEMPTS) {
        await toNeedsAttention(scope, entry, {});
        return;
      }
      if ((entry.state === 'queued' || entry.state === 'creating') && op(id, 'create')?.status !== 'done' && deps.now() - entry.createdAt > OUTBOX_MAX_AGE_NOT_CREATED_MS) {
        await toNeedsAttention(scope, entry, {});
        return;
      }
      if (dueAt(entry, manual && guard === 0) > deps.now()) return;
      if (deps.accessToken() === null) {
        // No call without a token (O5): the entry pauses for sign-in. Nothing was sent, so nothing is given back.
        await pauseForLoss(scope, entry, { kind: 'signin', reason: 'expired' }, { class: 'notSent', code: 'no_session' }, false);
        return;
      }
      const ambiguous = IN_FLIGHT.includes(entry.state) || store.operationsOf(id).some(o => o.status === 'sending');
      const next = ambiguous ? await reconcile(scope, entry) : await runStep(scope, entry);
      if (next === 'stop') return;
    }
  }

  async function processEntry(id: string, manual: boolean): Promise<void> {
    if (inFlight.has(id)) return;
    inFlight.add(id);
    try {
      await work(id, manual);
    } catch {
      // Unexpected failure (for example a database that went away): the entry keeps whatever is on disk and the next pass reads it.
    } finally {
      inFlight.delete(id);
    }
  }

  async function pass(): Promise<void> {
    const scope = scopeOf();
    if (!scope) {
      lastDue = null;
      return;
    }
    const key = `${scope.owner}|${scope.estateId}|${scope.divisionId}`;
    if (loadedFor !== key) {
      const loaded = await store.load();
      if (loaded.status !== 'ok') return;
      loadedFor = key;
    }
    lossInPass = null;
    const first = await repo.listEntries(scope);
    if (first.status !== 'ok') return;
    for (const entry of first.value.outOfScope) await pauseScope(entry);
    // O5: only a sign-in (`trigger('session')`) with a usable token resumes paused entries, and only this owner's in this scope
    // (`listEntries(scope)` never returns another owner's). A device that was revoked is therefore asked once per sign-in, not in a loop.
    let list = first;
    if (resumeRequested && deps.accessToken() !== null) {
      resumeRequested = false;
      await resumePaused(scope, first.value.entries);
      const again = await repo.listEntries(scope);
      if (again.status !== 'ok') return;
      list = again;
    }
    for (const entry of list.value.entries) {
      if (entry.state === 'done') await finished(scope, entry.id);
      else if (lossInPass !== null) await pauseWithoutSending(scope, entry, lossInPass);
      else await processEntry(entry.id, false);
    }
    const after = await repo.listEntries(scope);
    if (after.status === 'ok') {
      const times = after.value.entries
        .filter(e => REST[e.state] !== undefined || IN_FLIGHT.includes(e.state))
        .map(e => dueAt(e, false))
        .filter(t => t > deps.now());
      lastDue = times.length > 0 ? Math.min(...times) : null;
    }
  }

  function schedule(): void {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    if (!foreground || lastDue === null) return;
    timer = setTimer(() => {
      timer = null;
      trigger('due').catch(() => undefined);
    }, Math.max(0, lastDue - deps.now()));
  }

  function trigger(reason: RunTrigger): Promise<void> {
    if (reason === 'session') resumeRequested = true;
    if (!foreground) return Promise.resolve();
    if (running) {
      rerun = true;
      return running;
    }
    const current = (async () => {
      try {
        do {
          rerun = false;
          await pass();
        } while (rerun);
      } catch {
        // A pass never throws to its caller; the next trigger starts again from what is on disk.
      } finally {
        running = null;
        schedule();
      }
    })();
    running = current;
    return current;
  }

  async function retry(entryId: string): Promise<'retried' | 'not_retryable' | 'unavailable'> {
    const scope = scopeOf();
    if (!scope) return 'unavailable';
    const entry = await reload(scope, entryId);
    if (!entry || (entry.state !== 'needs_attention' && entry.state !== 'conflict')) return 'not_retryable';
    if (inFlight.has(entryId)) return 'not_retryable';
    await store.refresh(entryId);
    await settleOps(scope, entryId, { create: 'retry', upload: 'retry', finalize: 'retry' });
    await store.refresh(entryId);
    const rest: ResumeState = op(entryId, 'create')?.status !== 'done' ? 'queued' : op(entryId, 'upload')?.status !== 'done' ? 'created' : 'uploaded';
    const reset = await repo.updateEntry(scope, entryId, {
      to: rest,
      expectedFrom: entry.state,
      patch: { attemptsTotal: 0, nextAttemptAt: null, lastFailureClass: null, lastFailureCode: null, lastHttpStatus: null },
      now: deps.now(),
    });
    if (reset.status !== 'ok') return 'not_retryable';
    await store.refresh(entryId);
    await processEntry(entryId, true);
    return 'retried';
  }

  return {
    trigger,
    retry,
    setForeground: on => {
      foreground = on;
      if (!on && timer !== null) {
        clearTimer(timer);
        timer = null;
      }
    },
    nextDueAt: () => lastDue,
  };
}
