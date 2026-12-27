// Native Keychain replaced by a recording fake (same as the other database tests).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import {
  OUTBOX_BACKOFF_BASE_MS,
  OUTBOX_BACKOFF_CAP_MS,
  OUTBOX_BACKOFF_JITTER,
  OUTBOX_LEASE_MS,
  OUTBOX_MAX_ATTEMPTS,
} from '../src/features/outbox/outboxConfig';
import { createOutboxRunner } from '../src/features/outbox/outboxRunner';
import { sha256Hex } from '../src/features/outbox/sha256';
import type { OwnerScope } from '../src/features/outbox/outboxTypes';
import { realDatabase } from '../test-utils/draftDbKit';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import {
  clock,
  CLIENT,
  CREATE_BODY,
  DIVISION,
  enqueue,
  ESTATE,
  FakeCaptureServer,
  fail,
  KEYS,
  newKiller,
  readEntry,
  readOperations,
  SCOPE_A,
  startProcess,
  timeoutError,
} from '../test-utils/outboxWorld';
import type { Killer, Route } from '../test-utils/outboxWorld';

const MINUTE = 60_000;

beforeEach(() => {
  fakeKeychain.reset();
  clock.t = 1_800_000_000_000;
});

async function world(over: { token?: string | null; scope?: OwnerScope; killer?: Killer; random?: () => number } = {}) {
  const { db } = await realDatabase();
  const server = new FakeCaptureServer();
  return { db, server, start: (more: Parameters<typeof startProcess>[0] extends infer P ? Partial<P> : never = {}) => startProcess({ db, server, ...over, ...more }) };
}

const expectedDelay = (attempts: number) => Math.round(OUTBOX_BACKOFF_BASE_MS * 2 ** (attempts - 1) * (1 - OUTBOX_BACKOFF_JITTER * 0.5));

describe('the sha-256 used for saved request bodies', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ])('matches the standard vector for %j', (text, digest) => {
    expect(sha256Hex(text)).toBe(digest);
  });

  it('matches the platform hash for multi-block and non-ASCII text (UTF-8)', () => {
    const { createHash } = jest.requireActual('crypto') as { createHash: (name: string) => { update(text: string, encoding: string): { digest(format: string): string } } };
    for (const text of ['x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'x'.repeat(1000), JSON.stringify(CREATE_BODY), 'සිංහල தமிழ் é ü 😀 end']) {
      expect(sha256Hex(text)).toBe(createHash('sha256').update(text, 'utf8').digest('hex'));
    }
  });
});

describe('the backoff numbers', () => {
  it('are the documented ones', () => {
    expect([OUTBOX_BACKOFF_BASE_MS, OUTBOX_BACKOFF_CAP_MS, OUTBOX_BACKOFF_JITTER]).toEqual([5_000, 900_000, 0.5]);
    expect(OUTBOX_LEASE_MS).toEqual({ create: 30_000, upload: 120_000, finalize: 30_000 });
    expect(OUTBOX_MAX_ATTEMPTS).toBe(8);
  });
});

describe('the happy path', () => {
  it('create, upload and finalize with the keys saved at enqueue; the entry ends done with the server ids', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const { runner } = start();
    await runner.trigger('foreground');

    const entry = await readEntry(db);
    expect(entry).toMatchObject({ state: 'done', observationId: 'OBS-SYN-1', revisionId: 'OBSR-SYN-1', imageIds: ['IMG-SYN-1'], generation: 1, manifestVersion: 1, submissionVersion: 1, attemptsTotal: 3, nextAttemptAt: null });
    expect(server.observations).toBe(1);
    expect([server.count('create'), server.count('upload'), server.count('finalize')]).toEqual([1, 1, 1]);
    expect([server.keys('create'), server.keys('upload'), server.keys('finalize')]).toEqual([[KEYS.create], [KEYS.upload], [KEYS.finalize]]);
    const operations = await readOperations(db);
    expect(operations.map(o => [o.step, o.status])).toEqual([['create', 'done'], ['finalize', 'done'], ['upload', 'done']]);
    // The finalize body and its hash were written before the send.
    const finalize = operations.find(o => o.step === 'finalize');
    expect(finalize?.bodyJson).toBe('{"generation":1,"manifestVersion":1,"submissionVersion":1}');
    expect(finalize?.bodySha256).toBe(sha256Hex(finalize?.bodyJson as string));
  });

  it('a second trigger afterwards sends nothing', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const { runner } = start();
    await runner.trigger('foreground');
    const before = server.log.length;
    await runner.trigger('foreground');
    expect(server.log.length).toBe(before);
  });
});

