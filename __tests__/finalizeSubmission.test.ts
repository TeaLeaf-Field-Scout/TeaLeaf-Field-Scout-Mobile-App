/** @format */
import { MAX_RETRY_WAIT_MS, FINALIZE_MAX_ATTEMPTS, FINALIZE_TIMEOUT_MS, createCaptureService } from '../src/services/api/captureService';
import { parseFinalizeAnswer } from '../src/services/api/finalizeAnswer';
import { NOTE, SCOPE, TOKEN, fail, fakeBackend, makeSession, net, timeoutFailure } from '../test-support/fakeCaptureBackend';

let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
const HASH = 'cd'.repeat(32);

function setup() {
  counter = 0;
  const backend = fakeBackend();
  const fs = { privateRoot: '/p', exists: jest.fn(async () => true), size: jest.fn(async () => 2048), readBase64: jest.fn(async () => '/9j/'), sha256: jest.fn(async () => HASH), unlink: jest.fn(), moveFile: jest.fn() };
  const sleep = jest.fn(async (_ms: number) => undefined);
  const service = createCaptureService({ client: { request: backend.request } as never, loadFs: () => ({ ok: true, value: fs as never }), getScope: () => SCOPE, now: () => new Date('2026-12-20T11:11:05Z'), uuid, sleep });
  const session = makeSession();
  return { backend, service, session, sleep, fs };
}
async function ready() {
  const t = setup();
  await t.service.createPendingSubmission(t.session);
  await t.service.uploadPhoto(t.session);
  return t;
}
const posts = (b: ReturnType<typeof fakeBackend>) => b.calls.filter(c => c.route === 'finalize').map(c => c.req);

describe('finalizeSubmission: request and results', () => {
  it('POSTs /finalize with a UUID key and exactly { generation, manifestVersion, submissionVersion }', async () => {
    const { service, session, backend } = await ready();
    const out = await service.finalizeSubmission(session);
    const [req] = posts(backend);
    expect(req).toEqual({
      method: 'POST',
      path: '/api/v1/pending-submissions/00000000-0000-4000-8000-000000000001/finalize',
      body: { generation: 1, manifestVersion: 1, submissionVersion: 1 },
      idempotencyKey: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
      timeoutMs: FINALIZE_TIMEOUT_MS,
    });
    expect(Object.keys(req.body as object).sort()).toEqual(['generation', 'manifestVersion', 'submissionVersion']);
    expect(out).toMatchObject({
      ok: true,
      status: 201,
      receiptCheck: 'confirmed',
      attempts: 1,
      finalized: { state: 'finalized', observationId: 'OBS-000123', revisionId: 'OBSR-000123-1', revisionNumber: 1, source: 'created', images: [{ imageId: 'IMG-000311' }] },
    });
    expect(service.getFinalizedState('00000000-0000-4000-8000-000000000001')?.observationId).toBe('OBS-000123');
  });

  it('pressing again re-sends the SAME key and body and gets the 200 replay (never a second observation)', async () => {
    const { service, session, backend } = await ready();
    await service.finalizeSubmission(session);
    const again = await service.finalizeSubmission(session);
    const [a, b] = posts(backend);
    expect(b.idempotencyKey).toBe(a.idempotencyKey);
    expect(b.body).toEqual(a.body);
    expect(again).toMatchObject({ ok: true, status: 200, finalized: { source: 'replay', observationId: 'OBS-000123' } });
    expect(backend.server.observations).toBe(1);
  });

  it('refuses without a network call when it is not ready: no create, not uploaded, image not validated, state not pending', async () => {
    const a = setup();
    expect(await a.service.finalizeSubmission(a.session)).toEqual({ ok: false, kind: 'local', reason: 'noCreate' });

    const b = setup();
    await b.service.createPendingSubmission(b.session);
    expect(await b.service.finalizeSubmission(b.session)).toEqual({ ok: false, kind: 'local', reason: 'notReady' });
    expect(b.backend.count('finalize')).toBe(0);

    // an upload that is rejected later shows the image as declared / the state as quarantined in the receipt
    const c = await ready();
    const original = c.backend.request.getMockImplementation() as (r: Record<string, unknown>) => Promise<unknown>;
    c.backend.request.mockImplementation(async r => {
      const out = (await original(r)) as { ok: boolean; data?: Record<string, unknown> };
      return r.method === 'GET' && out.ok ? { ...out, data: { ...out.data, state: 'quarantined', images: [{ clientImageId: (out.data?.images as Array<{ clientImageId: string }>)[0].clientImageId, status: 'rejected', imageId: null }] } } : out;
    });
    await c.service.getReceipt('00000000-0000-4000-8000-000000000001'); // refreshes the kept state
    expect(await c.service.finalizeSubmission(c.session)).toEqual({ ok: false, kind: 'local', reason: 'notReady' });
    expect(c.backend.count('finalize')).toBe(0);
  });
});

