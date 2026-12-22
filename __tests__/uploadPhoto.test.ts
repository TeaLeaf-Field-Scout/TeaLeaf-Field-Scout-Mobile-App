/** @format */
import { classifyFailure } from '../src/services/api/apiErrors';
import type { ApiFailure } from '../src/services/api/apiErrors';
import { MAX_RETRY_WAIT_MS, UPLOAD_MAX_ATTEMPTS, UPLOAD_TIMEOUT_MS, createCaptureService } from '../src/services/api/captureService';
import { emptyDetails } from '../src/features/observations/capture/stepDetails';

const SCOPE = { estateId: '0a1b2c3d-1111-4222-8333-444455556666', divisionId: '0a1b2c3d-7777-4888-9999-aaaabbbbcccc' };
const HASH = 'cd'.repeat(32);
const CLIENT = '00000000-0000-4000-8000-000000000001';
const IMAGE = '00000000-0000-4000-8000-000000000002';
const URI = 'file:///synthetic/ph_x_y.jpg';
const TOKEN = 'synthetic-token-should-never-appear';

const session = () =>
  ({
    id: 's1',
    locationEvidence: { latitude: 1.5, longitude: -30.5, accuracyMeters: 8.5, obtainedAt: 1, source: 'device' },
    photos: { camera: { kind: 'ready' }, items: [{ id: 'ph_x_y', uri: URI }] },
    details: { ...emptyDetails(), suspectedIssue: 'GRAY_BLIGHT', severity: 'HIGH' },
  }) as never;

const receipt = (over: Record<string, unknown> = {}) => ({
  clientId: CLIENT,
  state: 'evidence_pending',
  generation: 1,
  submissionVersion: 1,
  manifestVersion: 1,
  estateId: SCOPE.estateId,
  divisionId: SCOPE.divisionId,
  images: [{ clientImageId: IMAGE, status: 'declared', imageId: null }],
  expiresAt: '2026-12-27T00:00:00.000Z',
  restartAllowed: false,
  observationId: null,
  revisionId: null,
  ...over,
});
const validatedReceipt = (over: Record<string, unknown> = {}) => receipt({ images: [{ clientImageId: IMAGE, status: 'validated', imageId: null }], ...over });
const uploadAnswer = (over: Record<string, unknown> = {}) => ({ clientImageId: IMAGE, status: 'validated', sizeBytes: 2048, sha256: HASH, generation: 1, manifestVersion: 1, ...over });

const ok = (status: number, data: unknown) => ({ ok: true, status, data });
const fail = (status: number, code: string, headers: { retryAfter?: string } = {}): { ok: false; failure: ApiFailure } => ({
  ok: false,
  failure: classifyFailure(status, { code }, headers),
});
const net = { ok: false, failure: { class: 'retryable', code: 'network_error' } };

let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

function setup(afterCreate: unknown[], fsOver: Record<string, unknown> = {}) {
  const request = jest.fn();
  request.mockResolvedValueOnce(ok(201, receipt()));
  afterCreate.forEach(r => request.mockResolvedValueOnce(r));
  const fs = {
    privateRoot: '/p',
    exists: jest.fn(async () => true),
    size: jest.fn(async () => 2048),
    readBase64: jest.fn(async () => '/9j/'),
    sha256: jest.fn(async () => HASH),
    unlink: jest.fn(),
    moveFile: jest.fn(),
    mkdir: jest.fn(),
    ...fsOver,
  };
  const sleep = jest.fn(async (_ms: number) => undefined);
  const service = createCaptureService({
    client: { request } as never,
    loadFs: () => ({ ok: true, value: fs as never }),
    getScope: () => SCOPE,
    now: () => new Date('2026-12-20T11:11:05Z'),
    uuid,
    sleep,
  });
  return { service, request, fs, sleep };
}
const uploadCalls = (request: jest.Mock) => request.mock.calls.map(c => c[0]).filter(c => c.file);
const neverTouched = (fs: { unlink: jest.Mock; moveFile: jest.Mock; mkdir: jest.Mock }) => {
  expect(fs.unlink).not.toHaveBeenCalled();
  expect(fs.moveFile).not.toHaveBeenCalled();
  expect(fs.mkdir).not.toHaveBeenCalled();
};

beforeEach(() => {
  counter = 0;
});

