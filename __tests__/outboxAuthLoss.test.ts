// O5 (PROPOSED): the outbox runner and a lost or refused session. Synthetic values only; the Capture service is the fake of the test world,
// the database is the real one (same pattern as outboxRunner.test.ts).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import { authLossOf } from '../src/features/outbox/outboxRunner';
import type { OwnerScope } from '../src/features/outbox/outboxTypes';
import { clearSessionLoss, getSessionLoss, reportSessionLoss, subscribeSessionLoss } from '../src/features/auth/sessionLoss';
import { useAuthStore } from '../src/features/auth/authStore';
import { classifyFailure } from '../src/services/api/apiErrors';
import { realDatabase } from '../test-utils/draftDbKit';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import {
  clock,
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
} from '../test-utils/outboxWorld';
import type { Route } from '../test-utils/outboxWorld';
import { OUTBOX_MAX_ATTEMPTS } from '../src/features/outbox/outboxConfig';

const MINUTE = 60_000;

beforeEach(() => {
  fakeKeychain.reset();
  clock.t = 1_800_000_000_000;
  clearSessionLoss();
});

async function world(over: { token?: string | null; scope?: OwnerScope } = {}) {
  const { db } = await realDatabase();
  const server = new FakeCaptureServer();
  const tokenRef = { value: over.token === undefined ? 'token-synthetic' : over.token };
  const loss = { reports: [] as string[], clears: 0 };
  return { db, server, tokenRef, loss, start: (more: Partial<Parameters<typeof startProcess>[0]> = {}) => startProcess({ db, server, tokenRef, loss, ...over, ...more }) };
}

const noSession = { ok: false, failure: { class: 'notSent', code: 'no_session', action: 'signInAgain' } } as never;

// step, rest state it pauses from, attempts that stay counted (the steps that were really accepted before it)
const STEPS: Array<['create' | 'upload' | 'finalize', 'queued' | 'created' | 'uploaded', number]> = [
  ['create', 'queued', 0],
  ['upload', 'created', 1],
  ['finalize', 'uploaded', 2],
];

describe('authLossOf: the class and the code decide, nothing else', () => {
  it.each([
    [{ class: 'notSent', code: 'no_session', action: 'signInAgain' }, { kind: 'signin', reason: 'expired' }],
    [{ class: 'auth', code: 'auth.token_missing', action: 'signInAgain' }, { kind: 'signin', reason: 'rejected' }],
    [{ class: 'auth', code: 'auth.token_malformed', action: 'signInAgain' }, { kind: 'signin', reason: 'rejected' }],
    [{ class: 'auth', code: 'auth.token_invalid', action: 'signInAgain' }, { kind: 'signin', reason: 'rejected' }],
    [{ class: 'auth', code: 'auth.token_expired', action: 'signInAgain' }, { kind: 'signin', reason: 'rejected' }],
    [{ class: 'auth', code: 'auth.session_invalid', action: 'signInAgain' }, { kind: 'signin', reason: 'rejected' }],
    [{ class: 'auth', code: 'auth.device_revoked', action: 'signInAgain' }, { kind: 'revoked', reason: 'revoked' }],
    [{ class: 'auth', code: 'auth.forbidden', action: 'notAllowed' }, { kind: 'forbidden' }],
    [{ class: 'auth', code: 'auth.forbidden_role', action: 'notAllowed' }, { kind: 'forbidden' }],
    [{ class: 'auth', code: 'auth.forbidden_scope', action: 'notAllowed' }, { kind: 'forbidden' }],
    [{ class: 'retryable', code: 'auth.unavailable' }, null],
    [{ class: 'retryable', code: 'network_error' }, null],
    [{ class: 'notSent', code: 'api_unavailable' }, null],
    [{ class: 'definite', code: 'validation_failed' }, null],
    [{ class: 'generic', code: 'unknown' }, null],
  ])('%j -> %j', (failure, expected) => {
    expect(authLossOf(failure)).toEqual(expected);
  });

  it('agrees with the real classifier for the server answers', () => {
    expect(authLossOf(classifyFailure(401, { code: 'auth.token_expired' }, {}))).toEqual({ kind: 'signin', reason: 'rejected' });
    expect(authLossOf(classifyFailure(403, { code: 'auth.device_revoked' }, {}))).toEqual({ kind: 'revoked', reason: 'revoked' });
    expect(authLossOf(classifyFailure(403, { code: 'auth.forbidden_scope' }, {}))).toEqual({ kind: 'forbidden' });
    expect(authLossOf(classifyFailure(503, { code: 'auth.unavailable' }, {}))).toBeNull();
  });
});

