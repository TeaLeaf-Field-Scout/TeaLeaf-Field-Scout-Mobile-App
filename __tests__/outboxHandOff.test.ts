// Native Keychain replaced by a recording fake (same as the other database tests).
jest.mock('react-native-keychain', () => jest.requireActual('../test-utils/fakeKeychain').keychainModule);

import { handOffToOutbox } from '../src/features/outbox/handOff';
import type { HandOffInput } from '../src/features/outbox/handOff';
import { createOutboxPhotos } from '../src/features/outbox/outboxPhotos';
import { OUTBOX_MAX_UNSENT_ENTRIES } from '../src/features/outbox/outboxConfig';
import { sha256Hex } from '../src/features/outbox/sha256';
import { createSqlOutboxRepository } from '../src/features/outbox/sqlOutboxRepository';
import { finalizedOf, findEntryOfDraft, phaseOfEntry, resultOfEntry, retryViaOutbox, submitViaOutbox } from '../src/features/observations/submit/outboxSubmit';
import type { OutboxSubmitDeps } from '../src/features/observations/submit/outboxSubmit';
import { scanOrphanedStagedPhotos } from '../src/services/camera/orphanStagingScan';
import { cleanupSessionPhotos } from '../src/services/camera/photoCleanup';
import { deleteStagedPhotoFile } from '../src/services/camera/photoFiles';
import { SqlDraftStores } from '../src/services/drafts/SqlDraftStores';
import { setDraftStores } from '../src/services/drafts/draftStoreHolder';
import { setPersistenceEnabled } from '../src/services/drafts/persistenceFlag';
import type { DatabaseTransaction, LocalDatabase } from '../src/services/storage/LocalDatabase';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { fakeKeychain } from '../test-utils/fakeKeychain';
import { realDatabase } from '../test-utils/draftDbKit';
import { draftId, makeDraft, photoFile, photoId } from '../test-utils/draftStoreContract';
import {
  clock,
  CLIENT,
  CREATE_BODY,
  enqueue,
  FakeCaptureServer,
  fail,
  HASH,
  IMAGE,
  KEYS,
  readEntry,
  readOperations,
  SCOPE_A,
  startProcess,
  timeoutError,
} from '../test-utils/outboxWorld';

const DRAFT = draftId(1);
const PHOTO = photoId(1, 1);
const FILE = photoFile(1, 1);

beforeEach(() => {
  fakeKeychain.reset();
  clock.t = 1_800_000_000_000;
  setPersistenceEnabled(false);
  setDraftStores(null);
});

/** A database whose transactions fail on a chosen statement, so each step of the hand-off can be made to fail. */
function failingOn(inner: LocalDatabase, pattern: RegExp): LocalDatabase {
  return {
    isConfigured: true,
    open: () => inner.open(),
    close: () => inner.close(),
    execute: (statement, params) => inner.execute(statement, params),
    transaction: work =>
      inner.transaction(tx =>
        work({
          execute: (statement, params) => {
            if (pattern.test(statement)) return Promise.reject(new Error('injected failure'));
            return (tx as DatabaseTransaction).execute(statement, params);
          },
        }),
      ),
  };
}

const bodyJson = JSON.stringify(CREATE_BODY);
const input = (over: Partial<HandOffInput> = {}): HandOffInput => ({
  scope: SCOPE_A,
  entryId: 'entry-1',
  clientId: CLIENT,
  clientImageId: IMAGE,
  photoId: PHOTO,
  draftId: DRAFT,
  bodyJson,
  photoSha256: HASH,
  keys: KEYS,
  createdAt: clock.t,
  ...over,
});

