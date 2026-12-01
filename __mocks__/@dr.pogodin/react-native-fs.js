// Jest mock for the file-system library (Camera module, phase C5.1). The real module needs the native
// side; tests that need file behaviour inject a fake `FsLike` instead. This mock only lets the lazy
// loader (`loadCameraFs`) be exercised: every call is a jest.fn the test can program.
module.exports = {
  DocumentDirectoryPath: '/data/user/0/mock/files',
  CachesDirectoryPath: '/data/user/0/mock/cache',
  exists: jest.fn(() => Promise.resolve(true)),
  stat: jest.fn(() => Promise.resolve({ size: 1 })),
  read: jest.fn(() => Promise.resolve('/9j/')),
  mkdir: jest.fn(() => Promise.resolve()),
  moveFile: jest.fn(() => Promise.resolve()),
  unlink: jest.fn(() => Promise.resolve()),
  // The cache sweep lists the cache folder; an empty folder by default.
  readDir: jest.fn(() => Promise.resolve([])),
};
