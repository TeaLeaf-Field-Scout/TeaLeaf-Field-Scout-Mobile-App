/**
 * The state machine of the real Submit action (mobile P0 Submit slice): idle -> creating -> uploading -> finalizing -> confirming ->
 * success | error. It runs the EXISTING chain (`runP0Chain` over `captureService`: create, upload, finalize, receipt) and adds nothing
 * to the wire. It depends only on the in-memory session (through the service) and the service.
 *
 * - A second press while running is ignored (a ref, so even a double tap in one frame sends one chain).
 * - After a failure the capture session, its photo and its details are untouched. Submitting again resumes the chain: finished steps are
 *   kept, the failed step re-sends the SAME key and body, and a definite client error gives a fresh key (the service does that).
 * - After success, pressing Submit again is not offered; if the screen is shown again the success is read back from memory.
 * - A result that arrives after the screen is gone is dropped (no state change); the service still holds the outcome.
 * - It never reads, shows or logs a token, a coordinate, a note or a path.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { captureService } from '../../../services/api/captureService';
import type { CaptureService } from '../../../services/api/captureService';
import type { FinalizedState } from '../../../services/api/finalizeAnswer';
import { runP0Chain } from '../../../services/api/p0Chain';
import type { ChainStepName } from '../../../services/api/p0Chain';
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
  | { kind: 'error'; error: SubmitError };

type SessionLike = Parameters<CaptureService['createPendingSubmission']>[0];

export function useSubmitObservation(session: SessionLike, service: CaptureService = captureService) {
  const [state, setState] = useState<SubmitState>(() => {
    const done = service.finalizedFor(session.id);
    return done ? { kind: 'success', finalized: done, receiptState: 'finalized', replay: false } : { kind: 'idle' };
  });
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const submit = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setState({ kind: 'running', phase: 'creating' });
    try {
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
  }, [service, session]);

  return { state, submit };
}
