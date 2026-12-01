/* eslint-disable no-bitwise -- test builds byte flags */
import { decodeCell } from '../decodeCell';
import type { DecodeOptions } from '../decodeCell';
import { withLimits } from '../limits';
import { decodeContext, parseKey } from '../../testing/fixtures';
import { toReferenceShape } from '../../testing/referenceShape';
import { base, encodeCell, stringBytes, varintBytes, zigzagBytes } from '../../testing/syntheticEncoder';
import type { SyntheticRecord } from '../../testing/syntheticEncoder';

const KEY = '-3_2'; // origin (-30000, 20000) quanta
const coord = parseKey(KEY);
const context = decodeContext();

const decode = (bytes: Uint8Array | number[], options?: DecodeOptions, key: string = KEY) =>
  decodeCell(Uint8Array.from(bytes), parseKey(key), context, options);
const codeOf = (bytes: Uint8Array | number[], options?: DecodeOptions): string => {
  const result = decode(bytes, options);
  return result.ok ? 'OK' : result.error.code;
};
const cellOf = (records: SyntheticRecord[]): Uint8Array => encodeCell(KEY, records);
const header = (count: number): number[] => [0x4f, 0x43, 0x02, ...varintBytes(count)];
/** A raw record: b0, b1, id, sub, name, then `rest` (everything after the strings). */
const raw = (b0: number, b1: number, rest: number[], name = '', id = 1, sub = 0): number[] => [b0, b1, ...varintBytes(id), ...varintBytes(sub), ...stringBytes(name), ...rest];
const POINT = [0, ...zigzagBytes(100), ...zigzagBytes(100)]; // a point 100 quanta from the origin of cell -3_2
const OMIT = 0x24; // byte1: id type way, bbox omitted

function decoded(bytes: Uint8Array | number[], options?: DecodeOptions) {
  const result = decode(bytes, options);
  if (!result.ok) {
    throw new Error('expected success, got ' + result.error.code);
  }
  return result.value.records;
}

