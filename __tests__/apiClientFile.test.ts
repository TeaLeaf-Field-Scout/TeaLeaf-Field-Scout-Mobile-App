/** @format */
// The FILE body path of the transport (mobile P0 slice 4, route 3): XHR send({uri}); the JSON path is covered by apiClient.test.ts.
import { createApiClient } from '../src/services/api/apiClient';
import type { XhrLike } from '../src/services/api/apiClient';

const TOKEN = 'TOKEN-SYNTHETIC-abc.def.ghi-do-not-leak';
const BASE = 'http://base.test';
const PATH = '/api/v1/pending-submissions/c1/images/i1';
const FILE = { uri: 'file:///synthetic/photos/ph_a_b.jpg', contentType: 'image/jpeg' };

class FakeXhr implements XhrLike {
  static last: FakeXhr | null = null;
  method = '';
  url = '';
  headers: Record<string, string> = {};
  sent: unknown = 'unsent';
  aborted = false;
  status = 0;
  responseText = '';
  responseHeaders: Record<string, string> = {};
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.sent = body;
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
  getResponseHeader(name: string) {
    return this.responseHeaders[name] ?? null;
  }
  reply(status: number, body: unknown, headers: Record<string, string> = {}) {
    this.status = status;
    this.responseText = body === undefined ? '' : JSON.stringify(body);
    this.responseHeaders = headers;
    this.onload?.();
  }
}

const make = (extra: Parameters<typeof createApiClient>[0] = {}) =>
  createApiClient({ baseUrl: BASE, xhr: () => new FakeXhr(), fetch: jest.fn(), getToken: () => TOKEN, newCorrelationId: () => 'corr-0001-test', ...extra });

beforeEach(() => {
  FakeXhr.last = null;
});

describe('apiClient file body', () => {
  it('sends the file by XHR: method, url, headers, and the body is exactly { uri }', async () => {
    const fetchMock = jest.fn();
    const pending = make({ fetch: fetchMock }).request({
      method: 'PUT',
      path: PATH,
      file: FILE,
      idempotencyKey: '3b1f0c52-9d7a-4c1e-b6a2-5e8f1d0a7c34',
      headers: { 'X-Generation': '2', 'X-Manifest-Version': '5' },
    });
    await Promise.resolve();
    const x = FakeXhr.last as FakeXhr;
    expect(x.method).toBe('PUT');
    expect(x.url).toBe(`${BASE}${PATH}`);
    expect(x.sent).toEqual({ uri: FILE.uri });
    expect(x.headers).toMatchObject({
      'Content-Type': 'image/jpeg',
      Authorization: `Bearer ${TOKEN}`,
      'X-Correlation-Id': 'corr-0001-test',
      'Idempotency-Key': '3b1f0c52-9d7a-4c1e-b6a2-5e8f1d0a7c34',
      'X-Generation': '2',
      'X-Manifest-Version': '5',
    });
    expect(x.headers['Content-Length']).toBeUndefined(); // set by the platform, never by the app
    x.reply(200, { status: 'validated' }, { 'X-Correlation-Id': 'corr-9999-test' });
    await expect(pending).resolves.toMatchObject({ ok: true, status: 200, data: { status: 'validated' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('classifies a failure by its body code, and never carries the token', async () => {
    const pending = make().request({ method: 'PUT', path: PATH, file: FILE });
    await Promise.resolve();
    (FakeXhr.last as FakeXhr).reply(413, { code: 'payload_too_large', message: TOKEN });
    const result = await pending;
    expect(result).toEqual({ ok: false, failure: { class: 'definite', code: 'payload_too_large', status: 413 } });
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  it('keeps Retry-After for a retryable answer', async () => {
    const pending = make().request({ method: 'PUT', path: PATH, file: FILE });
    await Promise.resolve();
    (FakeXhr.last as FakeXhr).reply(409, { code: 'request_in_progress' }, { 'Retry-After': '7' });
    expect(await pending).toMatchObject({ ok: false, failure: { class: 'retryable', retryAfterMs: 7000 } });
  });

  it('a network error is a fixed retryable failure with no platform text', async () => {
    const pending = make().request({ method: 'PUT', path: PATH, file: FILE });
    await Promise.resolve();
    (FakeXhr.last as FakeXhr).onerror?.();
    expect(await pending).toEqual({ ok: false, failure: { class: 'retryable', code: 'network_error' } });
  });

  it('the deadline aborts the XHR and answers timeout', async () => {
    jest.useFakeTimers();
    const pending = make().request({ method: 'PUT', path: PATH, file: FILE, timeoutMs: 1000 });
    await Promise.resolve();
    jest.advanceTimersByTime(1001);
    expect(await pending).toEqual({ ok: false, failure: { class: 'retryable', code: 'timeout' } });
    expect((FakeXhr.last as FakeXhr).aborted).toBe(true);
    jest.useRealTimers();
  });

  it('refuses without sending: no session, release (no base URL), a body together with a file, a non-file uri, a traversal uri', async () => {
    expect(await make({ getToken: () => null }).request({ method: 'PUT', path: PATH, file: FILE })).toMatchObject({ ok: false, failure: { class: 'notSent', code: 'no_session' } });
    expect(await make({ baseUrl: null }).request({ method: 'PUT', path: PATH, file: FILE })).toMatchObject({ ok: false, failure: { class: 'notSent' } });
    expect(await make().request({ method: 'PUT', path: PATH, file: FILE, body: {} })).toMatchObject({ ok: false, failure: { class: 'notSent' } });
    expect(await make().request({ method: 'PUT', path: PATH, file: { ...FILE, uri: 'http://evil/x.jpg' } })).toMatchObject({ ok: false, failure: { class: 'notSent' } });
    expect(await make().request({ method: 'PUT', path: PATH, file: { ...FILE, uri: 'file:///a/../b.jpg' } })).toMatchObject({ ok: false, failure: { class: 'notSent' } });
    expect(FakeXhr.last).toBeNull();
  });

  it('only the two version headers are accepted, and only as plain integers', async () => {
    const pending = make().request({
      method: 'PUT',
      path: PATH,
      file: FILE,
      headers: { 'X-Generation': '1\r\nX-Evil: 1', 'X-Manifest-Version': '3', Evil: 'x' } as never,
    });
    await Promise.resolve();
    const x = FakeXhr.last as FakeXhr;
    expect(x.headers['X-Generation']).toBeUndefined();
    expect(x.headers['X-Manifest-Version']).toBe('3');
    expect(x.headers.Evil).toBeUndefined();
    x.reply(200, {});
    await pending;
  });

  it('the JSON path still goes through fetch and never through XHR', async () => {
    const fetchMock = jest.fn(async () => ({ status: 200, headers: { get: () => null }, text: async () => '{"a":1}' }));
    const result = await make({ fetch: fetchMock }).request({ method: 'PUT', path: PATH, body: { a: 1 } });
    expect(result).toMatchObject({ ok: true, data: { a: 1 } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(FakeXhr.last).toBeNull();
  });
});