describe('a refused session pauses the entry and gives the attempt back', () => {
  it.each(STEPS.flatMap(([step, rest, kept]) => ['auth.token_expired', 'auth.token_invalid', 'auth.session_invalid'].map(code => [step, rest, kept, code] as const)))(
    'the %s step (rest state %s, %s attempts stay counted) refused with %s: paused_signin, the refused attempt given back',
    async (step, rest, kept, code) => {
      const { db, server, start, loss } = await world();
      await enqueue(db);
      server.scripted.push({ route: step as Route, result: fail(401, code) });
      await start().runner.trigger('foreground');

      expect(server.count(step as Route)).toBe(1); // one send, no retry loop
      const entry = await readEntry(db);
      expect(entry).toMatchObject({ state: 'paused_signin', pauseReason: rest, attemptsTotal: kept, nextAttemptAt: null, lastFailureClass: 'auth', lastFailureCode: code });
      expect(loss.reports).toEqual(['rejected']);
      // Never deleted or reset: all three operations, their keys and the saved create body are as they were.
      const operations = await readOperations(db);
      expect(operations.length).toBe(3);
      const keyOf = (s: string) => operations.find(o => o.step === s)?.idempotencyKey;
      expect([keyOf('create'), keyOf('upload'), keyOf('finalize')]).toEqual([KEYS.create, KEYS.upload, KEYS.finalize]);
      expect(operations.find(o => o.step === 'create')?.bodyJson).toBe(JSON.stringify(CREATE_BODY));
      expect(operations.find(o => o.step === step)?.status).toBe('pending'); // the next send is the same key, the same body
    },
  );

  it('the old behaviour is gone: eight refusals can no longer drive the entry to needs_attention', async () => {
    const { db, server, tokenRef, start } = await world();
    await enqueue(db);
    const { runner } = start();
    for (let i = 0; i < OUTBOX_MAX_ATTEMPTS + 2; i += 1) {
      server.scripted.push({ route: 'create', result: fail(401, 'auth.token_expired') });
      tokenRef.value = 'token-synthetic';
      await runner.trigger('session'); // each sign-in resumes the entry, which is refused again
    }
    const entry = await readEntry(db);
    expect(entry).toMatchObject({ state: 'paused_signin', pauseReason: 'queued', attemptsTotal: 0 });
    expect(server.count('create')).toBe(OUTBOX_MAX_ATTEMPTS + 2);
  });

  it('a send the client itself refused for want of a session (notSent / no_session after the attempt was counted) is paused and not counted', async () => {
    const { db, server, start, loss } = await world();
    await enqueue(db);
    server.scripted.push({ route: 'create', result: noSession });
    await start().runner.trigger('foreground');
    expect(await readEntry(db)).toMatchObject({ state: 'paused_signin', pauseReason: 'queued', attemptsTotal: 0, lastFailureClass: 'notSent', lastFailureCode: 'no_session' });
    expect(loss.reports).toEqual(['expired']);
  });

  it('a token that is missing at pass time pauses without any send and without any count', async () => {
    const { db, server, start, loss } = await world({ token: null });
    await enqueue(db);
    await start().runner.trigger('foreground');
    expect(server.log).toEqual([]);
    expect(await readEntry(db)).toMatchObject({ state: 'paused_signin', pauseReason: 'queued', attemptsTotal: 0, nextAttemptAt: null });
    expect(loss.reports).toEqual(['expired']);
  });
});

describe('a revoked device and the other refusals', () => {
  it('auth.device_revoked pauses as paused_revoked, reports revoked, and is not retried', async () => {
    const { db, server, start, loss } = await world();
    await enqueue(db);
    server.scripted.push({ route: 'create', result: fail(403, 'auth.device_revoked') });
    const { runner } = start();
    await runner.trigger('foreground');
    await runner.trigger('foreground');
    await runner.trigger('due');
    expect(server.count('create')).toBe(1);
    expect(await readEntry(db)).toMatchObject({ state: 'paused_revoked', pauseReason: 'queued', attemptsTotal: 0, nextAttemptAt: null, lastFailureCode: 'auth.device_revoked' });
    expect(loss.reports).toEqual(['revoked']);
  });

  it.each(['auth.forbidden', 'auth.forbidden_role', 'auth.forbidden_scope'])(
    '%s: needs_attention with the code kept, no backoff, no retry loop, and the attempt is NOT given back (D3, D4)',
    async code => {
      const { db, server, start, loss } = await world();
      await enqueue(db);
      server.scripted.push({ route: 'create', result: fail(403, code) });
      const { runner } = start();
      await runner.trigger('foreground');
      clock.t += 60 * MINUTE;
      await runner.trigger('due');
      await runner.trigger('foreground');
      expect(server.count('create')).toBe(1);
      expect(await readEntry(db)).toMatchObject({ state: 'needs_attention', attemptsTotal: 1, nextAttemptAt: null, lastFailureClass: 'auth', lastFailureCode: code });
      expect(loss.reports).toEqual([]); // not a lost session
    },
  );

  it('auth.unavailable (503) keeps the existing retry with backoff: not a pause, the attempt stays counted', async () => {
    const { db, server, start, loss } = await world();
    await enqueue(db);
    server.scripted.push({ route: 'create', result: fail(503, 'auth.unavailable') });
    await start().runner.trigger('foreground');
    const entry = await readEntry(db);
    expect(entry).toMatchObject({ state: 'queued', attemptsTotal: 1, lastFailureClass: 'retryable', lastFailureCode: 'auth.unavailable' });
    expect((entry.nextAttemptAt as number) > clock.t).toBe(true);
    expect(loss.reports).toEqual([]);
  });
});

