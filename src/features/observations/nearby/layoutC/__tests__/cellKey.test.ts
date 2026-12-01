import { CELL_MARGIN_METERS, cellCoordOf, cellIndexOf, cellKeyOf, cellOrigin, floorDiv, parseCellKey, quantize, roundHalfAwayFromZero, selectCells } from '../cellKey';

describe('roundHalfAwayFromZero', () => {
  test.each([
    [0, 0],
    [0.4, 0],
    [0.5, 1],
    [0.6, 1],
    [1.5, 2],
    [2.5, 3],
    [9999.5, 10000],
    [10000.5, 10001],
    [-0.4, 0],
    [-0.5, -1],
    [-1.5, -2],
    [-2.5, -3],
    [-10000.5, -10001],
    [-9999.5, -10000],
    [7, 7],
    [-7, -7],
  ])('rounds %p to %p', (input, expected) => {
    expect(roundHalfAwayFromZero(input)).toBe(expected);
  });

  test('differs from Math.round for negative ties', () => {
    expect(Math.round(-2.5)).toBe(-2);
    expect(roundHalfAwayFromZero(-2.5)).toBe(-3);
  });

  test('never returns negative zero', () => {
    expect(Object.is(roundHalfAwayFromZero(-0.4), 0)).toBe(true);
    expect(Object.is(roundHalfAwayFromZero(-0), 0)).toBe(true);
  });
});

describe('floorDiv', () => {
  test.each([
    [0, 10000, 0],
    [9999, 10000, 0],
    [10000, 10000, 1],
    [-1, 10000, -1],
    [-9999, 10000, -1],
    [-10000, 10000, -1],
    [-10001, 10000, -2],
    [18000000, 10000, 1800],
    [-18000000, 10000, -1800],
    [7, 2, 3],
    [-7, 2, -4],
  ])('floorDiv(%p, %p) = %p', (a, b, expected) => {
    expect(floorDiv(a, b)).toBe(expected);
  });

  test('never returns negative zero', () => {
    expect(Object.is(floorDiv(-0, 10000), 0)).toBe(true);
    expect(Object.is(floorDiv(0, -5), 0)).toBe(true);
  });
});

describe('quantize and the cell index', () => {
  test('quantizes to 1e-5 degree, half away from zero', () => {
    expect(quantize(0.1)).toBe(10000);
    expect(quantize(0.099995)).toBe(10000);
    expect(quantize(-0.100005)).toBe(-10001);
    expect(quantize(-0.000004)).toBe(0);
    expect(Object.is(quantize(-0.000004), 0)).toBe(true);
  });

  test('exact grid boundaries belong to the cell that starts there', () => {
    expect(cellIndexOf(0.3)).toBe(3);
    expect(cellIndexOf(0.6)).toBe(6);
    expect(cellIndexOf(0.7)).toBe(7);
    expect(cellIndexOf(12.4)).toBe(124);
    expect(cellIndexOf(-0.1)).toBe(-1);
    expect(cellIndexOf(0)).toBe(0);
    expect(cellIndexOf(0.09999)).toBe(0);
  });

  test('the floating-point rule floor(deg / 0.1) is NOT used', () => {
    expect(Math.floor(0.3 / 0.1)).toBe(2);
    expect(cellIndexOf(0.3)).toBe(3);
  });

  test('negative ties at a boundary go to the lower cell (-0.100005 -> -2)', () => {
    expect(cellIndexOf(-0.100005)).toBe(-2);
    expect(Math.floor(Math.round(-0.100005 * 100000) / 10000)).toBe(-1);
  });

  test('the limits of the coordinate range', () => {
    expect(cellIndexOf(180)).toBe(1800);
    expect(cellIndexOf(-180)).toBe(-1800);
    expect(cellIndexOf(90)).toBe(900);
    expect(cellIndexOf(-90)).toBe(-900);
  });
});

