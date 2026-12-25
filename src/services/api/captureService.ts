/**
 * Capture API service, mobile P0 slices 3-5: create the pending submission (route 1), read its receipt (route 5), upload the one photo
 * (route 3) and finalize (route 4). NO outbox, NO persistence, NO background transfer: the state below is IN MEMORY ONLY (the persistent outbox is
 * slice 6) and is lost when the app closes.
 *
 * IDEMPOTENCY (owner-accepted design)
 * - One `PendingOperation` per capture session id: `clientId`, `clientImageId`, the `Idempotency-Key` (a fresh `randomUuid()`) and the
 *   built body. Asking again for the SAME operation re-sends the SAME key and the SAME body (a retry).
 * - After a DEFINITE client error (`failure.class === 'definite'`) the key is replaced by a fresh one and the body is rebuilt on the
 *   next call (the `clientId` stays: a definite refusal creates nothing). Every other class (network, timeout, 5xx, auth, state
 *   conflict, generic) keeps the key. A `stateConflict` is never retried here: the caller reads the receipt (route 5) first.
 * - Create is never retried automatically: every send is one explicit call. Only the upload has a small bounded retry (below).
 *
 * UPLOAD (slice 4, route 3): `uploadPhoto` sends the one staged JPEG as a raw file body after a successful create, with the SAME rules:
 * one in-memory upload operation per (clientId, clientImageId, generation, manifestVersion) keeps its `Idempotency-Key`; a retry of the
 * same operation reuses it; a DEFINITE failure rotates it (the backend keeps a failed key reserved until its 120 s lease ends). At most
 * `UPLOAD_MAX_ATTEMPTS` sends per call, only for the `retryable` class, waiting `Retry-After` (never more than `MAX_RETRY_WAIT_MS`).
 * A `stateConflict` is NEVER retried: the receipt is read instead. Nothing is checked on the network before `precheckUpload` passes.
 * The file is only READ (exists, size, three bytes, SHA-256): never deleted, moved or written, whatever the outcome.
 *
 * PHOTO FACTS: size and SHA-256 come from the camera file wrapper. `RNFS.hash('sha256')` is UNVERIFIED on a device; when it is missing
 * or fails the answer is the typed `hash_unavailable`. There is no JS hashing and no dependency.
 *
 * Nothing here logs. Failures carry fixed values only; the token never leaves the transport.
 */
import { getSession } from '../../features/auth/sessionPort';
import type { CaptureSession } from '../../features/observations/capture/session';
import { randomUuid } from '../../utils/randomUuid';
import { loadCameraFs } from '../camera/loadCameraFs';
import type { CameraFs } from '../camera/cameraFs';
import type { NativeLoad } from '../camera/loadCameraNative';
import { apiClient } from './apiClient';
import type { ApiClient } from './apiClient';
import type { ApiFailure } from './apiErrors';
import { PHOTO_CONTENT_TYPE, buildCreateBody } from './pendingSubmissionRequest';
import type { BuildFailure, CreateRequestBody } from './pendingSubmissionRequest';
import { parseReceipt } from './receipt';
import type { Receipt } from './receipt';
import { parseFinalizeAnswer } from './finalizeAnswer';
import type { FinalizedState } from './finalizeAnswer';
import { createInMemoryOperationStore } from './operationStore';
import type { FinalizeOperation, OperationStep, OperationStore, StepResult } from './operationStore';
import { precheckUpload } from './uploadPrecheck';
import type { PrecheckFailure } from './uploadPrecheck';

export const PENDING_PATH = '/api/v1/pending-submissions';

export interface PendingOperation {
  readonly sessionId: string;
  readonly clientId: string;
  readonly clientImageId: string;
  idempotencyKey: string;
  /** The exact body that was built; null after a definite failure (rebuilt on the next call). */
  body: CreateRequestBody | null;
  /** The photo the manifest declares (set with `body`): its file uri, size and SHA-256. Slice 4 uploads exactly this. */
  photo: { uri: string; sizeBytes: number; sha256: string } | null;
}

