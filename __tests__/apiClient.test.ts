/**
 * @format
 */

import { createApiClient } from '../src/services/api/apiClient';
import type { FetchLike } from '../src/services/api/apiClient';

const TOKEN = 'TOKEN-SYNTHETIC-abc.def.ghi-do-not-leak';
const BASE = 'http://base.test';

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  return {
    status,
    headers: { get: (name: string) => headers[name] ?? headers[name.toLowerCase()] ?? null },
    text: async () => text,
  };
}

function client(fetchImpl: FetchLike, extra: Parameters<typeof createApiClient>[0] = {}) {
  return createApiClient({ baseUrl: BASE, fetch: fetchImpl, getToken: () => TOKEN, newCorrelationId: () => 'corr-0001-test', ...extra });
}

describe('apiClient', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('refuses to send when the base URL is null (release): no fetch call, "notSent"', async () => {
    const fetchMock = jest.fn();
    const result = await createApiClient({ baseUrl: null, fetch: fetchMock, getToken: () => TOKEN }).request({ method: 'GET', path: '/api/v1/x' });
    expect(result).toEqual({ ok: false, failure: { class: 'notSent', code: 'api_unavailable' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('the app default client has no base URL outside a debug bundle and sends nothing without a session', async () => {
    const fetchMock = jest.fn();
    const result = await createApiClient({ fetch: fetchMock }).request({ method: 'GET', path: '/api/v1/x' });
    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a call that needs a session when there is none (no fetch call)', async () => {
    const fetchMock = jest.fn();
    const result = await createApiClient({ baseUrl: BASE, fetch: fetchMock, getToken: () => null }).request({ method: 'GET', path: '/api/v1/x' });
    expect(result).toEqual({ ok: false, failure: { class: 'notSent', code: 'no_session', action: 'signInAgain' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['api/v1/x', 'http://evil.test/x', '//evil.test/x', '/a/../b', '/a b', ''])('refuses the path %j', async path => {
    const fetchMock = jest.fn();
    const result = await client(fetchMock).request({ method: 'GET', path });
    expect(result).toMatchObject({ ok: false, failure: { class: 'notSent' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the bearer token from the session, a correlation id and the idempotency key, and JSON for a body', async () => {
    const fetchMock = jest.fn().mockResolvedValue(reply(201, { ok: 1 }, { 'X-Correlation-Id': 'srv-12345678' }));
    const result = await client(fetchMock).request({ method: 'PUT', path: '/api/v1/pending-submissions/abc', body: { a: 1 }, idempotencyKey: 'key-1' });
    expect(result).toEqual({ ok: true, status: 201, data: { ok: 1 }, correlationId: 'srv-12345678' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/api/v1/pending-submissions/abc`);
    expect(init.method).toBe('PUT');
    expect(init.headers).toMatchObject({
      Authorization: `Bearer ${TOKEN}`,
      'Idempotency-Key': 'key-1',
      'X-Correlation-Id': 'corr-0001-test',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
    expect(init.body).toBe('{"a":1}');
  });

  it('sends no Authorization header when the call says auth is not needed (the development sign-in), and no Idempotency-Key unless given', async () => {
    const fetchMock = jest.fn().mockResolvedValue(reply(200, {}));
    await client(fetchMock, { getToken: () => null }).request({ method: 'POST', path: '/dev/x', body: {}, auth: false });
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers.Authorization).toBeUndefined();
    expect(headers['Idempotency-Key']).toBeUndefined();
  });

  it('a GET has no body and no content type', async () => {
    const fetchMock = jest.fn().mockResolvedValue(reply(200, { a: 1 }));
    await client(fetchMock).request({ method: 'GET', path: '/api/v1/x' });
    const init = fetchMock.mock.calls[0][1];
    expect(init.body).toBeUndefined();
    expect(init.headers['Content-Type']).toBeUndefined();
  });

  it('classifies an error response from its code, with Retry-After and the correlation id', async () => {
    const fetchMock = jest.fn().mockResolvedValue(reply(503, { code: 'auth.unavailable', correlationId: 'srv-12345678' }, { 'Retry-After': '5' }));
    const result = await client(fetchMock).request({ method: 'GET', path: '/api/v1/x' });
    expect(result).toEqual({
      ok: false,
      failure: { class: 'retryable', code: 'auth.unavailable', status: 503, retryAfterMs: 5000, correlationId: 'srv-12345678' },
    });
  });

  it('a 401 with auth.session_invalid means sign in again', async () => {
    const result = await client(jest.fn().mockResolvedValue(reply(401, { code: 'auth.session_invalid', correlationId: 'srv-12345678' }))).request({ method: 'GET', path: '/api/v1/x' });
    expect(result).toMatchObject({ ok: false, failure: { class: 'auth', action: 'signInAgain', code: 'auth.session_invalid' } });
  });

  it.each([
    ['an empty body', ''],
    ['text that is not JSON', '<html>Bad gateway</html>'],
    ['JSON that is not an object', '[1,2]'],
  ])('%s on an error status is the generic failure', async (_name, body) => {
    const result = await client(jest.fn().mockResolvedValue(reply(502, body))).request({ method: 'GET', path: '/api/v1/x' });
    expect(result).toEqual({ ok: false, failure: { class: 'generic', code: 'unknown', status: 502 } });
  });

  it('a success whose body is not JSON is "bad_response"; an empty success is data undefined', async () => {
    const bad = await client(jest.fn().mockResolvedValue(reply(200, 'not json'))).request({ method: 'GET', path: '/api/v1/x' });
    expect(bad).toEqual({ ok: false, failure: { class: 'generic', code: 'bad_response', status: 200 } });
    const empty = await client(jest.fn().mockResolvedValue(reply(204, undefined))).request({ method: 'GET', path: '/api/v1/x' });
    expect(empty).toMatchObject({ ok: true, status: 204, data: undefined });
  });

  it('a network failure is retryable, and nothing of the platform error (which could hold the token or URL) is passed on', async () => {
    const boom = new Error(`Network request failed for ${BASE}/api with Authorization: Bearer ${TOKEN}`);
    const result = await client(jest.fn().mockRejectedValue(boom)).request({ method: 'GET', path: '/api/v1/x' });
    expect(result).toEqual({ ok: false, failure: { class: 'retryable', code: 'network_error' } });
    expect(JSON.stringify(result)).not.toContain(TOKEN);
    expect(JSON.stringify(result)).not.toContain('Authorization');
  });

  it('a request that does not answer in time is a retryable "timeout" (and the abort signal is fired)', async () => {
    jest.useFakeTimers();
    let signal: { aborted?: boolean } | undefined;
    const hanging: FetchLike = (_url, init) => {
      signal = init.signal as { aborted?: boolean };
      return new Promise(() => undefined);
    };
    const pending = client(hanging, { defaultTimeoutMs: 1000 }).request({ method: 'GET', path: '/api/v1/x' });
    await jest.advanceTimersByTimeAsync(1001);
    expect(await pending).toEqual({ ok: false, failure: { class: 'retryable', code: 'timeout' } });
    expect(signal?.aborted).toBe(true);
  });

  it('a per-request timeout overrides the default', async () => {
    jest.useFakeTimers();
    const pending = client(() => new Promise(() => undefined), { defaultTimeoutMs: 60_000 }).request({ method: 'GET', path: '/api/v1/x', timeoutMs: 50 });
    await jest.advanceTimersByTimeAsync(51);
    expect(await pending).toMatchObject({ ok: false, failure: { code: 'timeout' } });
  });

  it('the token never appears in a result, a failure, or anything written to the console', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(name => jest.spyOn(console, name).mockImplementation(() => undefined));
    const outcomes = await Promise.all([
      client(jest.fn().mockResolvedValue(reply(401, { code: 'auth.token_expired' }))).request({ method: 'GET', path: '/api/v1/x' }),
      client(jest.fn().mockResolvedValue(reply(500, 'oops'))).request({ method: 'GET', path: '/api/v1/x' }),
      client(jest.fn().mockRejectedValue(new Error(TOKEN))).request({ method: 'GET', path: '/api/v1/x' }),
      client(jest.fn().mockResolvedValue(reply(200, { fine: true }))).request({ method: 'GET', path: '/api/v1/x' }),
    ]);
    expect(JSON.stringify(outcomes)).not.toContain(TOKEN);
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});