describe('restart simulation: the process is killed at every point, a fresh service and runner continue over the SAME database', () => {
  const KILLS: Array<[string, Partial<Killer>]> = [
    ['before the create send', { at: { method: 'beginSend', step: 'create' } }],
    ['after the create send but before its result is stored', { at: { method: 'recordResult', step: 'create' } }],
    ['between create and upload', { at: { method: 'beginSend', step: 'upload' } }],
    ['mid-upload (the request never reaches the server)', { atRequest: 'upload' as Route }],
    ['after the upload is accepted but before its result is stored', { at: { method: 'recordResult', step: 'upload' } }],
    ['between upload and finalize', { at: { method: 'beginSend', step: 'finalize' } }],
    ['after finalize but before its result is stored', { at: { method: 'recordResult', step: 'finalize' } }],
  ];

  it.each(KILLS)('killed %s', async (_label, killAt) => {
    const { db, server, start } = await world();
    await enqueue(db);

    const killer = newKiller(killAt);
    const first = start({ killer });
    await first.runner.trigger('foreground');
    expect(killer.dead).toBe(true); // the first process really died at that point
    const midway = await readEntry(db);
    expect(midway.state).not.toBe('done');

    // A new app start, later than every lease.
    clock.t += 10 * MINUTE;
    const second = start();
    await second.runner.trigger('foreground');
    clock.t += 10 * MINUTE;
    await second.runner.trigger('foreground'); // a follow-up pass changes nothing that is finished

    const entry = await readEntry(db);
    expect(entry).toMatchObject({ state: 'done', observationId: 'OBS-SYN-1', imageIds: ['IMG-SYN-1'] });
    expect(server.observations).toBe(1); // exactly one observation, never a second
    expect(server.keys('create')).toEqual([KEYS.create]); // the same idempotency key on every send, no fresh key without a definite error
    expect(server.keys('upload')).toEqual([KEYS.upload]);
    expect(server.keys('finalize')).toEqual([KEYS.finalize]);
    expect(server.count('finalize')).toBeLessThanOrEqual(2);
    const saved = (await readOperations(db)).find(o => o.step === 'create');
    expect(saved?.idempotencyKey).toBe(KEYS.create);
    expect(saved?.bodyJson).toBe(JSON.stringify(CREATE_BODY)); // the same bytes, capturedAt never recomputed
    expect(server.log.filter(l => l.route === 'create').every(l => JSON.stringify(l.body) === JSON.stringify(CREATE_BODY))).toBe(true);
  });

  it('a `sending` step younger than its lease is left alone at startup (nothing is sent), and picked up when the lease ends', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const killer = newKiller({ at: { method: 'recordResult', step: 'create' } });
    await start({ killer }).runner.trigger('foreground');
    expect(server.count('create')).toBe(1);
    const sendingSince = (await readOperations(db)).find(o => o.step === 'create')?.updatedAt as number;

    clock.t = sendingSince + 5_000;
    const early = start();
    await early.runner.trigger('foreground');
    expect(server.log.length).toBe(1); // no receipt read, no resend
    expect(early.runner.nextDueAt()).toBe(sendingSince + OUTBOX_LEASE_MS.create);
    expect(early.timers.at(-1)?.ms).toBe(OUTBOX_LEASE_MS.create - 5_000);

    clock.t = sendingSince + OUTBOX_LEASE_MS.create + 1;
    await early.runner.trigger('due');
    expect((await readEntry(db)).state).toBe('done');
    expect(server.observations).toBe(1);
  });

  it('a create that never reached the server (404 on the receipt) is sent again with the same key and body', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const killer = newKiller({ atRequest: 'create' });
    await start({ killer }).runner.trigger('foreground');
    expect(server.submission(CLIENT)).toBeUndefined();
    clock.t += 10 * MINUTE;
    await start().runner.trigger('foreground');
    expect(server.keys('create')).toEqual([KEYS.create]);
    expect(server.observations).toBe(1);
    expect((await readEntry(db)).state).toBe('done');
  });

  it('lost answers: a create answer lost on the wire is retried with the same key (replay), a finalize answer lost is settled from the receipt', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    server.lostAnswer = { route: 'create', remaining: 1 };
    const { runner } = start();
    await runner.trigger('foreground');
    let entry = await readEntry(db);
    expect(entry).toMatchObject({ state: 'queued', lastFailureClass: 'retryable', lastFailureCode: 'network_error', attemptsTotal: 1 });
    clock.t = entry.nextAttemptAt as number;
    server.lostAnswer = { route: 'finalize', remaining: 1 };
    await runner.trigger('due');
    entry = await readEntry(db);
    expect(entry.state).toBe('done');
    expect(server.observations).toBe(1);
    expect(server.keys('create')).toEqual([KEYS.create]);
    expect(server.keys('finalize')).toEqual([KEYS.finalize]); // the lost answer did not make a new key
  });
});

