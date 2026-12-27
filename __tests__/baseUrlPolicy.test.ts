import { validateBaseUrl } from '../src/app/config/baseUrlPolicy';

// A-1 (PROPOSED). Synthetic hosts only. The debug hosts are handed in, exactly as `apiConfig.ts` hands in the list from `src/dev`.
const HOSTS = ['debug-host-one', 'debug-host-two'];
const release = { debug: false, debugHttpHosts: HOSTS } as const; // even with a list, a release build never accepts http
const debug = { debug: true, debugHttpHosts: HOSTS } as const;

describe('validateBaseUrl: the table', () => {
  it.each([
    // [input, release answer, debug answer]
    ['https://api.example.test', 'https://api.example.test', 'https://api.example.test'],
    ['https://api.example.test/', 'https://api.example.test', 'https://api.example.test'],
    ['https://api.example.test:8443/base/', 'https://api.example.test:8443/base', 'https://api.example.test:8443/base'],
    ['https://api.example.test:08443', 'https://api.example.test:8443', 'https://api.example.test:8443'],
    ['https://a', 'https://a', 'https://a'],
    ['https://api-1.example.test/v1/x', 'https://api-1.example.test/v1/x', 'https://api-1.example.test/v1/x'],
    // D1: the scheme and the host are lower-cased; the path keeps its case
    ['HTTPS://API.Example.TEST', 'https://api.example.test', 'https://api.example.test'],
    ['Https://Api.Example.test/Base', 'https://api.example.test/Base', 'https://api.example.test/Base'],
    // plain http: never in release, in debug only for a listed host
    ['http://api.example.test', null, null],
    ['http://debug-host-one', null, 'http://debug-host-one'],
    ['http://debug-host-one:3002', null, 'http://debug-host-one:3002'],
    ['http://debug-host-two/path/', null, 'http://debug-host-two/path'],
    ['HTTP://DEBUG-HOST-ONE:3002', null, 'http://debug-host-one:3002'],
    ['http://debug-host-three', null, null],
    ['http://debug-host-one.example.test', null, null],
    ['https://debug-host-one', 'https://debug-host-one', 'https://debug-host-one'],
    // refused shapes
    ['ftp://api.example.test', null, null],
    ['//api.example.test', null, null],
    ['api.example.test', null, null],
    ['https://', null, null],
    ['https:///x', null, null],
    ['https://user:pw@api.example.test', null, null],
    ['https://user@api.example.test', null, null],
    ['https://api.example.test?x=1', null, null],
    ['https://api.example.test/p?x=1', null, null],
    ['https://api.example.test#frag', null, null],
    ['https://api.example.test:0', null, null],
    ['https://api.example.test:65536', null, null],
    ['https://api.example.test:99999', null, null],
    ['https://api.example.test:123456', null, null],
    ['https://api.example.test:', null, null],
    ['https://-api.example.test', null, null],
    ['https://api.example.test-', null, null],
    ['https://api..example.test', null, null],
    ['https://api.example.test/a/../b', null, null],
    ['https://api.example.test/a//b', null, null],
    ['https://api.example.test/./b', null, null],
    ['https://api_example.test', null, null],
    // whitespace and control characters
    [' https://api.example.test', null, null],
    ['https://api.example.test ', null, null],
    ['https://api .example.test', null, null],
    ['https://api.example.test\n', null, null],
    ['https://api.example.test\u0000', null, null],
    ['https://api.example.test/a b', null, null],
    ['', null, null],
  ])('%j -> release %j, debug %j', (input, inRelease, inDebug) => {
    expect(validateBaseUrl(input, release)).toBe(inRelease);
    expect(validateBaseUrl(input, debug)).toBe(inDebug);
  });

  it.each([[null], [undefined], [0], [443], [true], [{}], [[]], [['https://api.example.test']], [() => 'https://api.example.test']])(
    'a value that is not a string (%p) is refused',
    value => {
      expect(validateBaseUrl(value, release)).toBeNull();
      expect(validateBaseUrl(value, debug)).toBeNull();
    },
  );

  it('release with debug off and NO host list refuses every http address', () => {
    expect(validateBaseUrl('http://debug-host-one', { debug: false })).toBeNull();
    expect(validateBaseUrl('http://api.example.test', { debug: false })).toBeNull();
    expect(validateBaseUrl('https://api.example.test', { debug: false })).toBe('https://api.example.test');
  });

  it('debug with NO host list accepts https only (the list is the only way to allow http)', () => {
    expect(validateBaseUrl('http://debug-host-one', { debug: true })).toBeNull();
    expect(validateBaseUrl('https://api.example.test', { debug: true })).toBe('https://api.example.test');
  });

  it('the answer is idempotent: a normalised address validates to itself', () => {
    const once = validateBaseUrl('HTTPS://API.Example.test:8443/Base//', debug);
    expect(once).toBeNull(); // an empty path segment is refused, not repaired
    const clean = validateBaseUrl('HTTPS://API.Example.test:8443/Base/', debug) as string;
    expect(validateBaseUrl(clean, debug)).toBe(clean);
  });
});

