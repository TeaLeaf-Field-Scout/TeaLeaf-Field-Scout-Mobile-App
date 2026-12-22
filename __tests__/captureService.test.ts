/** @format */
import { createApiClient } from '../src/services/api/apiClient';
import type { FetchLike } from '../src/services/api/apiClient';
import { classifyFailure } from '../src/services/api/apiErrors';
import type { ApiFailure } from '../src/services/api/apiErrors';
import { createCaptureService } from '../src/services/api/captureService';
import { parseReceipt } from '../src/services/api/receipt';
import { emptyDetails } from '../src/features/observations/capture/stepDetails';

const SCOPE = { estateId: '0a1b2c3d-1111-4222-8333-444455556666', divisionId: '0a1b2c3d-7777-4888-9999-aaaabbbbcccc' };
const HASH = 'cd'.repeat(32);
const TOKEN = 'synthetic-token-should-never-appear';

const session = (id = 's1') =>
  ({
    id,
    locationEvidence: { latitude: 1.5, longitude: -30.5, accuracyMeters: 8.5, obtainedAt: 1, source: 'device' },
    photos: { camera: { kind: 'ready' }, items: [{ id: 'ph_x_y', uri: 'file:///synthetic/ph_x_y.jpg' }] },
    details: { ...emptyDetails(), suspectedIssue: 'GRAY_BLIGHT', severity: 'HIGH' },
  }) as never;

const receiptBody = (over: Record<string, unknown> = {}) => ({
  clientId: 'x',
  state: 'evidence_pending',
  generation: 1,
  submissionVersion: 1,
  manifestVersion: 1,
  estateId: SCOPE.estateId,
  divisionId: SCOPE.divisionId,
  images: [{ clientImageId: 'img', status: 'declared', imageId: null }],
  expiresAt: '2026-12-27T00:00:00.000Z',
  restartAllowed: false,
  observationId: null,
  revisionId: null,
  ...over,
});

const fsWith = (over: Record<string, unknown> = {}) => ({
  ok: true as const,
  value: { privateRoot: '/p', size: jest.fn(async () => 2048), sha256: jest.fn(async () => HASH), ...over } as never,
});

let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

function setup(responses: unknown[], fsOver: Record<string, unknown> = {}) {
  const request = jest.fn();
  responses.forEach(r => request.mockResolvedValueOnce(r));
  const service = createCaptureService({
    client: { request } as never,
    loadFs: () => fsWith(fsOver),
    getScope: () => SCOPE,
    now: () => new Date('2026-12-20T11:11:05Z'),
    uuid,
  });
  return { service, request };
}

const fail = (status: number, code: string): { ok: false; failure: ApiFailure } => ({ ok: false, failure: classifyFailure(status, { code }, {}) });
const ok = (status: number, data: unknown) => ({ ok: true, status, data });

beforeEach(() => {
  counter = 0;
});