describe('decodeCell: records and geometry', () => {
  test('a point is two Int32 values with ringOffsets [0, 1], in absolute quanta', () => {
    const [record] = decoded(cellOf([base({ idNumber: 42, name: 'Tv', rings: [[[-29900, 20100]]] })]));
    expect(record.id).toBe('w42');
    expect(record.idType).toBe('w');
    expect(record.idNumber).toBe(42);
    expect(record.geometry.type).toBe(0);
    expect(Array.from(record.geometry.coords)).toEqual([-29900, 20100]);
    expect(Array.from(record.geometry.ringOffsets)).toEqual([0, 1]);
    expect(record.geometry.coords).toBeInstanceOf(Int32Array);
    expect(record.bbox).toEqual([-29900, 20100, -29900, 20100]);
    expect(record.className).toBe('street');
    expect(record.sub).toBe('synthetic_road');
  });

  test('a line is one flat array with ringOffsets [0, n]', () => {
    const [record] = decoded(cellOf([base({ geometry: 'line', rings: [[[-29950, 20050], [-29800, 20010], [-29850, 20200]]] })]));
    expect(Array.from(record.geometry.coords)).toEqual([-29950, 20050, -29800, 20010, -29850, 20200]);
    expect(Array.from(record.geometry.ringOffsets)).toEqual([0, 3]);
    expect(record.bbox).toEqual([-29950, 20010, -29800, 20200]);
  });

  test('a polygon with a hole keeps the rings back to back, outer ring first, ringOffsets [0, n1, n1 + n2]', () => {
    const outer = [[-29300, 20300], [-29000, 20300], [-29000, 20600], [-29300, 20600]];
    const hole = [[-29200, 20400], [-29100, 20400], [-29100, 20500]];
    const [record] = decoded(cellOf([base({ cls: 'area', sub: 'synthetic_area', geometry: 'polygon', rings: [outer, hole] })]));
    expect(Array.from(record.geometry.ringOffsets)).toEqual([0, 4, 7]);
    expect(Array.from(record.geometry.coords)).toEqual([...outer, ...hole].flat());
    expect(toReferenceShape(record).rings).toEqual([outer, hole]);
    expect(record.bbox).toEqual([-29300, 20300, -29000, 20600]);
  });

  test('a polygon that makes the buffer grow (rings of 10, 3, 3, 40, 3 vertices) is decoded exactly and trimmed', () => {
    const ring = (n: number, x0: number, y0: number): number[][] => Array.from({ length: n }, (_, i) => [x0 + i, y0 + (i % 3)]);
    const rings = [ring(10, -29900, 20000), ring(3, -29800, 20100), ring(3, -29700, 20200), ring(40, -29600, 20300), ring(3, -29500, 20400)];
    const [record] = decoded(cellOf([base({ geometry: 'polygon', rings })]));
    expect(toReferenceShape(record).rings).toEqual(rings);
    expect(Array.from(record.geometry.ringOffsets)).toEqual([0, 10, 13, 16, 56, 59]);
    expect(record.geometry.coords.length).toBe(59 * 2);
  });

  test('slack from doubling is trimmed: a big first ring followed by small rings', () => {
    const ring = (n: number, x0: number): number[][] => Array.from({ length: n }, (_, i) => [x0 + i, 20000 + (i % 2)]);
    const rings = [ring(200, -29900), ring(3, -29600), ring(3, -29500)];
    const [record] = decoded(cellOf([base({ geometry: 'polygon', rings })]));
    expect(record.geometry.coords.length).toBe(206 * 2);
    expect(toReferenceShape(record).rings).toEqual(rings);
  });

  test('records of one cell keep their order and their own geometry', () => {
    const records = decoded(
      cellOf([
        base({ idType: 'n', idNumber: 1, name: 'A', rings: [[[-29990, 20010]]] }),
        base({ idType: 'w', idNumber: 2, name: 'B', geometry: 'line', rings: [[[-29980, 20020], [-29970, 20030]]] }),
        base({ idType: 'r', idNumber: 3, name: 'C', cls: 'area', sub: 'synthetic_area', geometry: 'polygon', rings: [[[-29960, 20040], [-29950, 20040], [-29950, 20050]]] }),
      ]),
    );
    expect(records.map(r => r.id)).toEqual(['n1', 'w2', 'r3']);
    expect(records.map(r => r.geometry.type)).toEqual([0, 1, 2]);
    expect(records.map(r => r.name)).toEqual(['A', 'B', 'C']);
  });

  test('coordinates are relative to the cell origin of the cell being decoded', () => {
    const atOrigin = decode([...header(1), ...raw(0, OMIT, [0, ...zigzagBytes(10), ...zigzagBytes(20)])], undefined, '0_0');
    expect(atOrigin.ok && Array.from(atOrigin.value.records[0].geometry.coords)).toEqual([10, 20]);
    const shifted = decode([...header(1), ...raw(0, OMIT, [0, ...zigzagBytes(10), ...zigzagBytes(20)])], undefined, '-3_2');
    expect(shifted.ok && Array.from(shifted.value.records[0].geometry.coords)).toEqual([-29990, 20020]);
  });

  test('flags, names, wikidata, id-mask and the stable id come through', () => {
    const [record] = decoded(
      cellOf([
        base({
          cls: 'area',
          sub: 'synthetic_area',
          generic: true,
          tea: true,
          clipped: false,
          weak: true,
          idType: 'r',
          idNumber: 9007199254740991,
          name: 'Test Area',
          wd: 'Q900000001',
          si: 'පරීක්ෂණ',
          ta: 'சோதனை',
          en: 'Test',
          idmask: 65,
        }),
      ]),
    );
    expect(record).toMatchObject({
      id: 'r9007199254740991',
      idType: 'r',
      idNumber: 9007199254740991,
      className: 'area',
      classIndex: 6,
      generic: true,
      tea: true,
      weak: true,
      clipped: false,
      idMask: 65,
      name: 'Test Area',
      wikidata: 'Q900000001',
      nameSi: 'පරීක්ෂණ',
      nameTa: 'சோதனை',
      nameEn: 'Test',
    });
  });

  test('a record without optional fields has empty strings and a null id-mask', () => {
    const [record] = decoded(cellOf([base({ name: 'Tv' })]));
    expect([record.wikidata, record.nameSi, record.nameTa, record.nameEn]).toEqual(['', '', '', '']);
    expect(record.idMask).toBeNull();
  });

  test('a clipped piece keeps its flag and the original box of the whole feature', () => {
    const [record] = decoded(cellOf([base({ clipped: true, geometry: 'line', rings: [[[-27000, 20400], [-26500, 20400]]], originalBbox: [-27000, 20400, -20100, 20450] })]));
    expect(record.clipped).toBe(true);
    expect(record.bbox).toEqual([-27000, 20400, -20100, 20450]);
    expect(Array.from(record.geometry.coords)).toEqual([-27000, 20400, -26500, 20400]);
  });

  test('an empty name, an explicit box equal to the own box and an id-mask on any record are accepted', () => {
    expect(decoded(cellOf([base({ name: '' })]))[0].name).toBe('');
    const [explicit] = decoded(cellOf([base({ geometry: 'line', rings: [[[-29950, 20050], [-29800, 20010]]], forceExplicitBbox: true })]));
    expect(explicit.bbox).toEqual([-29950, 20010, -29800, 20050]);
    expect(decoded(cellOf([base({ cls: 'building', sub: 'synthetic_hall', idmask: 5 })]))[0].idMask).toBe(5);
  });

  test('duplicate records and several records with one id are accepted', () => {
    const one = base({ idNumber: 7, name: 'Dup' });
    expect(decoded(cellOf([one, one]))).toHaveLength(2);
    const parts = decoded(cellOf([base({ idType: 'r', idNumber: 9, geometry: 'polygon', rings: [[[-29900, 20100], [-29800, 20100], [-29800, 20200]]], originalBbox: [-29900, 20100, -29500, 20200] }), base({ idType: 'r', idNumber: 9, geometry: 'polygon', rings: [[[-29600, 20100], [-29500, 20100], [-29500, 20200]]], originalBbox: [-29900, 20100, -29500, 20200] })]));
    expect(parts.map(r => r.id)).toEqual(['r9', 'r9']);
  });

  test('a cell with zero records decodes to an empty list', () => {
    const result = decode([0x4f, 0x43, 0x02, 0x00]);
    expect(result.ok && result.value.records).toEqual([]);
    expect(result.ok && result.value.coord).toEqual(coord);
  });

  test('decoding is deterministic and does not modify the input', () => {
    const bytes = cellOf([base({ name: 'Tv' }), base({ idNumber: 2, geometry: 'line', rings: [[[-29900, 20100], [-29800, 20200]]] })]);
    const copy = Uint8Array.from(bytes);
    const first = decoded(bytes);
    const second = decoded(bytes);
    expect(bytes).toEqual(copy);
    expect(first.map(toReferenceShape)).toEqual(second.map(toReferenceShape));
  });

  test('the decoded geometry does not alias the input buffer', () => {
    const bytes = cellOf([base({ name: 'Tv' })]);
    const [record] = decoded(bytes);
    const before = Array.from(record.geometry.coords);
    bytes.fill(0xff);
    expect(Array.from(record.geometry.coords)).toEqual(before);
    expect(record.name).toBe('Tv');
  });
});

