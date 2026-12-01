/**
 * Strict UTF-8 decoding for Layout C strings.
 *
 * A hand-written validator over a byte range. It does NOT use `TextDecoder` (its behaviour on Hermes is
 * unverified) and it never substitutes replacement characters: a string is either well-formed UTF-8 and is
 * decoded exactly, or the result is `null` and the caller reports `INVALID_UTF8`.
 *
 * Accepted sequences (Unicode Standard, Table 3-7):
 *   00..7F | C2..DF 80..BF | E0 A0..BF 80..BF | E1..EC 80..BF 80..BF | ED 80..9F 80..BF | EE..EF 80..BF 80..BF
 *   | F0 90..BF 80..BF 80..BF | F1..F3 80..BF 80..BF 80..BF | F4 80..8F 80..BF 80..BF
 * Rejected: overlong forms (C0, C1, E0 80..9F, F0 80..8F), surrogates (ED A0..BF), code points above U+10FFFF
 * (F4 90.., F5..FF), stray or missing continuation bytes and truncated sequences.
 *
 * Iterative and bounded: the code units are collected in a small chunk (at most CHUNK entries) that is turned
 * into a string with a bounded `String.fromCharCode.apply` call, so no unbounded argument list is ever built.
 */

const CHUNK = 1024;

/** The longest range the ASCII fast path handles (most names in a cell are short; the general path serves the rest). */
const ASCII_FAST_MAX = 8;

/**
 * Fast path for a SHORT range that is entirely ASCII (every byte below 0x80): one `String.fromCharCode` call with the
 * bytes as plain arguments, with no code-unit array, no `apply` and no concatenation. Returns `null` when the range is
 * longer than `ASCII_FAST_MAX` or holds any byte of 0x80 or above, and the caller then runs the general strict decoder
 * from the start. ASCII is valid UTF-8 and each byte is exactly one code unit, so the result is identical.
 */
function decodeShortAscii(bytes: Uint8Array, start: number, end: number): string | null {
  const length = end - start;
  if (length > ASCII_FAST_MAX) {
    return null;
  }
  for (let k = start; k < end; k += 1) {
    if (bytes[k] >= 0x80) {
      return null;
    }
  }
  switch (length) {
    case 0:
      return '';
    case 1:
      return String.fromCharCode(bytes[start]);
    case 2:
      return String.fromCharCode(bytes[start], bytes[start + 1]);
    case 3:
      return String.fromCharCode(bytes[start], bytes[start + 1], bytes[start + 2]);
    case 4:
      return String.fromCharCode(bytes[start], bytes[start + 1], bytes[start + 2], bytes[start + 3]);
    case 5:
      return String.fromCharCode(bytes[start], bytes[start + 1], bytes[start + 2], bytes[start + 3], bytes[start + 4]);
    case 6:
      return String.fromCharCode(bytes[start], bytes[start + 1], bytes[start + 2], bytes[start + 3], bytes[start + 4], bytes[start + 5]);
    case 7:
      return String.fromCharCode(bytes[start], bytes[start + 1], bytes[start + 2], bytes[start + 3], bytes[start + 4], bytes[start + 5], bytes[start + 6]);
    case 8:
      return String.fromCharCode(bytes[start], bytes[start + 1], bytes[start + 2], bytes[start + 3], bytes[start + 4], bytes[start + 5], bytes[start + 6], bytes[start + 7]);
    default:
      return null;
  }
}

/** The decoded string of `bytes[start, end)`, or `null` when the range is not well-formed UTF-8. */
export function decodeStrictUtf8(bytes: Uint8Array, start: number, end: number): string | null {
  const shortAscii = decodeShortAscii(bytes, start, end);
  if (shortAscii !== null) {
    return shortAscii;
  }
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