async function setup() {
  const { db } = await realDatabase();
  const stores = new SqlDraftStores(() => db);
  const saved = await stores.draftStore.save(makeDraft(1, 1));
  expect(saved.status).toBe('saved');
  const count = async (sql: string, params: (string | number)[] = []) => Number((await db.execute(sql, params)).rows[0].n);
  const snapshot = async () => ({
    drafts: await count('SELECT count(*) AS n FROM capture_draft WHERE id = ?', [DRAFT]),
    photoOfDraft: await count('SELECT count(*) AS n FROM observation_photo WHERE id = ? AND draft_id = ?', [PHOTO, DRAFT]),
    photoOfEntry: await count('SELECT count(*) AS n FROM observation_photo WHERE id = ? AND observation_id IS NOT NULL', [PHOTO]),
    entries: await count('SELECT count(*) AS n FROM outbox_entry'),
    operations: await count('SELECT count(*) AS n FROM outbox_operation'),
  });
  return { db, stores, snapshot, repo: createSqlOutboxRepository(() => db) };
}

describe('the hand-off transaction', () => {
  it('inserts the entry and its three operations, moves the photo to the entry and deletes the draft, all together', async () => {
    const { db, snapshot, repo } = await setup();
    expect(await snapshot()).toEqual({ drafts: 1, photoOfDraft: 1, photoOfEntry: 0, entries: 0, operations: 0 });

    const result = await handOffToOutbox(repo, input());
    expect(result.status).toBe('ok');
    expect(await snapshot()).toEqual({ drafts: 0, photoOfDraft: 0, photoOfEntry: 1, entries: 1, operations: 3 });

    const photo = (await db.execute('SELECT draft_id, observation_id, file_name FROM observation_photo WHERE id = ?', [PHOTO])).rows[0];
    expect(photo).toEqual({ draft_id: null, observation_id: 'entry-1', file_name: FILE });
    const entry = await readEntry(db);
    expect(entry).toMatchObject({ state: 'queued', photoId: PHOTO, draftOriginId: DRAFT, clientId: CLIENT, attemptsTotal: 0 });
    const operations = await readOperations(db);
    expect(operations.map(o => [o.step, o.idempotencyKey, o.status])).toEqual([
      ['create', KEYS.create, 'pending'],
      ['finalize', KEYS.finalize, 'pending'],
      ['upload', KEYS.upload, 'pending'],
    ]);
    const create = operations.find(o => o.step === 'create');
    expect(create?.bodyJson).toBe(bodyJson); // capturedAt fixed now, saved as is
    expect(create?.bodySha256).toBe(sha256Hex(bodyJson));
    expect(operations.find(o => o.step === 'upload')?.bodySha256).toBe(HASH);
  });

  it.each([
    ['inserting the entry and its operations', /INSERT INTO outbox_operation/],
    ['moving the photo to the entry', /UPDATE observation_photo/],
    ['deleting the draft', /DELETE FROM capture_draft/],
  ])('a failure while %s rolls everything back: the draft and its photo stay as they were', async (_step, pattern) => {
    const { db, snapshot } = await setup();
    const before = await snapshot();
    const repo = createSqlOutboxRepository(() => failingOn(db, pattern));
    const result = await handOffToOutbox(repo, input());
    expect(result.status).toBe('failed');
    expect(await snapshot()).toEqual(before);
    const photo = (await db.execute('SELECT draft_id, observation_id FROM observation_photo WHERE id = ?', [PHOTO])).rows[0];
    expect(photo).toEqual({ draft_id: DRAFT, observation_id: null });
  });

  it('a photo that is not this draft’s refuses the hand-off and changes nothing', async () => {
    const { snapshot, repo } = await setup();
    const before = await snapshot();
    expect((await handOffToOutbox(repo, input({ photoId: 'photo-9-009' }))).status).toBe('failed');
    expect((await handOffToOutbox(repo, input({ draftId: 'draft-0009-zzzz' }))).status).toBe('failed');
    expect(await snapshot()).toEqual(before);
  });

  it('a draft that holds a second photo is refused (nothing may be lost with the draft row)', async () => {
    const { stores, snapshot, repo } = await setup();
    await stores.draftStore.save(makeDraft(1, 2));
    const before = await snapshot();
    expect((await handOffToOutbox(repo, input())).status).toBe('failed');
    expect(await snapshot()).toEqual(before);
  });

  it('the database being unavailable changes nothing and reports unavailable', async () => {
    const result = await handOffToOutbox(createSqlOutboxRepository(() => null), input());
    expect(result).toEqual({ status: 'unavailable' });
  });

  it('with the cap reached the next hand-off is refused and nothing changes', async () => {
    const { db, snapshot, repo } = await setup();
    for (let i = 0; i < OUTBOX_MAX_UNSENT_ENTRIES; i += 1) {
      await enqueue(db, SCOPE_A, { id: `entry-q${i}`, clientId: `client-q${i}`, draftOriginId: `session-q${i}` });
    }
    const before = await snapshot();
    expect(before.entries).toBe(OUTBOX_MAX_UNSENT_ENTRIES);
    const result = await handOffToOutbox(repo, input());
    expect(result).toEqual({ status: 'cap_reached', max: OUTBOX_MAX_UNSENT_ENTRIES });
    expect(await snapshot()).toEqual(before);
  });
});