describe('decodeCell: the header, the count and the expected count', () => {
  const one = cellOf([base({ name: 'Tv' })]);

  test('a cell over the size cap is LIMIT_EXCEEDED before anything else', () => {
    expect(codeOf(one, { limits: { maxCellBytes: one.length - 1 } })).toBe('LIMIT_EXCEEDED');
    expect(codeOf(one, { limits: { maxCellBytes: one.length } })).toBe('OK');
    expect(codeOf([0x00], { limits: { maxCellBytes: 1 } })).toBe('OK'.replace('OK', 'TRUNCATED'));
    expect(codeOf([0x00, 0x00], { limits: { maxCellBytes: 1 } })).toBe('LIMIT_EXCEEDED');
  });

  test('fewer than 3 bytes is TRUNCATED, then the magic, then the version', () => {
    expect(codeOf([])).toBe('TRUNCATED');
    expect(codeOf([0x4f])).toBe('TRUNCATED');
    expect(codeOf([0x4f, 0x43])).toBe('TRUNCATED');
    expect(codeOf([0x00, 0x43, 0x02, 0x00])).toBe('BAD_MAGIC');
    expect(codeOf([0x4f, 0x00, 0x02, 0x00])).toBe('BAD_MAGIC');
    expect(codeOf([0x4f, 0x43, 0x01, 0x00])).toBe('UNSUPPORTED_VERSION');
    expect(codeOf([0x4f, 0x43, 0x03, 0x00])).toBe('UNSUPPORTED_VERSION');
    expect(codeOf([0x00, 0x00, 0x09, 0x00])).toBe('BAD_MAGIC');
  });

  test('a missing or bad record-count varint', () => {
    expect(codeOf([0x4f, 0x43, 0x02])).toBe('TRUNCATED');
    expect(codeOf([0x4f, 0x43, 0x02, 0x80])).toBe('TRUNCATED');
    expect(codeOf([0x4f, 0x43, 0x02, 0x81, 0x00])).toBe('BAD_VARINT');
  });

  test('the record count: cap, then the structural bound (remaining / 8)', () => {
    expect(codeOf(header(2 ** 40))).toBe('LIMIT_EXCEEDED');
    expect(codeOf(header(100001))).toBe('LIMIT_EXCEEDED');
    expect(codeOf([...header(100000), ...new Array<number>(7).fill(0)])).toBe('TRUNCATED');
    expect(codeOf([...header(2), ...raw(0, OMIT, POINT)])).toBe('TRUNCATED');
    // exactly one 8-byte record fits the bound and decodes
    expect(codeOf([...header(1), ...raw(0, OMIT, POINT)])).toBe('OK');
  });

  test('an injected record cap is used (the limits are parameters)', () => {
    const two = cellOf([base({ idNumber: 1 }), base({ idNumber: 2 })]);
    expect(codeOf(two, { limits: { maxRecordsPerCell: 1 } })).toBe('LIMIT_EXCEEDED');
    expect(codeOf(two, { limits: { maxRecordsPerCell: 2 } })).toBe('OK');
  });

  test('expectedCount: absent skips the check, equal passes, different is COUNT_MISMATCH', () => {
    expect(codeOf(one)).toBe('OK');
    expect(codeOf(one, { expectedCount: 1 })).toBe('OK');
    expect(codeOf(one, { expectedCount: 0 })).toBe('COUNT_MISMATCH');
    expect(codeOf(one, { expectedCount: 2 })).toBe('COUNT_MISMATCH');
    expect(codeOf([0x4f, 0x43, 0x02, 0x00], { expectedCount: 0 })).toBe('OK');
    expect(codeOf([0x4f, 0x43, 0x02, 0x00], { expectedCount: 1 })).toBe('COUNT_MISMATCH');
  });

  test('the count check comes right after the count is read and bounded, BEFORE any record', () => {
    // two records, the first with reserved bits set; the manifest promises 1
    const corrupt = [...header(2), ...raw(0, OMIT | 0x40, POINT), ...raw(0, OMIT, POINT)];
    expect(codeOf(corrupt, { expectedCount: 1 })).toBe('COUNT_MISMATCH');
    expect(codeOf(corrupt, { expectedCount: 2 })).toBe('RESERVED_BITS');
    expect(codeOf(corrupt)).toBe('RESERVED_BITS');
    // the cap and the structural bound come before the count comparison
    expect(codeOf(corrupt, { expectedCount: 1, limits: { maxRecordsPerCell: 1 } })).toBe('LIMIT_EXCEEDED');
    expect(codeOf([...header(5), ...raw(0, OMIT, POINT)], { expectedCount: 1 })).toBe('TRUNCATED');
  });
});