describe('cellCoordOf, cellKeyOf, parseCellKey, cellOrigin', () => {
  test('a point maps to a cell and a key', () => {
    const coord = cellCoordOf(-0.25, 0.25);
    expect(coord).toEqual({ ix: -3, iy: 2 });
    expect(cellKeyOf(coord as { ix: number; iy: number })).toBe('-3_2');
  });

  test('invalid coordinates give null', () => {
    for (const [lon, lat] of [
      [NaN, 0],
      [0, NaN],
      [Infinity, 0],
      [0, -Infinity],
      [180.01, 0],
      [0, 90.01],
      [-181, 0],
    ]) {
      expect(cellCoordOf(lon, lat)).toBeNull();
    }
    expect(cellCoordOf('1' as unknown as number, 0)).toBeNull();
  });

  test('keys are canonical and round-trip', () => {
    for (const key of ['0_0', '-3_2', '799_69', '-1800_-900', '1800_900']) {
      const coord = parseCellKey(key);
      expect(coord).not.toBeNull();
      expect(cellKeyOf(coord as { ix: number; iy: number })).toBe(key);
    }
    expect(cellKeyOf({ ix: -0, iy: 0 })).toBe('0_0');
  });

  test.each(['', '1', '1_', '_1', '1_2_3', '01_2', '1_02', '-0_1', '1_-0', ' 1_2', '1_2 ', '1.5_2', 'a_b', '--1_2', '+1_2', '99999999999999999999_1'])('rejects the non-canonical key %p', key => {
    expect(parseCellKey(key)).toBeNull();
  });

  test('the cell origin is (ix * 10000, iy * 10000) quanta', () => {
    expect(cellOrigin({ ix: -3, iy: 2 })).toEqual({ x: -30000, y: 20000 });
    expect(cellOrigin({ ix: 0, iy: 0 })).toEqual({ x: 0, y: 0 });
  });
});

describe('selectCells', () => {
  test('the own cell is always first and is enough for a radius up to the margin', () => {
    const result = selectCells(-0.25, 0.25, 100);
    expect(result).toEqual({ ok: true, keys: ['-3_2'] });
    expect(selectCells(-0.25, 0.25, CELL_MARGIN_METERS)).toEqual({ ok: true, keys: ['-3_2'] });
  });

  test('a radius above the margin is refused', () => {
    expect(selectCells(-0.25, 0.25, CELL_MARGIN_METERS + 1)).toEqual({ ok: false, reason: 'RADIUS_EXCEEDS_MARGIN' });
  });

  test('invalid input is refused', () => {
    expect(selectCells(NaN, 0, 10)).toEqual({ ok: false, reason: 'INVALID_COORDINATE' });
    expect(selectCells(0, 0, -1)).toEqual({ ok: false, reason: 'INVALID_COORDINATE' });
    expect(selectCells(0, 0, NaN)).toEqual({ ok: false, reason: 'INVALID_COORDINATE' });
  });

  test('neighbours are optional and only those whose edge lies within the radius', () => {
    // a point 10 m (about 9 quanta) from the west edge of cell 0_0, in the middle of the cell otherwise
    const near = selectCells(0.00009, 0.05, 50, { includeNeighbours: true });
    expect(near.ok).toBe(true);
    if (near.ok) {
      expect(near.keys[0]).toBe('0_0');
      expect(near.keys).toContain('-1_0');
      expect(near.keys).not.toContain('1_0');
      expect(near.keys).not.toContain('0_-1');
      expect(near.keys).not.toContain('0_1');
    }
    const middle = selectCells(0.05, 0.05, 50, { includeNeighbours: true });
    expect(middle).toEqual({ ok: true, keys: ['0_0'] });
  });

  test('a corner point selects the two adjacent and the diagonal neighbour', () => {
    const corner = selectCells(0.00001, 0.00001, 50, { includeNeighbours: true });
    expect(corner.ok).toBe(true);
    if (corner.ok) {
      expect(corner.keys[0]).toBe('0_0');
      expect([...corner.keys].sort()).toEqual(['-1_-1', '-1_0', '0_-1', '0_0']);
    }
  });
});
