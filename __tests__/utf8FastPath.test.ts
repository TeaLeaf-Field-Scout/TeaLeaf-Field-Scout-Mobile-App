import { decodeStrictUtf8 } from '../src/features/observations/nearby/layoutC/utf8';
import { oracleUtf8Decode, utf8Encode } from '../src/features/observations/nearby/testing/nodeBridge';

jest.setTimeout(300000);

/**
 * Differential test for the short-ASCII fast path in utf8.ts. REFERENCE below is the strict decoder exactly as it was
 * before the fast path was added (copied verbatim, renamed). The new function must return the identical string or null
 * for every input, and must agree with the Node fatal-TextDecoder oracle.
 */

// ---------- REFERENCE (the previous implementation, unchanged) ----------
const CHUNK = 1024;

/** The decoded string of `bytes[start, end)`, or `null` when the range is not well-formed UTF-8. */
function referenceDecode(bytes: Uint8Array, start: number, end: number): string | null {
  let out = '';
  const units: number[] = [];
  let i = start;
  while (i < end) {
    const b0 = bytes[i];
    let cp: number;
    if (b0 < 0x80) {
      cp = b0;
      i += 1;
    } else if (b0 >= 0xc2 && b0 <= 0xdf) {
      if (i + 1 >= end) {
        return null;
      }
      const b1 = bytes[i + 1];
      if (b1 < 0x80 || b1 > 0xbf) {
        return null;
      }
      cp = (b0 - 0xc0) * 64 + (b1 - 0x80);
      i += 2;
    } else if (b0 >= 0xe0 && b0 <= 0xef) {
      if (i + 2 >= end) {
        return null;
      }
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];
      const low = b0 === 0xe0 ? 0xa0 : 0x80;
      const high = b0 === 0xed ? 0x9f : 0xbf;
      if (b1 < low || b1 > high || b2 < 0x80 || b2 > 0xbf) {
        return null;
      }
      cp = (b0 - 0xe0) * 4096 + (b1 - 0x80) * 64 + (b2 - 0x80);
      i += 3;
    } else if (b0 >= 0xf0 && b0 <= 0xf4) {
      if (i + 3 >= end) {
        return null;
      }
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];
      const b3 = bytes[i + 3];
      const low = b0 === 0xf0 ? 0x90 : 0x80;
      const high = b0 === 0xf4 ? 0x8f : 0xbf;
      if (b1 < low || b1 > high || b2 < 0x80 || b2 > 0xbf || b3 < 0x80 || b3 > 0xbf) {
        return null;
      }
      cp = (b0 - 0xf0) * 262144 + (b1 - 0x80) * 4096 + (b2 - 0x80) * 64 + (b3 - 0x80);
      i += 4;
    } else {
      // 80..C1 (stray continuation or overlong lead) and F5..FF
      return null;
    }
    if (cp < 0x10000) {
      units.push(cp);
    } else {
      const v = cp - 0x10000;
      units.push(0xd800 + Math.floor(v / 1024), 0xdc00 + (v % 1024));
    }
    if (units.length >= CHUNK) {
      out += String.fromCharCode.apply(null, units);
      units.length = 0;
    }
  }
  if (units.length > 0) {
    out += String.fromCharCode.apply(null, units);
  }
  return out;
}
// ---------- end of REFERENCE ----------

function sameAsReference(bytes: Uint8Array, start: number = 0, end: number = bytes.length): boolean {
  return decodeStrictUtf8(bytes, start, end) === referenceDecode(bytes, start, end);
}