describe('uploadPhoto: request construction and verification', () => {
  it('sends the raw file to route 3 with the key, both version headers and a long timeout, then reads the receipt', async () => {
    const { service, request, fs } = setup([ok(200, uploadAnswer()), ok(200, validatedReceipt())]);
    await service.createPendingSubmission(session());
    const out = await service.uploadPhoto(session());
    const [call] = uploadCalls(request);
    expect(call).toEqual({
      method: 'PUT',
      path: `/api/v1/pending-submissions/${CLIENT}/images/${IMAGE}`,
      file: { uri: URI, contentType: 'image/jpeg' },
      idempotencyKey: '00000000-0000-4000-8000-000000000004',
      headers: { 'X-Generation': '1', 'X-Manifest-Version': '1' },
      timeoutMs: UPLOAD_TIMEOUT_MS,
    });
    expect(call.body).toBeUndefined();
    expect(request.mock.calls[2][0]).toEqual({ method: 'GET', path: `/api/v1/pending-submissions/${CLIENT}` });
    expect(out).toMatchObject({ ok: true, status: 200, attempts: 1 });
    expect(service.getUploadedState(CLIENT)).toEqual({
      clientId: CLIENT,
      clientImageId: IMAGE,
      generation: 1,
      manifestVersion: 1,
      submissionVersion: 1,
      state: 'evidence_pending',
      images: [{ clientImageId: IMAGE, status: 'validated', imageId: null }],
      readyToFinalize: true,
    });
    neverTouched(fs);
  });

  it('needs a successful create first', async () => {
    const { service, request } = setup([]);
    expect(await service.uploadPhoto(session())).toEqual({ ok: false, kind: 'local', reason: 'noCreate' });
    expect(request).not.toHaveBeenCalled();
    expect(service.hasCreated('s1')).toBe(false);
  });

  it('an upload answer that disagrees with the manifest is answer_inconsistent (no receipt read)', async () => {
    for (const over of [{ status: 'declared' }, { sizeBytes: 1 }, { sha256: 'ab'.repeat(32) }, { generation: 2 }, { manifestVersion: 9 }, { clientImageId: 'other' }]) {
      counter = 0;
      const { service, request } = setup([ok(200, uploadAnswer(over))]);
      await service.createPendingSubmission(session());
      expect(await service.uploadPhoto(session())).toEqual({ ok: false, kind: 'local', reason: 'answer_inconsistent' });
      expect(request).toHaveBeenCalledTimes(2);
    }
  });

  it('a receipt that disagrees is receipt_inconsistent: image not validated, other generation, other versions, wrong state', async () => {
    for (const body of [receipt(), validatedReceipt({ generation: 2 }), validatedReceipt({ manifestVersion: 2 }), validatedReceipt({ submissionVersion: 2 }), validatedReceipt({ state: 'quarantined' })]) {
      counter = 0;
      const { service } = setup([ok(200, uploadAnswer()), ok(200, body)]);
      await service.createPendingSubmission(session());
      expect(await service.uploadPhoto(session())).toEqual({ ok: false, kind: 'local', reason: 'receipt_inconsistent' });
      expect(service.getUploadedState(CLIENT)).toBeUndefined();
    }
  });

  it('an accepted upload whose receipt cannot be read is reported as kind receipt', async () => {
    const { service } = setup([ok(200, uploadAnswer()), fail(503, 'auth.unavailable')]);
    await service.createPendingSubmission(session());
    expect(await service.uploadPhoto(session())).toMatchObject({ ok: false, kind: 'receipt', failure: { class: 'retryable' } });
  });
});

describe('uploadPhoto: pre-send checks (no network call, file untouched)', () => {
  it.each([
    ['a missing file', { exists: jest.fn(async () => false) }, 'file_missing'],
    ['a bad signature', { readBase64: jest.fn(async () => 'iVBO') }, 'not_jpeg'],
    ['a size different from the manifest', { size: jest.fn(async () => 2049) }, 'size_mismatch'],
    ['a file over 15 MiB', { size: jest.fn(async () => 16 * 1024 * 1024) }, 'too_large'],
    ['a changed file', { sha256: jest.fn(async () => 'ab'.repeat(32)) }, 'hash_changed'],
  ])('%s is %s', async (_label, _over, reason) => {
    const { service, request, fs } = setup([]);
    await service.createPendingSubmission(session());
    Object.assign(fs, _over); // the file changes after the create
    expect(await service.uploadPhoto(session())).toEqual({ ok: false, kind: 'local', reason });
    expect(uploadCalls(request)).toHaveLength(0);
    neverTouched(fs);
  });
});

