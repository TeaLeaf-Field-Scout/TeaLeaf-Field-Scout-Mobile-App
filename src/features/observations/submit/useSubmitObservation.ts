/**
 * The state machine of the real Submit action (mobile P0 Submit slice): idle -> creating -> uploading -> finalizing -> confirming ->
 * success | error. It adds nothing to the wire.
 *
 * TWO PATHS
 * - No outbox store registered (a release build, or a debug build without persistence): the EXISTING in-memory chain (`runP0Chain`
 *   over `captureService`), exactly as before. It depends only on the in-memory session and the service.
 * - An outbox store registered (debug builds with persistence, slice O4): the observation is handed to the outbox in one transaction
 *   (`outboxSubmit.ts`), the runner sends it, and progress and results are READ from the entry. After the first ambiguous or paused
 *   outcome the state is `saved`: "kept on this phone, it will send by itself".
 *
 * - A second press while running is ignored (a ref, so even a double tap in one frame sends one chain).
 * - After a failure the capture session, its photo and its details are untouched. Submitting again resumes: finished steps are
 *   kept, the failed step re-sends the SAME key and body, and a definite client error gives a fresh key.
 * - After success, pressing Submit again is not offered; if the screen is shown again the success is read back.
 * - A result that arrives after the screen is gone is dropped (no state change); the service or the outbox still holds the outcome.
 * - It never reads, shows or logs a token, a coordinate, a note or a path.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getDraftAutosave } from '../capture/draftPersistence';
import { getSession } from '../../auth/sessionPort';
import { getOutboxRepository, getOutboxRunner, isOutboxAvailable } from '../../outbox/outboxStoreHolder';
import { captureService } from '../../../services/api/captureService';
import type { CaptureService } from '../../../services/api/captureService';
import type { FinalizedState } from '../../../services/api/finalizeAnswer';
import { runP0Chain } from '../../../services/api/p0Chain';
import type { ChainStepName } from '../../../services/api/p0Chain';
import { randomUuid } from '../../../utils/randomUuid';
import { findEntryOfDraft, resultOfEntry, retryViaOutbox, submitViaOutbox } from './outboxSubmit';
import type { OutboxSubmitDeps, OutboxSubmitResult } from './outboxSubmit';
import { mapChainFailure } from './submitErrors';
import type { SubmitError } from './submitErrors';

export type SubmitPhase = 'creating' | 'uploading' | 'finalizing' | 'confirming';

const PHASE_OF_STEP: Record<ChainStepName, SubmitPhase> = {
  create: 'creating',
  upload: 'uploading',
  finalize: 'finalizing',
  receipt: 'confirming',
};

export type SubmitState =
  | { kind: 'idle' }
  | { kind: 'running'; phase: SubmitPhase }
  | { kind: 'success'; finalized: FinalizedState; receiptState: string; replay: boolean }
  /** Outbox path only: the observation is kept on this phone and goes on by itself (offline, waiting, paused). */
  | { kind: 'saved' }
  | { kind: 'error'; error: SubmitError };

type SessionLike = Parameters<CaptureService['createPendingSubmission']>[0];

/** The outbox side, or null when no store is registered (then the in-memory chain runs, as before). */
export function defaultOutboxDeps(service: CaptureService): OutboxSubmitDeps | null {
  if (!isOutboxAvailable()) return null;
  const runner = getOutboxRunner();
  if (!runner) return null;
  return {
    repo: getOutboxRepository(),
    trigger: () => runner.trigger('manual'),
    retry: id => runner.retry(id),
    getSession,
    prepareCreateBody: (session, clientImageId) => service.prepareCreateBody(session, clientImageId),
    flushDraft: async () => {
      const autosave = getDraftAutosave();
      if (!autosave) return false;
      await autosave.flush();
      const status = autosave.status().kind;
      return status === 'saved' || status === 'none';
    },
    draftHandedOff: id => getDraftAutosave()?.handedOff(id),
    uuid: randomUuid,
    now: Date.now,
  };
}

const stateOf = (result: OutboxSubmitResult): SubmitState =>
  result.kind === 'success'
    ? { kind: 'success', finalized: result.finalized, receiptState: 'finalized', replay: false }
    : result.kind === 'saved'
      ? { kind: 'saved' }
      : { kind: 'error', error: result.error };

export function useSubmitObservation(session: SessionLike, service: CaptureService = captureService, outboxDeps?: OutboxSubmitDeps | null) {
  const outbox = outboxDeps === undefined ? defaultOutboxDeps(service) : outboxDeps;
  const outboxRef = useRef(outbox);
  outboxRef.current = outbox;
  const [state, setState] = useState<SubmitState>(() => {
    const done = service.finalizedFor(session.id);
    return done ? { kind: 'success', finalized: done, receiptState: 'finalized', replay: false } : { kind: 'idle' };
  });
  const running = useRef(false);
  const mounted = useRef(true);
  /** The outbox entry of this observation, once it was handed over (a later press retries it; it is never handed over twice). */
  const entryId = useRef<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The screen was left and came back: if this draft already belongs to an outbox entry, show where that stands.
  useEffect(() => {
    const deps = outboxRef.current;
    if (!deps || entryId.current !== null) return;
    findEntryOfDraft(deps, session.id)
      .then(entry => {
        if (!entry || !mounted.current || entryId.current !== null || running.current) return;
        entryId.current = entry.id;
        setState(stateOf(resultOfEntry(entry)));
      })
      .catch(() => undefined);
  }, [session.id]);

  const submitOutbox = useCallback(
    async (deps: OutboxSubmitDeps) => {
      const onPhase = (phase: SubmitPhase) => {
        if (mounted.current) setState({ kind: 'running', phase });
      };
      const result = entryId.current === null ? await submitViaOutbox(deps, session, onPhase) : await retryViaOutbox(deps, entryId.current, onPhase);
      if (result.kind === 'saved') entryId.current = result.entryId;
      else if (result.kind === 'error' && result.entryId !== null) entryId.current = result.entryId;
      if (mounted.current) setState(stateOf(result));
    },
    [session],
  );

  const submit = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setState({ kind: 'running', phase: 'creating' });
    try {
      const deps = outboxRef.current;
      if (deps) {
        await submitOutbox(deps);
        return;
      }
      const result = await runP0Chain(service, session, {
        onProgress: step => {
          if (mounted.current) setState({ kind: 'running', phase: PHASE_OF_STEP[step] });
        },
      });
      if (!mounted.current) return;
      if (result.ok && result.finalized) {
        setState({ kind: 'success', finalized: result.finalized, receiptState: result.receiptState ?? 'finalized', replay: result.finalizeStatus === 200 });
      } else {
        const stopped = result.steps[result.steps.length - 1];
        setState({ kind: 'error', error: mapChainFailure(result.stoppedAt ?? 'create', stopped?.failure) });
      }
    } catch {
      // The chain never throws; if something did, it is shown as an unconfirmed result, never as a success.
      if (mounted.current) setState({ kind: 'error', error: mapChainFailure('create', undefined) });
    } finally {
      running.current = false;
    }
  }, [service, session, submitOutbox]);

  return { state, submit };
}