describe('after the first loss a pass sends nothing more', () => {
  it('three queued entries: one send is refused, all three pause, none is counted', async () => {
    const { db, server, start } = await world();
    for (const n of [1, 2, 3]) await enqueue(db, SCOPE_A, { id: `entry-${n}`, clientId: `client-${n}`, photoId: `photo-${n}`, draftOriginId: `session-${n}` });
    server.scripted.push({ route: 'create', result: fail(401, 'auth.token_expired') });
    await start().runner.trigger('foreground');
    expect(server.log.length).toBe(1);
    for (const n of [1, 2, 3]) {
      expect(await readEntry(db, SCOPE_A, `entry-${n}`)).toMatchObject({ state: 'paused_signin', pauseReason: 'queued', attemptsTotal: 0 });
    }
  });
});

describe('resume: only after a sign-in, only for the same owner and scope', () => {
  it('a sign-in (session trigger) resumes the entry with the SAME key and body, and it finishes with exactly one observation', async () => {
    const { db, server, tokenRef, start, loss } = await world();
    await enqueue(db);
    server.scripted.push({ route: 'upload', result: fail(401, 'auth.token_expired') });
    const { runner } = start();
    await runner.trigger('foreground');
    expect(await readEntry(db)).toMatchObject({ state: 'paused_signin', pauseReason: 'created', attemptsTotal: 1 });

    tokenRef.value = 'token-synthetic-2';
    await runner.trigger('session');
    expect(await readEntry(db)).toMatchObject({ state: 'done', observationId: 'OBS-SYN-1', attemptsTotal: 3 });
    expect(server.observations).toBe(1);
    expect(server.keys('create')).toEqual([KEYS.create]);
    expect(server.keys('upload')).toEqual([KEYS.upload]);
    expect(server.keys('finalize')).toEqual([KEYS.finalize]);
    expect(server.count('create')).toBe(1); // the create was not sent again
    expect(loss.clears).toBeGreaterThanOrEqual(1);
  });

  it.each(['foreground', 'due'] as const)('a %s trigger with a valid token does NOT resume a paused entry', async reason => {
    const { db, server, tokenRef, start } = await world({ token: null });
    await enqueue(db);
    const { runner } = start();
    await runner.trigger('foreground');
    expect(await readEntry(db)).toMatchObject({ state: 'paused_signin' });
    tokenRef.value = 'token-synthetic';
    await runner.trigger(reason);
    expect(await readEntry(db)).toMatchObject({ state: 'paused_signin', pauseReason: 'queued' });
    expect(server.log).toEqual([]);
  });

  it('a session trigger while there is still no token keeps the request: the next pass with a token resumes', async () => {
    const { db, server, tokenRef, start } = await world({ token: null });
    await enqueue(db);
    const { runner } = start();
    await runner.trigger('session');
    expect(await readEntry(db)).toMatchObject({ state: 'paused_signin' });
    tokenRef.value = 'token-synthetic';
    await runner.trigger('foreground');
    expect(await readEntry(db)).toMatchObject({ state: 'done' });
    expect(server.observations).toBe(1);
  });

  it('a revoked device is asked once per sign-in, never in a loop', async () => {
    const { db, server, start, loss } = await world();
    await enqueue(db);
    server.scripted.push({ route: 'create', result: fail(403, 'auth.device_revoked') });
    server.scripted.push({ route: 'create', result: fail(403, 'auth.device_revoked') });
    const { runner } = start();
    await runner.trigger('foreground');
    await runner.trigger('foreground');
    await runner.trigger('due');
    expect(server.count('create')).toBe(1);
    await runner.trigger('session'); // the worker signs in again: one more send
    expect(server.count('create')).toBe(2);
    await runner.trigger('foreground');
    expect(server.count('create')).toBe(2);
    expect(await readEntry(db)).toMatchObject({ state: 'paused_revoked', pauseReason: 'queued', attemptsTotal: 0 });
    expect(loss.reports).toEqual(['revoked', 'revoked']);
    await runner.trigger('session'); // the device is allowed again: nothing is scripted any more
    expect(await readEntry(db)).toMatchObject({ state: 'done' });
    expect(server.observations).toBe(1);
  });

  it("another user's sign-in neither sees nor resumes the entry, and does not change a byte of it", async () => {
    const { db, server, tokenRef, start } = await world({ token: null });
    await enqueue(db);
    await start().runner.trigger('foreground');
    const before = await readEntry(db);
    expect(before.state).toBe('paused_signin');

    const scopeB: OwnerScope = { ...SCOPE_A, owner: 'subject-synthetic-b' };
    const other = startProcess({ db, server, scope: scopeB, tokenRef: { value: 'token-synthetic-b' } });
    await other.runner.trigger('session');
    await other.runner.trigger('foreground');
    expect(server.log).toEqual([]);
    expect(await readEntry(db)).toEqual(before);
    const listed = await other.repo.listEntries(scopeB);
    expect(listed.status === 'ok' ? listed.value.entries.length + listed.value.outOfScope.length : -1).toBe(0);
    expect(tokenRef.value).toBeNull();

    // The owner comes back: now it resumes and finishes.
    tokenRef.value = 'token-synthetic';
    await start().runner.trigger('session');
    expect(await readEntry(db)).toMatchObject({ state: 'done' });
  });

  it('the same owner in another division does not resume it (it stays paused, resume state kept) until the original scope signs in', async () => {
    const { db, server, tokenRef, start } = await world({ token: null });
    await enqueue(db);
    await start().runner.trigger('foreground');
    const elsewhere: OwnerScope = { owner: SCOPE_A.owner, estateId: ESTATE, divisionId: `${DIVISION}-other` };
    tokenRef.value = 'token-synthetic';
    await start({ scope: elsewhere }).runner.trigger('session');
    expect(server.log).toEqual([]);
    expect(await readEntry(db)).toMatchObject({ state: 'paused_signin', pauseReason: 'queued' });
    await start().runner.trigger('session');
    expect(await readEntry(db)).toMatchObject({ state: 'done' });
    expect(server.observations).toBe(1);
  });
});

