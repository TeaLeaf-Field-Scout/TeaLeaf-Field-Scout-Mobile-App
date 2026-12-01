import { DecodeFailure } from '../src/features/observations/nearby/layoutC/errors';
import type { LayoutCErrorCode } from '../src/features/observations/nearby/layoutC/errors';
import { ByteReader } from '../src/features/observations/nearby/layoutC/reader';
import { decodeStrictUtf8 } from '../src/features/observations/nearby/layoutC/utf8';

jest.setTimeout(300000);

/**
 * Differential test for the one-byte fast path in ByteReader.uvarint. ReferenceReader below is the reader exactly as
 * it was before the fast path (copied verbatim, class renamed). For every input, uvarint (and zigzag, which uses it)
 * must give the identical value, or the identical error code and offset, and leave `pos` identical.
 */

// ---------- REFERENCE (the previous implementation, unchanged) ----------
/** The longest varint is 8 bytes; the 8th byte may carry only 4 data bits, so the value is at most 2^53 - 1. */
const MAX_VARINT_BYTES = 8;

class ReferenceReader {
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
// ---------- end of REFERENCE ----------

type Outcome = { ok: true; value: number; pos: number } | { ok: false; code: string; offset: number; pos: number };

interface Reading {
  pos: number;
  uvarint(): number;
  zigzag(): number;
}

function run(reader: Reading, op: 'uvarint' | 'zigzag'): Outcome {
  try {
    const value = op === 'uvarint' ? reader.uvarint() : reader.zigzag();
    return { ok: true, value, pos: reader.pos };
  } catch (failure) {
    if (failure instanceof DecodeFailure) {
      return { ok: false, code: failure.code, offset: failure.offset, pos: reader.pos };
    }
    throw failure;
  }
}

/** Both readers on the same bytes and start: the outcomes must be deeply equal. */
function same(bytes: Uint8Array, start: number = 0): void {
  for (const op of ['uvarint', 'zigzag'] as const) {
    const fresh = run(new ByteReader(bytes, start), op);
    const reference = run(new ReferenceReader(bytes, start), op);
    if (JSON.stringify(fresh) !== JSON.stringify(reference)) {
      expect([op, Array.from(bytes), start, fresh]).toEqual([op, Array.from(bytes), start, reference]);
    }
  }
}

/** The encoding the strict reader accepts (minimal LEB128). */
function encode(value: number): number[] {
  const out: number[] = [];
  let n = value;
  for (;;) {
    const low = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) {
      out.push(low + 128);
    } else {
      out.push(low);
      return out;
    }
  }
}

function stringOutcome(reader: { pos: number; string(max: number): string }): object {
  try {
    return { value: reader.string(65535), pos: reader.pos };
  } catch (failure) {
    const f = failure as DecodeFailure;
    return { code: f.code, offset: f.offset, pos: reader.pos };
  }
}