describe('decodeCell: errors inside a record, in read order', () => {
  test('reserved bits of byte1', () => {
    expect(codeOf([...header(1), ...raw(0, OMIT | 0x40, POINT)])).toBe('RESERVED_BITS');
    expect(codeOf([...header(1), ...raw(0, OMIT | 0x80, POINT)])).toBe('RESERVED_BITS');
  });

  test('class, then id type, then the id varint, then the sub-class', () => {
    expect(codeOf([...header(1), ...raw(9, OMIT, POINT)])).toBe('INVALID_CLASS');
    expect(codeOf([...header(1), ...raw(15, OMIT, POINT)])).toBe('INVALID_CLASS');
    expect(codeOf([...header(1), ...raw(0, OMIT | 0x0c, POINT)])).toBe('INVALID_ID_TYPE');
    expect(codeOf([...header(1), ...raw(0, OMIT, POINT, '', 1, 4)])).toBe('INVALID_SUB');
    expect(codeOf([...header(1), ...raw(0, OMIT, POINT, '', 1, 999)])).toBe('INVALID_SUB');
  });

  test('earlier rules win: reserved bits over class, class over id type, sub over a bad string', () => {
    expect(codeOf([...header(1), ...raw(9, OMIT | 0x40 | 0x0c, POINT)])).toBe('RESERVED_BITS');
    expect(codeOf([...header(1), ...raw(9, OMIT | 0x0c, POINT)])).toBe('INVALID_CLASS');
    const badStringAndSub = [...header(1), 0, OMIT, ...varintBytes(1), ...varintBytes(9), 1, 0xff, ...POINT];
    expect(codeOf(badStringAndSub)).toBe('INVALID_SUB');
  });

  test('a short context makes the class and sub checks depend on the manifest', () => {
    const small = { classes: ['a', 'b'], subs: ['x'] };
    const run = (bytes: number[]) => decodeCell(Uint8Array.from(bytes), coord, small);
    expect(run([...header(1), ...raw(1, OMIT, POINT)]).ok).toBe(true);
    const bad = run([...header(1), ...raw(2, OMIT, POINT)]);
    expect(!bad.ok && bad.error.code).toBe('INVALID_CLASS');
    const badSub = run([...header(1), ...raw(0, OMIT, POINT, '', 1, 1)]);
    expect(!badSub.ok && badSub.error.code).toBe('INVALID_SUB');
  });

  test('strings: cap, then fit, then UTF-8', () => {
    const name = (bytes: number[]) => [...header(1), 0, OMIT, 1, 0, ...bytes, ...POINT];
    expect(codeOf(name([...varintBytes(5), 0x41, 0x41, 0x41, 0x41, 0x41]), { limits: { maxStringBytes: 4 } })).toBe('LIMIT_EXCEEDED');
    expect(codeOf(name([...varintBytes(100), 0x41]))).toBe('TRUNCATED');
    expect(codeOf(name([1, 0xff]))).toBe('INVALID_UTF8');
    expect(codeOf(name([3, 0xed, 0xa0, 0x80]))).toBe('INVALID_UTF8');
    expect(codeOf(name([0x80, 0x00]))).toBe('BAD_VARINT');
  });

  test('every optional string is checked: wikidata, si, ta and en', () => {
    const bad = [1, 0xff];
    expect(codeOf([...header(1), 0x80, OMIT, 1, 0, 0, ...bad, ...POINT])).toBe('INVALID_UTF8');
    expect(codeOf([...header(1), 0x40, OMIT, 1, 0, 0, ...bad, 0, 0, ...POINT])).toBe('INVALID_UTF8');
    expect(codeOf([...header(1), 0x40, OMIT, 1, 0, 0, 0, ...bad, 0, ...POINT])).toBe('INVALID_UTF8');
    expect(codeOf([...header(1), 0x40, OMIT, 1, 0, 0, 0, 0, ...bad, ...POINT])).toBe('INVALID_UTF8');
  });

  test('id-mask bit 128 is rejected; masks below it are accepted', () => {
    expect(codeOf([...header(1), ...raw(0, OMIT | 0x10, [0x80, ...POINT])])).toBe('INVALID_ID_MASK');
    expect(codeOf([...header(1), ...raw(0, OMIT | 0x10, [0xff, ...POINT])])).toBe('INVALID_ID_MASK');
    expect(codeOf([...header(1), ...raw(0, OMIT | 0x10, [0x7f, ...POINT])])).toBe('OK');
    expect(codeOf([...header(1), ...raw(0, OMIT | 0x10, [0x00, ...POINT])])).toBe('OK');
  });

  test('geometry type above 2', () => {
    for (const type of [3, 4, 255]) {
      expect(codeOf([...header(1), ...raw(0, OMIT, [type, ...zigzagBytes(1), ...zigzagBytes(1)])])).toBe('INVALID_GEOMETRY_TYPE');
    }
  });

  test('counts: cap, then structural bound, then minimum', () => {
    const geometry = (rest: number[]) => [...header(1), ...raw(0, OMIT, rest, 'Tv')];
    // line: vertex count 0 and 1 are below the minimum; 2 is fine
    expect(codeOf(geometry([1, 0, ...zigzagBytes(1), ...zigzagBytes(1)]))).toBe('INVALID_GEOMETRY');
    expect(codeOf(geometry([1, 1, ...zigzagBytes(1), ...zigzagBytes(1)]))).toBe('INVALID_GEOMETRY');
    expect(codeOf(geometry([1, 2, 2, 2, 2, 2]))).toBe('OK');
    // polygon: 0 rings; a ring of 2 vertices; 3 is fine
    expect(codeOf(geometry([2, 0]))).toBe('INVALID_GEOMETRY');
    expect(codeOf(geometry([2, 1, 2, 2, 2, 2, 2]))).toBe('INVALID_GEOMETRY');
    expect(codeOf(geometry([2, 1, 3, 2, 2, 2, 2, 2, 2]))).toBe('OK');
    // a count larger than the remaining bytes can hold is TRUNCATED
    expect(codeOf(geometry([1, ...varintBytes(5000), 2, 2, 2, 2]))).toBe('TRUNCATED');
    expect(codeOf(geometry([2, ...varintBytes(5000), 2, 2]))).toBe('TRUNCATED');
    // injected caps: the cap is checked first
    expect(codeOf(geometry([1, 3, 2, 2, 2, 2, 2, 2]), { limits: { maxVerticesPerRing: 2 } })).toBe('LIMIT_EXCEEDED');
    expect(codeOf(geometry([1, 2, 2, 2, 2, 2]), { limits: { maxVerticesPerRing: 2 } })).toBe('OK');
    expect(codeOf(geometry([2, 3, 3, 2, 2, 2, 2, 2, 2]), { limits: { maxRingsPerPolygon: 2 } })).toBe('LIMIT_EXCEEDED');
    expect(codeOf(geometry([1, ...varintBytes(1000001), 2, 2]))).toBe('LIMIT_EXCEEDED');
    expect(codeOf(geometry([2, ...varintBytes(65536), 3]))).toBe('LIMIT_EXCEEDED');
  });

  test('coordinates are range-checked as they accumulate (longitude and latitude)', () => {
    const point = (x: number, y: number) => [...header(1), ...raw(0, OMIT, [0, ...zigzagBytes(x), ...zigzagBytes(y)])];
    expect(codeOf(point(18000000 + 30000, 0))).toBe('OK'.replace('OK', 'OK'));
    expect(codeOf(point(18000001 + 30000, 0))).toBe('COORD_RANGE');
    expect(codeOf(point(-18000001 + 30000, 0))).toBe('COORD_RANGE');
    expect(codeOf(point(0, 9000001 - 20000))).toBe('COORD_RANGE');
    expect(codeOf(point(0, -9000001 - 20000))).toBe('COORD_RANGE');
    // a delta that takes a line out of range
    expect(codeOf([...header(1), ...raw(0, OMIT, [1, 2, ...zigzagBytes(100), ...zigzagBytes(100), ...zigzagBytes(18100000), ...zigzagBytes(0)])])).toBe('COORD_RANGE');
  });

  test('a huge zigzag delta cannot wrap into range', () => {
    const huge = zigzagBytes(4503599627370495);
    expect(codeOf([...header(1), ...raw(0, OMIT, [1, 2, ...zigzagBytes(100), ...zigzagBytes(100), ...huge, ...zigzagBytes(0)])])).toBe('COORD_RANGE');
  });

  test('bounding box: corners are range-checked when read, BEFORE the geometry (N1); containment is checked after', () => {
    const box = (minx: number, miny: number, w: number, h: number, geometry: number[]) =>
      [...header(1), ...raw(0, 0x04, [...zigzagBytes(minx - -30000), ...zigzagBytes(miny - 20000), ...varintBytes(w), ...varintBytes(h), ...geometry])];
    const line = [1, 2, ...zigzagBytes(100), ...zigzagBytes(100), ...zigzagBytes(10), ...zigzagBytes(10)]; // own box [-29900, 20100, -29890, 20110]
    expect(codeOf(box(-29900, 20100, 10, 10, line))).toBe('OK');
    expect(codeOf(box(-29900, 20100, 18000001 + 29900, 10, [3, 0, 0]))).toBe('COORD_RANGE');
    expect(codeOf(box(-29900, 20100, 10, 9000001 - 20100, [1, 1, 2, 2]))).toBe('COORD_RANGE');
    expect(codeOf(box(-18000001, 20100, 10, 10, line))).toBe('COORD_RANGE');
    expect(codeOf(box(-29900, -9000001, 10, 10, line))).toBe('COORD_RANGE');
    // a box that does not contain the own box
    expect(codeOf(box(-29895, 20100, 5, 10, line))).toBe('BBOX_INCONSISTENT');
    expect(codeOf(box(-29900, 20105, 10, 5, line))).toBe('BBOX_INCONSISTENT');
    expect(codeOf(box(-29900, 20100, 9, 10, line))).toBe('BBOX_INCONSISTENT');
    expect(codeOf(box(-29900, 20100, 10, 9, line))).toBe('BBOX_INCONSISTENT');
    // a vertex out of range beats a box that is inconsistent (the vertex is read first)
    const farLine = [1, 2, ...zigzagBytes(100), ...zigzagBytes(100), ...zigzagBytes(18100000), ...zigzagBytes(0)];
    expect(codeOf(box(-29900, 20100, 10, 10, farLine))).toBe('COORD_RANGE');
  });

  test('truncation at every point of a record is TRUNCATED', () => {
    const full = cellOf([base({ cls: 'area', sub: 'synthetic_area', geometry: 'polygon', wd: 'Q1', si: 'ස', ta: 'த', en: 'e', idmask: 3, rings: [[[-29900, 20100], [-29800, 20100], [-29800, 20200]]] })]);
    for (let length = 0; length < full.length; length += 1) {
      expect(codeOf(full.subarray(0, length))).toBe('TRUNCATED');
    }
    expect(codeOf(full)).toBe('OK');
  });

  test('trailing bytes after the last record', () => {
    const bytes = cellOf([base({ name: 'Tv' })]);
    expect(codeOf([...bytes, 0])).toBe('TRAILING_BYTES');
    expect(codeOf([...bytes, 0, 0, 0])).toBe('TRAILING_BYTES');
    expect(codeOf([0x4f, 0x43, 0x02, 0x00, 0x00])).toBe('TRAILING_BYTES');
  });

  test('a failure carries the index of the record being read, and no names', () => {
    const bytes = [...header(3), ...raw(0, OMIT, POINT, 'first'), ...raw(0, OMIT, POINT, 'second'), ...raw(9, OMIT, POINT, 'secret name')];
    const result = decode(bytes);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_CLASS');
      expect(result.error.recordIndex).toBe(2);
      expect(JSON.stringify(result.error)).not.toContain('secret');
      expect(Object.keys(result.error).sort()).toEqual(['code', 'offset', 'recordIndex']);
    }
    const early = decode([0x00]);
    expect(!early.ok && early.error.recordIndex).toBeNull();
    const trailing = decode([0x4f, 0x43, 0x02, 0x00, 0x00]);
    expect(!trailing.ok && trailing.error.recordIndex).toBeNull();
  });

  test('a failure never returns a partial result', () => {
    const result = decode([...header(2), ...raw(0, OMIT, POINT, 'ok'), ...raw(9, OMIT, POINT)]);
    expect(result.ok).toBe(false);
    expect('value' in result).toBe(false);
  });
});

