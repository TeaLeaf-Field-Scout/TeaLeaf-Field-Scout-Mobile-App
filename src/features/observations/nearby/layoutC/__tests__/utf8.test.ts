import { decodeStrictUtf8 } from '../utf8';
import { oracleUtf8Decode, utf8Encode } from '../../testing/nodeBridge';

jest.setTimeout(300000);

const decode = (bytes: number[]): string | null => decodeStrictUtf8(Uint8Array.from(bytes), 0, bytes.length);

describe('strict UTF-8: well-formed input', () => {
  test('ASCII, two-, three- and four-byte characters decode exactly', () => {
    expect(decode([])).toBe('');
    expect(decode([0x41, 0x7f, 0x00])).toBe('A\u007f\u0000');
    expect(decode([0xc3, 0xa9])).toBe('é');
    expect(decode([0xe2, 0x82, 0xac])).toBe('€');
    expect(decode([0xf0, 0x9f, 0x98, 0x80])).toBe('\u{1F600}');
  });

  test('Sinhala and Tamil strings written for the tests decode exactly', () => {
    for (const text of ['පරීක්ෂණ මාර්ගය', 'சோதனை சாலை', 'Test \u{1F600} road']) {
      const bytes = utf8Encode(text);
      expect(decodeStrictUtf8(bytes, 0, bytes.length)).toBe(text);
    }
  });

  test('the boundaries of every sequence length are accepted', () => {
    expect(decode([0x7f])).toBe('\u007f');
    expect(decode([0xc2, 0x80])).toBe('\u0080');
    expect(decode([0xdf, 0xbf])).toBe('߿');
    expect(decode([0xe0, 0xa0, 0x80])).toBe('ࠀ');
    expect(decode([0xed, 0x9f, 0xbf])).toBe('퟿');
    expect(decode([0xee, 0x80, 0x80])).toBe('');
    expect(decode([0xef, 0xbf, 0xbf])).toBe('￿');
    expect(decode([0xf0, 0x90, 0x80, 0x80])).toBe('\u{10000}');
    expect(decode([0xf4, 0x8f, 0xbf, 0xbf])).toBe('\u{10FFFF}');
  });

  test('a leading byte-order mark is kept as a character', () => {
    expect(decode([0xef, 0xbb, 0xbf, 0x41])).toBe('﻿A');
  });

  test('noncharacters are well-formed', () => {
    expect(decode([0xef, 0xbf, 0xbe])).toBe('￾');
    expect(decode([0xf4, 0x8f, 0xbf, 0xbe])).toBe('\u{10FFFE}');
  });

  test('the decoded range can be a slice of a larger array', () => {
    const bytes = Uint8Array.from([0xff, 0x41, 0x42, 0xff]);
    expect(decodeStrictUtf8(bytes, 1, 3)).toBe('AB');
    expect(decodeStrictUtf8(bytes, 0, 4)).toBeNull();
  });

  test('long strings cross the internal chunk size without error', () => {
    for (const length of [1023, 1024, 1025, 2047, 2048, 5000, 65535]) {
      const bytes = new Uint8Array(length).fill(0x61);
      expect(decodeStrictUtf8(bytes, 0, length)).toBe('a'.repeat(length));
    }
    const astral = utf8Encode('\u{1F600}'.repeat(1500));
    expect(decodeStrictUtf8(astral, 0, astral.length)).toBe('\u{1F600}'.repeat(1500));
  });
});

describe('strict UTF-8: rejected input', () => {
  test.each([
    ['overlong 2-byte (C0 80)', [0xc0, 0x80]],
    ['overlong 2-byte (C0 AF)', [0xc0, 0xaf]],
    ['overlong 2-byte (C1 BF)', [0xc1, 0xbf]],
    ['overlong 3-byte (E0 80 80)', [0xe0, 0x80, 0x80]],
    ['overlong 3-byte (E0 9F BF)', [0xe0, 0x9f, 0xbf]],
    ['overlong 4-byte (F0 80 80 80)', [0xf0, 0x80, 0x80, 0x80]],
    ['overlong 4-byte (F0 8F BF BF)', [0xf0, 0x8f, 0xbf, 0xbf]],
    ['surrogate U+D800 (ED A0 80)', [0xed, 0xa0, 0x80]],
    ['surrogate U+DFFF (ED BF BF)', [0xed, 0xbf, 0xbf]],
    ['above U+10FFFF (F4 90 80 80)', [0xf4, 0x90, 0x80, 0x80]],
    ['lead F5', [0xf5, 0x80, 0x80, 0x80]],
    ['lead FF', [0xff]],
    ['lead FE', [0xfe]],
    ['stray continuation (80)', [0x80]],
    ['stray continuation (BF)', [0xbf]],
    ['truncated 2-byte', [0xc3]],
    ['truncated 3-byte (1 of 2)', [0xe2]],
    ['truncated 3-byte (2 of 3)', [0xe2, 0x82]],
    ['truncated 4-byte (1 of 3)', [0xf0]],
    ['truncated 4-byte (2 of 3)', [0xf0, 0x9f]],
    ['truncated 4-byte (3 of 4)', [0xf0, 0x9f, 0x98]],
    ['bad continuation after a 2-byte lead', [0xc3, 0x28]],
    ['bad continuation after a 3-byte lead', [0xe2, 0x28, 0xa1]],
    ['bad third byte of a 3-byte sequence', [0xe2, 0x82, 0x28]],
    ['bad fourth byte of a 4-byte sequence', [0xf0, 0x9f, 0x98, 0x28]],
    ['valid text then an invalid byte', [0x41, 0x42, 0xff]],
    ['a lead whose continuation is a new lead', [0xe2, 0xe2, 0x82]],
  ])('rejects %s', (_label, bytes) => {
    expect(decode(bytes as number[])).toBeNull();
  });
});

