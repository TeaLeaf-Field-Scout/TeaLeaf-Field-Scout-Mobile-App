// Separate file on purpose: a module mock that throws must not leak into the other loader tests.
jest.mock('@dr.pogodin/react-native-fs', () => {
  throw new Error('native module missing');
});

import { loadCameraFs, resetCameraFsLoaderForTests } from '../loadCameraFs';

describe('loadCameraFs when the library cannot load', () => {
  beforeEach(() => resetCameraFsLoaderForTests());

  test('answers a failure instead of throwing, and caches it', () => {
    const result = loadCameraFs();
    expect(result).toEqual({ ok: false, error: 'native module missing' });
    expect(loadCameraFs()).toBe(result);
  });
});