/** What slice 5 (finalize) needs after a verified upload, kept in memory. */
export interface UploadedState {
  clientId: string;
  clientImageId: string;
  generation: number;
  manifestVersion: number;
  submissionVersion: number;
  state: Receipt['state'];
  images: Receipt['images'];
  /** True when every declared image shows `validated` and the state is `evidence_pending`. */
  readyToFinalize: boolean;
}

export const UPLOAD_MAX_ATTEMPTS = 3;
export const UPLOAD_TIMEOUT_MS = 120_000;
export const MAX_RETRY_WAIT_MS = 30_000;
const BACKOFF_MS = [1_000, 2_000, 4_000];

export const FINALIZE_MAX_ATTEMPTS = 3;
export const FINALIZE_TIMEOUT_MS = 30_000;

export type FinalizeLocalFailure = 'noCreate' | 'notReady' | 'answer_inconsistent' | 'receipt_inconsistent';

export type FinalizeOutcome =
  | {
      ok: true;
      /** The HTTP status of the finalize answer (201 first, 200 replay); null when recovered from the receipt. */
      status: number | null;
      finalized: FinalizedState;
      /** `confirmed`: the receipt shows the same finalized ids. `unavailable`: the 2xx stands, the receipt could not be read. */
      receiptCheck: 'confirmed' | 'unavailable';
      attempts: number;
    }
  | { ok: false; kind: 'local'; reason: FinalizeLocalFailure }
  | { ok: false; kind: 'api'; failure: ApiFailure; attempts: number; receipt?: Receipt; receiptFailure?: ApiFailure };

export type UploadLocalFailure = PrecheckFailure | 'noCreate' | 'answer_inconsistent' | 'receipt_inconsistent';

export type UploadOutcome =
  | { ok: true; status: number; receipt: Receipt; uploaded: UploadedState; attempts: number }
  | { ok: false; kind: 'local'; reason: UploadLocalFailure }
  | { ok: false; kind: 'api'; failure: ApiFailure; attempts: number; receipt?: Receipt }
  /** The photo was accepted, but the receipt could not be read afterwards. */
  | { ok: false; kind: 'receipt'; failure: ApiFailure };

/** What slice 4 (upload) needs from the create answer, kept in memory. */
export interface CreatedState {
  clientId: string;
  clientImageId: string;
  generation: number;
  manifestVersion: number;
  submissionVersion: number;
  expiresAt: string | null;
  state: Receipt['state'];
  images: Receipt['images'];
}

export type LocalFailure = BuildFailure | 'hash_unavailable' | 'photo_unreadable' | 'noCreate';

export type CreateOutcome =
  | { ok: true; status: number; receipt: Receipt; created: CreatedState; operation: PendingOperation }
  | { ok: false; kind: 'local'; reason: LocalFailure }
  | { ok: false; kind: 'api'; failure: ApiFailure; operation: PendingOperation };

export type ReceiptOutcome =
  | { ok: true; status: number; receipt: Receipt }
  | { ok: false; failure: ApiFailure };

export interface CaptureServiceDeps {
  client?: ApiClient;
  loadFs?: () => NativeLoad<CameraFs>;
  getScope?: () => { estateId: string; divisionId: string } | null;
  now?: () => Date;
  uuid?: () => string;
  /** Waits between upload attempts (tests pass a fake). */
  sleep?: (ms: number) => Promise<void>;
  /** Where the operations and their answers are kept between steps. The default is in memory (the O2 seam; O3 adds a persistent one). */
  store?: OperationStore;
}

const BAD_RESPONSE: ApiFailure = { class: 'generic', code: 'bad_response' };

/**
 * A finalized receipt with every id present is the source of truth for "finalized". Module level (slice O3) so the outbox runner
 * reuses the SAME lost-answer rule as `finalizeSubmission`.
 */
export function fromReceipt(clientId: string, receipt: Receipt): FinalizedState | null {
  if (receipt.state !== 'finalized' || receipt.observationId === null || receipt.revisionId === null || receipt.images.length === 0) return null;
  const images: FinalizedState['images'] = [];
  for (const image of receipt.images) {
    if (image.imageId === null) return null;
    images.push({ clientImageId: image.clientImageId, imageId: image.imageId });
  }
  return { clientId, state: 'finalized', observationId: receipt.observationId, revisionId: receipt.revisionId, revisionNumber: null, submittedAt: null, images, source: 'receipt' };
}