describe('strict UTF-8: exhaustive and differential checks against the test oracle (Node fatal TextDecoder)', () => {
  const same = (bytes: Uint8Array): boolean => {
    const ours = decodeStrictUtf8(bytes, 0, bytes.length);
    const oracle = oracleUtf8Decode(bytes);
    return ours === oracle;
  };

  test('every one-byte input', () => {
    const buf = new Uint8Array(1);
    let bad = 0;
    for (let a = 0; a < 256; a += 1) {
      buf[0] = a;
      if (!same(buf)) {
        bad += 1;
      }
    }
    expect(bad).toBe(0);
  });

  test('every two-byte input (65,536)', () => {
    const buf = new Uint8Array(2);
    let bad = 0;
    for (let a = 0; a < 256; a += 1) {
      for (let b = 0; b < 256; b += 1) {
        buf[0] = a;
        buf[1] = b;
        if (!same(buf)) {
          bad += 1;
        }
      }
    }
    expect(bad).toBe(0);
  });

  test('every three-byte input with an E0..EF lead (1,048,576)', () => {
    const buf = new Uint8Array(3);
    let bad = 0;
    for (let a = 0xe0; a <= 0xef; a += 1) {
      for (let b = 0; b < 256; b += 1) {
        for (let c = 0; c < 256; c += 1) {
          buf[0] = a;
          buf[1] = b;
          buf[2] = c;
          if (!same(buf)) {
            bad += 1;
          }
        }
      }
    }
    expect(bad).toBe(0);
  });

  test('four-byte inputs: every F0..F7 lead and second byte with boundary third and fourth bytes', () => {
    const edges = [0x00, 0x7f, 0x80, 0x8f, 0x90, 0xbf, 0xc0, 0xff];
    const buf = new Uint8Array(4);
    let bad = 0;
    for (let a = 0xf0; a <= 0xf7; a += 1) {
      for (let b = 0; b < 256; b += 1) {
        for (const c of edges) {
          for (const d of edges) {
            buf[0] = a;
            buf[1] = b;
            buf[2] = c;
            buf[3] = d;
            if (!same(buf)) {
              bad += 1;
            }
          }
        }
      }
    }
    expect(bad).toBe(0);
  });

  test('every Unicode scalar value U+0000..U+10FFFF (except surrogates) round-trips', () => {
    let bad = 0;
    for (let cp = 0; cp <= 0x10ffff; cp += 1) {
      if (cp >= 0xd800 && cp <= 0xdfff) {
        continue;
      }
      const text = String.fromCodePoint(cp);
      const bytes = utf8Encode(text);
      if (decodeStrictUtf8(bytes, 0, bytes.length) !== text) {
        bad += 1;
      }
    }
    expect(bad).toBe(0);
  });

  test('200,000 seeded random byte strings give the same decision and text as the oracle', () => {
    let seed = 123456789;
    const next = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed;
    };
    // bytes biased towards the interesting ranges so that both valid and invalid sequences are common
    const pool = [0x00, 0x41, 0x7f, 0x80, 0x8f, 0x90, 0x9f, 0xa0, 0xbf, 0xc0, 0xc1, 0xc2, 0xdf, 0xe0, 0xe1, 0xec, 0xed, 0xee, 0xef, 0xf0, 0xf1, 0xf3, 0xf4, 0xf5, 0xff];
    let bad = 0;
    let accepted = 0;
    for (let i = 0; i < 200000; i += 1) {
      const length = next() % 17;
      const bytes = new Uint8Array(length);
      for (let k = 0; k < length; k += 1) {
        bytes[k] = next() % 3 === 0 ? next() % 256 : pool[next() % pool.length];
      }
      if (oracleUtf8Decode(bytes) !== null) {
        accepted += 1;
      }
      if (!same(bytes)) {
        bad += 1;
      }
    }
    expect(bad).toBe(0);
    expect(accepted).toBeGreaterThan(1000);
  });
});
