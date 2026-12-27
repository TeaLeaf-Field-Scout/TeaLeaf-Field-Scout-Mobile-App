import { OUTBOX_REPOSITORY_METHODS } from '../src/features/outbox/outboxTypes';
import type { NewEntry, NewOperation, OutboxRepository, OwnerScope } from '../src/features/outbox/outboxTypes';
import { createOutboxRunner } from '../src/features/outbox/outboxRunner';
import type { OutboxRunner } from '../src/features/outbox/outboxRunner';
import { createSqlOperationStore } from '../src/features/outbox/sqlOperationStore';
import type { SqlOperationStore } from '../src/features/outbox/sqlOperationStore';
import { sha256Hex } from '../src/features/outbox/sha256';
import { createSqlOutboxRepository } from '../src/features/outbox/sqlOutboxRepository';
import { classifyFailure } from '../src/services/api/apiErrors';
import { createCaptureService } from '../src/services/api/captureService';
import type { LocalDatabase } from '../src/services/storage/LocalDatabase';

/**
 * Test world for the outbox runner (slice O3). TESTS ONLY, synthetic values only.
 * - `FakeCaptureServer`: an idempotent Capture service (create, upload, finalize, receipt) that counts observations and records every
 *   idempotency key it sees.
 * - `killableRepo`: a repository wrapper that "kills the process" at a chosen call: the call and every later one throw `Killed`.
 * - `startProcess`: a fresh store, service and runner over the SAME database, like an app start.
 */
export const ESTATE = 'estate-synthetic-1';
export const DIVISION = 'division-synthetic-1';
export const SCOPE_A: OwnerScope = { owner: 'subject-synthetic-a', estateId: ESTATE, divisionId: DIVISION };
export const HASH = 'cd'.repeat(32);
export const CLIENT = 'client-synthetic-1';
export const IMAGE = 'image-synthetic-1';
export const KEYS = { create: 'key-create-1', upload: 'key-upload-1', finalize: 'key-finalize-1' } as const;

export type Route = 'create' | 'upload' | 'finalize' | 'receipt';
type Result = { ok: true; status: number; data: unknown } | { ok: false; failure: ReturnType<typeof classifyFailure> | { class: string; code: string } };

export const fail = (status: number, code: string): Result => ({ ok: false, failure: classifyFailure(status, { code }, {}) });
export const networkError: Result = { ok: false, failure: { class: 'retryable', code: 'network_error' } };
export const timeoutError: Result = { ok: false, failure: { class: 'retryable', code: 'timeout' } };

interface Sub {
  clientId: string;
  clientImageId: string;
  sizeBytes: number;
  sha256: string;
  imageStatus: 'declared' | 'validated';
  finalized: boolean;
  observationId: string | null;
}

export class FakeCaptureServer {
  readonly log: Array<{ route: Route; key: string | null; body?: unknown }> = [];
  observations = 0;
  /** After the server PROCESSED this route, answer with a network error (the answer is lost). */
  lostAnswer: { route: Route; remaining: number } | null = null;
  /** Answers returned INSTEAD of processing (the request is counted but changes nothing). */
  scripted: Array<{ route: Route; result: Result }> = [];
  /** Answers returned AFTER the server processed the request normally (for example a 409 that raced the real work). */
  lateScripted: Array<{ route: Route; result: Result }> = [];
  /** A receipt state the server reports whatever it holds (for example `expired` or `quarantined`). */
  forceState: 'expired' | 'quarantined' | null = null;
  /** Called with the route before the server looks at the request (a kill point). */
  onRequest: ((route: Route) => void) | null = null;
  private subs = new Map<string, Sub>();
  private replays = new Map<string, { status: number; data: unknown }>();

  count = (route: Route) => this.log.filter(l => l.route === route).length;
  keys = (route: Route) => [...new Set(this.log.filter(l => l.route === route && l.key !== null).map(l => l.key as string))];
  submission = (clientId: string) => this.subs.get(clientId);

  private receipt(sub: Sub) {
    return {
      clientId: sub.clientId,
      state: this.forceState ?? (sub.finalized ? 'finalized' : 'evidence_pending'),
      generation: 1,
      submissionVersion: 1,
      manifestVersion: 1,
      estateId: ESTATE,
      divisionId: DIVISION,
      images: [{ clientImageId: sub.clientImageId, status: sub.imageStatus, imageId: sub.finalized ? 'IMG-SYN-1' : null }],
      expiresAt: '2027-01-05T00:00:00.000Z',
      restartAllowed: false,
      observationId: sub.observationId,
      revisionId: sub.observationId ? 'OBSR-SYN-1' : null,
    };
  }

  private routeOf(req: { method: string; path: string }): Route {
    if (req.path.endsWith('/finalize')) return 'finalize';
    if (req.path.includes('/images/')) return 'upload';
    return req.method === 'GET' ? 'receipt' : 'create';
  }

