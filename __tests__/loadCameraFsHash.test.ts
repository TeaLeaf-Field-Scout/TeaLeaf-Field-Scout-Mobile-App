/** @format */
// The read-only sha256 addition to the RNFS wrapper (mobile P0 slice 3). UNVERIFIED on a device: only the delegation is tested here.
const mockHash = jest.fn(async (...args: unknown[]) => (args.length >= 0 ? 'ab'.repeat(32) : ''));
jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/synthetic/files',
  exists: jest.fn(),
  stat: jest.fn(),
  read: jest.fn(),
  mkdir: jest.fn(),
  moveFile: jest.fn(),
  unlink: jest.fn(),
  hash: (...args: unknown[]) => mockHash(...args),
}));

import { loadCameraFs, resetCameraFsLoaderForTests } from '../src/services/camera/loadCameraFs';

it('sha256 delegates to RNFS.hash(path, "sha256") and nothing else', async () => {
  resetCameraFsLoaderForTests();
  const loaded = loadCameraFs();
  expect(loaded.ok).toBe(true);
  if (loaded.ok) {
    await expect(loaded.value.sha256?.('/synthetic/files/a.jpg')).resolves.toBe('ab'.repeat(32));
    expect(mockHash).toHaveBeenCalledWith('/synthetic/files/a.jpg', 'sha256');
  }
});
