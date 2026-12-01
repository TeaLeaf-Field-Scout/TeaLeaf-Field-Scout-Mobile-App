/**
 * @format
 *
 * Step 3, Image Quality Check, phase 2: the native photo-check ADAPTER, with a stand-in image loader and file system.
 * Every failure must end as "unable to check"; none may end as a pass.
 */
import { createNativePhotoCheckPort, toFilePath } from '../createNativePhotoCheckPort';
import type { NativePhotoCheckPortDeps } from '../createNativePhotoCheckPort';
import type { FsLike } from '../cameraFs';
import type { RawPixels } from '../../../features/observations/camera/quality/photoQualityAnalyzer';
import { DEFAULT_QUALITY_THRESHOLDS } from '../../../features/observations/camera/quality/photoQualityTypes';
import type { CriterionResult, QualityCriterion } from '../../../features/observations/camera/quality/photoQualityTypes';
import { JPEG_SIGNATURE_BASE64 } from '../photoValidation';

const PATH = '/data/user/0/app/files/photos/staging/ph_1.jpg';
const URI = `file://${PATH}`;

/** A sharp, well lit 64 x 48 RGBA picture. */
function sharpPixels(): RawPixels {
  const width = 64;
  const height = 48;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const v = (Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0 ? 80 : 170;
      const i = (y * width + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { data, width, height, pixelFormat: 'RGBA' };
}

function fakeFs(overrides: Partial<Record<keyof FsLike, unknown>> = {}) {
  const fs = {
    exists: jest.fn(async () => true),
    size: jest.fn(async () => 400000),
    readBase64: jest.fn(async () => JPEG_SIGNATURE_BASE64),
    mkdir: jest.fn(),
    moveFile: jest.fn(),
    unlink: jest.fn(),
    ...overrides,
  };
  return fs as unknown as FsLike & typeof fs;
}

function deps(over: Partial<NativePhotoCheckPortDeps> & { pixels?: () => Promise<RawPixels> } = {}) {
  const fs = fakeFs();
  const loadPixels = jest.fn(async (_filePath: string, _maxEdge: number): Promise<RawPixels> => (over.pixels ? over.pixels() : sharpPixels()));
  const built: NativePhotoCheckPortDeps = {
    loadImage: () => ({ ok: true, value: { loadPixels } }),
    loadFs: () => ({ ok: true, value: fs }),
    getMetadata: () => ({ width: 1440, height: 1920 }),
    ...over,
  };
  delete (built as { pixels?: unknown }).pixels;
  return { built, fs, loadPixels };
}

const criterion = (result: { kind: string; report?: { criteria: readonly CriterionResult[] } }, name: QualityCriterion) => {
  const found = result.report?.criteria.find(c => c.criterion === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

describe('toFilePath', () => {
  test('strips the file scheme and leaves a plain path alone', () => {
    expect(toFilePath('file:///data/a.jpg')).toBe('/data/a.jpg');
    expect(toFilePath('/data/a.jpg')).toBe('/data/a.jpg');
  });
});

describe('a normal check', () => {
  test('returns a completed STRUCTURED report: passed, one result per criterion, measurements, thresholds version', async () => {
    const { built, loadPixels } = deps();
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    if (result.kind !== 'completed') throw new Error(`expected completed, got ${result.kind}`);
    expect(result.report.outcome).toBe('passed');
    expect(result.report.criteria.map(c => c.criterion)).toEqual(['sharpness', 'lighting', 'resolution', 'fileValidity']);
    expect(result.report.measurements.shortEdge).toBe(1440);
    expect(result.report.measurements.laplacianVariance).toEqual(expect.any(Number));
    expect(result.report.thresholdsVersion).toBe(DEFAULT_QUALITY_THRESHOLDS.version);
    expect(loadPixels).toHaveBeenCalledWith(PATH, DEFAULT_QUALITY_THRESHOLDS.analysisMaxEdge);
  });

  test('reads the stored file only: it never writes, moves or deletes', async () => {
    const { built, fs } = deps();
    await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    expect(fs.mkdir).not.toHaveBeenCalled();
    expect(fs.moveFile).not.toHaveBeenCalled();
    expect(fs.unlink).not.toHaveBeenCalled();
    expect(fs.readBase64).toHaveBeenCalledWith(PATH, 3, 0);
  });

  test('the file facts and the real dimensions feed resolution and validity', async () => {
    const { built } = deps({ getMetadata: () => ({ width: 600, height: 800 }) });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    expect(criterion(result, 'resolution')).toMatchObject({ outcome: 'needsImprovement', reason: 'small', value: 600 });
    expect(criterion(result, 'fileValidity').outcome).toBe('passed');
  });

  test('custom thresholds are used and recorded', async () => {
    const thresholds = { ...DEFAULT_QUALITY_THRESHOLDS, version: 'unit-test-set', analysisMaxEdge: 128 };
    const { built, loadPixels } = deps({ thresholds });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    expect(loadPixels).toHaveBeenCalledWith(PATH, 128);
    expect(result.kind === 'completed' && result.report.thresholdsVersion).toBe('unit-test-set');
  });

  test('works for several photos in turn, each answered for its own file', async () => {
    const { built, loadPixels } = deps();
    const port = createNativePhotoCheckPort(built);
    await port.checkPhoto('a', 'file:///p/a.jpg');
    await port.checkPhoto('b', 'file:///p/b.jpg');
    expect(loadPixels.mock.calls.map(c => c[0])).toEqual(['/p/a.jpg', '/p/b.jpg']);
  });
});

describe('failures end as unable to check, never as a pass', () => {
  test('the image library is not available in this build: unavailable (nothing was checked)', async () => {
    const { built, loadPixels } = deps({ loadImage: () => ({ ok: false, error: 'Cannot find native module NitroImage' }) });
    await expect(createNativePhotoCheckPort(built).checkPhoto('ph_1', URI)).resolves.toEqual({ kind: 'unavailable' });
    expect(loadPixels).not.toHaveBeenCalled();
  });

  test('the pixels cannot be loaded: a completed report whose sharpness and lighting are unable to check, overall unable to check', async () => {
    const { built } = deps({ pixels: async () => Promise.reject(new Error('cannot decode')) });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    if (result.kind !== 'completed') throw new Error('expected completed');
    expect(result.report.outcome).toBe('unableToCheck');
    expect(criterion(result, 'sharpness')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable' });
    expect(criterion(result, 'lighting')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable' });
    // The photo could not be opened, so NOTHING is shown as passed: the capture metadata alone does not establish the resolution,
    // and a file that cannot be opened is not confirmed valid.
    expect(criterion(result, 'fileValidity')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable' });
    expect(criterion(result, 'resolution')).toMatchObject({ outcome: 'unableToCheck', reason: 'unreadable', value: null });
    expect(result.report.criteria.some(c => c.outcome === 'passed')).toBe(false);
  });

  test('a TRUNCATED jpeg (valid signature, tiny size, pixels that cannot be decoded) is unable to check with no passed badge', async () => {
    const fs = fakeFs({ size: jest.fn(async () => 100) });
    const { built } = deps({ loadFs: () => ({ ok: true, value: fs }), pixels: async () => Promise.reject(new Error('Premature end of JPEG')) });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    if (result.kind !== 'completed') throw new Error('expected completed');
    expect(result.report.outcome).toBe('unableToCheck');
    expect(result.report.criteria.map(c => c.outcome)).toEqual(['unableToCheck', 'unableToCheck', 'unableToCheck', 'unableToCheck']);
  });

  test('a file that is not a JPEG at all is Failed overall, its file validity is Failed, and no criterion passes', async () => {
    const fs = fakeFs({ size: jest.fn(async () => 13), readBase64: jest.fn(async () => 'bm90') });
    const { built } = deps({ loadFs: () => ({ ok: true, value: fs }), pixels: async () => Promise.reject(new Error('unknown image format')) });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    if (result.kind !== 'completed') throw new Error('expected completed');
    expect(result.report.outcome).toBe('failed');
    expect(criterion(result, 'fileValidity')).toMatchObject({ outcome: 'failed', reason: 'invalidFile' });
    expect(criterion(result, 'resolution').outcome).toBe('unableToCheck');
    expect(result.report.criteria.some(c => c.outcome === 'passed')).toBe(false);
  });

  test('the resolution is taken from the decoded size the loader reports, not from the capture metadata', async () => {
    const { built } = deps({
      getMetadata: () => ({ width: 1440, height: 1920 }),
      pixels: async () => ({ ...sharpPixels(), sourceWidth: 800, sourceHeight: 600 }),
    });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    expect(criterion(result, 'resolution')).toMatchObject({ outcome: 'needsImprovement', reason: 'small', value: 600 });
  });

  test.each([
    ['an unknown pixel format', { ...sharpPixels(), pixelFormat: 'unknown' }],
    ['a truncated buffer', { ...sharpPixels(), data: new Uint8Array(10) }],
    ['zero dimensions', { ...sharpPixels(), width: 0 }],
  ])('%s from the library is unable to check', async (_name, pixels) => {
    const { built } = deps({ pixels: async () => pixels as RawPixels });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    expect(result.kind === 'completed' && result.report.outcome).toBe('unableToCheck');
  });

  test('the file system is not available: validity cannot be confirmed, so the check is unable to check (not a pass)', async () => {
    const { built } = deps({ loadFs: () => ({ ok: false, error: 'no fs' }) });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    if (result.kind !== 'completed') throw new Error('expected completed');
    expect(criterion(result, 'fileValidity')).toMatchObject({ outcome: 'unableToCheck', reason: 'missing' });
    expect(result.report.outcome).toBe('unableToCheck');
  });

  test('the file system throws: the facts stay unknown and the check is unable to check', async () => {
    const fs = fakeFs({ exists: jest.fn(async () => Promise.reject(new Error('io'))) });
    const { built } = deps({ loadFs: () => ({ ok: true, value: fs }) });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    expect(result.kind === 'completed' && result.report.outcome).toBe('unableToCheck');
  });

  test('a file that is not there fails the file validity (it reads as an empty file)', async () => {
    const fs = fakeFs({ exists: jest.fn(async () => false) });
    const { built } = deps({ loadFs: () => ({ ok: true, value: fs }) });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    expect(criterion(result, 'fileValidity')).toMatchObject({ outcome: 'failed', reason: 'invalidFile' });
    expect(result.kind === 'completed' && result.report.outcome).toBe('failed');
  });

  test('an empty file fails, and a file without the JPEG signature fails', async () => {
    const empty = fakeFs({ size: jest.fn(async () => 0) });
    const emptyResult = await createNativePhotoCheckPort(deps({ loadFs: () => ({ ok: true, value: empty }) }).built).checkPhoto('ph_1', URI);
    expect(criterion(emptyResult, 'fileValidity').outcome).toBe('failed');
    const notJpeg = fakeFs({ readBase64: jest.fn(async () => 'iVBO') });
    const notJpegResult = await createNativePhotoCheckPort(deps({ loadFs: () => ({ ok: true, value: notJpeg }) }).built).checkPhoto('ph_1', URI);
    expect(criterion(notJpegResult, 'fileValidity')).toMatchObject({ outcome: 'failed', reason: 'invalidFile' });
  });

  test('no capture metadata: the resolution cannot be checked, so the check is unable to check', async () => {
    const { built } = deps({ getMetadata: () => undefined });
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI);
    expect(criterion(result, 'resolution')).toMatchObject({ outcome: 'unableToCheck', reason: 'missing' });
    expect(result.kind === 'completed' && result.report.outcome).toBe('unableToCheck');
  });

  test.each([
    ['an empty id', '', URI],
    ['an empty reference', 'ph_1', ''],
    ['a non-string id', 5 as unknown as string, URI],
    ['a non-string reference', 'ph_1', null as unknown as string],
  ])('%s answers failed without touching the library', async (_name, id, uri) => {
    const { built, loadPixels } = deps();
    await expect(createNativePhotoCheckPort(built).checkPhoto(id, uri)).resolves.toEqual({ kind: 'failed' });
    expect(loadPixels).not.toHaveBeenCalled();
  });

  test('an unexpected throw anywhere answers failed and never rejects', async () => {
    const { built } = deps({
      getMetadata: () => {
        throw new Error('metadata store exploded');
      },
    });
    await expect(createNativePhotoCheckPort(built).checkPhoto('ph_1', URI)).resolves.toEqual({ kind: 'failed' });
    const throwingLoader = deps({
      loadImage: () => {
        throw new Error('loader exploded');
      },
    });
    await expect(createNativePhotoCheckPort(throwingLoader.built).checkPhoto('ph_1', URI)).resolves.toEqual({ kind: 'failed' });
  });
});

describe('cancellation', () => {
  test('already cancelled: nothing is loaded and the answer is failed (which the caller drops)', async () => {
    const { built, loadPixels, fs } = deps();
    const result = await createNativePhotoCheckPort(built).checkPhoto('ph_1', URI, { cancelled: true });
    expect(result).toEqual({ kind: 'failed' });
    expect(loadPixels).not.toHaveBeenCalled();
    expect(fs.exists).not.toHaveBeenCalled();
  });

  test('cancelled while the file facts are being read: the pixels are never loaded', async () => {
    const signal = { cancelled: false };
    const fs = fakeFs({
      size: jest.fn(async () => {
        signal.cancelled = true;
        return 400000;
      }),
    });
    const { built, loadPixels } = deps({ loadFs: () => ({ ok: true, value: fs }) });
    await expect(createNativePhotoCheckPort(built).checkPhoto('ph_1', URI, signal)).resolves.toEqual({ kind: 'failed' });
    expect(loadPixels).not.toHaveBeenCalled();
  });

  test('cancelled while the pixels are loading: the analysis is not run and the answer is failed', async () => {
    const signal = { cancelled: false };
    const { built } = deps({
      pixels: async () => {
        signal.cancelled = true;
        return sharpPixels();
      },
    });
    await expect(createNativePhotoCheckPort(built).checkPhoto('ph_1', URI, signal)).resolves.toEqual({ kind: 'failed' });
  });
});