describe('short-ASCII fast path: identical to the previous decoder', () => {
  test('the empty range and every single byte (all 256 values)', () => {
    expect(decodeStrictUtf8(new Uint8Array(0), 0, 0)).toBe('');
    const buf = new Uint8Array(1);
    for (let a = 0; a < 256; a += 1) {
      buf[0] = a;
      expect(sameAsReference(buf)).toBe(true);
    }
  });

  test('every two-byte input (65,536) and the oracle', () => {
    const buf = new Uint8Array(2);
    let bad = 0;
    for (let a = 0; a < 256; a += 1) {
      for (let b = 0; b < 256; b += 1) {
        buf[0] = a;
        buf[1] = b;
        if (!sameAsReference(buf) || decodeStrictUtf8(buf, 0, 2) !== oracleUtf8Decode(buf)) {
          bad += 1;
        }
      }
    }
    expect(bad).toBe(0);
  });

  test('every ASCII string of length 3 over a boundary alphabet, every length 1..12 over random ASCII', () => {
    const alphabet = [0x00, 0x01, 0x20, 0x2f, 0x30, 0x41, 0x5a, 0x61, 0x7a, 0x7e, 0x7f, 0x80, 0xc2, 0xdf, 0xe0, 0xef, 0xf0, 0xf4, 0xff];
    const buf3 = new Uint8Array(3);
    for (const a of alphabet) {
      for (const b of alphabet) {
        for (const c of alphabet) {
          buf3[0] = a;
          buf3[1] = b;
          buf3[2] = c;
          expect(sameAsReference(buf3)).toBe(true);
        }
      }
    }
    let seed = 12345;
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    for (let length = 1; length <= 12; length += 1) {
      for (let run = 0; run < 2000; run += 1) {
        const buf = new Uint8Array(length);
        for (let i = 0; i < length; i += 1) {
          buf[i] = next() % 128;
        }
        expect(decodeStrictUtf8(buf, 0, length)).toBe(referenceDecode(buf, 0, length));
        expect(decodeStrictUtf8(buf, 0, length)).toBe(oracleUtf8Decode(buf));
      }
    }
  });

  test('ASCII strings of every length 0..80 (the fast limit is 8; the general path takes the rest)', () => {
    for (let length = 0; length <= 80; length += 1) {
      const text = Array.from({ length }, (_, i) => String.fromCharCode(32 + ((i * 7) % 95))).join('');
      const bytes = utf8Encode(text);
      expect(decodeStrictUtf8(bytes, 0, bytes.length)).toBe(text);
      expect(sameAsReference(bytes)).toBe(true);
    }
  });

  test('ranges inside a larger array: non-zero start, surrounding bytes that are not ASCII', () => {
    const bytes = Uint8Array.from([0xff, 0xfe, 0x41, 0x42, 0x43, 0x80, 0x44, 0xff]);
    for (let start = 0; start <= bytes.length; start += 1) {
      for (let end = start; end <= bytes.length; end += 1) {
        expect(sameAsReference(bytes, start, end)).toBe(true);
      }
    }
    expect(decodeStrictUtf8(bytes, 2, 5)).toBe('ABC');
    expect(decodeStrictUtf8(bytes, 2, 6)).toBeNull();
  });

  test('a non-ASCII byte at every position of strings of length 1..12 (valid and invalid), including after ASCII prefixes', () => {
    const nonAscii: number[][] = [[0xc3, 0xa9], [0xe2, 0x82, 0xac], [0xf0, 0x9f, 0x98, 0x80], [0xff], [0x80], [0xc0, 0x80], [0xed, 0xa0, 0x80], [0xe0, 0x9f, 0xbf], [0xf4, 0x90, 0x80, 0x80], [0xe2, 0x82]];
    for (let prefix = 0; prefix <= 10; prefix += 1) {
      for (let suffix = 0; suffix <= 3; suffix += 1) {
        for (const unit of nonAscii) {
          const bytes = Uint8Array.from([...new Array(prefix).fill(0x61), ...unit, ...new Array(suffix).fill(0x62)]);
          expect(decodeStrictUtf8(bytes, 0, bytes.length)).toBe(referenceDecode(bytes, 0, bytes.length));
          expect(decodeStrictUtf8(bytes, 0, bytes.length)).toBe(oracleUtf8Decode(bytes));
        }
      }
    }
  });

  test('Sinhala, Tamil, Latin-1, CJK, emoji and mixed strings', () => {
    const texts = [
      'පරීක්ෂණ මාර්ගය',
      'සිංහල',
      'සා',
      'சோதனை சாலை',
      'தமிழ்',
      'é',
      'café',
      'Test é',
      '日本語',
      'Road 道路',
      '\u{1F600}',
      'a\u{1F600}b',
      'Kandy Rd',
      'Sample Rd.',
      'X',
      '',
    ];
    for (const text of texts) {
      const bytes = utf8Encode(text);
      expect(decodeStrictUtf8(bytes, 0, bytes.length)).toBe(text);
      expect(sameAsReference(bytes)).toBe(true);
    }
  });

  test('truncated and malformed sequences at every cut point of well-formed multi-byte text', () => {
    for (const text of ['පරීක්ෂණ', 'சோதனை', 'a\u{1F600}b', 'é€']) {
      const bytes = utf8Encode(text);
      for (let cut = 0; cut <= bytes.length; cut += 1) {
        expect(sameAsReference(bytes, 0, cut)).toBe(true);
        expect(sameAsReference(bytes, cut, bytes.length)).toBe(true);
      }
    }
  });

  test('a reversed range (start above end) behaves as before', () => {
    const bytes = Uint8Array.from([0x41, 0x42, 0x43]);
    expect(sameAsReference(bytes, 2, 1)).toBe(true);
  });
});