// The module-level values: `apiConfig.ts` reads `__DEV__` once, when it is loaded, so each case loads a fresh copy with the flag set.
type DevFlag = { __DEV__?: boolean };

function loadWith(dev: boolean) {
  const flags = globalThis as unknown as DevFlag;
  const before = flags.__DEV__;
  flags.__DEV__ = dev;
  try {
    let loaded!: {
      config: typeof import('../src/app/config/apiConfig');
      client: typeof import('../src/services/api/apiClient');
    };
    jest.isolateModules(() => {
      loaded = {
        config: require('../src/app/config/apiConfig'),
        client: require('../src/services/api/apiClient'),
      };
    });
    return loaded;
  } finally {
    flags.__DEV__ = before;
  }
}

describe('the module-level addresses and the default client (D2)', () => {
  const originalFetch = (globalThis as { fetch?: unknown }).fetch;
  afterEach(() => {
    (globalThis as { fetch?: unknown }).fetch = originalFetch;
  });

  it('with debug OFF (a release build) both addresses are null and the default client sends nothing: notSent / api_unavailable', async () => {
    const { config, client } = loadWith(false);
    expect(config.identityBaseUrl).toBeNull();
    expect(config.captureBaseUrl).toBeNull();
    expect(config.API_BASE_URL).toBeNull();
    const fetchMock = jest.fn();
    (globalThis as { fetch?: unknown }).fetch = fetchMock;
    const result = await client.apiClient.request({ method: 'GET', path: '/api/v1/x', auth: false });
    expect(result).toEqual({ ok: false, failure: { class: 'notSent', code: 'api_unavailable' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('with debug ON the addresses are the validated debug addresses, API_BASE_URL is the Capture one, and the default client sends to it', async () => {
    const { config, client } = loadWith(true);
    expect(config.captureBaseUrl).not.toBeNull();
    expect(config.identityBaseUrl).not.toBeNull();
    expect(config.API_BASE_URL).toBe(config.captureBaseUrl);
    expect(String(config.captureBaseUrl).startsWith('http://')).toBe(true); // the one case where plain http is allowed
    const fetchMock = jest.fn(async () => ({ status: 200, headers: { get: () => null }, text: async () => '{}' }));
    (globalThis as { fetch?: unknown }).fetch = fetchMock;
    const result = await client.apiClient.request({ method: 'GET', path: '/api/v1/x', auth: false });
    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(`${config.captureBaseUrl}/api/v1/x`);
  });

  it('a client given its own base URL (the injected one) keeps it as given (D2): the six existing http fixtures are unchanged', async () => {
    const { client } = loadWith(false);
    const fetchMock = jest.fn(async () => ({ status: 200, headers: { get: () => null }, text: async () => '{}' }));
    const result = await client.createApiClient({ baseUrl: 'http://base.test', fetch: fetchMock }).request({ method: 'GET', path: '/x', auth: false });
    expect(result.ok).toBe(true);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('http://base.test/x');
  });
});