/** Failures after which the answer may have been lost: the finalize may have committed. Module level since slice O3. */
export const isAmbiguous = (f: ApiFailure) =>
  f.code === 'network_error' || f.code === 'timeout' || f.code === 'request_in_progress' || (f.status !== undefined && f.status >= 500);

/** `file:///data/x.jpg` becomes `/data/x.jpg`. */
const toPath = (uri: string) => (uri.startsWith('file://') ? uri.slice('file://'.length) : uri);

export function createCaptureService(deps: CaptureServiceDeps = {}) {
  const client = () => deps.client ?? apiClient;
  const loadFs = deps.loadFs ?? loadCameraFs;
  const getScope =
    deps.getScope ??
    (() => {
      const s = getSession();
      return s ? { estateId: s.estateId, divisionId: s.divisionId } : null;
    });
  const now = deps.now ?? (() => new Date());
  const uuid = deps.uuid ?? randomUuid;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));

  const store: OperationStore = deps.store ?? createInMemoryOperationStore();

  /** The write-ahead and result hooks of the store (no-ops in memory). */
  const before = (step: OperationStep, clientId: string, idempotencyKey: string, body: unknown, bodySha256: string | null) =>
    store.beforeSend(step, { clientId, idempotencyKey, bodyJson: body === null || body === undefined ? null : JSON.stringify(body), bodySha256 });
  const after = (step: OperationStep, clientId: string, result: StepResult) => store.afterResponse(step, clientId, result);
  const resultOf = (failure: ApiFailure): StepResult => (failure.class === 'definite' ? 'rotate' : 'retry');

  async function photoFacts(
    session: Pick<CaptureSession, 'photos'>,
    clientImageId: string,
  ): Promise<{ ok: true; facts: { clientImageId: string; sizeBytes: number; sha256: string } } | { ok: false; reason: LocalFailure }> {
    const photo = session.photos.items[0];
    const loaded = loadFs();
    if (!photo || !loaded.ok) return { ok: false, reason: 'photo_unreadable' };
    const fs = loaded.value;
    const path = toPath(photo.uri);
    let sizeBytes: number;
    try {
      sizeBytes = await fs.size(path);
    } catch {
      return { ok: false, reason: 'photo_unreadable' };
    }
    if (typeof fs.sha256 !== 'function') return { ok: false, reason: 'hash_unavailable' };
    let sha256: string;
    try {
      sha256 = String(await fs.sha256(path)).toLowerCase();
    } catch {
      return { ok: false, reason: 'hash_unavailable' };
    }
    if (!/^[0-9a-f]{64}$/.test(sha256)) return { ok: false, reason: 'hash_unavailable' };
    return { ok: true, facts: { clientImageId, sizeBytes, sha256 } };
  }

  /** Creates the pending submission (route 1). Calling it again for the same session is a retry of the same operation. */
  async function createPendingSubmission(
    session: Pick<CaptureSession, 'id' | 'locationEvidence' | 'photos' | 'details'>,
  ): Promise<CreateOutcome> {
    let operation = store.getOperation(session.id);
    if (!operation) {
      operation = { sessionId: session.id, clientId: uuid(), clientImageId: uuid(), idempotencyKey: uuid(), body: null, photo: null };
      store.setOperation(operation);
    }
    if (operation.body === null) {
      const facts = await photoFacts(session, operation.clientImageId);
      if (!facts.ok) return { ok: false, kind: 'local', reason: facts.reason };
      const built = buildCreateBody({ session, scope: getScope(), photo: facts.facts, now: now() });
      if (!built.ok) return { ok: false, kind: 'local', reason: built.reason };
      operation.body = built.body;
      operation.photo = { uri: session.photos.items[0].uri, sizeBytes: facts.facts.sizeBytes, sha256: facts.facts.sha256 };
    }
    const sent = operation;
    store.setOperation(sent); // the body and photo facts were just fixed on it: a persistent store saves them here
    await before('create', sent.clientId, sent.idempotencyKey, sent.body, sent.photo?.sha256 ?? null);
    const result = await client().request<unknown>({
      method: 'PUT',
      path: `${PENDING_PATH}/${sent.clientId}`,
      body: sent.body,
      idempotencyKey: sent.idempotencyKey,
    });
    if (!result.ok) {
      await after('create', sent.clientId, resultOf(result.failure));
      if (result.failure.class === 'definite') {
        // A definite client error: the next attempt is a new request (fresh key, rebuilt body), same clientId.
        sent.idempotencyKey = uuid();
        sent.body = null;
        sent.photo = null;
      }
      return { ok: false, kind: 'api', failure: result.failure, operation: sent };
    }
    const receipt = parseReceipt(result.data);
    if (!receipt || (result.status !== 201 && result.status !== 200)) {
      await after('create', sent.clientId, 'retry');
      return { ok: false, kind: 'api', failure: { ...BAD_RESPONSE, status: result.status }, operation: sent };
    }
    const state: CreatedState = {
      clientId: receipt.clientId,
      clientImageId: sent.clientImageId,
      generation: receipt.generation,
      manifestVersion: receipt.manifestVersion,
      submissionVersion: receipt.submissionVersion,
      expiresAt: receipt.expiresAt,
      state: receipt.state,
      images: receipt.images,
    };
    store.setCreated(state);
    await after('create', sent.clientId, 'done');
    return { ok: true, status: result.status, receipt, created: state, operation: sent };
  }

  /**
   * Sends the create of an operation whose body and photo facts the store already holds (the outbox, slice O3): nothing is built from
   * a capture session, the saved key and the saved body are sent as they are. `noCreate` when the store holds no such body.
   */
  async function createFromSaved(sessionId: string): Promise<CreateOutcome> {
    const operation = store.getOperation(sessionId);
    if (!operation || operation.body === null || operation.photo === null) return { ok: false, kind: 'local', reason: 'noCreate' };
    return createPendingSubmission({ id: sessionId } as Pick<CaptureSession, 'id' | 'locationEvidence' | 'photos' | 'details'>);
  }

  /**
   * Builds the create body NOW (slice O4) without sending anything: the photo facts are read and `capturedAt` is fixed at this moment.
   * The outbox saves the result; it is never rebuilt, so a retry sends the same bytes.
   */
  async function prepareCreateBody(
    session: Pick<CaptureSession, 'locationEvidence' | 'photos' | 'details'>,
    clientImageId: string,
  ): Promise<{ ok: true; body: CreateRequestBody; photo: { sizeBytes: number; sha256: string } } | { ok: false; reason: LocalFailure }> {
    const facts = await photoFacts(session, clientImageId);
    if (!facts.ok) return { ok: false, reason: facts.reason };
    const built = buildCreateBody({ session, scope: getScope(), photo: facts.facts, now: now() });
    if (!built.ok) return { ok: false, reason: built.reason };
    return { ok: true, body: built.body, photo: { sizeBytes: facts.facts.sizeBytes, sha256: facts.facts.sha256 } };
  }

  /** Reads the receipt (route 5) and refreshes the kept state of that clientId, when one is kept. */
  async function getReceipt(clientId: string): Promise<ReceiptOutcome> {
    const result = await client().request<unknown>({ method: 'GET', path: `${PENDING_PATH}/${clientId}` });
    if (!result.ok) return { ok: false, failure: result.failure };
    const receipt = parseReceipt(result.data);
    if (!receipt) return { ok: false, failure: { ...BAD_RESPONSE, status: result.status } };
    const kept = store.getCreated(clientId);
    if (kept) {
      store.setCreated({
        ...kept,
        generation: receipt.generation,
        manifestVersion: receipt.manifestVersion,
        submissionVersion: receipt.submissionVersion,
        expiresAt: receipt.expiresAt,
        state: receipt.state,
        images: receipt.images,
      });
    }
    const up = store.getUploaded(clientId);
    if (up) {
      store.setUploaded({
        ...up,
        generation: receipt.generation,
        manifestVersion: receipt.manifestVersion,
        submissionVersion: receipt.submissionVersion,
        state: receipt.state,
        images: receipt.images,
        readyToFinalize: receipt.state === 'evidence_pending' && receipt.images.length > 0 && receipt.images.every(i => i.status === 'validated'),
      });
    }
    return { ok: true, status: result.status, receipt };
  }

  /**
   * Uploads the one declared photo (route 3) and verifies it against the receipt (route 5). The create must have succeeded in this
   * session of the app (the state is in memory only).
   */
  async function uploadPhoto(session: Pick<CaptureSession, 'id'>): Promise<UploadOutcome> {
    const operation = store.getOperation(session.id);
    const kept = operation ? store.getCreated(operation.clientId) : undefined;
    if (!operation || !operation.photo || !kept) return { ok: false, kind: 'local', reason: 'noCreate' };
    const photo = operation.photo;
    const loaded = loadFs();
    if (!loaded.ok) return { ok: false, kind: 'local', reason: 'photo_unreadable' };
    const pre = await precheckUpload(loaded.value, toPath(photo.uri), photo);
    if (!pre.ok) return { ok: false, kind: 'local', reason: pre.reason };

    const keyName = `${kept.clientId}|${kept.clientImageId}|${kept.generation}|${kept.manifestVersion}`;
    if (store.getUploadKey(keyName) === undefined) store.setUploadKey(keyName, uuid());
    const path = `${PENDING_PATH}/${kept.clientId}/images/${kept.clientImageId}`;

    let attempts = 0;
    for (;;) {
      attempts += 1;
      await before('upload', kept.clientId, store.getUploadKey(keyName) as string, null, photo.sha256);
      const result = await client().request<unknown>({
        method: 'PUT',
        path,
        file: { uri: photo.uri, contentType: PHOTO_CONTENT_TYPE },
        idempotencyKey: store.getUploadKey(keyName) as string,
        headers: { 'X-Generation': String(kept.generation), 'X-Manifest-Version': String(kept.manifestVersion) },
        timeoutMs: UPLOAD_TIMEOUT_MS,
      });
      if (result.ok) {
        await after('upload', kept.clientId, 'done');
        return finishUpload(kept, photo, result.status, result.data, attempts);
      }
      const failure = result.failure;
      await after('upload', kept.clientId, resultOf(failure));
      if (failure.class === 'definite') {
        store.setUploadKey(keyName, uuid()); // the failed key stays reserved on the server: the next explicit call is a new request
        return { ok: false, kind: 'api', failure, attempts };
      }
      if (failure.class === 'stateConflict') {
        // Never retried: the receipt says what changed.
        const receipt = await getReceipt(kept.clientId);
        return { ok: false, kind: 'api', failure, attempts, ...(receipt.ok ? { receipt: receipt.receipt } : {}) };
      }
      if (failure.class !== 'retryable' || attempts >= UPLOAD_MAX_ATTEMPTS) {
        return { ok: false, kind: 'api', failure, attempts };
      }
      const wait = failure.retryAfterMs ?? BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)];
      if (wait > MAX_RETRY_WAIT_MS) return { ok: false, kind: 'api', failure, attempts };
      await sleep(wait); // the same key is sent again
    }
  }

  async function finishUpload(
    kept: CreatedState,
    photo: { sizeBytes: number; sha256: string },
    status: number,
    data: unknown,
    attempts: number,
  ): Promise<UploadOutcome> {
    const a = (data ?? {}) as Record<string, unknown>;
    const answerOk =
      a.status === 'validated' &&
      a.clientImageId === kept.clientImageId &&
      a.sizeBytes === photo.sizeBytes &&
      a.sha256 === photo.sha256 &&
      a.generation === kept.generation &&
      a.manifestVersion === kept.manifestVersion;
    if (!answerOk) return { ok: false, kind: 'local', reason: 'answer_inconsistent' };
    const read = await getReceipt(kept.clientId);
    if (!read.ok) return { ok: false, kind: 'receipt', failure: read.failure };
    const r = read.receipt;
    const image = r.images.find(i => i.clientImageId === kept.clientImageId);
    const consistent =
      image?.status === 'validated' &&
      r.state === 'evidence_pending' &&
      r.generation === kept.generation &&
      r.manifestVersion === kept.manifestVersion &&
      r.submissionVersion === kept.submissionVersion;
    if (!consistent) return { ok: false, kind: 'local', reason: 'receipt_inconsistent' };
    const state: UploadedState = {
      clientId: r.clientId,
      clientImageId: kept.clientImageId,
      generation: r.generation,
      manifestVersion: r.manifestVersion,
      submissionVersion: r.submissionVersion,
      state: r.state,
      images: r.images,
      readyToFinalize: r.images.length > 0 && r.images.every(i => i.status === 'validated'),
    };
    store.setUploaded(state);
    return { ok: true, status, receipt: r, uploaded: state, attempts };
  }

  /**
   * Finalizes the submission (route 4) from the state kept after a verified upload, then confirms with the receipt (route 5).
   * Refuses to send (`notReady`, no network call) unless the kept state says: evidence_pending and every image validated.
   * One in-memory operation per clientId keeps the key and the exact body: a retry (or a press after success) re-sends BOTH, so a
   * replay is the stored answer (200). A DEFINITE failure drops the operation (fresh key, rebuilt body next time). A state conflict, a
   * network failure, a timeout, `request_in_progress` and a 5xx are never taken as failure before the receipt is read: if it shows
   * `finalized` the result is success with the stored ids (the receipt is the source of truth). Success is never claimed without a
   * 2xx or a finalized receipt.
   */
  async function finalizeSubmission(session: Pick<CaptureSession, 'id'>): Promise<FinalizeOutcome> {
    const operation = store.getOperation(session.id);
    if (!operation || store.getCreated(operation.clientId) === undefined) return { ok: false, kind: 'local', reason: 'noCreate' };
    const clientId = operation.clientId;
    let fop: FinalizeOperation | undefined = store.getFinalizeOperation(clientId);
    if (!fop) {
      const up = store.getUploaded(clientId);
      const ready =
        up !== undefined &&
        up.readyToFinalize &&
        up.state === 'evidence_pending' &&
        up.images.some(i => i.clientImageId === up.clientImageId && i.status === 'validated');
      if (!up || !ready) return { ok: false, kind: 'local', reason: 'notReady' };
      fop = { key: uuid(), body: { generation: up.generation, manifestVersion: up.manifestVersion, submissionVersion: up.submissionVersion } };
      store.setFinalizeOperation(clientId, fop);
      // A persistent store may adopt the key it already holds for this step: read back what it keeps (the same object in memory).
      fop = store.getFinalizeOperation(clientId) ?? fop;
    }
    const sent = fop;
    let attempts = 0;
    let lastReceipt: Receipt | undefined;
    let lastReceiptFailure: ApiFailure | undefined;
    for (;;) {
      attempts += 1;
      await before('finalize', clientId, sent.key, sent.body, null);
      const result = await client().request<unknown>({
        method: 'POST',
        path: `${PENDING_PATH}/${clientId}/finalize`,
        body: sent.body,
        idempotencyKey: sent.key,
        timeoutMs: FINALIZE_TIMEOUT_MS,
      });
      if (result.ok) {
        await after('finalize', clientId, 'done');
        return finishFinalize(clientId, operation.clientImageId, result.status, result.data, attempts);
      }
      const failure = result.failure;
      await after('finalize', clientId, resultOf(failure));
      if (failure.class === 'definite') {
        store.deleteFinalizeOperation(clientId); // the failed key stays reserved on the server: the next explicit call is a new request
        return { ok: false, kind: 'api', failure, attempts };
      }
      if (failure.class === 'auth' || failure.class === 'notSent') return { ok: false, kind: 'api', failure, attempts };
      if (failure.class === 'stateConflict' || isAmbiguous(failure)) {
        const read = await getReceipt(clientId);
        if (read.ok) {
          lastReceipt = read.receipt;
          const done = fromReceipt(clientId, read.receipt);
          if (done) {
            store.setFinalized(done);
            return { ok: true, status: null, finalized: done, receiptCheck: 'confirmed', attempts };
          }
        } else {
          lastReceiptFailure = read.failure;
        }
        if (failure.class === 'stateConflict') {
          return { ok: false, kind: 'api', failure, attempts, ...(lastReceipt ? { receipt: lastReceipt } : {}), ...(lastReceiptFailure ? { receiptFailure: lastReceiptFailure } : {}) };
        }
      }
      if (failure.class !== 'retryable' || attempts >= FINALIZE_MAX_ATTEMPTS) {
        return { ok: false, kind: 'api', failure, attempts, ...(lastReceipt ? { receipt: lastReceipt } : {}), ...(lastReceiptFailure ? { receiptFailure: lastReceiptFailure } : {}) };
      }
      const wait = failure.retryAfterMs ?? BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)];
      if (wait > MAX_RETRY_WAIT_MS) return { ok: false, kind: 'api', failure, attempts };
      await sleep(wait); // the same key and the same body are sent again
    }
  }

  async function finishFinalize(clientId: string, clientImageId: string, status: number, data: unknown, attempts: number): Promise<FinalizeOutcome> {
    const answer = parseFinalizeAnswer(data);
    if ((status !== 201 && status !== 200) || !answer || !answer.images.some(i => i.clientImageId === clientImageId)) {
      return { ok: false, kind: 'local', reason: 'answer_inconsistent' };
    }
    const state: FinalizedState = {
      clientId,
      state: 'finalized',
      observationId: answer.observationId,
      revisionId: answer.revisionId,
      revisionNumber: answer.revisionNumber,
      submittedAt: answer.submittedAt,
      images: answer.images,
      source: status === 201 ? 'created' : 'replay',
    };
    const read = await getReceipt(clientId);
    let receiptCheck: 'confirmed' | 'unavailable' = 'unavailable';
    if (read.ok) {
      const r = read.receipt;
      const same =
        r.state === 'finalized' &&
        r.observationId === state.observationId &&
        r.revisionId === state.revisionId &&
        state.images.every(i => r.images.some(x => x.clientImageId === i.clientImageId && x.imageId === i.imageId));
      if (!same) return { ok: false, kind: 'local', reason: 'receipt_inconsistent' };
      receiptCheck = 'confirmed';
    }
    store.setFinalized(state);
    return { ok: true, status, finalized: state, receiptCheck, attempts };
  }

  return {
    createPendingSubmission,
    createFromSaved,
    prepareCreateBody,
    getReceipt,
    uploadPhoto,
    finalizeSubmission,
    getFinalizedState: (clientId: string): FinalizedState | undefined => store.getFinalized(clientId),
    /** The finalized result of this capture session, when it has one in memory (the Submit screen shows it again on return). */
    finalizedFor: (sessionId: string): FinalizedState | undefined => {
      const op = store.getOperation(sessionId);
      return op ? store.getFinalized(op.clientId) : undefined;
    },
    /** What this session of the app already has in memory (the dev chain runner skips what is done). */
    progress: (sessionId: string): { created: boolean; uploaded: boolean; finalized: boolean } => {
      const op = store.getOperation(sessionId);
      return {
        created: op !== undefined && store.getCreated(op.clientId) !== undefined,
        uploaded: op !== undefined && store.getUploaded(op.clientId)?.readyToFinalize === true,
        finalized: op !== undefined && store.getFinalized(op.clientId) !== undefined,
      };
    },
    getUploadedState: (clientId: string): UploadedState | undefined => store.getUploaded(clientId),
    /** True once a create has succeeded for this session (the dev panel enables Upload on it). */
    hasCreated: (sessionId: string): boolean => {
      const op = store.getOperation(sessionId);
      return op !== undefined && store.getCreated(op.clientId) !== undefined;
    },
    getCreatedState: (clientId: string): CreatedState | undefined => store.getCreated(clientId),
    /** Forgets every operation and kept state (tests, sign-out). */
    reset: () => store.clear(),
  };
}

export type CaptureService = ReturnType<typeof createCaptureService>;
export const captureService: CaptureService = createCaptureService();
