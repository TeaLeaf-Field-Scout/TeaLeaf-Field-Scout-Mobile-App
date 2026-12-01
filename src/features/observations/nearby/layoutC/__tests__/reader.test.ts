import { DecodeFailure } from '../errors';
import type { LayoutCErrorCode } from '../errors';
import { ByteReader } from '../reader';
import { varintBytes, zigzagBytes } from '../../testing/syntheticEncoder';

/** Runs `fn` and returns the code of the DecodeFailure it throws, or null when it does not throw. */
function failureCode(fn: () => unknown): LayoutCErrorCode | null {
  try {
    fn();
    return null;
  } catch (failure) {
    if (failure instanceof DecodeFailure) {
      return failure.code;
    }
    throw failure;
  }
}

const reader = (bytes: number[]): ByteReader => new ByteReader(Uint8Array.from(bytes));

describe('ByteReader.uvarint', () => {
  const boundaries = [0, 127, 128, 16383, 16384, 2097151, 2097152, 268435455, 268435456, 4294967296, 34359738368, 562949953421311, 9007199254740991];

  test.each(boundaries)('round-trips %p and consumes exactly its bytes', value => {
    const bytes = varintBytes(value);
    const r = reader([...bytes, 0x55]);
    expect(r.uvarint()).toBe(value);
    expect(r.pos).toBe(bytes.length);
    expect(r.u8()).toBe(0x55);
  });

  test('the encoded length follows the 7-bit groups (1 to 8 bytes)', () => {
    expect(varintBytes(127)).toHaveLength(1);
    expect(varintBytes(128)).toHaveLength(2);
    expect(varintBytes(16384)).toHaveLength(3);
    expect(varintBytes(2097152)).toHaveLength(4);
    expect(varintBytes(268435456)).toHaveLength(5);
    expect(varintBytes(34359738368)).toHaveLength(6);
    expect(varintBytes(4398046511104)).toHaveLength(7);
    expect(varintBytes(9007199254740991)).toHaveLength(8);
  });

  test('2^53 - 1 is the largest value; the 8th byte carries at most 4 data bits', () => {
    expect(reader([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x0f]).uvarint()).toBe(9007199254740991);
    expect(failureCode(() => reader([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x10]).uvarint())).toBe('BAD_VARINT');
    expect(failureCode(() => reader([0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x7f]).uvarint())).toBe('BAD_VARINT');
  });

  test('a varint longer than 8 bytes is BAD_VARINT, even before its 9th byte exists', () => {
    expect(failureCode(() => reader([0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01]).uvarint())).toBe('BAD_VARINT');
    expect(failureCode(() => reader([0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80]).uvarint())).toBe('BAD_VARINT');
  });

  test('non-minimal encodings are BAD_VARINT', () => {
    expect(failureCode(() => reader([0x80, 0x00]).uvarint())).toBe('BAD_VARINT');
    expect(failureCode(() => reader([0x81, 0x00]).uvarint())).toBe('BAD_VARINT');
    expect(failureCode(() => reader([0xff, 0x80, 0x00]).uvarint())).toBe('BAD_VARINT');
    expect(reader([0x00]).uvarint()).toBe(0);
  });

  test('ending inside a varint is TRUNCATED, and so is an empty input', () => {
    expect(failureCode(() => reader([]).uvarint())).toBe('TRUNCATED');
    expect(failureCode(() => reader([0x80]).uvarint())).toBe('TRUNCATED');
    expect(failureCode(() => reader([0xff, 0xff, 0xff]).uvarint())).toBe('TRUNCATED');
  });

  test('values above 2^32 are exact (no 32-bit arithmetic)', () => {
    expect(reader(varintBytes(4294967295)).uvarint()).toBe(4294967295);
    expect(reader(varintBytes(4294967296)).uvarint()).toBe(4294967296);
    expect(reader(varintBytes(2147483648)).uvarint()).toBe(2147483648);
  });
});

