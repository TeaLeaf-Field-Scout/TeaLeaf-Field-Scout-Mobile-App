/**
 * The error vocabulary of the Layout C v2 decoder (specification 1.3, `errorCodes`).
 *
 * The CODES are the contract: they are stable and exactly these 18. Error messages are deliberately
 * not provided: an error carries a code, a byte offset and the index of the record being read, and
 * NEVER a feature name or a coordinate.
 *
 * Pure TypeScript: no React Native, no Node, no I/O.
 */

export const LAYOUT_C_ERROR_CODES = [
  'BAD_MAGIC',
  'UNSUPPORTED_VERSION',
  'TRUNCATED',
  'TRAILING_BYTES',
  'RESERVED_BITS',
  'INVALID_CLASS',
  'INVALID_SUB',
  'INVALID_ID_TYPE',
  'INVALID_GEOMETRY_TYPE',
  'INVALID_GEOMETRY',
  'INVALID_UTF8',
  'BAD_VARINT',
  'COORD_RANGE',
  'BBOX_INCONSISTENT',
  'INVALID_ID_MASK',
  'COUNT_MISMATCH',
  'LIMIT_EXCEEDED',
  'INVALID_MANIFEST',
] as const;

export type LayoutCErrorCode = (typeof LAYOUT_C_ERROR_CODES)[number];

/** What a failed decode reports. `offset` is informational (the byte position where the problem was found). */
export interface LayoutCError {
  readonly code: LayoutCErrorCode;
  readonly offset: number;
  /** The index of the record being decoded, or `null` when the failure came before the first record or after the last. */
  readonly recordIndex: number | null;
}

export type DecodeResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: LayoutCError };

/**
 * The internal failure signal. It deliberately does NOT extend `Error`: capturing a stack trace on every
 * malformed input is wasted work (and slow on Hermes), and nothing here is a programming error. It is thrown
 * by the reader and caught once, at the public API boundary, which turns it into a `DecodeResult`.
 */
export class DecodeFailure {
  readonly code: LayoutCErrorCode;
  readonly offset: number;

  constructor(code: LayoutCErrorCode, offset: number) {
    this.code = code;
    this.offset = offset;
  }
}
