/**
 * @format
 *
 * Step 3, Image Quality Check, phase 2: loading the pixels of a photo through the image library. The library is a
 * stand-in object here; nothing native runs.
 */
import { createPixelLoader, targetSize, toRawPixels } from '../loadPhotoPixels';
import type { NativeImageLibrary } from '../loadPhotoPixels';
import { toLuma } from '../../../features/observations/camera/quality/photoQualityAnalyzer';

interface StandIn {
  width: number;
  height: number;
  resizeAsync: jest.Mock;
  toRawPixelDataAsync: jest.Mock;
  dispose: jest.Mock;
}

function image(width: number, height: number, overrides: Partial<StandIn> = {}, format = 'RGBA'): StandIn {
  const self: StandIn = {
    width,
    height,
    resizeAsync: jest.fn(),
    toRawPixelDataAsync: jest.fn(async () => ({ buffer: new Uint8Array(width * height * 4).buffer, width, height, pixelFormat: format })),
    dispose: jest.fn(),
    ...overrides,
  };
  return self;
}

describe('targetSize', () => {
  test('keeps the aspect ratio, caps the longest edge, and never enlarges', () => {
    expect(targetSize(1440, 1920, 320)).toEqual({ width: 240, height: 320 });
    expect(targetSize(1920, 1088, 320)).toEqual({ width: 320, height: 181 });
    expect(targetSize(100, 80, 320)).toEqual({ width: 100, height: 80 });
    expect(targetSize(320, 200, 320)).toEqual({ width: 320, height: 200 });
  });

  test('never goes below one pixel, and a bad limit leaves the size alone', () => {
    expect(targetSize(10000, 2, 100)).toEqual({ width: 100, height: 1 });
    expect(targetSize(500, 400, Number.NaN)).toEqual({ width: 500, height: 400 });
    expect(targetSize(500, 400, 0)).toEqual({ width: 500, height: 400 });
  });
});

describe('toRawPixels (format and row stride)', () => {
  test('a tightly packed buffer needs no stride and the format is passed through', () => {
    const raw = toRawPixels({ buffer: new Uint8Array(4 * 3 * 2).buffer, width: 3, height: 2, pixelFormat: 'BGRA' });
    expect(raw.rowStride).toBeUndefined();
    expect(raw.pixelFormat).toBe('BGRA');
    expect([raw.width, raw.height]).toEqual([3, 2]);
  });

  test('a buffer with padded rows reports its real row length, so padding is never read as picture', () => {
    // 3 x 2 RGBA with 16-byte rows (12 bytes of pixels + 4 of padding).
    const bytes = new Uint8Array(16 * 2);
    bytes.set([200, 200, 200, 255, 100, 100, 100, 255, 50, 50, 50, 255, 7, 7, 7, 7], 0);
    bytes.set([10, 10, 10, 255, 20, 20, 20, 255, 30, 30, 30, 255, 7, 7, 7, 7], 16);
    const raw = toRawPixels({ buffer: bytes.buffer, width: 3, height: 2, pixelFormat: 'RGBA' });
    expect(raw.rowStride).toBe(16);
    expect(Array.from(toLuma(raw)?.data ?? [])).toEqual([200, 100, 50, 10, 20, 30]);
  });

  test('three-byte formats are handled', () => {
    const raw = toRawPixels({ buffer: new Uint8Array(3 * 4 * 2).buffer, width: 4, height: 2, pixelFormat: 'RGB' });
    expect(raw.rowStride).toBeUndefined();
    expect(toLuma(raw)).not.toBeNull();
  });

  test('an unknown format is passed through unchanged and is not usable by the analyzer', () => {
    const raw = toRawPixels({ buffer: new Uint8Array(40).buffer, width: 2, height: 5, pixelFormat: 'unknown' });
    expect(raw.rowStride).toBeUndefined();
    expect(toLuma(raw)).toBeNull();
  });
});