describe('ByteReader.zigzag', () => {
  const values = [0, 1, -1, 2, -2, 63, -64, 64, -65, 8191, -8192, 8192, -8193, 1000000, -1000000, 18000000, -18000000, 4503599627370495, -4503599627370496];

  test.each(values)('round-trips %p', value => {
    const bytes = zigzagBytes(value);
    const r = reader(bytes);
    expect(r.zigzag()).toBe(value);
    expect(Object.is(value, -0)).toBe(false);
    expect(r.pos).toBe(bytes.length);
  });

  test('maps the documented pairs', () => {
    expect(reader([0]).zigzag()).toBe(0);
    expect(reader([1]).zigzag()).toBe(-1);
    expect(reader([2]).zigzag()).toBe(1);
    expect(reader([3]).zigzag()).toBe(-2);
    expect(reader([0x80, 0x01]).zigzag()).toBe(64);
    expect(reader([0x7f]).zigzag()).toBe(-64);
  });

  test('never returns negative zero', () => {
    expect(Object.is(reader([0]).zigzag(), 0)).toBe(true);
  });

  test('propagates varint failures', () => {
    expect(failureCode(() => reader([0x80, 0x00]).zigzag())).toBe('BAD_VARINT');
    expect(failureCode(() => reader([0x80]).zigzag())).toBe('TRUNCATED');
  });
});

describe('ByteReader basics', () => {
  test('u8 reads bytes in order and reports TRUNCATED at the end', () => {
    const r = reader([1, 2]);
    expect(r.remaining).toBe(2);
    expect(r.u8()).toBe(1);
    expect(r.u8()).toBe(2);
    expect(r.atEnd()).toBe(true);
    expect(failureCode(() => r.u8())).toBe('TRUNCATED');
  });

  test('fail throws a DecodeFailure with the code and the offset', () => {
    const r = reader([1, 2, 3]);
    r.pos = 2;
    try {
      r.fail('RESERVED_BITS');
    } catch (failure) {
      expect(failure).toBeInstanceOf(DecodeFailure);
      expect((failure as DecodeFailure).code).toBe('RESERVED_BITS');
      expect((failure as DecodeFailure).offset).toBe(2);
    }
  });

  test('a DecodeFailure is not an Error (no stack capture)', () => {
    expect(new DecodeFailure('TRUNCATED', 0) instanceof Error).toBe(false);
  });
});

describe('ByteReader.string', () => {
  const encoded = (text: number[]): number[] => [...varintBytes(text.length), ...text];

  test('reads a length-prefixed string and advances', () => {
    const r = reader([...encoded([0x68, 0x69]), 0x7a]);
    expect(r.string(65535)).toBe('hi');
    expect(r.u8()).toBe(0x7a);
  });

  test('an empty string is allowed', () => {
    expect(reader([0]).string(65535)).toBe('');
  });

  test('checks the cap first (LIMIT_EXCEEDED), then the remaining bytes (TRUNCATED), then the UTF-8 (INVALID_UTF8)', () => {
    expect(failureCode(() => reader([5, 0x41, 0x41, 0x41, 0x41, 0x41]).string(4))).toBe('LIMIT_EXCEEDED');
    expect(failureCode(() => reader([5, 0x41]).string(4))).toBe('LIMIT_EXCEEDED');
    expect(failureCode(() => reader([5, 0x41]).string(10))).toBe('TRUNCATED');
    expect(failureCode(() => reader(encoded([0xff])).string(10))).toBe('INVALID_UTF8');
  });

  test('a string of exactly the cap is accepted and one above is not', () => {
    const text = new Array<number>(300).fill(0x41);
    expect(reader(encoded(text)).string(300)).toHaveLength(300);
    expect(failureCode(() => reader(encoded(text)).string(299))).toBe('LIMIT_EXCEEDED');
  });

  test('a bad length varint is reported as BAD_VARINT', () => {
    expect(failureCode(() => reader([0x80, 0x00]).string(10))).toBe('BAD_VARINT');
  });
});