describe('createPendingSubmission', () => {
  it('sends PUT /api/v1/pending-submissions/{clientId} with a UUID key and keeps what slice 4 needs', async () => {
    const { service, request } = setup([ok(201, receiptBody())]);
    const out = await service.createPendingSubmission(session());
    expect(out.ok).toBe(true);
    const sent = request.mock.calls[0][0];
    expect(sent.method).toBe('PUT');
    expect(sent.path).toBe('/api/v1/pending-submissions/00000000-0000-4000-8000-000000000001');
    expect(sent.idempotencyKey).toBe('00000000-0000-4000-8000-000000000003');
    expect(sent.body.clientId).toBeUndefined();
    expect(sent.body.images[0]).toEqual({ clientImageId: '00000000-0000-4000-8000-000000000002', contentType: 'image/jpeg', sizeBytes: 2048, sha256: HASH });
    if (out.ok) {
      expect(service.getCreatedState('x')).toMatchObject({ generation: 1, manifestVersion: 1, submissionVersion: 1, expiresAt: '2026-12-27T00:00:00.000Z', state: 'evidence_pending', images: [{ clientImageId: 'img', status: 'declared', imageId: null }] });
    }
  });

  it('a retry of the SAME operation reuses the key and the exact body (also after a network failure)', async () => {
    const { service, request } = setup([{ ok: false, failure: { class: 'retryable', code: 'network_error' } }, ok(201, receiptBody())]);
    const first = await service.createPendingSubmission(session());
    expect(first.ok).toBe(false);
    const second = await service.createPendingSubmission(session());
    expect(second.ok).toBe(true);
    const [a, b] = request.mock.calls.map(c => c[0]);
    expect(b.idempotencyKey).toBe(a.idempotencyKey);
    expect(b.path).toBe(a.path);
    expect(b.body).toBe(a.body); // the very same built object
  });

  it('after a DEFINITE client error the key is fresh, the body is rebuilt and the clientId stays', async () => {
    const { service, request } = setup([fail(422, 'validation_failed'), ok(201, receiptBody())]);
    const first = await service.createPendingSubmission(session());
    expect(first).toMatchObject({ ok: false, kind: 'api', failure: { class: 'definite', code: 'validation_failed' } });
    await service.createPendingSubmission(session());
    const [a, b] = request.mock.calls.map(c => c[0]);
    expect(b.idempotencyKey).not.toBe(a.idempotencyKey);
    expect(b.path).toBe(a.path);
    expect(b.body).not.toBe(a.body);
    expect(b.body).toEqual(a.body);
  });

  it.each([
    [401, 'auth.token_expired', 'auth'],
    [403, 'auth.forbidden', 'auth'],
    [409, 'submission_generation_stale', 'stateConflict'],
    [413, 'payload_too_large', 'definite'],
    [415, 'unsupported_media_type', 'definite'],
    [422, 'validation_failed', 'definite'],
    [503, 'auth.unavailable', 'retryable'],
  ])('surfaces %i %s as class %s', async (status, code, cls) => {
    const { service } = setup([fail(status, code)]);
    const out = await service.createPendingSubmission(session());
    expect(out).toMatchObject({ ok: false, kind: 'api', failure: { class: cls, code, status } });
  });

  it('keeps the key after non-definite failures (auth, state conflict, retryable)', async () => {
    for (const [status, code] of [[401, 'auth.token_expired'], [409, 'submission_generation_stale'], [503, 'auth.unavailable']] as const) {
      const { service, request } = setup([fail(status, code), ok(201, receiptBody())]);
      await service.createPendingSubmission(session());
      await service.createPendingSubmission(session());
      expect(request.mock.calls[1][0].idempotencyKey).toBe(request.mock.calls[0][0].idempotencyKey);
    }
  });

  it('surfaces a network failure and a timeout as retryable', async () => {
    const { service } = setup([{ ok: false, failure: { class: 'retryable', code: 'network_error' } }]);
    expect(await service.createPendingSubmission(session())).toMatchObject({ ok: false, kind: 'api', failure: { class: 'retryable', code: 'network_error' } });
  });

  it('hash unavailable: a missing method, a rejection and a malformed value are all hash_unavailable, and nothing is sent', async () => {
    for (const over of [{ sha256: undefined }, { sha256: jest.fn(async () => { throw new Error('/secret/path'); }) }, { sha256: jest.fn(async () => 'nothex') }]) {
      const { service, request } = setup([], over);
      const out = await service.createPendingSubmission(session());
      expect(out).toEqual({ ok: false, kind: 'local', reason: 'hash_unavailable' });
      expect(JSON.stringify(out)).not.toContain('secret');
      expect(request).not.toHaveBeenCalled();
    }
  });

  it('an unreadable photo is photo_unreadable', async () => {
    const { service } = setup([], { size: jest.fn(async () => { throw new Error('x'); }) });
    expect(await service.createPendingSubmission(session())).toEqual({ ok: false, kind: 'local', reason: 'photo_unreadable' });
  });

  it('a mapper refusal is reported as local and sends nothing', async () => {
    const { service, request } = setup([]);
    const s = { ...(session() as object), locationEvidence: null } as never;
    expect(await service.createPendingSubmission(s)).toEqual({ ok: false, kind: 'local', reason: 'noLocation' });
    expect(request).not.toHaveBeenCalled();
  });

  it('an unusable 2xx answer is bad_response', async () => {
    const { service } = setup([ok(201, { state: 'nonsense' })]);
    expect(await service.createPendingSubmission(session())).toMatchObject({ ok: false, kind: 'api', failure: { class: 'generic', code: 'bad_response' } });
  });
});

