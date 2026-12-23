/** @format */
import { createCaptureService } from '../src/services/api/captureService';
import { runP0Chain } from '../src/services/api/p0Chain';
import { NOTE, SCOPE, TOKEN, fail, fakeBackend, makeSession, net } from '../test-support/fakeCaptureBackend';

let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
const HASH = 'cd'.repeat(32);

function setup() {
  counter = 0;
  const backend = fakeBackend();
  const fs = { privateRoot: '/p', exists: jest.fn(async () => true), size: jest.fn(async () => 2048), readBase64: jest.fn(async () => '/9j/'), sha256: jest.fn(async () => HASH), unlink: jest.fn(), moveFile: jest.fn() };
  const service = createCaptureService({ client: { request: backend.request } as never, loadFs: () => ({ ok: true, value: fs as never }), getScope: () => SCOPE, now: () => new Date('2026-12-20T11:11:05Z'), uuid, sleep: async () => undefined });
  return { backend, service, session: makeSession(), fs };
}

describe('runP0Chain', () => {
  it('runs create -> upload -> finalize -> receipt in order, each PASS with status codes and ids', async () => {
    const { service, session, backend } = setup();
    const result = await runP0Chain(service, session);
    expect(result.ok).toBe(true);
    expect(result.steps.map(s => [s.name, s.pass, s.kept])).toEqual([
      ['create', true, false],
      ['upload', true, false],
      ['finalize', true, false],
      ['receipt', true, false],
    ]);
    expect(result.steps[0].detail).toContain('HTTP 201 state=evidence_pending');
    expect(result.steps[1].detail).toContain('HTTP 200 image=validated');
    expect(result.steps[2].detail).toContain('HTTP 201 created observation=OBS-000123 revision=OBSR-000123-1 images=IMG-000311');
    expect(result.steps[3].detail).toContain('state=finalized observation=OBS-000123');
    expect(backend.calls.map(c => c.route)).toEqual(['create', 'upload', 'receipt', 'finalize', 'receipt', 'receipt']);
  });

  it('pressing it again after success replays safely: no second create, no second upload, finalize is the 200 replay', async () => {
    const { service, session, backend } = setup();
    await runP0Chain(service, session);
    const again = await runP0Chain(service, session);
    expect(again.ok).toBe(true);
    expect(again.steps.map(s => [s.name, s.kept])).toEqual([['create', true], ['upload', true], ['finalize', false], ['receipt', false]]);
    expect(again.steps[2].detail).toContain('HTTP 200 replay');
    expect(backend.count('create')).toBe(1);
    expect(backend.count('upload')).toBe(1);
    expect(backend.count('finalize')).toBe(2);
    expect(backend.server.observations).toBe(1);
    const [a, b] = backend.calls.filter(c => c.route === 'finalize').map(c => c.req);
    expect(b.idempotencyKey).toBe(a.idempotencyKey);
  });

  it.each([
    ['create', 'create' as const, fail(422, 'validation_failed'), ['create']],
    ['upload', 'upload' as const, fail(413, 'payload_too_large'), ['create', 'upload']],
    ['finalize', 'finalize' as const, fail(422, 'submission_incomplete'), ['create', 'upload', 'finalize']],
  ])('stops at the first failure (%s) and reports the step', async (name, route, injected, expectedSteps) => {
    const { service, session, backend } = setup();
    backend.inject[route].push({ result: injected });
    const result = await runP0Chain(service, session);
    expect(result.ok).toBe(false);
    expect(result.stoppedAt).toBe(name);
    expect(result.steps.map(s => s.name)).toEqual(expectedSteps);
    const last = result.steps[result.steps.length - 1];
    expect(last.pass).toBe(false);
    expect(last.detail).toMatch(/class=definite code=\w+ status=\d+|not sent/);
    // nothing after the failed step was called
    const later = ['create', 'upload', 'finalize'].slice(['create', 'upload', 'finalize'].indexOf(name) + 1);
    for (const r of later) expect(backend.count(r as 'upload' | 'finalize')).toBe(0);
  });

  it('a local refusal stops the chain before any send (a manual location is not a device fix)', async () => {
    const { service, backend } = setup();
    const session = { ...(makeSession() as object), locationEvidence: { latitude: 1, longitude: 1, obtainedAt: 1, source: 'manual' } } as never;
    const result = await runP0Chain(service, session);
    expect(result).toMatchObject({ ok: false, stoppedAt: 'create' });
    expect(result.steps[0].detail).toBe('not sent (locationNotDeviceFix)');
    expect(backend.request).not.toHaveBeenCalled();
  });

  it('after a failure a re-run resumes: the finished steps are kept, the failed step is tried again', async () => {
    const { service, session, backend } = setup();
    backend.inject.upload.push({ result: fail(415, 'unsupported_media_type') });
    const first = await runP0Chain(service, session);
    expect(first.stoppedAt).toBe('upload');
    const second = await runP0Chain(service, session);
    expect(second.ok).toBe(true);
    expect(second.steps[0]).toMatchObject({ name: 'create', kept: true });
    expect(backend.count('create')).toBe(1);
    expect(backend.count('upload')).toBe(2);
  });

  it('survives a lost finalize answer: the chain passes, the finalize step says it was recovered from the receipt', async () => {
    const { service, session, backend } = setup();
    backend.inject.finalize.push({ result: net, commit: true });
    const result = await runP0Chain(service, session);
    expect(result.ok).toBe(true);
    expect(result.steps[2].detail).toContain('recovered from the receipt');
    expect(backend.server.observations).toBe(1);
  });

  it('the report never contains a token, a coordinate, a note or a path, and nothing is logged', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map(m => jest.spyOn(console, m).mockImplementation(() => undefined));
    const { service, session, backend } = setup();
    backend.inject.finalize.push({ result: fail(401, 'auth.session_invalid') });
    const failed = await runP0Chain(service, session);
    const ok = await runP0Chain(service, session);
    const text = JSON.stringify([failed, ok]);
    for (const secret of [TOKEN, NOTE, '1.5', '-30.5', 'synthetic/ph_x_y', 'Bearer']) expect(text).not.toContain(secret);
    expect(failed.stoppedAt).toBe('finalize');
    spies.forEach(s => {
      expect(s).not.toHaveBeenCalled();
      s.mockRestore();
    });
  });

  describe('additive Submit-slice fields', () => {
    it('onProgress announces each step that actually runs, in order (confirming is the receipt), and kept steps are not announced', async () => {
      const { service, session } = setup();
      const steps: string[] = [];
      await runP0Chain(service, session, { onProgress: s => steps.push(s) });
      expect(steps).toEqual(['create', 'upload', 'finalize', 'receipt']);
      const again: string[] = [];
      await runP0Chain(service, session, { onProgress: s => again.push(s) });
      expect(again).toEqual(['finalize', 'receipt']);
    });

    it('a throwing progress callback never breaks the chain', async () => {
      const { service, session } = setup();
      const result = await runP0Chain(service, session, { onProgress: () => { throw new Error('ui'); } });
      expect(result.ok).toBe(true);
    });

    it('success carries the finalized ids, the finalize status (201, then 200 replay) and the receipt state', async () => {
      const { service, session } = setup();
      const first = await runP0Chain(service, session);
      expect([first.finalizeStatus, first.receiptState, first.finalized?.observationId, first.finalized?.revisionId]).toEqual([201, 'finalized', 'OBS-000123', 'OBSR-000123-1']);
      const again = await runP0Chain(service, session);
      expect(again.finalizeStatus).toBe(200);
    });

    it('a failed step carries a typed failure (api, local) and detail text is unchanged', async () => {
      const a = setup();
      a.backend.inject.finalize.push({ result: fail(410, 'submission_expired') });
      const apiFail = await runP0Chain(a.service, a.session);
      expect(apiFail.steps[apiFail.steps.length - 1].failure).toMatchObject({ kind: 'api', failure: { class: 'stateConflict', code: 'submission_expired' } });
      const b = setup();
      b.fs.exists.mockResolvedValueOnce(false);
      const localFail = await runP0Chain(b.service, b.session);
      expect(localFail.stoppedAt).toBe('upload');
      expect(localFail.steps[localFail.steps.length - 1].failure?.kind).toBe('local');
      expect(localFail.steps[localFail.steps.length - 1].detail).toBe("not sent or not verified (file_missing)");
    });
  });
});
