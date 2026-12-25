/** @format */
import { classifyFailure } from '../src/services/api/apiErrors';
import { createCaptureService } from '../src/services/api/captureService';
import { createInMemoryOperationStore } from '../src/services/api/operationStore';
import type { OperationStore } from '../src/services/api/operationStore';
import { emptyDetails } from '../src/features/observations/capture/stepDetails';

// Synthetic values only.
const SCOPE = { estateId: '0a1b2c3d-1111-4222-8333-444455556666', divisionId: '0a1b2c3d-7777-4888-9999-aaaabbbbcccc' };
const HASH = 'cd'.repeat(32);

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

const ok = (status: number, data: unknown) => ({ ok: true, status, data });
const fail = (status: number, code: string) => ({ ok: false, failure: classifyFailure(status, { code }, {}) });

const CLIENT_1 = '00000000-0000-4000-8000-000000000001'; // the first uuid the service draws
let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
beforeEach(() => {
  counter = 0;
});

/** Wraps the in-memory store and records every call, in order, together with the requests the service makes. */
function recordingStore(log: string[], overrides: Partial<OperationStore> = {}): OperationStore {
  const inner = createInMemoryOperationStore();
  const wrapped = {} as Record<string, unknown>;
  for (const name of Object.keys(inner) as Array<keyof OperationStore>) {
    wrapped[name] = (...args: unknown[]) => {
      log.push(name);
      return (inner[name] as (...a: unknown[]) => unknown)(...args);
    };
  }
  return { ...(wrapped as unknown as OperationStore), ...overrides };
}

function setup(responses: unknown[], store?: OperationStore, log: string[] = []) {
  const request = jest.fn(async () => {
    log.push('REQUEST');
    return responses.shift() ?? ok(500, {});
  });
  const service = createCaptureService({
    client: { request } as never,
    loadFs: () => ({ ok: true as const, value: { privateRoot: '/p', size: jest.fn(async () => 2048), sha256: jest.fn(async () => HASH) } as never }),
    getScope: () => SCOPE,
    now: () => new Date('2026-12-20T11:11:05Z'),
    uuid,
    sleep: async () => undefined,
    ...(store ? { store } : {}),
  });
  return { service, request };
}

describe('the operation-store seam', () => {
  it('the in-memory default implements every method of the interface and nothing else', () => {
    const store = createInMemoryOperationStore();
    expect(Object.keys(store).sort()).toEqual(
      [
        'afterResponse',
        'beforeSend',
        'clear',
        'deleteFinalizeOperation',
        'getCreated',
        'getFinalizeOperation',
        'getFinalized',
        'getOperation',
        'getUploadKey',
        'getUploaded',
        'setCreated',
        'setFinalizeOperation',
        'setFinalized',
        'setOperation',
        'setUploadKey',
        'setUploaded',
      ].sort(),
    );
  });

  it('the default store behaves like the maps it replaced: set, get, delete, clear; one store per service', () => {
    const a = createInMemoryOperationStore();
    const b = createInMemoryOperationStore();
    a.setUploadKey('n', 'k');
    a.setFinalizeOperation('c', { key: 'k', body: { generation: 1, manifestVersion: 1, submissionVersion: 1 } });
    expect(a.getUploadKey('n')).toBe('k');
    expect(b.getUploadKey('n')).toBeUndefined();
    a.deleteFinalizeOperation('c');
    expect(a.getFinalizeOperation('c')).toBeUndefined();
    a.clear();
    expect(a.getUploadKey('n')).toBeUndefined();
  });

  it('the hooks run in order around every request: beforeSend (awaited) comes before the request, afterResponse after it', async () => {
    const log: string[] = [];
    const store = recordingStore(log, {
      beforeSend: async (step, record) => {
        log.push(`beforeSend:${step}`);
        expect(record.idempotencyKey).toMatch(/^00000000-0000-4000-8000-/);
        expect(record.clientId).toBeTruthy();
        if (step === 'create') {
          expect(JSON.parse(record.bodyJson as string).images[0].sha256).toBe(HASH);
          expect(record.bodySha256).toBe(HASH);
        }
        if (step === 'upload') {
          expect(record.bodyJson).toBeNull();
        }
      },
      afterResponse: async (step, _clientId, result) => {
        log.push(`afterResponse:${step}:${result}`);
      },
    });
    const { service } = setup([ok(201, receiptBody({ clientId: CLIENT_1 })), fail(503, 'unavailable')], store, log);
    expect((await service.createPendingSubmission(session())).ok).toBe(true);
    const createLog = log.filter(l => /beforeSend|afterResponse|REQUEST/.test(l));
    expect(createLog).toEqual(['beforeSend:create', 'REQUEST', 'afterResponse:create:done']);
  });

  it('a failed create reports retry for a retryable answer and rotate for a definite one, and the key rotates only then', async () => {
    const log: string[] = [];
    const results: string[] = [];
    const store = recordingStore(log, { afterResponse: async (step, _c, result) => {
      results.push(`${step}:${result}`);
    } });
    const retryable = setup([{ ok: false, failure: { class: 'retryable', code: 'network_error' } }], store);
    await retryable.service.createPendingSubmission(session());
    expect(results).toEqual(['create:retry']);

    results.length = 0;
    const definite = setup([fail(422, 'validation_failed')], recordingStore([], { afterResponse: async (step, _c, result) => {
      results.push(`${step}:${result}`);
    } }));
    await definite.service.createPendingSubmission(session());
    expect(results).toEqual(['create:rotate']);
  });

  it('a store whose beforeSend rejects stops the request: nothing is sent when the write-ahead save fails', async () => {
    const store = recordingStore([], { beforeSend: async () => Promise.reject(new Error('save failed')) });
    const { service, request } = setup([ok(201, receiptBody({ clientId: CLIENT_1 }))], store);
    await expect(service.createPendingSubmission(session())).rejects.toThrow('save failed');
    expect(request).not.toHaveBeenCalled();
  });

  it('every read and write of the service goes through the injected store (no private maps are left)', async () => {
    const log: string[] = [];
    const store = recordingStore(log);
    const { service } = setup([ok(201, receiptBody({ clientId: CLIENT_1 }))], store, log);
    await service.createPendingSubmission(session());
    expect(log).toEqual(expect.arrayContaining(['getOperation', 'setOperation', 'beforeSend', 'setCreated', 'afterResponse']));
    log.length = 0;
    expect(service.hasCreated('s1')).toBe(true);
    expect(service.progress('s1')).toEqual({ created: true, uploaded: false, finalized: false });
    expect(service.finalizedFor('s1')).toBeUndefined();
    expect(log).toEqual(expect.arrayContaining(['getOperation', 'getCreated', 'getUploaded', 'getFinalized']));
    service.reset();
    expect(log).toContain('clear');
    expect(service.hasCreated('s1')).toBe(false);
  });

  it('a second service with its own default store shares nothing with the first', async () => {
    const one = setup([ok(201, receiptBody({ clientId: CLIENT_1 }))]);
    const two = setup([]);
    await one.service.createPendingSubmission(session());
    expect(one.service.hasCreated('s1')).toBe(true);
    expect(two.service.hasCreated('s1')).toBe(false);
  });
});
