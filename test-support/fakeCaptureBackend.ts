/** @format */
// A small stateful stand-in for the Capture API (synthetic), used as the mocked transport of the slice 5 tests. TEST SUPPORT ONLY.
import { classifyFailure } from '../src/services/api/apiErrors';
import type { ApiFailure } from '../src/services/api/apiErrors';
import { emptyDetails } from '../src/features/observations/capture/stepDetails';

export const SCOPE = { estateId: '0a1b2c3d-1111-4222-8333-444455556666', divisionId: '0a1b2c3d-7777-4888-9999-aaaabbbbcccc' };
export const HASH = 'cd'.repeat(32);
export const TOKEN = 'synthetic-token-should-never-appear';
export const NOTE = 'synthetic private note text';

export const makeSession = (id = 's1') =>
  ({
    id,
    locationEvidence: { latitude: 1.5, longitude: -30.5, accuracyMeters: 8.5, obtainedAt: 1, source: 'device' },
    photos: { camera: { kind: 'ready' }, items: [{ id: 'ph_x_y', uri: 'file:///synthetic/ph_x_y.jpg' }] },
    details: { ...emptyDetails(), suspectedIssue: 'GRAY_BLIGHT', severity: 'HIGH', notes: NOTE },
  }) as never;

export const fail = (status: number, code: string, headers: { retryAfter?: string } = {}): { ok: false; failure: ApiFailure } => ({
  ok: false,
  failure: classifyFailure(status, { code }, headers),
});
export const net = { ok: false as const, failure: { class: 'retryable', code: 'network_error' } as ApiFailure };
export const timeoutFailure = { ok: false as const, failure: { class: 'retryable', code: 'timeout' } as ApiFailure };

export type Route = 'create' | 'upload' | 'receipt' | 'finalize';
/** `commit: true` applies the server-side effect and THEN returns `result` (the answer is lost on the way back). */
export interface Injection {
  result: unknown;
  commit?: boolean;
}

export function fakeBackend() {
  const calls: Array<{ route: Route; req: Record<string, unknown> }> = [];
  const inject: Record<Route, Injection[]> = { create: [], upload: [], receipt: [], finalize: [] };
  const server = {
    created: null as null | { clientId: string; clientImageId: string },
    validated: false,
    finalized: null as null | { observationId: string; revisionId: string; imageId: string; submittedAt: string },
    observations: 0,
    finalizeKeys: new Map<string, number>(),
  };

  const receiptBody = () => {
    const c = server.created as { clientId: string; clientImageId: string };
    return {
      clientId: c.clientId,
      state: server.finalized ? 'finalized' : 'evidence_pending',
      generation: 1,
      submissionVersion: 1,
      manifestVersion: 1,
      estateId: SCOPE.estateId,
      divisionId: SCOPE.divisionId,
      images: [{ clientImageId: c.clientImageId, status: server.finalized || server.validated ? 'validated' : 'declared', imageId: server.finalized?.imageId ?? null }],
      expiresAt: server.finalized ? null : '2026-12-27T00:00:00.000Z',
      restartAllowed: false,
      observationId: server.finalized?.observationId ?? null,
      revisionId: server.finalized?.revisionId ?? null,
    };
  };
  const answerBody = () => {
    const f = server.finalized as NonNullable<typeof server.finalized>;
    const c = server.created as { clientImageId: string };
    return { observationId: f.observationId, revisionId: f.revisionId, revisionNumber: 1, state: 'finalized', submittedAt: f.submittedAt, images: [{ clientImageId: c.clientImageId, imageId: f.imageId }] };
  };

  const request = jest.fn(async (req: Record<string, unknown>) => {
    const path = String(req.path);
    const route: Route = req.method === 'GET' ? 'receipt' : path.endsWith('/finalize') ? 'finalize' : path.includes('/images/') ? 'upload' : 'create';
    calls.push({ route, req });
    const injected = inject[route].shift();
    if (injected && !injected.commit) return injected.result;

    let result: unknown;
    if (route === 'create') {
      const clientId = path.split('/').pop() as string;
      if (server.finalized) result = fail(409, 'submission_already_finalized');
      else {
        const body = req.body as { images: Array<{ clientImageId: string }> };
        server.created = { clientId, clientImageId: body.images[0].clientImageId };
        result = { ok: true, status: 201, data: receiptBody() };
      }
    } else if (route === 'upload') {
      server.validated = true;
      result = { ok: true, status: 200, data: { clientImageId: server.created?.clientImageId, status: 'validated', sizeBytes: 2048, sha256: HASH, generation: 1, manifestVersion: 1 } };
    } else if (route === 'receipt') {
      result = server.created ? { ok: true, status: 200, data: receiptBody() } : fail(404, 'not_found');
    } else if (server.finalized) {
      result = { ok: true, status: 200, data: answerBody() }; // a replay, or a new key on a finalized id
    } else if (!server.validated) {
      result = fail(422, 'submission_incomplete');
    } else {
      server.observations += 1;
      server.finalized = { observationId: 'OBS-000123', revisionId: 'OBSR-000123-1', imageId: 'IMG-000311', submittedAt: '2026-12-20T11:11:05.000Z' };
      server.finalizeKeys.set(String(req.idempotencyKey), 1);
      result = { ok: true, status: 201, data: answerBody() };
    }
    return injected ? injected.result : result;
  });

  return { request, calls, inject, server, count: (route: Route) => calls.filter(c => c.route === route).length };
}