describe('the saved body is never changed', () => {
  it('a body that no longer matches its saved hash sends nothing and needs attention', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const tampered = JSON.stringify({ ...CREATE_BODY, capturedAt: '2030-01-01T00:00:00.000Z' });
    await db.execute("UPDATE outbox_operation SET body_json = ? WHERE entry_id = 'entry-1' AND step = 'create'", [tampered]);
    const { runner } = start();
    await runner.trigger('foreground');
    expect(server.log).toEqual([]);
    expect(await readEntry(db)).toMatchObject({ state: 'needs_attention', lastFailureClass: 'local', lastFailureCode: 'hash_changed' });
    // A manual retry does not send it either.
    expect(await runner.retry('entry-1')).toBe('retried');
    expect(server.log).toEqual([]);
    expect((await readEntry(db)).state).toBe('needs_attention');
  });

  it('a changed saved hash is the same: nothing is sent', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    await db.execute("UPDATE outbox_operation SET body_sha256 = ? WHERE entry_id = 'entry-1' AND step = 'create'", ['f'.repeat(64)]);
    await start().runner.trigger('foreground');
    expect(server.log).toEqual([]);
    expect((await readEntry(db)).state).toBe('needs_attention');
  });

  it('the photo hash saved for the upload is checked too', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    await db.execute("UPDATE outbox_operation SET body_sha256 = ? WHERE entry_id = 'entry-1' AND step = 'upload'", ['e'.repeat(64)]);
    await start().runner.trigger('foreground');
    expect(server.count('create')).toBe(1);
    expect(server.count('upload')).toBe(0);
    expect((await readEntry(db)).state).toBe('needs_attention');
  });
});

describe('definite errors', () => {
  it('rotate the key once, keep the body, and wait for a manual retry which sends the fresh key', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    server.scripted.push({ route: 'create', result: fail(422, 'validation_failed') });
    const { runner } = start();
    await runner.trigger('foreground');
    const entry = await readEntry(db);
    expect(entry).toMatchObject({ state: 'needs_attention', lastFailureClass: 'definite', lastFailureCode: 'validation_failed', lastHttpStatus: 422 });
    const create = (await readOperations(db)).find(o => o.step === 'create');
    expect(create?.idempotencyKey).not.toBe(KEYS.create);
    expect(create?.bodyJson).toBe(JSON.stringify(CREATE_BODY));
    await runner.trigger('foreground');
    expect(server.count('create')).toBe(1); // needs attention: not retried by itself

    expect(await runner.retry('entry-1')).toBe('retried');
    expect((await readEntry(db)).state).toBe('done');
    expect(server.keys('create')).toEqual([KEYS.create, create?.idempotencyKey]);
    expect(server.observations).toBe(1);
  });
});