describe('uvarint one-byte fast path: identical to the previous reader', () => {
  test('all 256 single bytes (0..127 are complete varints; 128..255 are truncated continuations)', () => {
    for (let a = 0; a < 256; a += 1) {
      same(Uint8Array.from([a]));
    }
    for (let v = 0; v < 128; v += 1) {
      expect(new ByteReader(Uint8Array.from([v])).uvarint()).toBe(v);
    }
  });

  test('all 65,536 two-byte inputs (1-byte values followed by anything, and every 2-byte form incl. non-minimal)', () => {
    const buf = new Uint8Array(2);
    for (let a = 0; a < 256; a += 1) {
      for (let b = 0; b < 256; b += 1) {
        buf[0] = a;
        buf[1] = b;
        same(buf);
      }
    }
  });

  test('three-byte inputs over a boundary alphabet', () => {
    const alphabet = [0x00, 0x01, 0x3f, 0x40, 0x7e, 0x7f, 0x80, 0x81, 0xbf, 0xc0, 0xfe, 0xff];
    for (const a of alphabet) {
      for (const b of alphabet) {
        for (const c of alphabet) {
          same(Uint8Array.from([a, b, c]));
        }
      }
    }
  });

  test('boundary values around the one-byte limit, valid multi-byte values and the maximum 2^53 - 1', () => {
    const values = [0, 1, 126, 127, 128, 129, 255, 256, 16383, 16384, 2097151, 2097152, 4294967295, 4294967296, 2 ** 40, 2 ** 49, 2 ** 52, 2 ** 53 - 2, 2 ** 53 - 1];
    for (const v of values) {
      const bytes = Uint8Array.from(encode(v));
      same(bytes);
      expect(new ByteReader(bytes).uvarint()).toBe(v);
    }
    expect(encode(2 ** 53 - 1)).toEqual([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x0f]);
  });

  test('overflow, overlong, non-minimal and truncated forms give the same code and offset', () => {
    const cases: number[][] = [
      [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x10],
      [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f],
      [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x8f],
      [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01],
      [0x80, 0x00],
      [0x81, 0x00],
      [0xff, 0x00],
      [0x80, 0x80, 0x00],
      [0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x00],
      [0x80],
      [0xff, 0xff],
      [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff],
      [],
    ];
    for (const bytes of cases) {
      same(Uint8Array.from(bytes));
    }
    // spot-check the expected codes themselves, so the comparison is not vacuous
    const code = (bytes: number[]): string => {
      try {
        new ByteReader(Uint8Array.from(bytes)).uvarint();
        return 'none';
      } catch (failure) {
        return (failure as DecodeFailure).code;
      }
    };
    expect(code([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x10])).toBe('BAD_VARINT');
    expect(code([0x80, 0x00])).toBe('BAD_VARINT');
    expect(code([0x80])).toBe('TRUNCATED');
    expect(code([])).toBe('TRUNCATED');
  });

  test('a non-zero start, at the end, one past the end and far past the end', () => {
    const bytes = Uint8Array.from([0x05, 0x7f, 0x80, 0x01, 0x80, 0x00, 0xff]);
    for (let start = 0; start <= bytes.length + 3; start += 1) {
      same(bytes, start);
    }
    same(new Uint8Array(0), 0);
    same(new Uint8Array(0), 5);
  });

  test('a run of mixed varints leaves pos and every value identical', () => {
    const values = [0, 127, 128, 5, 300, 16383, 16384, 1, 2 ** 31, 126, 2 ** 53 - 1, 0, 0, 99];
    const bytes: number[] = [];
    for (const v of values) {
      for (const b of encode(v)) {
        bytes.push(b);
      }
    }
    const fresh = new ByteReader(Uint8Array.from(bytes));
    const reference = new ReferenceReader(Uint8Array.from(bytes));
    for (const v of values) {
      expect(fresh.uvarint()).toBe(v);
      expect(reference.uvarint()).toBe(v);
      expect(fresh.pos).toBe(reference.pos);
    }
    expect(fresh.atEnd()).toBe(true);
  });

  test('random buffers of 1..12 bytes, 150,000 of them, from random starts', () => {
    let seed = 987654321;
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    for (let run2 = 0; run2 < 150000; run2 += 1) {
      const length = 1 + (next() % 12);
      const buf = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) {
        const pick = next() % 4;
        buf[i] = pick === 0 ? next() % 128 : pick === 1 ? 128 + (next() % 128) : pick === 2 ? 0x80 : next() % 256;
      }
      same(buf, next() % (length + 1));
    }
  });

  test('strings use uvarint for their length: the same string or error, and pos, as before', () => {
    const cases: number[][] = [[0], [1, 0x41], [3, 0x61, 0x62, 0x63], [5, 0x61], [0x80, 0x01, 0x41], [0x7f], [2, 0xc3, 0xa9], [2, 0xff, 0xfe], []];
    for (const bytes of cases) {
      expect(stringOutcome(new ByteReader(Uint8Array.from(bytes)))).toEqual(stringOutcome(new ReferenceReader(Uint8Array.from(bytes))));
    }
    expect(decodeStrictUtf8(Uint8Array.from([0x41]), 0, 1)).toBe('A');
  });
});