  async request(req: { method: string; path: string; body?: unknown; idempotencyKey?: string; headers?: Record<string, string> }): Promise<Result> {
    const route = this.routeOf(req);
    this.log.push({ route, key: req.idempotencyKey ?? null, body: req.body });
    this.onRequest?.(route);
    const scripted = this.scripted.findIndex(s => s.route === route);
    if (scripted >= 0) return this.scripted.splice(scripted, 1)[0].result;
    const result = this.process(route, req);
    const late = this.lateScripted.findIndex(s => s.route === route);
    if (late >= 0) return this.lateScripted.splice(late, 1)[0].result; // processed by the server, but the client is told something else
    if (this.lostAnswer && this.lostAnswer.route === route && this.lostAnswer.remaining > 0) {
      this.lostAnswer.remaining -= 1;
      return networkError;
    }
    return result;
  }

  private process(route: Route, req: { path: string; body?: unknown; idempotencyKey?: string; headers?: Record<string, string> }): Result {
    const parts = req.path.split('/');
    const clientId = parts[4];
    const replayKey = `${route}|${req.idempotencyKey}`;
    if (route === 'receipt') {
      const sub = this.subs.get(clientId);
      return sub ? { ok: true, status: 200, data: this.receipt(sub) } : fail(404, 'not_found');
    }
    const replay = this.replays.get(replayKey);
    if (route === 'create') {
      if (replay) return { ok: true, ...replay };
      let sub = this.subs.get(clientId);
      let status = 200;
      if (!sub) {
        const image = (req.body as { images: Array<{ clientImageId: string; sizeBytes: number; sha256: string }> }).images[0];
        sub = { clientId, clientImageId: image.clientImageId, sizeBytes: image.sizeBytes, sha256: image.sha256, imageStatus: 'declared', finalized: false, observationId: null };
        this.subs.set(clientId, sub);
        status = 201;
      }
      const stored = { status, data: this.receipt(sub) };
      this.replays.set(replayKey, stored);
      return { ok: true, ...stored };
    }
    const sub = this.subs.get(clientId);
    if (!sub) return fail(404, 'not_found');
    if (route === 'upload') {
      if (replay) return { ok: true, ...replay };
      if (req.headers?.['X-Generation'] !== '1') return fail(409, 'submission_generation_stale');
      sub.imageStatus = 'validated';
      const stored = { status: 200, data: { clientImageId: sub.clientImageId, status: 'validated', sizeBytes: sub.sizeBytes, sha256: sub.sha256, generation: 1, manifestVersion: 1 } };
      this.replays.set(replayKey, stored);
      return { ok: true, ...stored };
    }
    // finalize
    if (replay) return { ok: true, ...replay, status: 200 };
    if (sub.finalized) return fail(409, 'submission_already_finalized');
    if (sub.imageStatus !== 'validated') return fail(422, 'submission_incomplete');
    this.observations += 1;
    sub.finalized = true;
    sub.observationId = `OBS-SYN-${this.observations}`;
    const stored = {
      status: 201,
      data: { observationId: sub.observationId, revisionId: 'OBSR-SYN-1', revisionNumber: 1, state: 'finalized', submittedAt: '2026-12-20T11:30:00.000Z', images: [{ clientImageId: sub.clientImageId, imageId: 'IMG-SYN-1' }] },
    };
    this.replays.set(replayKey, stored);
    return { ok: true, ...stored };
  }
}

export class Killed extends Error {
  constructor() {
    super('killed');
    Object.setPrototypeOf(this, Killed.prototype);
  }
}

export interface Killer {
  /** Kill when this repository method (and step, for beginSend and recordResult) is called. */
  at: { method: (typeof OUTBOX_REPOSITORY_METHODS)[number]; step?: string } | null;
  /** Kill when the client is about to send this route (the request never reaches the server). */
  atRequest: Route | null;
  dead: boolean;
}

export const newKiller = (over: Partial<Killer> = {}): Killer => ({ at: null, atRequest: null, dead: false, ...over });

export function killableRepo(repo: OutboxRepository, killer: Killer): OutboxRepository {
  const wrapped: Record<string, unknown> = {};
  for (const name of OUTBOX_REPOSITORY_METHODS) {
    wrapped[name] = async (...args: unknown[]) => {
      if (killer.dead) throw new Killed();
      const step = name === 'beginSend' || name === 'recordResult' ? (args[2] as string) : undefined;
      if (killer.at && killer.at.method === name && (killer.at.step === undefined || killer.at.step === step)) {
        killer.dead = true;
        throw new Killed();
      }
      return (repo as unknown as Record<string, (...a: unknown[]) => unknown>)[name](...args);
    };
  }
  return wrapped as unknown as OutboxRepository;
}

export const clock = { t: 1_800_000_000_000 };

export interface ProcessOptions {
  db: LocalDatabase;
  server: FakeCaptureServer;
  killer?: Killer;
  token?: string | null;
  scope?: OwnerScope;
  random?: () => number;
  /** Slice O4: what runs once an entry is done (the photo release). */
  afterDone?: Parameters<typeof createOutboxRunner>[0]['afterDone'];
  /** O5: a token that a test can change between passes (it wins over `token`). */
  tokenRef?: { value: string | null };
  /** O5: records what the runner reports (one word each; never a token). */
  loss?: { reports: string[]; clears: number };
}

