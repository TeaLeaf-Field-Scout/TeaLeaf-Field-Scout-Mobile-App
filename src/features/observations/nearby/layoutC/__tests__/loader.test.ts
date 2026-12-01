import { decodeCell } from '../decodeCell';
import { createCellLoader, createMemoryCellSource } from '../cellSource';
import type { CellSource } from '../cellSource';
import { decodeContext, parseKey, syntheticManifestInput, vectorById, vectorBytes } from '../../testing/fixtures';
import { base, encodeCell, SYNTHETIC_KEY } from '../../testing/syntheticEncoder';

// The decoder is wrapped (not replaced) so a test can see whether and how the loader called it.
jest.mock('../decodeCell', () => {
  const actual = jest.requireActual('../decodeCell');
  return { ...actual, decodeCell: jest.fn(actual.decodeCell) };
});

const decodeSpy = decodeCell as unknown as jest.Mock;
const coord = parseKey(SYNTHETIC_KEY);
const oneRecord = encodeCell(SYNTHETIC_KEY, [base({ name: 'Tv' })]);
const twoRecords = encodeCell(SYNTHETIC_KEY, [base({ idNumber: 1 }), base({ idNumber: 2 })]);
const zeroRecords = Uint8Array.from([0x4f, 0x43, 0x02, 0x00]);
const manifestWith = (cells: Record<string, number>): Record<string, unknown> => ({ ...syntheticManifestInput, cells });

function loaderFor(cells: Record<string, number>, files: Record<string, Uint8Array>, options?: Parameters<typeof createCellLoader>[2]) {
  const created = createCellLoader(manifestWith(cells), createMemoryCellSource(files), options);
  if (!created.ok) {
    throw new Error('loader not created: ' + created.code);
  }
  return created.loader;
}

beforeEach(() => {
  decodeSpy.mockClear();
});

describe('createCellLoader: the manifest is validated before the loader exists', () => {
  const source = createMemoryCellSource({});

  test('a malformed manifest returns INVALID_MANIFEST and no loader', () => {
    for (const input of [null, [], {}, { ...syntheticManifestInput, extra: 1 }, { ...syntheticManifestInput, cells: [] }]) {
      expect(createCellLoader(input, source)).toEqual({ ok: false, code: 'INVALID_MANIFEST' });
    }
  });

  test('an unsupported version returns UNSUPPORTED_VERSION', () => {
    expect(createCellLoader({ ...syntheticManifestInput, v: 1 }, source)).toEqual({ ok: false, code: 'UNSUPPORTED_VERSION' });
    expect(createCellLoader({ v: 3 }, source)).toEqual({ ok: false, code: 'UNSUPPORTED_VERSION' });
  });

  test('a valid manifest returns a loader', () => {
    const created = createCellLoader(syntheticManifestInput, source);
    expect(created.ok).toBe(true);
  });

  test('the manifest is copied: later changes to the input do not change the loader', async () => {
    const input = { ...syntheticManifestInput, cells: { [SYNTHETIC_KEY]: 1 } } as { cells: Record<string, number> };
    const created = createCellLoader(input, createMemoryCellSource({ [SYNTHETIC_KEY]: oneRecord }));
    input.cells[SYNTHETIC_KEY] = 5;
    expect(created.ok && (await created.loader.load(coord)).kind).toBe('records');
  });
});

