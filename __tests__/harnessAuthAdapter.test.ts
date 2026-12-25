/**
 * @format
 */

import { createHarnessAuthAdapter, DEV_TOKEN_PATH, isHarnessUser } from '../src/dev/auth/harnessAuthAdapter';
import { createApiClient } from '../src/services/api/apiClient';
import type { FetchLike } from '../src/services/api/apiClient';
import type { AuthAdapter } from '../src/features/auth/authPort';
import { clearSession, getAccessToken, getSession } from '../src/features/auth/sessionPort';

const TOKEN = 'TOKEN-SYNTHETIC-harness-do-not-leak';
const PASSWORD = 'password-SYNTHETIC-do-not-send';
const ANSWER = {
  accessToken: TOKEN,
  tokenType: 'Bearer',
  expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  subject: 'dev-user-1',
  deviceId: 'dev-device-0001',
  estateId: '0a1b2c3d-1111-4a11-8a11-000000000001',
  divisionId: '0a1b2c3d-2222-4a22-8a22-000000000001',
};

const reply = (status: number, body: unknown) => ({
  status,
  headers: { get: () => null },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

const fallback: AuthAdapter = { signIn: jest.fn(async () => ({ kind: 'failed' as const })), unlockOffline: jest.fn(async () => ({ kind: 'unavailable' as const })) };

function adapter(fetchImpl: FetchLike) {
  const client = createApiClient({ baseUrl: 'http://harness.test', fetch: fetchImpl, newCorrelationId: () => 'corr-0001-test' });
  return createHarnessAuthAdapter(client, fallback);
}

describe('development harness sign-in', () => {
  afterEach(() => {
    clearSession();
    jest.clearAllMocks();
  });

  it('knows harness users by their label', () => {
    expect(isHarnessUser('dev-user-1')).toBe(true);
    expect(isHarnessUser('dev-user-device-revoked')).toBe(true);
    expect(isHarnessUser('W-1042')).toBe(false);
  });

  it('success: asks the harness for a token, holds the session, estate and division come from the answer only', async () => {
    const fetchMock = jest.fn().mockResolvedValue(reply(200, ANSWER));
    const result = await adapter(fetchMock).signIn({ workerId: 'dev-user-1', password: PASSWORD });
    expect(result).toEqual({ kind: 'success' });
    expect(getSession()).toEqual({
      expiresAt: Date.parse(ANSWER.expiresAt),
      estateId: ANSWER.estateId,
      divisionId: ANSWER.divisionId,
      userLabel: 'dev-user-1',
      subject: 'dev-user-1',
    });
    expect(getAccessToken()).toBe(TOKEN);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`http://harness.test${DEV_TOKEN_PATH}`);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBeUndefined();
  });

  it('never sends, keeps or returns the password', async () => {
    const fetchMock = jest.fn().mockResolvedValue(reply(200, ANSWER));
    const result = await adapter(fetchMock).signIn({ workerId: 'dev-user-1', password: PASSWORD });
    expect(fetchMock.mock.calls[0][1].body).toBe('{"user":"dev-user-1"}');
    expect(JSON.stringify([result, getSession(), fetchMock.mock.calls[0]])).not.toContain(PASSWORD);
  });

  it('an unknown user (404) and a bad request (400) are "failed"; no session', async () => {
    for (const status of [404, 400]) {
      const result = await adapter(jest.fn().mockResolvedValue(reply(status, { error: 'unknown_user' }))).signIn({ workerId: 'dev-user-9', password: 'p' });
      expect(result).toEqual({ kind: 'failed' });
      expect(getSession()).toBeNull();
    }
  });

  it('the harness being down, slow, refusing (403 not on a loopback peer), or failing is "unavailable"', async () => {
    const down = await adapter(jest.fn().mockRejectedValue(new Error('Network request failed'))).signIn({ workerId: 'dev-user-1', password: 'p' });
    const forbidden = await adapter(jest.fn().mockResolvedValue(reply(403, { error: 'loopback_only' }))).signIn({ workerId: 'dev-user-1', password: 'p' });
    const broken = await adapter(jest.fn().mockResolvedValue(reply(500, 'oops'))).signIn({ workerId: 'dev-user-1', password: 'p' });
    expect([down, forbidden, broken]).toEqual([{ kind: 'unavailable' }, { kind: 'unavailable' }, { kind: 'unavailable' }]);
    expect(getSession()).toBeNull();
  });

  it.each([
    ['no token', { ...ANSWER, accessToken: undefined }],
    ['an estate that is not a uuid', { ...ANSWER, estateId: 'estate-1' }],
    ['a missing division', { ...ANSWER, divisionId: undefined }],
    ['an expiry that is not a date', { ...ANSWER, expiresAt: 'soon' }],
    ['no subject (the outbox owner)', { ...ANSWER, subject: undefined }],
  ])('an answer with %s is "unavailable" and holds no session', async (_name, answer) => {
    const result = await adapter(jest.fn().mockResolvedValue(reply(200, answer))).signIn({ workerId: 'dev-user-1', password: 'p' });
    expect(result).toEqual({ kind: 'unavailable' });
    expect(getSession()).toBeNull();
    expect(getAccessToken()).toBeNull();
  });

  it('a failed sign-in drops the session of an earlier one', async () => {
    await adapter(jest.fn().mockResolvedValue(reply(200, ANSWER))).signIn({ workerId: 'dev-user-1', password: 'p' });
    expect(getSession()).not.toBeNull();
    await adapter(jest.fn().mockResolvedValue(reply(404, { error: 'unknown_user' }))).signIn({ workerId: 'dev-user-2', password: 'p' });
    expect(getSession()).toBeNull();
  });

  it('another Worker ID goes to the demo adapter and the harness is not called', async () => {
    const fetchMock = jest.fn();
    const result = await adapter(fetchMock).signIn({ workerId: 'W-1042', password: 'p' });
    expect(result).toEqual({ kind: 'failed' });
    expect(fallback.signIn).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('the offline demonstration is never answered by the harness and makes no session', async () => {
    const fetchMock = jest.fn();
    const result = await adapter(fetchMock).unlockOffline();
    expect(result).toEqual({ kind: 'unavailable' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getSession()).toBeNull();
  });

  it('the token is never written to the console', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(name => jest.spyOn(console, name).mockImplementation(() => undefined));
    await adapter(jest.fn().mockResolvedValue(reply(200, ANSWER))).signIn({ workerId: 'dev-user-1', password: 'p' });
    await adapter(jest.fn().mockRejectedValue(new Error(TOKEN))).signIn({ workerId: 'dev-user-1', password: 'p' });
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});