describe('decodeCell: limit options', () => {
  test('a bad limit override is a programming error (RangeError), not a decode result', () => {
    const bytes = cellOf([base({ name: 'Tv' })]);
    for (const bad of [0, -1, 1.5, NaN, Infinity]) {
      expect(() => decode(bytes, { limits: { maxCellBytes: bad } })).toThrow(RangeError);
    }
    expect(() => withLimits({ maxStringBytes: 0 })).toThrow(RangeError);
  });

  test('the provisional defaults are the approved values', () => {
    expect(withLimits()).toEqual({ maxCellBytes: 4194304, maxRecordsPerCell: 100000, maxVerticesPerRing: 1000000, maxRingsPerPolygon: 65535, maxStringBytes: 65535 });
    expect(withLimits({ maxStringBytes: 10 }).maxStringBytes).toBe(10);
    expect(withLimits({ maxStringBytes: 10 }).maxRecordsPerCell).toBe(100000);
  });

  test('the string cap applies to every string, including the maximum length exactly', () => {
    const name = 'A'.repeat(300);
    const bytes = cellOf([base({ name })]);
    expect(codeOf(bytes, { limits: { maxStringBytes: 300 } })).toBe('OK');
    expect(codeOf(bytes, { limits: { maxStringBytes: 299 } })).toBe('LIMIT_EXCEEDED');
    const wikidata = cellOf([base({ name: 'x', wd: name })]);
    expect(codeOf(wikidata, { limits: { maxStringBytes: 299 } })).toBe('LIMIT_EXCEEDED');
  });
});