describe('loader: missing cells (X06)', () => {
  test('a LISTED cell whose file is missing is unavailable, and the decoder is not called', async () => {
    const loader = loaderFor({ [SYNTHETIC_KEY]: 1 }, {});
    expect(await loader.load(coord)).toEqual({ kind: 'unavailable' });
    expect(decodeSpy).not.toHaveBeenCalled();
  });

  test('an UNLISTED cell with no file is empty, and the decoder is not called', async () => {
    const loader = loaderFor({}, {});
    expect(await loader.load(coord)).toEqual({ kind: 'empty' });
    expect(decodeSpy).not.toHaveBeenCalled();
  });

  test('a source that rejects is unavailable and the decoder is not called', async () => {
    const failing: CellSource = { getCell: () => Promise.reject(new Error('disk failure')) };
    const created = createCellLoader(manifestWith({ [SYNTHETIC_KEY]: 1 }), failing);
    expect(created.ok && (await created.loader.load(coord))).toEqual({ kind: 'unavailable' });
    const unlisted = createCellLoader(manifestWith({}), failing);
    expect(unlisted.ok && (await unlisted.loader.load(coord))).toEqual({ kind: 'unavailable' });
    expect(decodeSpy).not.toHaveBeenCalled();
  });

  test('a source that throws synchronously is unavailable', async () => {
    const throwing: CellSource = {
      getCell: () => {
        throw new Error('sync failure');
      },
    };
    const created = createCellLoader(manifestWith({ [SYNTHETIC_KEY]: 1 }), throwing);
    expect(created.ok && (await created.loader.load(coord))).toEqual({ kind: 'unavailable' });
    expect(decodeSpy).not.toHaveBeenCalled();
  });

  test('a source that returns something that is not a Uint8Array is unavailable', async () => {
    for (const value of ['4f4302', [0x4f, 0x43, 0x02, 0], {}, 7]) {
      const odd: CellSource = { getCell: () => Promise.resolve(value as unknown as Uint8Array) };
      const created = createCellLoader(manifestWith({ [SYNTHETIC_KEY]: 1 }), odd);
      expect(created.ok && (await created.loader.load(coord))).toEqual({ kind: 'unavailable' });
    }
    expect(decodeSpy).not.toHaveBeenCalled();
  });
});