describe('single flight', () => {
  it('several simultaneous triggers (and a manual retry) produce one send per step', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const { runner } = start();
    const results = await Promise.all([runner.trigger('foreground'), runner.trigger('session'), runner.trigger('due'), runner.trigger('manual'), runner.retry('entry-1')]);
    expect(results[4]).toBe('not_retryable');
    expect([server.count('create'), server.count('upload'), server.count('finalize')]).toEqual([1, 1, 1]);
    expect(server.observations).toBe(1);
    expect((await readEntry(db)).state).toBe('done');
  });

  it('a background app runs nothing, and nothing is scheduled', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const { runner, timers } = start();
    runner.setForeground(false);
    await runner.trigger('foreground');
    expect(server.log).toEqual([]);
    expect(timers).toEqual([]);
    runner.setForeground(true);
    await runner.trigger('foreground');
    expect((await readEntry(db)).state).toBe('done');
  });
});

describe('persisted backoff and the attempt cap', () => {
  it('a retryable failure waits a capped, jittered, exponential time that is saved and survives a restart', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    server.scripted.push({ route: 'create', result: timeoutError });
    const first = start();
    await first.runner.trigger('foreground');
    const failedAt = clock.t;
    let entry = await readEntry(db);
    expect(entry).toMatchObject({ state: 'queued', attemptsTotal: 1, lastFailureClass: 'retryable', lastFailureCode: 'timeout', nextAttemptAt: failedAt + expectedDelay(1) });
    expect(expectedDelay(1)).toBe(3_750);
    expect(first.runner.nextDueAt()).toBe(failedAt + 3_750);
    expect(first.timers.at(-1)?.ms).toBe(3_750);

    // Restart before it is due: nothing is sent, and the same due time is kept.
    clock.t = failedAt + 1_000;
    const second = start();
    await second.runner.trigger('foreground');
    expect(server.count('create')).toBe(1);
    expect(second.runner.nextDueAt()).toBe(failedAt + 3_750);

    // Due: it goes on, with the same key.
    clock.t = failedAt + 3_750;
    await second.runner.trigger('due');
    expect((await readEntry(db)).state).toBe('done');
    expect(server.keys('create')).toEqual([KEYS.create]);
  });

  it('the delays double with each failure, and a server Retry-After is a floor', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const { runner } = start();
    const delays: number[] = [];
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      server.scripted.push({ route: 'create', result: timeoutError });
      await runner.trigger('due');
      const entry = await readEntry(db);
      delays.push((entry.nextAttemptAt as number) - clock.t);
      clock.t = entry.nextAttemptAt as number;
    }
    expect(delays).toEqual([3_750, 7_500, 15_000, 30_000]);

    server.scripted.push({ route: 'create', result: { ok: false, failure: { class: 'retryable', code: 'rate_limited', retryAfterMs: 120_000 } } });
    await runner.trigger('due');
    expect(((await readEntry(db)).nextAttemptAt as number) - clock.t).toBe(120_000);
  });

  it('after 8 total attempts the entry needs attention and stops; a manual retry starts a new count', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const { runner } = start();
    for (let attempt = 1; attempt <= OUTBOX_MAX_ATTEMPTS; attempt += 1) {
      server.scripted.push({ route: 'create', result: timeoutError });
      await runner.trigger('due');
      const entry = await readEntry(db);
      expect(entry.attemptsTotal).toBe(attempt);
      if (attempt < OUTBOX_MAX_ATTEMPTS) {
        expect(entry.state).toBe('queued');
        clock.t = entry.nextAttemptAt as number;
      }
    }
    const stopped = await readEntry(db);
    expect(stopped).toMatchObject({ state: 'needs_attention', attemptsTotal: 8, nextAttemptAt: null, lastFailureCode: 'timeout' });
    expect(server.count('create')).toBe(8);

    clock.t += 24 * 60 * MINUTE;
    await runner.trigger('due');
    expect(server.count('create')).toBe(8); // nothing more by itself

    expect(await runner.retry('entry-1')).toBe('retried');
    const entry = await readEntry(db);
    expect(entry.state).toBe('done');
    expect(entry.attemptsTotal).toBe(3); // a new count: create, upload, finalize
    expect(server.observations).toBe(1);
  });

  it('the store itself refuses the 9th send, even if a step is asked for directly', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    await db.execute("UPDATE outbox_entry SET attempts_total = 8 WHERE id = 'entry-1'");
    const { runner } = start();
    await runner.trigger('foreground');
    expect(server.log).toEqual([]);
    expect((await readEntry(db)).state).toBe('needs_attention');
  });
});

