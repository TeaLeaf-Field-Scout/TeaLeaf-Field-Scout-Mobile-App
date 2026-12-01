import { loadCameraFs, resetCameraFsLoaderForTests } from '../loadCameraFs';

// Uses the root Jest mock `__mocks__/@dr.pogodin/react-native-fs.js` (no native module in Jest).
const RNFS = require('@dr.pogodin/react-native-fs') as Record<string, jest.Mock | string>;

beforeEach(() => {
  resetCameraFsLoaderForTests();
  for (const value of Object.values(RNFS)) {
    if (typeof value === 'function') value.mockClear();
  }
});

describe('loadCameraFs', () => {
  test('loads once, exposes the app-private root and caches the answer', () => {
    const first = loadCameraFs();
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.privateRoot).toBe('/data/user/0/mock/files');
    expect(loadCameraFs()).toBe(first);
  });

  test('size is read through stat as a number (even when the library reports a string)', async () => {
    (RNFS.stat as jest.Mock).mockResolvedValueOnce({ size: '2048' });
    const loaded = loadCameraFs();
    if (!loaded.ok) throw new Error('expected the mock to load');
    await expect(loaded.value.size('/p.jpg')).resolves.toBe(2048);
  });

  test('reads base64 with the requested length and position, and forwards move/unlink/mkdir/exists', async () => {
    const loaded = loadCameraFs();
    if (!loaded.ok) throw new Error('expected the mock to load');
    await expect(loaded.value.readBase64('/p.jpg', 3, 0)).resolves.toBe('/9j/');
    expect(RNFS.read).toHaveBeenCalledWith('/p.jpg', 3, 0, 'base64');
    await loaded.value.moveFile('/a', '/b');
    expect(RNFS.moveFile).toHaveBeenCalledWith('/a', '/b');
    await loaded.value.unlink('/a');
    expect(RNFS.unlink).toHaveBeenCalledWith('/a');
    await loaded.value.mkdir('/d');
    expect(RNFS.mkdir).toHaveBeenCalledWith('/d');
    await expect(loaded.value.exists('/a')).resolves.toBe(true);
  });
});