describe('loader: expected counts and the decoder call', () => {
  test('a listed cell is decoded and returned as records', async () => {
    const loader = loaderFor({ [SYNTHETIC_KEY]: 1 }, { [SYNTHETIC_KEY]: oneRecord });
    const result = await loader.load(coord);
    expect(result.kind).toBe('records');
    if (result.kind === 'records') {
      expect(result.cell.records).toHaveLength(1);
      expect(result.cell.coord).toEqual(coord);
    }
  });

  test('the decoder receives ONLY {classes, subs} as context and the expected count as a plain number', async () => {
    const loader = loaderFor({ [SYNTHETIC_KEY]: 1 }, { [SYNTHETIC_KEY]: oneRecord });
    await loader.load(coord);
    expect(decodeSpy).toHaveBeenCalledTimes(1);
    const [bytes, calledCoord, context, options] = decodeSpy.mock.calls[0];
    expect(bytes).toBe(oneRecord);
    expect(calledCoord).toEqual(coord);
    expect(Object.keys(context).sort()).toEqual(['classes', 'subs']);
    expect(context.classes).toEqual(decodeContext().classes);
    expect(options.expectedCount).toBe(1);
    expect(typeof options.expectedCount).toBe('number');
  });

  test('an unlisted cell is decoded with an expected count of 0', async () => {
    const loader = loaderFor({}, { [SYNTHETIC_KEY]: oneRecord });
    await loader.load(coord);
    expect(decodeSpy.mock.calls[0][3].expectedCount).toBe(0);
  });

  test('an unlisted cell holding records is COUNT_MISMATCH', async () => {
    const loader = loaderFor({}, { [SYNTHETIC_KEY]: oneRecord });
    const result = await loader.load(coord);
    expect(result.kind === 'error' && result.error.code).toBe('COUNT_MISMATCH');
  });

  test('an unlisted cell holding zero records is accepted as empty', async () => {
    const loader = loaderFor({}, { [SYNTHETIC_KEY]: zeroRecords });
    expect(await loader.load(coord)).toEqual({ kind: 'empty' });
    expect(decodeSpy).toHaveBeenCalledTimes(1);
  });

  test('a listed cell whose count differs (too many or too few records, or zero) is COUNT_MISMATCH', async () => {
    const tooMany = loaderFor({ [SYNTHETIC_KEY]: 1 }, { [SYNTHETIC_KEY]: twoRecords });
    expect((await tooMany.load(coord)).kind === 'error').toBe(true);
    const tooFew = loaderFor({ [SYNTHETIC_KEY]: 3 }, { [SYNTHETIC_KEY]: twoRecords });
    const result = await tooFew.load(coord);
    expect(result.kind === 'error' && result.error.code).toBe('COUNT_MISMATCH');
    const none = loaderFor({ [SYNTHETIC_KEY]: 1 }, { [SYNTHETIC_KEY]: zeroRecords });
    const zero = await none.load(coord);
    expect(zero.kind === 'error' && zero.error.code).toBe('COUNT_MISMATCH');
  });

  test('error precedence: the count mismatch is reported before a corrupt record (the decoder checks it right after the count)', async () => {
    const corrupt = Uint8Array.from([...twoRecords.subarray(0, 4), 0, 0x64, ...twoRecords.subarray(6)]); // reserved bit set in the first record
    const mismatch = loaderFor({ [SYNTHETIC_KEY]: 1 }, { [SYNTHETIC_KEY]: corrupt });
    const first = await mismatch.load(coord);
    expect(first.kind === 'error' && first.error.code).toBe('COUNT_MISMATCH');
    const match = loaderFor({ [SYNTHETIC_KEY]: 2 }, { [SYNTHETIC_KEY]: corrupt });
    const second = await match.load(coord);
    expect(second.kind === 'error' && second.error.code).toBe('RESERVED_BITS');
  });

  test('decoder errors come back as error results with the code', async () => {
    const bad = Uint8Array.from([0x4f, 0x43, 0x09, 0x00]);
    const loader = loaderFor({}, { [SYNTHETIC_KEY]: bad });
    const result = await loader.load(coord);
    expect(result.kind === 'error' && result.error.code).toBe('UNSUPPORTED_VERSION');
  });

  test('the provisional limits can be injected through the loader options', async () => {
    const loader = loaderFor({ [SYNTHETIC_KEY]: 1 }, { [SYNTHETIC_KEY]: oneRecord }, { limits: { maxCellBytes: oneRecord.length - 1 } });
    const result = await loader.load(coord);
    expect(result.kind === 'error' && result.error.code).toBe('LIMIT_EXCEEDED');
    expect(decodeSpy.mock.calls[0][3].limits).toEqual({ maxCellBytes: oneRecord.length - 1 });
  });

  test('several cells can be loaded concurrently, each against its own expected count', async () => {
    const cells = { [SYNTHETIC_KEY]: 1, '0_0': 2 };
    const files = { [SYNTHETIC_KEY]: oneRecord, '0_0': encodeCell('0_0', [base({ idNumber: 1 }), base({ idNumber: 2 })].map(r => ({ ...r, rings: [[[10, 20]]] }))) };
    const loader = loaderFor(cells, files);
    const results = await Promise.all([loader.load(coord), loader.load(parseKey('0_0')), loader.load(parseKey('5_5'))]);
    expect(results.map(r => r.kind)).toEqual(['records', 'records', 'empty']);
  });

  test('the synthetic vectors I33 and I34 behave as specified through the loader', async () => {
    const i33 = vectorById('I33-manifest-count-mismatch');
    const loader = loaderFor({ [i33.cellKey]: 2 }, { [i33.cellKey]: vectorBytes(i33) });
    const result = await loader.load(parseKey(i33.cellKey));
    expect(result.kind === 'error' && result.error.code).toBe('COUNT_MISMATCH');
    const i34 = vectorById('I34-manifest-wrong-version');
    expect(createCellLoader({ ...syntheticManifestInput, ...i34.suppliedManifest }, createMemoryCellSource({}))).toEqual({ ok: false, code: 'UNSUPPORTED_VERSION' });
  });
});

describe('createMemoryCellSource', () => {
  test('returns the bytes for a present key and null otherwise, never inherited properties', async () => {
    const source = createMemoryCellSource({ [SYNTHETIC_KEY]: oneRecord });
    expect(await source.getCell(coord)).toBe(oneRecord);
    expect(await source.getCell(parseKey('0_0'))).toBeNull();
  });
});