describe('a full submit through the outbox', () => {
  function depsFor(db: LocalDatabase, server: FakeCaptureServer, fs: FakeCameraFs, over: Partial<OutboxSubmitDeps> = {}) {
    const stores = new SqlDraftStores(() => db);
    setDraftStores({ drafts: stores.draftStore, photos: stores.photoStore });
    const photos = createOutboxPhotos({ getDatabase: () => db, loadFs: () => ({ ok: true, value: fs }) });
    const world = startProcess({ db, server, afterDone: photos.release });
    const handedOff: string[] = [];
    const deps: OutboxSubmitDeps = {
      repo: world.repo,
      trigger: () => world.runner.trigger('manual'),
      retry: id => world.runner.retry(id),
      getSession: () => ({ subject: SCOPE_A.owner, estateId: SCOPE_A.estateId, divisionId: SCOPE_A.divisionId }),
      prepareCreateBody: async () => ({ ok: true, body: CREATE_BODY as never, photo: { sizeBytes: 2048, sha256: HASH } }),
      flushDraft: async () => true,
      draftHandedOff: id => handedOff.push(id),
      uuid: (() => {
        const ids = ['entry-1', CLIENT, IMAGE, KEYS.create, KEYS.upload, KEYS.finalize];
        return () => ids.shift() ?? `extra-${Math.random()}`;
      })(),
      now: () => clock.t,
      pollMs: 5,
      ...over,
    };
    return { deps, handedOff, world };
  }
  const session = { id: DRAFT, photos: { items: [{ id: PHOTO, uri: 'file:///synthetic/photo.jpg' }] } } as never;

  it('one observation; the photo file and its row are deleted after done; the entry stays as local proof', async () => {
    const { db } = await setup();
    const fs = new FakeCameraFs();
    fs.stage(FILE);
    const server = new FakeCaptureServer();
    const { deps, handedOff } = depsFor(db, server, fs);
    const phases: string[] = [];

    const result = await submitViaOutbox(deps, session, phase => phases.push(phase));

    expect(result.kind).toBe('success');
    if (result.kind !== 'success') return;
    expect(phases.every(phase => ['creating', 'uploading', 'finalizing', 'confirming'].includes(phase))).toBe(true); // progress is read from the entry
    expect(result.finalized).toMatchObject({ observationId: 'OBS-SYN-1', revisionId: 'OBSR-SYN-1', clientId: CLIENT, images: [{ clientImageId: IMAGE, imageId: 'IMG-SYN-1' }] });
    expect(handedOff).toEqual([DRAFT]);
    expect(server.observations).toBe(1);
    expect([server.keys('create'), server.keys('upload'), server.keys('finalize')]).toEqual([[KEYS.create], [KEYS.upload], [KEYS.finalize]]);
    // The photo: row gone, file gone. The entry: kept, done.
    expect(Number((await db.execute('SELECT count(*) AS n FROM observation_photo')).rows[0].n)).toBe(0);
    expect(fs.has(FILE)).toBe(false);
    expect(fs.unlinked).toEqual([fs.pathOf(FILE)]);
    expect(await readEntry(db)).toMatchObject({ state: 'done', observationId: 'OBS-SYN-1' });
    expect(Number((await db.execute('SELECT count(*) AS n FROM capture_draft')).rows[0].n)).toBe(0);
  });

  it('the photo stays until the entry is done: a failure keeps the file and the row', async () => {
    const { db } = await setup();
    const fs = new FakeCameraFs();
    fs.stage(FILE);
    const server = new FakeCaptureServer();
    server.scripted.push({ route: 'create', result: timeoutError });
    const { deps } = depsFor(db, server, fs);

    const result = await submitViaOutbox(deps, session, () => undefined);

    expect(result).toMatchObject({ kind: 'saved' }); // kept on the phone, goes on by itself
    expect(fs.has(FILE)).toBe(true);
    expect(Number((await db.execute('SELECT count(*) AS n FROM observation_photo WHERE observation_id = ?', ['entry-1'])).rows[0].n)).toBe(1);
    expect(await readEntry(db)).toMatchObject({ state: 'queued', lastFailureClass: 'retryable', attemptsTotal: 1 });
  });

  it('a definite error is shown as an error; a later press is a manual retry with a fresh key and the same body, and succeeds once', async () => {
    const { db } = await setup();
    const fs = new FakeCameraFs();
    fs.stage(FILE);
    const server = new FakeCaptureServer();
    server.scripted.push({ route: 'create', result: fail(422, 'validation_failed') });
    const { deps } = depsFor(db, server, fs);

    const first = await submitViaOutbox(deps, session, () => undefined);
    expect(first).toMatchObject({ kind: 'error', entryId: 'entry-1', error: { kind: 'fix', messageKey: 'submit.error.rejected', canRetry: true } });
    const rotated = (await readOperations(db)).find(o => o.step === 'create');
    expect(rotated?.idempotencyKey).not.toBe(KEYS.create);

    const second = await retryViaOutbox(deps, 'entry-1', () => undefined);
    expect(second.kind).toBe('success');
    expect(server.keys('create')).toEqual([KEYS.create, rotated?.idempotencyKey]);
    expect(server.observations).toBe(1);
  });

  it('nothing is sent when the signed-in session is gone, when the draft is not saved, or when the body cannot be built', async () => {
    const { db, snapshot } = await setup();
    const before = await snapshot();
    const fs = new FakeCameraFs();
    const server = new FakeCaptureServer();
    const base = depsFor(db, server, fs);

    expect(await submitViaOutbox({ ...base.deps, getSession: () => null }, session, () => undefined)).toMatchObject({ kind: 'error', error: { kind: 'signIn' } });
    expect(await submitViaOutbox({ ...base.deps, flushDraft: async () => false }, session, () => undefined)).toMatchObject({ kind: 'error', error: { messageKey: 'submit.error.draftNotSaved' } });
    expect(
      await submitViaOutbox({ ...base.deps, prepareCreateBody: async () => ({ ok: false, reason: 'noLocation' }) }, session, () => undefined),
    ).toMatchObject({ kind: 'error', error: { kind: 'fix', messageKey: 'submit.error.location' } });
    expect(server.log).toEqual([]);
    expect(await snapshot()).toEqual(before);
    expect(base.handedOff).toEqual([]);
  });

  it('the 11th observation is refused with a clear message and nothing changes', async () => {
    const { db, snapshot } = await setup();
    for (let i = 0; i < OUTBOX_MAX_UNSENT_ENTRIES; i += 1) {
      await enqueue(db, SCOPE_A, { id: `entry-q${i}`, clientId: `client-q${i}`, draftOriginId: `session-q${i}` });
    }
    const before = await snapshot();
    const server = new FakeCaptureServer();
    const { deps, handedOff } = depsFor(db, server, new FakeCameraFs());
    const result = await submitViaOutbox(deps, session, () => undefined);
    expect(result).toMatchObject({ kind: 'error', entryId: null, error: { messageKey: 'submit.error.outboxFull', canRetry: true } });
    expect(await snapshot()).toEqual(before);
    expect(handedOff).toEqual([]);
    expect(server.log).toEqual([]);
  });

  it('coming back to the screen finds the entry of the draft instead of handing it over twice', async () => {
    const { db } = await setup();
    const fs = new FakeCameraFs();
    fs.stage(FILE);
    const server = new FakeCaptureServer();
    server.scripted.push({ route: 'create', result: timeoutError });
    const { deps } = depsFor(db, server, fs);
    await submitViaOutbox(deps, session, () => undefined);

    const found = await findEntryOfDraft(deps, DRAFT);
    expect(found?.id).toBe('entry-1');
    expect(resultOfEntry(found as never)).toEqual({ kind: 'saved', entryId: 'entry-1' });
    expect(await findEntryOfDraft(deps, 'draft-0009-zzzz')).toBeNull();
    // A second hand-off of the same draft fails safely: the photo and the draft are no longer there.
    expect((await submitViaOutbox(deps, session, () => undefined)).kind).toBe('error');
    expect(Number((await db.execute('SELECT count(*) AS n FROM outbox_entry')).rows[0].n)).toBe(1);
  });

  it('maps entries to what the worker sees, and to progress phases', () => {
    expect(['queued', 'creating', 'created', 'uploading', 'uploaded', 'finalizing', 'finalized'].map(s => phaseOfEntry(s as never))).toEqual([
      'creating', 'creating', 'uploading', 'uploading', 'finalizing', 'finalizing', 'confirming',
    ]);
    expect(finalizedOf({ observationId: null } as never)).toBeNull();
  });
});

