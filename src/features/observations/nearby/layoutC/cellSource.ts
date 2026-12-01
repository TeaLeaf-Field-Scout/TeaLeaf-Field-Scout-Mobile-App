import { cellKeyOf } from './cellKey';
import type { CellCoord } from './cellKey';
import { decodeCell } from './decodeCell';
import type { DecodedCell } from './types';
import type { LayoutCError } from './errors';
import type { LayoutCLimits } from './limits';
import { contextOf, expectedCellCount, isCellListed, validateManifest } from './manifest';
import type { ManifestFailureCode } from './manifest';

/**
 * Cell sources and the loader (specification 1.3, `loaderBehaviour`).
 *
 * The LOADER owns orchestration: it validates the manifest once, decides what each cell is expected to hold, handles
 * a missing cell file and never lets a source failure reach the decoder. The DECODER owns decoding: it receives only
 * the narrow `{classes, subs}` context and a plain `expectedCount` number and performs the count check at its
 * specification-required point (right after the record count is read and bounded, before any record), so the error
 * precedence is preserved without the decoder knowing anything about manifest lookup.
 *
 * Results: `records` (a cell with records was decoded), `empty` (no records: no file and not listed, or a zero-record
 * cell that is not listed), `unavailable` (the key IS listed but the file is missing, or the source failed: a LOADER
 * result, not a decoder error), or `error` (the bytes failed decoding, with one of the stable codes).
 */

export interface CellSource {
  /** The bytes of the cell file, or `null` when there is no such file. May reject on an I/O failure. */
  getCell(coord: CellCoord): Promise<Uint8Array | null>;
}

/** A source over cells held in memory, keyed by "<ix>_<iy>". For tests and synthetic data. */
export function createMemoryCellSource(cells: Readonly<Record<string, Uint8Array>>): CellSource {
  return {
    getCell(coord: CellCoord): Promise<Uint8Array | null> {
      const key = cellKeyOf(coord);
      return Promise.resolve(Object.prototype.hasOwnProperty.call(cells, key) ? cells[key] : null);
    },
  };
}

export type LoadResult =
  | { readonly kind: 'records'; readonly cell: DecodedCell }
  | { readonly kind: 'empty' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'error'; readonly error: LayoutCError };

export interface CellLoader {
  load(coord: CellCoord): Promise<LoadResult>;
}

export interface CellLoaderOptions {
  /** PROVISIONAL limits to use instead of the defaults. */
  readonly limits?: Partial<LayoutCLimits>;
}

export type CreateCellLoaderResult =
  | { readonly ok: true; readonly loader: CellLoader }
  | { readonly ok: false; readonly code: ManifestFailureCode };

/** Validates the manifest and, only if it is valid, creates the loader. */
export function createCellLoader(manifestInput: unknown, source: CellSource, options?: CellLoaderOptions): CreateCellLoaderResult {
  const validated = validateManifest(manifestInput);
  if (!validated.ok) {
    return { ok: false, code: validated.code };
  }
  const manifest = validated.manifest;
  const context = contextOf(manifest);
  const limits = options === undefined ? undefined : options.limits;
  const loader: CellLoader = {
    async load(coord: CellCoord): Promise<LoadResult> {
      const key = cellKeyOf(coord);
      const listed = isCellListed(manifest, key);
      let bytes: Uint8Array | null;
      try {
        bytes = await source.getCell(coord);
      } catch {
        // a source I/O failure is a loader-level result; the decoder is not called
        return { kind: 'unavailable' };
      }
      if (bytes === null || bytes === undefined) {
        return listed ? { kind: 'unavailable' } : { kind: 'empty' };
      }
      if (!(bytes instanceof Uint8Array)) {
        return { kind: 'unavailable' };
      }
      const decoded = decodeCell(bytes, coord, context, { limits, expectedCount: expectedCellCount(manifest, key) });
      if (!decoded.ok) {
        return { kind: 'error', error: decoded.error };
      }
      // the expected count was checked by the decoder: zero records here means an unlisted cell holding none
      return decoded.value.records.length === 0 ? { kind: 'empty' } : { kind: 'records', cell: decoded.value };
    },
  };
  return { ok: true, loader };
}
