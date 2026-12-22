/**
 * Capture API service, mobile P0 slice 3: create the pending submission (route 1) and read its receipt (route 5).
 * NO upload, NO finalize, NO retry loop, NO outbox, NO persistence: the state below is IN MEMORY ONLY (the persistent outbox is
 * slice 6) and is lost when the app closes.
 *
 * IDEMPOTENCY (owner-accepted design)
 * - One `PendingOperation` per capture session id: `clientId`, `clientImageId`, the `Idempotency-Key` (a fresh `randomUuid()`) and the
 *   built body. Asking again for the SAME operation re-sends the SAME key and the SAME body (a retry).
 * - After a DEFINITE client error (`failure.class === 'definite'`) the key is replaced by a fresh one and the body is rebuilt on the
 *   next call (the `clientId` stays: a definite refusal creates nothing). Every other class (network, timeout, 5xx, auth, state
 *   conflict, generic) keeps the key. A `stateConflict` is never retried here: the caller reads the receipt (route 5) first.
 * - Nothing is retried automatically: every send is one explicit call.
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
import { buildCreateBody } from './pendingSubmissionRequest';
import type { BuildFailure, CreateRequestBody } from './pendingSubmissionRequest';
import { parseReceipt } from './receipt';
import type { Receipt } from './receipt';

export const PENDING_PATH = '/api/v1/pending-submissions';

export interface PendingOperation {
  readonly sessionId: string;
  readonly clientId: string;
  readonly clientImageId: string;
  idempotencyKey: string;
  /** The exact body that was built; null after a definite failure (rebuilt on the next call). */
  body: CreateRequestBody | null;
}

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

  const operations = new Map<string, PendingOperation>();
  const created = new Map<string, CreatedState>();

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
      operation = { sessionId: session.id, clientId: uuid(), clientImageId: uuid(), idempotencyKey: uuid(), body: null };
      operations.set(session.id, operation);
    }
    if (operation.body === null) {
      const facts = await photoFacts(session, operation.clientImageId);
      if (!facts.ok) return { ok: false, kind: 'local', reason: facts.reason };
      const built = buildCreateBody({ session, scope: getScope(), photo: facts.facts, now: now() });
      if (!built.ok) return { ok: false, kind: 'local', reason: built.reason };
      operation.body = built.body;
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

  return {
    createPendingSubmission,
    getReceipt,
    getCreatedState: (clientId: string): CreatedState | undefined => created.get(clientId),
    /** Forgets every operation and kept state (tests, sign-out). */
    reset: () => {
      operations.clear();
      created.clear();
    },
  };
}

export type CaptureService = ReturnType<typeof createCaptureService>;
export const captureService: CaptureService = createCaptureService();