describe('who the runner sends for', () => {
  // CHANGED DELIBERATELY by O5 (PROPOSED): this test used to expect `queued` with a future `nextAttemptAt` ("the pause rules are slice O5").
  // Without a token the entry now PAUSES for sign-in, remembers its rest state, waits for no timer, and still counts no attempt.
  it('sends nothing without an access token and pauses the entry for sign-in (O5), counting no attempt', async () => {
    const { db, server, start } = await world({ token: null });
    await enqueue(db);
    const { runner } = start();
    await runner.trigger('foreground');
    expect(server.log).toEqual([]);
    expect(await readEntry(db)).toMatchObject({
      state: 'paused_signin',
      pauseReason: 'queued',
      lastFailureClass: 'notSent',
      lastFailureCode: 'no_session',
      attemptsTotal: 0,
      nextAttemptAt: null,
    });
  });

  it('an entry of the same user in another estate or division goes to paused_scope and nothing is sent', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const elsewhere: OwnerScope = { owner: SCOPE_A.owner, estateId: ESTATE, divisionId: `${DIVISION}-other` };
    const { runner } = start({ scope: elsewhere });
    await runner.trigger('foreground');
    expect(server.log).toEqual([]);
    expect(await readEntry(db)).toMatchObject({ state: 'paused_scope', pauseReason: 'queued' });
  });

  it("another user's entry is never sent, touched or even seen, in the same estate and division", async () => {
    const { db, server, start } = await world();
    const scopeB: OwnerScope = { ...SCOPE_A, owner: 'subject-synthetic-b' };
    await enqueue(db, scopeB, { id: 'entry-b', clientId: 'client-b', draftOriginId: 'session-b' });
    const { runner } = start();
    await runner.trigger('foreground');
    expect(server.log).toEqual([]);
    expect(await readEntry(db, scopeB, 'entry-b')).toMatchObject({ state: 'queued', attemptsTotal: 0 });
  });

  it('with no session the runner does nothing', async () => {
    const { db, server } = await world();
    await enqueue(db);
    // A runner whose session is gone: it touches neither the repository nor the service.
    const idle = createOutboxRunner({ repo: null as never, store: null as never, service: null as never, getSession: () => null, accessToken: () => 'x', now: () => clock.t, random: () => 0 });
    await idle.trigger('session');
    expect(server.log).toEqual([]);
  });
});

describe('the persistent store reads back after a restart', () => {
  it('the create operation, keys and receipt facts come from the persisted rows', async () => {
    const { db, server, start } = await world();
    await enqueue(db);
    const killer = newKiller({ at: { method: 'beginSend', step: 'upload' } });
    await start({ killer }).runner.trigger('foreground');

    const { store } = start();
    expect(await store.load()).toMatchObject({ status: 'ok', entries: 1 });
    const operation = store.getOperation('session-1');
    expect(operation).toMatchObject({ sessionId: 'session-1', clientId: CLIENT, idempotencyKey: KEYS.create });
    expect(operation?.body).toEqual(CREATE_BODY);
    expect(operation?.photo).toEqual({ uri: 'file:///synthetic/photo.jpg', sizeBytes: 2048, sha256: CREATE_BODY.images[0].sha256 });
    expect(store.getCreated(CLIENT)).toMatchObject({ generation: 1, manifestVersion: 1, submissionVersion: 1, state: 'evidence_pending' });
    expect(store.getUploaded(CLIENT)).toBeUndefined();
    expect(store.getFinalized(CLIENT)).toBeUndefined();
    expect(store.getUploadKey(`${CLIENT}|image-synthetic-1|1|1`)).toBe(KEYS.upload);
    expect(server.observations).toBe(0);
  });

  it('a client id the outbox does not hold falls back to memory and persists nothing', async () => {
    const { db, start } = await world();
    const { store } = start();
    await store.load();
    store.setUploadKey('other-client|x|1|1', 'k');
    expect(store.getUploadKey('other-client|x|1|1')).toBe('k');
    await expect(store.beforeSend('create', { clientId: 'other-client', idempotencyKey: 'k', bodyJson: '{}', bodySha256: null })).resolves.toBeUndefined();
    expect((await db.execute('SELECT count(*) AS n FROM outbox_entry')).rows).toEqual([{ n: 0 }]);
  });
});