describe('a receipt read that is refused pauses the entry and counts nothing', () => {
  it('a step left in flight by a crash, read back with an expired token: paused, attempts unchanged; after sign-in the entry finishes with ONE observation', async () => {
    const { db, server, tokenRef, start, loss } = await world();
    await enqueue(db);
    const killer = newKiller({ atRequest: 'upload' as Route });
    await start({ killer }).runner.trigger('foreground');
    expect(killer.dead).toBe(true);
    const midway = await readEntry(db);

    clock.t += 10 * MINUTE;
    server.scripted.push({ route: 'receipt', result: fail(401, 'auth.token_expired') });
    const second = start();
    await second.runner.trigger('foreground');
    expect(await readEntry(db)).toMatchObject({ state: 'paused_signin', attemptsTotal: midway.attemptsTotal });
    expect(loss.reports).toEqual(['rejected']);

    tokenRef.value = 'token-synthetic-2';
    clock.t += 10 * MINUTE;
    await second.runner.trigger('session');
    clock.t += 10 * MINUTE;
    await second.runner.trigger('foreground');
    expect(await readEntry(db)).toMatchObject({ state: 'done' });
    expect(server.observations).toBe(1);
    expect(server.keys('create')).toEqual([KEYS.create]);
  });
});

describe('the loss holder', () => {
  it('holds one word: set, read, announce, clear; anything else is ignored; it carries no token or claim', () => {
    const seen: Array<string | null> = [];
    const off = subscribeSessionLoss(() => seen.push(getSessionLoss()));
    expect(getSessionLoss()).toBeNull();
    reportSessionLoss('expired');
    reportSessionLoss('expired'); // no second announcement for the same word
    reportSessionLoss('revoked');
    reportSessionLoss('token-synthetic' as never);
    clearSessionLoss();
    clearSessionLoss();
    off();
    reportSessionLoss('rejected');
    expect(seen).toEqual(['expired', 'revoked', null]);
    expect(getSessionLoss()).toBe('rejected');
    expect(JSON.stringify(getSessionLoss())).toBe('"rejected"');
  });

  it('sign-out and reset clear it (D7: only the runner and the auth store do)', () => {
    reportSessionLoss('expired');
    useAuthStore.setState({ signedIn: true });
    useAuthStore.getState().signOut();
    expect(getSessionLoss()).toBeNull();
    reportSessionLoss('revoked');
    useAuthStore.getState().reset();
    expect(getSessionLoss()).toBeNull();
  });
});
