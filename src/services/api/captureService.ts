/**
 * Capture API service, mobile P0 slices 3-4: create the pending submission (route 1), read its receipt (route 5) and upload the one photo (route 3).
 * NO finalize, NO outbox, NO persistence, NO background transfer: the state below is IN MEMORY ONLY (the persistent outbox is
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

export type LocalFailure = BuildFailure | 'hash_unavailable' | 'photo_unreadable';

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
}

const BAD_RESPONSE: ApiFailure = { class: 'generic', code: 'bad_response' };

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

  const operations = new Map<string, PendingOperation>();
  const created = new Map<string, CreatedState>();
  const uploadKeys = new Map<string, string>();
  const uploaded = new Map<string, UploadedState>();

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
    let operation = operations.get(session.id);
    if (!operation) {
      operation = { sessionId: session.id, clientId: uuid(), clientImageId: uuid(), idempotencyKey: uuid(), body: null, photo: null };
      operations.set(session.id, operation);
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
    const result = await client().request<unknown>({
      method: 'PUT',
      path: `${PENDING_PATH}/${sent.clientId}`,
      body: sent.body,
      idempotencyKey: sent.idempotencyKey,
    });
    if (!result.ok) {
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
    created.set(receipt.clientId, state);
    return { ok: true, status: result.status, receipt, created: state, operation: sent };
  }

  /** Reads the receipt (route 5) and refreshes the kept state of that clientId, when one is kept. */
  async function getReceipt(clientId: string): Promise<ReceiptOutcome> {
    const result = await client().request<unknown>({ method: 'GET', path: `${PENDING_PATH}/${clientId}` });
    if (!result.ok) return { ok: false, failure: result.failure };
    const receipt = parseReceipt(result.data);
    if (!receipt) return { ok: false, failure: { ...BAD_RESPONSE, status: result.status } };
    const kept = created.get(clientId);
    if (kept) {
      created.set(clientId, {
        ...kept,
        generation: receipt.generation,
        manifestVersion: receipt.manifestVersion,
        submissionVersion: receipt.submissionVersion,
        expiresAt: receipt.expiresAt,
        state: receipt.state,
        images: receipt.images,
      });
    }
    return { ok: true, status: result.status, receipt };
  }

  /**
   * Uploads the one declared photo (route 3) and verifies it against the receipt (route 5). The create must have succeeded in this
   * session of the app (the state is in memory only).
   */
  async function uploadPhoto(session: Pick<CaptureSession, 'id'>): Promise<UploadOutcome> {
    const operation = operations.get(session.id);
    const kept = operation ? created.get(operation.clientId) : undefined;
    if (!operation || !operation.photo || !kept) return { ok: false, kind: 'local', reason: 'noCreate' };
    const photo = operation.photo;
    const loaded = loadFs();
    if (!loaded.ok) return { ok: false, kind: 'local', reason: 'photo_unreadable' };
    const pre = await precheckUpload(loaded.value, toPath(photo.uri), photo);
    if (!pre.ok) return { ok: false, kind: 'local', reason: pre.reason };

    const keyName = `${kept.clientId}|${kept.clientImageId}|${kept.generation}|${kept.manifestVersion}`;
    if (!uploadKeys.has(keyName)) uploadKeys.set(keyName, uuid());
    const path = `${PENDING_PATH}/${kept.clientId}/images/${kept.clientImageId}`;

    let attempts = 0;
    for (;;) {
      attempts += 1;
      const result = await client().request<unknown>({
        method: 'PUT',
        path,
        file: { uri: photo.uri, contentType: PHOTO_CONTENT_TYPE },
        idempotencyKey: uploadKeys.get(keyName) as string,
        headers: { 'X-Generation': String(kept.generation), 'X-Manifest-Version': String(kept.manifestVersion) },
        timeoutMs: UPLOAD_TIMEOUT_MS,
      });
      if (result.ok) {
        return finishUpload(kept, photo, result.status, result.data, attempts);
      }
      const failure = result.failure;
      if (failure.class === 'definite') {
        uploadKeys.set(keyName, uuid()); // the failed key stays reserved on the server: the next explicit call is a new request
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
    uploaded.set(r.clientId, state);
    return { ok: true, status, receipt: r, uploaded: state, attempts };
  }

  return {
    createPendingSubmission,
    getReceipt,
    uploadPhoto,
    getUploadedState: (clientId: string): UploadedState | undefined => uploaded.get(clientId),
    /** True once a create has succeeded for this session (the dev panel enables Upload on it). */
    hasCreated: (sessionId: string): boolean => {
      const op = operations.get(sessionId);
      return op !== undefined && created.has(op.clientId);
    },
    getCreatedState: (clientId: string): CreatedState | undefined => created.get(clientId),
    /** Forgets every operation and kept state (tests, sign-out). */
    reset: () => {
      operations.clear();
      created.clear();
      uploadKeys.clear();
      uploaded.clear();
    },
  };
}

export type CaptureService = ReturnType<typeof createCaptureService>;
export const captureService: CaptureService = createCaptureService();