export interface World {
  repo: OutboxRepository;
  store: SqlOperationStore;
  runner: OutboxRunner;
  timers: Array<{ ms: number }>;
}

let uuidCounter = 0;
export const nextUuid = () => `uuid-synthetic-${++uuidCounter}`;

/** One "app start": new store, service and runner over the same database. */
export function startProcess(options: ProcessOptions): World {
  const killer = options.killer ?? newKiller();
  const scope = options.scope ?? SCOPE_A;
  const repo = killableRepo(createSqlOutboxRepository(() => options.db), killer);
  const store = createSqlOperationStore({ repo, getScope: () => scope, now: () => clock.t, uuid: nextUuid, resolvePhotoUri: () => 'file:///synthetic/photo.jpg' });
  const fs = {
    privateRoot: '/p',
    exists: async () => true,
    size: async () => 2048,
    readBase64: async () => '/9j/',
    sha256: async () => HASH,
  };
  // The kill point "the request never reaches the server": this process dies as the client sends that route.
  options.server.onRequest = route => {
    if (killer.atRequest === route && !killer.dead) {
      killer.dead = true;
      throw new Killed();
    }
  };
  const client = {
    request: async (req: Parameters<FakeCaptureServer['request']>[0]) => {
      if (killer.dead) throw new Killed();
      return options.server.request(req);
    },
  };
  const service = createCaptureService({
    client: client as never,
    loadFs: () => ({ ok: true as const, value: fs as never }),
    store,
    uuid: nextUuid,
    sleep: async () => undefined,
    now: () => new Date(clock.t),
  });
  const timers: Array<{ ms: number }> = [];
  const token = options.token === undefined ? 'token-synthetic' : options.token;
  const runner = createOutboxRunner({
    repo,
    store,
    service,
    getSession: () => ({ subject: scope.owner, estateId: scope.estateId, divisionId: scope.divisionId }),
    accessToken: () => (options.tokenRef ? options.tokenRef.value : token),
    now: () => clock.t,
    random: options.random ?? (() => 0.5),
    ...(options.afterDone ? { afterDone: options.afterDone } : {}),
    ...(options.loss
      ? {
          reportLoss: (reason: string) => {
            options.loss?.reports.push(reason);
          },
          clearLoss: () => {
            if (options.loss) options.loss.clears += 1;
          },
        }
      : {}),
    setTimer: (_callback, ms) => {
      timers.push({ ms });
      return timers.length;
    },
    clearTimer: () => undefined,
  });
  return { repo, store, runner, timers };
}

/** The saved create body of the world: canonical JSON, so what is saved equals what is sent. */
export const CREATE_BODY = { images: [{ clientImageId: IMAGE, contentType: 'image/jpeg', sizeBytes: 2048, sha256: HASH }], capturedAt: '2026-12-20T11:11:05.000Z' };

export function entryInput(over: Partial<NewEntry> = {}): { entry: NewEntry; operations: NewOperation[] } {
  const bodyJson = JSON.stringify(CREATE_BODY);
  const entry: NewEntry = { id: 'entry-1', clientId: CLIENT, clientImageId: IMAGE, photoId: 'photo-1', draftOriginId: 'session-1', createdAt: clock.t, ...over };
  return {
    entry,
    operations: [
      { step: 'create', idempotencyKey: KEYS.create, bodyJson, bodySha256: sha256Hex(bodyJson) },
      { step: 'upload', idempotencyKey: KEYS.upload, bodyJson: null, bodySha256: HASH },
      { step: 'finalize', idempotencyKey: KEYS.finalize, bodyJson: null, bodySha256: null },
    ],
  };
}

export async function enqueue(db: LocalDatabase, scope: OwnerScope = SCOPE_A, over: Partial<NewEntry> = {}) {
  const repo = createSqlOutboxRepository(() => db);
  const { entry, operations } = entryInput(over);
  const outcome = await repo.enqueue(scope, entry, operations);
  if (outcome.status !== 'ok') throw new Error(`enqueue failed: ${outcome.status}`);
  return outcome.value;
}

export async function readEntry(db: LocalDatabase, scope: OwnerScope = SCOPE_A, id = 'entry-1') {
  const outcome = await createSqlOutboxRepository(() => db).getEntry(scope, id);
  if (outcome.status !== 'ok') throw new Error(`read failed: ${outcome.status}`);
  return outcome.value;
}

export async function readOperations(db: LocalDatabase, scope: OwnerScope = SCOPE_A, id = 'entry-1') {
  const outcome = await createSqlOutboxRepository(() => db).getOperations(scope, id);
  if (outcome.status !== 'ok') throw new Error(`read failed: ${outcome.status}`);
  return outcome.value;
}