describe('finalizeSubmission: lost-answer recovery (the receipt is the source of truth)', () => {
  it.each([
    ['a network failure', net],
    ['a timeout', timeoutFailure],
    ['request_in_progress', fail(409, 'request_in_progress')],
    ['a 5xx', fail(500, 'internal_error')],
  ])('%s after the commit: the receipt shows finalized, so it is success from the receipt, with no resend', async (_l, lost) => {
    const { service, session, backend, sleep } = await ready();
    backend.inject.finalize.push({ result: lost, commit: true });
    const out = await service.finalizeSubmission(session);
    expect(out).toMatchObject({ ok: true, status: null, receiptCheck: 'confirmed', finalized: { source: 'receipt', observationId: 'OBS-000123', revisionNumber: null, submittedAt: null, images: [{ imageId: 'IMG-000311' }] } });
    expect(backend.count('finalize')).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('a network failure where nothing committed: the receipt is not finalized, so the SAME key is re-sent and succeeds', async () => {
    const { service, session, backend, sleep } = await ready();
    backend.inject.finalize.push({ result: net });
    const out = await service.finalizeSubmission(session);
    expect(out).toMatchObject({ ok: true, status: 201, attempts: 2 });
    const [a, b] = posts(backend);
    expect(b.idempotencyKey).toBe(a.idempotencyKey);
    expect(b.body).toEqual(a.body);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it('when the receipt read itself fails, the retry still goes on, and the final failure says so', async () => {
    const { service, session, backend } = await ready();
    for (let i = 0; i < FINALIZE_MAX_ATTEMPTS; i++) {
      backend.inject.finalize.push({ result: net });
      backend.inject.receipt.push({ result: net });
    }
    const out = await service.finalizeSubmission(session);
    expect(out).toMatchObject({ ok: false, kind: 'api', attempts: FINALIZE_MAX_ATTEMPTS, failure: { code: 'network_error' }, receiptFailure: { code: 'network_error' } });
    expect(backend.count('finalize')).toBe(FINALIZE_MAX_ATTEMPTS);
    expect(new Set(posts(backend).map(p => p.idempotencyKey)).size).toBe(1);
    expect(service.getFinalizedState('00000000-0000-4000-8000-000000000001')).toBeUndefined(); // never claims success without evidence
  });

  it('already_finalized: success when the receipt shows finalized', async () => {
    const { service, session, backend } = await ready();
    backend.inject.finalize.push({ result: fail(409, 'submission_already_finalized'), commit: true });
    expect(await service.finalizeSubmission(session)).toMatchObject({ ok: true, status: null, finalized: { source: 'receipt' } });
  });

  it.each([
    [409, 'submission_generation_stale'],
    [409, 'submission_version_conflict'],
    [409, 'manifest_changed'],
    [410, 'submission_expired'],
    [422, 'submission_quarantined'],
  ])('a state conflict %i %s is never retried and the receipt is returned (not finalized)', async (status, code) => {
    const { service, session, backend, sleep } = await ready();
    backend.inject.finalize.push({ result: fail(status, code) });
    const out = await service.finalizeSubmission(session);
    expect(out).toMatchObject({ ok: false, kind: 'api', attempts: 1, failure: { class: 'stateConflict', code }, receipt: { state: 'evidence_pending' } });
    expect(backend.count('finalize')).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe('finalizeSubmission: failure classes, keys and bounds', () => {
  it.each([
    [422, 'submission_incomplete'],
    [422, 'validation_failed'],
    [422, 'photo_count_out_of_range'],
    [404, 'not_found'],
    [400, 'request_malformed'],
    [422, 'idempotency_key_reused'],
  ])('a definite %i %s is not retried; the next call uses a FRESH key', async (status, code) => {
    const { service, session, backend } = await ready();
    backend.inject.finalize.push({ result: fail(status, code) });
    const first = await service.finalizeSubmission(session);
    expect(first).toMatchObject({ ok: false, kind: 'api', attempts: 1, failure: { class: 'definite', code, status } });
    await service.finalizeSubmission(session);
    const [a, b] = posts(backend);
    expect(b.idempotencyKey).not.toBe(a.idempotencyKey);
    expect(b.body).toEqual(a.body);
  });

  it.each([
    [401, 'auth.session_invalid', 'signInAgain'],
    [403, 'auth.device_revoked', 'signInAgain'],
  ])('%i %s stops at once, reads no receipt, and keeps the data', async (status, code, action) => {
    const { service, session, backend, sleep } = await ready();
    backend.inject.finalize.push({ result: fail(status, code) });
    const receiptsBefore = backend.count('receipt');
    const out = await service.finalizeSubmission(session);
    expect(out).toMatchObject({ ok: false, kind: 'api', attempts: 1, failure: { class: 'auth', action } });
    expect(backend.count('receipt')).toBe(receiptsBefore);
    expect(sleep).not.toHaveBeenCalled();
    expect(service.getCreatedState('00000000-0000-4000-8000-000000000001')).toBeDefined();
    // after signing in again, the same operation (same key) finalizes
    expect(await service.finalizeSubmission(session)).toMatchObject({ ok: true });
    const [a, b] = posts(backend);
    expect(b.idempotencyKey).toBe(a.idempotencyKey);
  });

  it('retryable failures are bounded, use the same key, and honour Retry-After within the cap', async () => {
    const a = await ready();
    for (let i = 0; i < 3; i++) a.backend.inject.finalize.push({ result: fail(503, 'auth.unavailable', { retryAfter: '5' }) });
    const out = await a.service.finalizeSubmission(a.session);
    expect(out).toMatchObject({ ok: false, kind: 'api', attempts: FINALIZE_MAX_ATTEMPTS, failure: { class: 'retryable', code: 'auth.unavailable' } });
    expect(a.sleep.mock.calls.map(c => c[0])).toEqual([5000, 5000]);
    expect(new Set(posts(a.backend).map(p => p.idempotencyKey)).size).toBe(1);

    const b = await ready();
    b.backend.inject.finalize.push({ result: fail(429, 'rate_limited', { retryAfter: String(MAX_RETRY_WAIT_MS / 1000 + 1) }) });
    expect(await b.service.finalizeSubmission(b.session)).toMatchObject({ ok: false, attempts: 1, failure: { code: 'rate_limited' } });
    expect(b.sleep).not.toHaveBeenCalled();
  });

  it('a garbled 2xx is answer_inconsistent; a receipt that disagrees with a 2xx is receipt_inconsistent', async () => {
    const a = await ready();
    a.backend.inject.finalize.push({ result: { ok: true, status: 201, data: { state: 'nope' } } });
    expect(await a.service.finalizeSubmission(a.session)).toEqual({ ok: false, kind: 'local', reason: 'answer_inconsistent' });

    const b = await ready();
    const original = b.backend.request.getMockImplementation() as (r: Record<string, unknown>) => Promise<unknown>;
    b.backend.request.mockImplementation(async r => {
      const out = (await original(r)) as { ok: boolean; data?: Record<string, unknown> };
      return r.method === 'GET' && out.ok && out.data?.state === 'finalized' ? { ...out, data: { ...out.data, observationId: 'OBS-999999' } } : out;
    });
    expect(await b.service.finalizeSubmission(b.session)).toEqual({ ok: false, kind: 'local', reason: 'receipt_inconsistent' });
  });

  it('a 2xx stands when the receipt cannot be read afterwards (receiptCheck unavailable)', async () => {
    const { service, session, backend } = await ready();
    backend.inject.receipt.push({ result: net });
    expect(await service.finalizeSubmission(session)).toMatchObject({ ok: true, status: 201, receiptCheck: 'unavailable' });
  });
});

describe('no sensitive data', () => {
  it('results and logs never contain the token, a coordinate, a note or a path', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map(m => jest.spyOn(console, m).mockImplementation(() => undefined));
    const { service, session, backend } = await ready();
    backend.inject.finalize.push({ result: { ok: false, failure: { class: 'auth', code: 'auth.session_invalid', action: 'signInAgain', status: 401 } } });
    const outs = [await service.finalizeSubmission(session), await service.finalizeSubmission(session)];
    const text = JSON.stringify(outs) + JSON.stringify(service.getFinalizedState('00000000-0000-4000-8000-000000000001'));
    for (const secret of [TOKEN, NOTE, '1.5', '-30.5', 'synthetic/ph_x_y', 'latitude']) expect(text).not.toContain(secret);
    spies.forEach(s => {
      expect(s).not.toHaveBeenCalled();
      s.mockRestore();
    });
  });
});

describe('parseFinalizeAnswer', () => {
  const good = { observationId: 'OBS-1', revisionId: 'OBSR-1-1', revisionNumber: 1, state: 'finalized', submittedAt: '2026-12-20T00:00:00.000Z', images: [{ clientImageId: 'a', imageId: 'IMG-1' }] };
  it('accepts the documented answer and copies only known fields', () => {
    expect(parseFinalizeAnswer({ ...good, lat: 1.5 })).toEqual(good);
  });
  it.each([
    ['not an object', 5],
    ['a wrong state', { ...good, state: 'evidence_pending' }],
    ['a missing observationId', { ...good, observationId: undefined }],
    ['revisionNumber 0', { ...good, revisionNumber: 0 }],
    ['no images', { ...good, images: [] }],
    ['an image without imageId', { ...good, images: [{ clientImageId: 'a' }] }],
  ])('refuses %s', (_l, value) => expect(parseFinalizeAnswer(value)).toBeNull());
});