describe('photo cleanup and the orphan scan leave an outbox photo alone', () => {
  async function handedOffWorld() {
    const world = await setup();
    const fs = new FakeCameraFs();
    fs.stage(FILE);
    setPersistenceEnabled(true);
    setDraftStores({ drafts: world.stores.draftStore, photos: world.stores.photoStore });
    expect((await handOffToOutbox(world.repo, input())).status).toBe('ok');
    return { ...world, fs };
  }

  it('draft-aware cleanup (session end, remove, retake, sign-out) keeps the file', async () => {
    const { fs } = await handedOffWorld();
    expect(await deleteStagedPhotoFile(fs, fs.uriOf(FILE))).toBe(false);
    const cleaned = await cleanupSessionPhotos([{ id: 'photo-a', uri: fs.uriOf(FILE) }], { loadFs: () => ({ ok: true, value: fs }) });
    expect(cleaned.filesRemoved).toBe(0);
    expect(fs.has(FILE)).toBe(true);
    expect(fs.unlinked).toEqual([]);
  });

  it('discarding the old draft id removes nothing (the draft no longer owns the photo)', async () => {
    const { stores, db, fs } = await handedOffWorld();
    const outcome = await stores.draftStore.discard(DRAFT);
    expect(outcome).toEqual({ status: 'saved', removedFiles: [] });
    expect(fs.has(FILE)).toBe(true);
    expect(Number((await db.execute('SELECT count(*) AS n FROM observation_photo WHERE observation_id = ?', ['entry-1'])).rows[0].n)).toBe(1);
  });

  it('a late autosave of the old draft cannot take the photo back (its row keeps its owner)', async () => {
    const { stores, db } = await handedOffWorld();
    await stores.draftStore.save(makeDraft(1, 1)); // the ghost save the autosave `handedOff` guard prevents
    const photo = (await db.execute('SELECT draft_id, observation_id FROM observation_photo WHERE id = ?', [PHOTO])).rows[0];
    expect(photo).toEqual({ draft_id: null, observation_id: 'entry-1' });
  });

  it('the orphan scan does not report the file, and still reports a file nothing references', async () => {
    const { stores, fs } = await handedOffWorld();
    fs.stage('ph_9_9.jpg');
    const referenced = await stores.photoStore.referencedFiles();
    expect(referenced).toEqual({ status: 'ok', value: [FILE] });
    const result = await scanOrphanedStagedPhotos({
      listStaging: async () => [FILE, 'ph_9_9.jpg'].map(name => ({ name, size: 100_000, isFile: true })),
      activePhotoUris: () => [],
      referencedNames: async () => new Set(referenced.status === 'ok' ? referenced.value : []),
      activity: () => ({ inFlight: false, epoch: 0 }),
      now: () => 1_900_000_000_000,
      minAgeMs: 0,
    });
    expect(result.kind).toBe('scanned');
    if (result.kind !== 'scanned') return;
    expect(result.orphans.map(o => o.name)).toEqual(['ph_9_9.jpg']);
  });

  it('only the done rule removes it: not before done, and the release is idempotent', async () => {
    const { db, fs } = await handedOffWorld();
    const photos = createOutboxPhotos({ getDatabase: () => db, loadFs: () => ({ ok: true, value: fs }) });
    const entry = await readEntry(db);
    expect(await photos.release(entry)).toBe('nothing'); // queued: kept
    expect(fs.has(FILE)).toBe(true);
    const done = { ...entry, state: 'done' as const };
    expect(await photos.release(done)).toBe('released');
    expect(fs.has(FILE)).toBe(false);
    expect(await photos.release(done)).toBe('nothing');
    expect(await readEntry(db)).toMatchObject({ id: 'entry-1' }); // the entry row is kept
  });

  it('the photo uri the runner needs comes from the row owned by the entry', async () => {
    const { db, fs } = await handedOffWorld();
    const photos = createOutboxPhotos({ getDatabase: () => db, loadFs: () => ({ ok: true, value: fs }) });
    expect(photos.resolve(PHOTO)).toBeNull();
    await photos.warm([await readEntry(db)]);
    expect(photos.resolve(PHOTO)).toBe(fs.uriOf(FILE));
    // An entry that does not own a photo row with that id gets no uri.
    await photos.warm([{ ...(await readEntry(db)), id: 'entry-other', photoId: 'photo-7-007' }]);
    expect(photos.resolve('photo-7-007')).toBeNull();
  });
});

