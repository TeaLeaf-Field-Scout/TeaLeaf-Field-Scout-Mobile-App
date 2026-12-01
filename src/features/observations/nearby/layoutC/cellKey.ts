/**
 * Cell keys for the Layout C v2 grid (specification 1.3, `grid.cellKey`).
 *
 *   key(deg) = floorDiv(roundHalfAwayFromZero(deg * 100000), 10000)
 *
 * The grid is 0.1 degree (10,000 quanta of 1e-5 degree). The rounding is round-half-away-from-zero: 2.5 -> 3
 * and -2.5 -> -3 (JavaScript's Math.round would give -2). The product deg * 100000 is evaluated in IEEE double
 * precision, so the key is defined on the double, and a negative zero is treated as 0.
 *
 * Every feature near a cell edge is also stored in the neighbouring cell (250 m margin), so a lookup is
 * complete from the OWN cell for any radius up to that margin, even for a point exactly on a grid line.
 */

/** Integer cell indices (ix = floor(longitude / 0.1), iy = floor(latitude / 0.1), in the integer form of the rule). */
export interface CellCoord {
  readonly ix: number;
  readonly iy: number;
}

export const QUANTA_PER_DEGREE = 100000;
export const CELL_QUANTA = 10000;
/** The clip margin: a cell stores every feature within this distance of the cell. */
export const CELL_MARGIN_METERS = 250;
const METERS_PER_DEGREE = 111320;

/** Round half away from zero. A result of -0 is returned as 0. */
export function roundHalfAwayFromZero(x: number): number {
  const a = Math.abs(x);
  let r = Math.floor(a);
  if (a - r >= 0.5) {
    r += 1;
  }
  if (r === 0) {
    return 0;
  }
  return x < 0 ? -r : r;
}

/** Integer division rounding toward negative infinity, exact for the integers used here. -0 is returned as 0. */
export function floorDiv(a: number, b: number): number {
  const remainder = a % b;
  let q = (a - remainder) / b;
  if (remainder < 0) {
    q -= 1;
  }
  return q === 0 ? 0 : q;
}

/** Degrees to quanta (1e-5 degree), rounded half away from zero. */
export function quantize(degrees: number): number {
  return roundHalfAwayFromZero(degrees * QUANTA_PER_DEGREE);
}

/** The cell index of one coordinate (the same function for longitude and latitude). */
export function cellIndexOf(degrees: number): number {
  return floorDiv(quantize(degrees), CELL_QUANTA);
}

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** The cell holding a point, or `null` when the coordinates are not finite numbers within +-180 / +-90. */
export function cellCoordOf(longitude: number, latitude: number): CellCoord | null {
  if (!isFiniteNumber(longitude) || !isFiniteNumber(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 90) {
    return null;
  }
  return { ix: cellIndexOf(longitude), iy: cellIndexOf(latitude) };
}

/** The key text of a cell, "<ix>_<iy>" (the cell file is `cells/<key>.bin`). */
export function cellKeyOf(coord: CellCoord): string {
  return String(coord.ix) + '_' + String(coord.iy);
}

const KEY_PATTERN = /^-?[0-9]+_-?[0-9]+$/;

/** Parses a canonical cell key. Returns `null` for anything else (leading zeros, "-0", spaces, non-integers). */
export function parseCellKey(key: string): CellCoord | null {
  if (typeof key !== 'string' || !KEY_PATTERN.test(key)) {
    return null;
  }
  const split = key.indexOf('_', 1);
  const ixText = key.slice(0, split);
  const iyText = key.slice(split + 1);
  const ix = Number(ixText);
  const iy = Number(iyText);
  if (!Number.isSafeInteger(ix) || !Number.isSafeInteger(iy) || String(ix) !== ixText || String(iy) !== iyText) {
    return null;
  }
  return { ix, iy };
}

/** The south-west corner of a cell in quanta; stored coordinates of the cell's records are relative to it. */
export function cellOrigin(coord: CellCoord): { readonly x: number; readonly y: number } {
  return { x: coord.ix * CELL_QUANTA, y: coord.iy * CELL_QUANTA };
}

export type SelectCellsResult =
  | { readonly ok: true; readonly keys: readonly string[] }
  | { readonly ok: false; readonly reason: 'INVALID_COORDINATE' | 'RADIUS_EXCEEDS_MARGIN' };

export interface SelectCellsOptions {
  /** Also return the neighbouring cells whose edge lies within the radius (redundant: the own cell is already complete). */
  readonly includeNeighbours?: boolean;
}

/**
 * The cells to read for a lookup around a point. The own cell is always first and is complete for any radius up
 * to the 250 m margin; a larger radius is refused (an API-level result, not a decoder error code).
 */
export function selectCells(longitude: number, latitude: number, radiusMeters: number, options?: SelectCellsOptions): SelectCellsResult {
  const coord = cellCoordOf(longitude, latitude);
  if (coord === null || !isFiniteNumber(radiusMeters) || radiusMeters < 0) {
    return { ok: false, reason: 'INVALID_COORDINATE' };
  }
  if (radiusMeters > CELL_MARGIN_METERS) {
    return { ok: false, reason: 'RADIUS_EXCEEDS_MARGIN' };
  }
  const keys: string[] = [cellKeyOf(coord)];
  if (options !== undefined && options.includeNeighbours === true) {
    const origin = cellOrigin(coord);
    const x = quantize(longitude);
    const y = quantize(latitude);
    const metersPerQuantumY = METERS_PER_DEGREE / QUANTA_PER_DEGREE;
    const metersPerQuantumX = metersPerQuantumY * Math.cos((latitude * Math.PI) / 180);
    const west = (x - origin.x) * metersPerQuantumX <= radiusMeters;
    const east = (origin.x + CELL_QUANTA - x) * metersPerQuantumX <= radiusMeters;
    const south = (y - origin.y) * metersPerQuantumY <= radiusMeters;
    const north = (origin.y + CELL_QUANTA - y) * metersPerQuantumY <= radiusMeters;
    const dxs = [0];
    const dys = [0];
    if (west) {
      dxs.push(-1);
    }
    if (east) {
      dxs.push(1);
    }
    if (south) {
      dys.push(-1);
    }
    if (north) {
      dys.push(1);
    }
    for (const dx of dxs) {
      for (const dy of dys) {
        if (dx !== 0 || dy !== 0) {
          keys.push(cellKeyOf({ ix: coord.ix + dx, iy: coord.iy + dy }));
        }
      }
    }
  }
  return { ok: true, keys };
}