describe('the pixel loader', () => {
  test('loads the file, downsizes it natively to the limit, reads CPU pixels, and releases both images', async () => {
    const small = image(240, 320);
    const big = image(1440, 1920, { resizeAsync: jest.fn(async () => small) });
    const library: NativeImageLibrary = { loadImage: jest.fn(async () => big) };
    const raw = await createPixelLoader(library).loadPixels('/data/photo.jpg', 320);
    expect(library.loadImage).toHaveBeenCalledWith({ filePath: '/data/photo.jpg' });
    expect(big.resizeAsync).toHaveBeenCalledWith(240, 320);
    expect(small.toRawPixelDataAsync).toHaveBeenCalledWith(false);
    expect(big.toRawPixelDataAsync).not.toHaveBeenCalled();
    expect([raw.width, raw.height, raw.pixelFormat]).toEqual([240, 320, 'RGBA']);
    expect(small.dispose).toHaveBeenCalledTimes(1);
    expect(big.dispose).toHaveBeenCalledTimes(1);
  });

  test('an image that already fits is not resized (and is released once)', async () => {
    const tiny = image(200, 100);
    const raw = await createPixelLoader({ loadImage: async () => tiny }).loadPixels('/p.jpg', 320);
    expect(tiny.resizeAsync).not.toHaveBeenCalled();
    expect(raw.width).toBe(200);
    expect(tiny.dispose).toHaveBeenCalledTimes(1);
  });

  test('a synchronous loadImage result is accepted too', async () => {
    const tiny = image(10, 10);
    await expect(createPixelLoader({ loadImage: () => tiny }).loadPixels('/p.jpg', 320)).resolves.toBeDefined();
  });

  test('a load failure rejects (the adapter turns it into "unable to check")', async () => {
    const loader = createPixelLoader({ loadImage: async () => Promise.reject(new Error('cannot decode')) });
    await expect(loader.loadPixels('/bad.jpg', 320)).rejects.toThrow('cannot decode');
  });

  test('a failed downsize still releases the loaded image', async () => {
    const big = image(1440, 1920, { resizeAsync: jest.fn(async () => Promise.reject(new Error('resize failed'))) });
    await expect(createPixelLoader({ loadImage: async () => big }).loadPixels('/p.jpg', 320)).rejects.toThrow('resize failed');
    expect(big.dispose).toHaveBeenCalledTimes(1);
  });

  test('a failed pixel read still releases both images', async () => {
    const small = image(240, 320, { toRawPixelDataAsync: jest.fn(async () => Promise.reject(new Error('no pixels'))) });
    const big = image(1440, 1920, { resizeAsync: jest.fn(async () => small) });
    await expect(createPixelLoader({ loadImage: async () => big }).loadPixels('/p.jpg', 320)).rejects.toThrow('no pixels');
    expect(small.dispose).toHaveBeenCalledTimes(1);
    expect(big.dispose).toHaveBeenCalledTimes(1);
  });

  test('a dispose that throws never breaks the result', async () => {
    const tiny = image(10, 10, { dispose: jest.fn(() => { throw new Error('already gone'); }) });
    await expect(createPixelLoader({ loadImage: async () => tiny }).loadPixels('/p.jpg', 320)).resolves.toBeDefined();
  });

  test('the loader never asks for a file to be written, rotated or saved', async () => {
    const tiny = image(10, 10);
    const keys = Object.keys(tiny);
    await createPixelLoader({ loadImage: async () => tiny }).loadPixels('/p.jpg', 320);
    expect(keys.sort()).toEqual(['dispose', 'height', 'resizeAsync', 'toRawPixelDataAsync', 'width']);
  });
});

describe('the decoded size of the file travels with the pixels', () => {
  test('sourceWidth and sourceHeight are the size of the ORIGINAL image, not of the downscaled copy', async () => {
    const small = image(240, 320);
    const big = image(1440, 1920, { resizeAsync: jest.fn(async () => small) });
    const raw = await createPixelLoader({ loadImage: async () => big }).loadPixels('/p.jpg', 320);
    expect([raw.width, raw.height]).toEqual([240, 320]);
    expect([raw.sourceWidth, raw.sourceHeight]).toEqual([1440, 1920]);
  });

  test('an image that already fits reports its own size as both', async () => {
    const tiny = image(200, 100);
    const raw = await createPixelLoader({ loadImage: async () => tiny }).loadPixels('/p.jpg', 320);
    expect([raw.sourceWidth, raw.sourceHeight]).toEqual([200, 100]);
  });
});