describe('a state conflict (409) answered mid-step: the receipt is read first, never a second observation', () => {
  async function runWith(scriptRoute: 'create' | 'upload' | 'finalize', code: string, before?: (server: FakeCaptureServer) => Promise<void>) {
    const { db } = await realDatabase();
    await enqueue(db);
    const server = new FakeCaptureServer();
    if (before) await before(server);
    server.scripted.push({ route: scriptRoute, result: fail(409, code) });
    const world = startProcess({ db, server });
    await world.runner.trigger('foreground');
    return { db, server, world };
  }
  const put = (server: FakeCaptureServer, route: 'create' | 'upload' | 'finalize') =>
    server.request(
      route === 'create'
        ? { method: 'PUT', path: `/api/v1/pending-submissions/${CLIENT}`, body: CREATE_BODY, idempotencyKey: KEYS.create }
        : route === 'upload'
          ? { method: 'PUT', path: `/api/v1/pending-submissions/${CLIENT}/images/${IMAGE}`, idempotencyKey: KEYS.upload, headers: { 'X-Generation': '1' } }
          : { method: 'POST', path: `/api/v1/pending-submissions/${CLIENT}/finalize`, body: {}, idempotencyKey: KEYS.finalize },
    );

  it('during create: the server already holds the submission, so the runner reads the receipt and goes on without a second create', async () => {
    const { db, server } = await runWith('create', 'submission_generation_stale', async s => {
      await put(s, 'create'); // an earlier process created it; its answer was lost
    });
    expect(server.log.map(l => l.route).slice(1, 3)).toEqual(['create', 'receipt']); // the 409 answer, then the receipt read
    expect(await readEntry(db)).toMatchObject({ state: 'done', observationId: 'OBS-SYN-1' });
    expect(server.observations).toBe(1);
    expect(server.keys('create')).toEqual([KEYS.create]);
    expect(server.submission(CLIENT)?.finalized).toBe(true);
  });

  it('during create: the server never saw it (receipt 404), so the saved create is sent again with the same key and body', async () => {
    const { db, server } = await runWith('create', 'submission_generation_stale');
    expect(await readEntry(db)).toMatchObject({ state: 'done' });
    expect(server.observations).toBe(1);
    expect(server.keys('create')).toEqual([KEYS.create]);
    expect(server.count('create')).toBe(2);
    expect(server.log.filter(l => l.route === 'create').every(l => JSON.stringify(l.body) === JSON.stringify(CREATE_BODY))).toBe(true);
  });

  it('during upload: the receipt shows the image still declared, so the upload is sent again, then finalize once', async () => {
    const { db, server } = await runWith('upload', 'submission_generation_stale');
    // (the service also reads the receipt after each accepted step; only the sends are compared)
    expect(server.log.map(l => l.route).filter(r => r !== 'receipt')).toEqual(['create', 'upload', 'upload', 'finalize']);
    expect(server.log.map(l => l.route).slice(0, 3)).toEqual(['create', 'upload', 'receipt']); // the receipt is read right after the 409
    expect(await readEntry(db)).toMatchObject({ state: 'done' });
    expect(server.observations).toBe(1);
    expect(server.keys('upload')).toEqual([KEYS.upload]);
  });

  it('during upload: the receipt shows the image already validated, so nothing is uploaded again', async () => {
    // An earlier process created the submission and the server validated the photo; the answer to the runner's upload is a 409.
    const { db, server } = await runWith('upload', 'submission_version_conflict', async s => {
      await put(s, 'create');
      await put(s, 'upload');
    });
    expect(server.count('upload')).toBe(2); // the earlier one and the 409 answer: no third
    expect(await readEntry(db)).toMatchObject({ state: 'done' });
    expect(server.observations).toBe(1);
    expect(server.keys('finalize')).toEqual([KEYS.finalize]);
  });

  it('during finalize: the server had not finalized, so finalize is sent again with the same key, once', async () => {
    const { db, server } = await runWith('finalize', 'submission_version_conflict');
    expect(await readEntry(db)).toMatchObject({ state: 'done', observationId: 'OBS-SYN-1' });
    expect(server.observations).toBe(1);
    expect(server.keys('finalize')).toEqual([KEYS.finalize]);
  });

  it('during finalize: the server already finalized, so the receipt settles it and finalize is not repeated', async () => {
    // The server processed the finalize, but the client is told 409 (the request raced real work).
    const { db } = await realDatabase();
    await enqueue(db);
    const server = new FakeCaptureServer();
    server.lateScripted.push({ route: 'finalize', result: fail(409, 'submission_already_finalized') });
    await startProcess({ db, server }).runner.trigger('foreground');
    expect(await readEntry(db)).toMatchObject({ state: 'done', observationId: 'OBS-SYN-1', imageIds: ['IMG-SYN-1'] });
    expect(server.observations).toBe(1);
    expect(server.count('finalize')).toBe(1); // not sent again: the receipt settled it
    expect(server.log.slice(-2).map(l => l.route)).toEqual(['finalize', 'receipt']);
  });

  it.each([
    ['expired', 'submission_expired'],
    ['quarantined', 'submission_quarantined'],
  ] as const)('a 409 on a %s submission stops for attention: nothing more is sent and no observation exists', async (state, code) => {
    const { db, server } = await runWith('create', code, async s => {
      await put(s, 'create');
      s.forceState = state;
    });
    expect(await readEntry(db)).toMatchObject({ state: 'conflict', lastFailureClass: 'stateConflict', lastFailureCode: code });
    expect(server.observations).toBe(0);
    expect(server.count('upload') + server.count('finalize')).toBe(0);
  });
});