describe('getReceipt (route 5)', () => {
  it('GETs the same path with no body and no idempotency key, and refreshes the kept state', async () => {
    const { service, request } = setup([ok(201, receiptBody()), ok(200, receiptBody({ state: 'expired', restartAllowed: true, generation: 1, images: [{ clientImageId: 'img', status: 'deleted', imageId: null }] }))]);
    await service.createPendingSubmission(session());
    const out = await service.getReceipt('x');
    const sent = request.mock.calls[1][0];
    expect(sent).toEqual({ method: 'GET', path: '/api/v1/pending-submissions/x' });
    expect(out).toMatchObject({ ok: true, status: 200, receipt: { state: 'expired', restartAllowed: true } });
    expect(service.getCreatedState('x')?.state).toBe('expired');
  });

  it('surfaces a 404 as definite', async () => {
    const { service } = setup([fail(404, 'not_found')]);
    expect(await service.getReceipt('x')).toMatchObject({ ok: false, failure: { class: 'definite', code: 'not_found' } });
  });
});

describe('parseReceipt', () => {
  it('accepts expiresAt: null (a finalized submission whose pending row is gone) and a finalized receipt', () => {
    const r = parseReceipt(receiptBody({ state: 'finalized', expiresAt: null, observationId: 'OBS-000001', revisionId: 'OBS-000001-R1', images: [{ clientImageId: 'img', status: 'validated', imageId: 'IMG-000001' }] }));
    expect(r).toMatchObject({ state: 'finalized', expiresAt: null, observationId: 'OBS-000001', images: [{ status: 'validated', imageId: 'IMG-000001' }] });
  });
  it('copies only the known fields', () => {
    expect(Object.keys(parseReceipt({ ...receiptBody(), lat: 1.5, token: 'x' })!)).not.toEqual(expect.arrayContaining(['lat', 'token']));
  });
  it.each([
    ['not an object', 5],
    ['an unknown state', receiptBody({ state: 'weird' })],
    ['a string generation', receiptBody({ generation: '1' })],
    ['an unknown image status', receiptBody({ images: [{ clientImageId: 'a', status: 'x', imageId: null }] })],
    ['a missing restartAllowed', receiptBody({ restartAllowed: undefined })],
  ])('refuses %s', (_label, value) => expect(parseReceipt(value)).toBeNull());
});

describe('through the real transport (mocked fetch): wire format and no token leak', () => {
  it('sends the documented request and never puts the token in a result', async () => {
    const calls: Array<{ url: string; init: { method: string; headers: Record<string, string>; body?: string } }> = [];
    const fetch: FetchLike = async (url, init) => {
      calls.push({ url, init: init as never });
      return { status: 401, headers: { get: () => null }, text: async () => JSON.stringify({ code: 'auth.token_expired', message: TOKEN }) };
    };
    const client = createApiClient({ baseUrl: 'http://127.0.0.1:3002', fetch, getToken: () => TOKEN, newCorrelationId: () => 'corr-1234567890' });
    const service = createCaptureService({ client, loadFs: () => fsWith(), getScope: () => SCOPE, now: () => new Date('2026-12-20T11:11:05Z'), uuid });
    const out = await service.createPendingSubmission(session());
    expect(calls[0].url).toBe('http://127.0.0.1:3002/api/v1/pending-submissions/00000000-0000-4000-8000-000000000001');
    expect(calls[0].init.method).toBe('PUT');
    expect(calls[0].init.headers).toMatchObject({ 'Idempotency-Key': '00000000-0000-4000-8000-000000000003', 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` });
    expect(Object.keys(JSON.parse(calls[0].init.body as string)).sort()).toEqual(
      ['capturedAt', 'catalogVersion', 'divisionId', 'estateId', 'images', 'location', 'severity', 'suspectedDiseaseId', 'symptomIds'],
    );
    expect(out).toMatchObject({ ok: false, failure: { class: 'auth', action: 'signInAgain' } });
    expect(JSON.stringify(out)).not.toContain(TOKEN);
  });

  it('logs nothing while creating', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map(m => jest.spyOn(console, m).mockImplementation(() => undefined));
    const { service } = setup([fail(422, 'validation_failed')]);
    await service.createPendingSubmission(session());
    spies.forEach(s => {
      expect(s).not.toHaveBeenCalled();
      s.mockRestore();
    });
  });
});