describe('uploadPhoto: idempotency and bounded retries', () => {
  it('retries a network failure with the SAME key, waits with a backoff, and stops at the bound', async () => {
    const { service, request, sleep } = setup([net, net, net]);
    await service.createPendingSubmission(session());
    const out = await service.uploadPhoto(session());
    expect(out).toMatchObject({ ok: false, kind: 'api', attempts: UPLOAD_MAX_ATTEMPTS, failure: { class: 'retryable', code: 'network_error' } });
    const calls = uploadCalls(request);
    expect(calls).toHaveLength(UPLOAD_MAX_ATTEMPTS);
    expect(new Set(calls.map(c => c.idempotencyKey)).size).toBe(1);
    expect(sleep.mock.calls.map(c => c[0])).toEqual([1000, 2000]);
  });

  it('succeeds on a later attempt with the same key', async () => {
    const { service, request } = setup([net, ok(200, uploadAnswer()), ok(200, validatedReceipt())]);
    await service.createPendingSubmission(session());
    expect(await service.uploadPhoto(session())).toMatchObject({ ok: true, attempts: 2 });
    const [a, b] = uploadCalls(request);
    expect(b.idempotencyKey).toBe(a.idempotencyKey);
  });

  it('honours Retry-After, and does not wait longer than the cap', async () => {
    const a = setup([fail(409, 'request_in_progress', { retryAfter: '5' }), ok(200, uploadAnswer()), ok(200, validatedReceipt())]);
    await a.service.createPendingSubmission(session());
    expect(await a.service.uploadPhoto(session())).toMatchObject({ ok: true });
    expect(a.sleep).toHaveBeenCalledWith(5000);

    counter = 0;
    const b = setup([fail(429, 'rate_limited', { retryAfter: String(MAX_RETRY_WAIT_MS / 1000 + 1) })]);
    await b.service.createPendingSubmission(session());
    expect(await b.service.uploadPhoto(session())).toMatchObject({ ok: false, attempts: 1, failure: { class: 'retryable', code: 'rate_limited' } });
    expect(b.sleep).not.toHaveBeenCalled();
  });

  it('a later explicit call after a failure re-sends the SAME key (same operation)', async () => {
    const { service, request } = setup([fail(503, 'auth.unavailable'), fail(503, 'auth.unavailable'), fail(503, 'auth.unavailable'), ok(200, uploadAnswer()), ok(200, validatedReceipt())]);
    await service.createPendingSubmission(session());
    await service.uploadPhoto(session());
    await service.uploadPhoto(session());
    expect(new Set(uploadCalls(request).map(c => c.idempotencyKey)).size).toBe(1);
  });

  it.each([
    [413, 'payload_too_large'],
    [415, 'unsupported_media_type'],
    [422, 'image_hash_mismatch'],
    [400, 'request_malformed'],
  ])('a definite %i %s is not retried, and the next call uses a FRESH key', async (status, code) => {
    const { service, request, sleep } = setup([fail(status, code), ok(200, uploadAnswer()), ok(200, validatedReceipt())]);
    await service.createPendingSubmission(session());
    const first = await service.uploadPhoto(session());
    expect(first).toMatchObject({ ok: false, kind: 'api', attempts: 1, failure: { class: 'definite', code, status } });
    expect(sleep).not.toHaveBeenCalled();
    await service.uploadPhoto(session());
    const [a, b] = uploadCalls(request);
    expect(b.idempotencyKey).not.toBe(a.idempotencyKey);
  });

  it.each([
    [409, 'manifest_changed'],
    [409, 'submission_generation_stale'],
    [409, 'submission_already_finalized'],
    [410, 'submission_expired'],
    [422, 'submission_quarantined'],
  ])('a state conflict %i %s is NEVER retried; the receipt is read instead', async (status, code) => {
    const { service, request, sleep } = setup([fail(status, code), ok(200, receipt({ state: 'expired', restartAllowed: true }))]);
    await service.createPendingSubmission(session());
    const out = await service.uploadPhoto(session());
    expect(out).toMatchObject({ ok: false, kind: 'api', attempts: 1, failure: { class: 'stateConflict', code }, receipt: { state: 'expired', restartAllowed: true } });
    expect(uploadCalls(request)).toHaveLength(1);
    expect(sleep).not.toHaveBeenCalled();
    expect(request.mock.calls[2][0].method).toBe('GET');
  });

  it.each([
    [401, 'auth.token_expired', 'signInAgain'],
    [403, 'auth.forbidden', 'notAllowed'],
  ])('%i %s asks to sign in / refuses, with no retry, and keeps the data', async (status, code, action) => {
    const { service, request, fs } = setup([fail(status, code)]);
    await service.createPendingSubmission(session());
    const out = await service.uploadPhoto(session());
    expect(out).toMatchObject({ ok: false, kind: 'api', attempts: 1, failure: { class: 'auth', action } });
    expect(uploadCalls(request)).toHaveLength(1);
    neverTouched(fs);
    expect(service.getCreatedState(CLIENT)).toBeDefined();
  });

  it('a timeout mid-upload is retryable and leaves the file alone', async () => {
    const timeout = { ok: false, failure: { class: 'retryable', code: 'timeout' } };
    const { service, fs } = setup([timeout, timeout, timeout]);
    await service.createPendingSubmission(session());
    expect(await service.uploadPhoto(session())).toMatchObject({ ok: false, failure: { code: 'timeout' }, attempts: 3 });
    neverTouched(fs);
  });
});

describe('no token and no logging', () => {
  it('outcomes never contain the token, and nothing is logged', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map(m => jest.spyOn(console, m).mockImplementation(() => undefined));
    const { service } = setup([{ ok: false, failure: classifyFailure(401, { code: 'auth.token_expired', message: TOKEN }, {}) }]);
    await service.createPendingSubmission(session());
    const out = await service.uploadPhoto(session());
    expect(JSON.stringify(out)).not.toContain(TOKEN);
    spies.forEach(s => {
      expect(s).not.toHaveBeenCalled();
      s.mockRestore();
    });
  });
});
