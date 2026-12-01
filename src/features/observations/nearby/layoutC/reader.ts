import { DecodeFailure } from './errors';
import type { LayoutCErrorCode } from './errors';
import { decodeStrictUtf8 } from './utf8';

/**
 * A bounded reader over the bytes of one cell.
 *
 * Every read is checked against the end of the data. A failure is signalled by throwing a `DecodeFailure`,
 * which the public decoder catches and converts into a result: nothing here returns a partial value.
 *
 * ARITHMETIC. Varints and zigzag values can be as large as 2^53 - 1, so they are decoded with ordinary
 * multiplication and division: JavaScript's bitwise operators work on 32 bits and would silently corrupt them.
 * (Single bytes are small, so the callers may use bit masks on those.)
 */

/** The longest varint is 8 bytes; the 8th byte may carry only 4 data bits, so the value is at most 2^53 - 1. */
const MAX_VARINT_BYTES = 8;

export class ByteReader {
  readonly bytes: Uint8Array;
  pos: number;

  constructor(bytes: Uint8Array, pos: number = 0) {
    this.bytes = bytes;
    this.pos = pos;
  }

  get remaining(): number {
    return this.bytes.length - this.pos;
  }

  atEnd(): boolean {
    return this.pos >= this.bytes.length;
  }

  fail(code: LayoutCErrorCode, offset: number = this.pos): never {
    throw new DecodeFailure(code, offset);
  }

  /** One byte. `TRUNCATED` at the end of the data. */
  u8(): number {
    if (this.pos >= this.bytes.length) {
      return this.fail('TRUNCATED');
    }
    const value = this.bytes[this.pos];
    this.pos += 1;
    return value;
  }

  /**
   * An unsigned LEB128 varint: at most 8 bytes, minimal, at most 2^53 - 1.
   * Ending inside a varint is `TRUNCATED`; anything else wrong is `BAD_VARINT` (non-minimal form, a
   * continuation after the 8th byte, or an 8th byte that would take the value above 2^53 - 1).
   */
  uvarint(): number {
    const start = this.pos;
    const bytes = this.bytes;
    // Fast path: a first byte below 128 is a complete one-byte varint. None of the strict rules below can reject it
    // (non-minimal form needs a second byte, overflow the eighth), so it is returned at once. At or past the end of
    // the data `bytes[start]` is `undefined`, `undefined < 128` is false, and the loop below reports TRUNCATED as before.
    const first = bytes[start];
    if (first < 128) {
      this.pos = start + 1;
      return first;
    }
    let value = 0;
    let multiplier = 1;
    for (let index = 0; index < MAX_VARINT_BYTES; index += 1) {
      if (this.pos >= bytes.length) {
        return this.fail('TRUNCATED', this.pos);
      }
      const byte = bytes[this.pos];
      this.pos += 1;
      const more = byte >= 128;
      const data = more ? byte - 128 : byte;
      if (index === MAX_VARINT_BYTES - 1 && (more || data > 15)) {
        return this.fail('BAD_VARINT', start);
      }
      value += data * multiplier;
      if (!more) {
        if (index > 0 && data === 0) {
          // a final 00 byte after another byte: the same value has a shorter encoding
          return this.fail('BAD_VARINT', start);
        }
        return value;
      }
      multiplier *= 128;
    }
    return this.fail('BAD_VARINT', start);
  }

  /** A zigzag-mapped signed integer stored as a varint. */
  zigzag(): number {
    const v = this.uvarint();
    return v % 2 === 0 ? v / 2 : -(v + 1) / 2;
  }

  /**
   * A length-prefixed string. The length is checked against `maxBytes` (`LIMIT_EXCEEDED`, the PROVISIONAL
   * limit), then against the remaining bytes (`TRUNCATED`), and only then is it decoded as strict UTF-8
   * (`INVALID_UTF8`).
   */
  string(maxBytes: number): string {
    const start = this.pos;
    const length = this.uvarint();
    if (length > maxBytes) {
      return this.fail('LIMIT_EXCEEDED', start);
    }
    if (length > this.remaining) {
      return this.fail('TRUNCATED', start);
    }
    const text = decodeStrictUtf8(this.bytes, this.pos, this.pos + length);
    if (text === null) {
      return this.fail('INVALID_UTF8', this.pos);
    }
    this.pos += length;
    return text;
  }
}
