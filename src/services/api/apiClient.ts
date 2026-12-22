import { API_BASE_URL } from '../../app/config/apiConfig';
import { getAccessToken } from '../../features/auth/sessionPort';
import { randomUuid } from '../../utils/randomUuid';
import { classifyFailure } from './apiErrors';
import type { ApiFailure } from './apiErrors';

/**
 * The Capture API transport (mobile P0, slice 1): ONE JSON request, a typed result, nothing else.
 *
 * - It sends only when it is asked to. Nothing in the app calls it yet, and it has no retry loop, queue, timer or storage.
 * - Release builds have no base URL (`API_BASE_URL` is null): the client then refuses to send and answers `notSent`.
 * - The bearer token comes from the in-memory session and goes only into the `Authorization` header. It is never copied into a
 *   result, an error or a log, and this file logs nothing. An exception of the platform is never passed on (its text could hold
 *   anything), only a fixed `network_error` or `timeout`.
 * - Errors are classified from the response body `code` alone (`apiErrors.ts`).
 */
export type ApiResult<T> = { ok: true; status: number; data: T; correlationId?: string } | { ok: false; failure: ApiFailure };

export interface ApiRequest {
  method: 'GET' | 'POST' | 'PUT';
  /** Starts with `/`; no scheme, host, `..` or whitespace. */
  path: string;
  /** Sent as JSON. */
  body?: unknown;
  /** Default true: needs a session. Only the development sign-in call sets it to false. */
  auth?: boolean;
  /** The `Idempotency-Key` header, when the route requires one. The caller makes it (a UUID v4) and keeps it for every retry. */
  idempotencyKey?: string;
  timeoutMs?: number;
}

/** The part of `fetch` the client uses (and Jest mocks). */
export interface FetchLike {
  (
    url: string,
    init: { method: string; headers: Record<string, string>; body?: string; signal?: unknown },
  ): Promise<{
    status: number;
    headers: { get(name: string): string | null };
    text(): Promise<string>;
  }>;
}

export interface ApiClientDeps {
  baseUrl?: string | null;
  fetch?: FetchLike;
  getToken?: () => string | null;
  newCorrelationId?: () => string;
  defaultTimeoutMs?: number;
}

export const DEFAULT_TIMEOUT_MS = 15_000;

const SAFE_PATH = /^\/(?!\/)[A-Za-z0-9\-._~/%]*(\?[A-Za-z0-9\-._~/%=&]*)?$/;

function failed<T>(failure: ApiFailure): ApiResult<T> {
  return { ok: false, failure };
}

function parseJson(text: string): unknown {
  try {
    return text.length === 0 ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function createApiClient(deps: ApiClientDeps = {}) {
  const baseUrl = () => (deps.baseUrl === undefined ? API_BASE_URL : deps.baseUrl);
  const getToken = deps.getToken ?? (() => getAccessToken());
  const newCorrelationId = deps.newCorrelationId ?? randomUuid;
  const defaultTimeout = deps.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function request<T = unknown>(req: ApiRequest): Promise<ApiResult<T>> {
    const base = baseUrl();
    if (base === null || base === '') {
      return failed({ class: 'notSent', code: 'api_unavailable' });
    }
    if (!SAFE_PATH.test(req.path) || req.path.includes('..')) {
      return failed({ class: 'notSent', code: 'api_unavailable' });
    }
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Correlation-Id': newCorrelationId() };
    if (req.auth !== false) {
      const token = getToken();
      if (token === null) {
        return failed({ class: 'notSent', code: 'no_session', action: 'signInAgain' });
      }
      headers.Authorization = `Bearer ${token}`;
    }
    if (req.idempotencyKey !== undefined) {
      headers['Idempotency-Key'] = req.idempotencyKey;
    }
    let body: string | undefined;
    if (req.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(req.body);
    }

    const doFetch = deps.fetch ?? ((globalThis as { fetch?: FetchLike }).fetch as FetchLike | undefined);
    if (!doFetch) {
      return failed({ class: 'notSent', code: 'api_unavailable' });
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timedOut = false;
    let expire: (reason: unknown) => void = () => undefined;
    // A platform that cannot abort still stops waiting: the race below ends at the deadline either way.
    const deadline = new Promise<never>((_, reject) => {
      expire = reject;
    });
    deadline.catch(() => undefined);
    const timer = setTimeout(() => {
      timedOut = true;
      controller?.abort();
      expire(new Error('deadline'));
    }, req.timeoutMs ?? defaultTimeout);

    try {
      const response = await Promise.race([
        doFetch(`${base.replace(/\/+$/, '')}${req.path}`, { method: req.method, headers, body, signal: controller?.signal }),
        deadline,
      ]);
      const text = await Promise.race([response.text(), deadline]);
      const parsed = parseJson(text);
      const correlationHeader = response.headers.get('X-Correlation-Id');
      if (response.status >= 200 && response.status < 300) {
        if (text.length > 0 && parsed === undefined) {
          return failed({ class: 'generic', code: 'bad_response', status: response.status });
        }
        return { ok: true, status: response.status, data: parsed as T, ...(correlationHeader ? { correlationId: correlationHeader } : {}) };
      }
      return failed(
        classifyFailure(response.status, parsed, {
          retryAfter: response.headers.get('Retry-After'),
          correlationId: correlationHeader,
        }),
      );
    } catch {
      // Whatever the platform threw (its text may hold the URL or a header) is dropped on purpose.
      return failed({ class: 'retryable', code: timedOut ? 'timeout' : 'network_error' });
    } finally {
      clearTimeout(timer);
    }
  }

  return { request };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** The app's client: the real base URL (null in release), the real session, the platform `fetch`. */
export const apiClient: ApiClient = createApiClient();
