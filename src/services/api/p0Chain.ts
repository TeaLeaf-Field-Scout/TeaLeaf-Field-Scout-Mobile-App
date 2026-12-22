/**
 * The development ONE-TAP RUNNER of the whole P0 chain (mobile P0 slice 5): create -> upload -> finalize -> receipt, one after the other,
 * stopping at the FIRST failure. It adds no loop and no retry of its own (only the bounded retries each step already has). It keeps
 * nothing: all state is the service's in-memory state (the persistent outbox is slice 6).
 *
 * RE-RUN: a step already done in memory is skipped ("kept"). After a success, pressing again does NOT create a second submission: create
 * and upload are skipped, finalize re-sends the SAME key and body (the backend answers 200, the replay) and the receipt is read again.
 *
 * Each step reports PASS or FAIL with status codes and ids only (never a token, a coordinate, a note or a path).
 */
import type { ApiFailure } from './apiErrors';
import type { CaptureService } from './captureService';

export type ChainStepName = 'create' | 'upload' | 'finalize' | 'receipt';

export interface ChainStep {
  name: ChainStepName;
  pass: boolean;
  /** True when the step was not run because its result is already kept in memory. */
  kept: boolean;
  detail: string;
}

export interface ChainResult {
  ok: boolean;
  steps: ChainStep[];
  /** The step that failed (the chain stopped there), when `ok` is false. */
  stoppedAt?: ChainStepName;
}

type ChainSession = Parameters<CaptureService['createPendingSubmission']>[0];

export const describeFailure = (f: ApiFailure): string => `class=${f.class} code=${f.code} status=${f.status ?? '-'}${f.retryAfterMs !== undefined ? ` retryAfterMs=${f.retryAfterMs}` : ''}`;

export async function runP0Chain(service: CaptureService, session: ChainSession): Promise<ChainResult> {
  const steps: ChainStep[] = [];
  const stop = (step: ChainStep): ChainResult => {
    steps.push(step);
    return { ok: false, steps, stoppedAt: step.name };
  };
  const have = service.progress(session.id);

  // 1. create
  if (have.created || have.finalized) {
    steps.push({ name: 'create', pass: true, kept: true, detail: 'kept in memory (not sent again)' });
  } else {
    const out = await service.createPendingSubmission(session);
    if (!out.ok) {
      return stop({ name: 'create', pass: false, kept: false, detail: out.kind === 'local' ? `not sent (${out.reason})` : describeFailure(out.failure) });
    }
    steps.push({ name: 'create', pass: true, kept: false, detail: `HTTP ${out.status} state=${out.receipt.state} generation=${out.receipt.generation} manifest=${out.receipt.manifestVersion} version=${out.receipt.submissionVersion}` });
  }

  // 2. upload
  if (have.uploaded || have.finalized) {
    steps.push({ name: 'upload', pass: true, kept: true, detail: 'kept in memory (not sent again)' });
  } else {
    const out = await service.uploadPhoto(session);
    if (!out.ok) {
      const detail = out.kind === 'local' ? `not sent or not verified (${out.reason})` : out.kind === 'receipt' ? `accepted, receipt failed ${describeFailure(out.failure)}` : `${describeFailure(out.failure)} attempts=${out.attempts}`;
      return stop({ name: 'upload', pass: false, kept: false, detail });
    }
    steps.push({ name: 'upload', pass: true, kept: false, detail: `HTTP ${out.status} image=validated attempts=${out.attempts}` });
  }

  // 3. finalize (a re-run re-sends the same key and body: the replay)
  const fin = await service.finalizeSubmission(session);
  if (!fin.ok) {
    const detail =
      fin.kind === 'local'
        ? `not sent or not verified (${fin.reason})`
        : `${describeFailure(fin.failure)} attempts=${fin.attempts}${fin.receipt ? ` receipt=${fin.receipt.state}` : ''}${fin.receiptFailure ? ` receiptRead=${describeFailure(fin.receiptFailure)}` : ''}`;
    return stop({ name: 'finalize', pass: false, kept: false, detail });
  }
  const f = fin.finalized;
  const how = fin.status === 201 ? 'HTTP 201 created' : fin.status === 200 ? 'HTTP 200 replay' : 'recovered from the receipt';
  steps.push({
    name: 'finalize',
    pass: true,
    kept: false,
    detail: `${how} observation=${f.observationId} revision=${f.revisionId} images=${f.images.map(i => i.imageId).join(',')} receiptCheck=${fin.receiptCheck}`,
  });

  // 4. receipt: read again and compare
  const rec = await service.getReceipt(f.clientId);
  if (!rec.ok) return stop({ name: 'receipt', pass: false, kept: false, detail: describeFailure(rec.failure) });
  const r = rec.receipt;
  const same = r.state === 'finalized' && r.observationId === f.observationId && r.revisionId === f.revisionId;
  if (!same) return stop({ name: 'receipt', pass: false, kept: false, detail: `HTTP ${rec.status} state=${r.state} does not match the finalized ids` });
  steps.push({ name: 'receipt', pass: true, kept: false, detail: `HTTP ${rec.status} state=${r.state} observation=${r.observationId} expiresAt=${r.expiresAt ?? 'null'}` });
  return { ok: true, steps };
}
