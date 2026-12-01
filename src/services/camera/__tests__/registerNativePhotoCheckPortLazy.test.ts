/**
 * @format
 *
 * Step 3, Image Quality Check, phase 2: registering the photo-check port loads NO native library; the first check loads
 * each once; a library that cannot load is "unavailable", never a crash. Own file because it replaces the libraries with
 * counting stand-ins, which must not leak into other tests.
 */
import { createNativePhotoCheckPort } from '../createNativePhotoCheckPort';
import { registerNativePhotoCheckPort } from '../registerNativePhotoCheckPort';
import { resetCameraFsLoaderForTests } from '../loadCameraFs';
import { resetPhotoPixelLoaderForTests } from '../loadPhotoPixels';

let mockImageLoads = 0;
let mockFsLoads = 0;
let mockImageBroken = false;

jest.mock('react-native-nitro-image', () => {
  mockImageLoads += 1;
  if (mockImageBroken) {
    throw new Error('Cannot find native module NitroImage');
  }
  const pixels = new Uint8Array(32 * 24 * 4).fill(120);
  const image = {
    width: 32,
    height: 24,
    resizeAsync: jest.fn(),
    toRawPixelDataAsync: jest.fn(async () => ({ buffer: pixels.buffer, width: 32, height: 24, pixelFormat: 'RGBA' })),
    dispose: jest.fn(),
  };
  return { loadImage: jest.fn(async () => image) };
});

jest.mock('@dr.pogodin/react-native-fs', () => {
  mockFsLoads += 1;
  return {
    DocumentDirectoryPath: '/files',
    exists: jest.fn(async () => true),
    stat: jest.fn(async () => ({ size: 400000 })),
    read: jest.fn(async () => '/9j/'),
    mkdir: jest.fn(),
    moveFile: jest.fn(),
    unlink: jest.fn(),
  };
});

beforeEach(() => {
  resetCameraFsLoaderForTests();
  resetPhotoPixelLoaderForTests();
});

describe('lazy loading around the registration', () => {
  test('importing, building and registering the port loads neither the image library nor the file system', () => {
    const register = jest.fn();
    expect(registerNativePhotoCheckPort(register)).toBe(true);
    createNativePhotoCheckPort();
    expect(register).toHaveBeenCalledTimes(1);
    expect(mockImageLoads).toBe(0);
    expect(mockFsLoads).toBe(0);
  });

  test('the first check loads each library once, and a second check loads nothing more', async () => {
    const port = createNativePhotoCheckPort({ getMetadata: () => ({ width: 1440, height: 1920 }) });
    const first = await port.checkPhoto('ph_1', 'file:///p/ph_1.jpg');
    const second = await port.checkPhoto('ph_2', 'file:///p/ph_2.jpg');
    expect(first.kind).toBe('completed');
    expect(second.kind).toBe('completed');
    expect(mockImageLoads).toBe(1);
    expect(mockFsLoads).toBe(1);
  });
});

describe('registration', () => {
  test('registers only the photo-check port, through the function it is given', () => {
    const received: unknown[] = [];
    expect(registerNativePhotoCheckPort(ports => received.push(ports))).toBe(true);
    const only = received[0] as { photoCheck: unknown };
    expect(Object.keys(only)).toEqual(['photoCheck']);
    expect(typeof (only.photoCheck as { checkPhoto: unknown }).checkPhoto).toBe('function');
  });

  test('is repeatable: each call registers a fresh port and nothing accumulates', () => {
    const register = jest.fn();
    expect(registerNativePhotoCheckPort(register)).toBe(true);
    expect(registerNativePhotoCheckPort(register)).toBe(true);
    expect(register).toHaveBeenCalledTimes(2);
  });

  test('never throws: a registration function that throws answers false', () => {
    expect(
      registerNativePhotoCheckPort(() => {
        throw new Error('nope');
      }),
    ).toBe(false);
  });
});

describe('a native image library that cannot load', () => {
  test('the check answers unavailable (unable to check), never throws, and the app is unharmed', async () => {
    jest.resetModules();
    mockImageBroken = true;
    try {
      const { createNativePhotoCheckPort: build } = require('../createNativePhotoCheckPort') as typeof import('../createNativePhotoCheckPort');
      const { resetPhotoPixelLoaderForTests: reset } = require('../loadPhotoPixels') as typeof import('../loadPhotoPixels');
      reset();
      await expect(build().checkPhoto('ph_1', 'file:///p/ph_1.jpg')).resolves.toEqual({ kind: 'unavailable' });
    } finally {
      mockImageBroken = false;
    }
  });
});
