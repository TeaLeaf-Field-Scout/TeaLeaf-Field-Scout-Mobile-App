import { LAYOUT_C_ERROR_CODES } from '../errors';
import { decodeCell } from '../decodeCell';
import { validateManifest } from '../manifest';
import { MAX_ABS_X, MAX_ABS_Y } from '../limits';
import type { DecodedCell } from '../types';
import { cellVectors, decodeContext, parseKey, syntheticManifestInput, vectorBytes } from '../../testing/fixtures';
import { canonicalJson } from '../../testing/referenceShape';

jest.setTimeout(300000);

const context = decodeContext();
const CODES: readonly string[] = LAYOUT_C_ERROR_CODES;

/** A deterministic pseudo-random generator (a linear congruential generator): the same sequence on every run. */
function generator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state;
  };
}

type Outcome = { ok: true; cell: DecodedCell } | { ok: false; code: string };

function run(bytes: Uint8Array, key: string): Outcome {
  const result = decodeCell(bytes, parseKey(key), context);
  return result.ok ? { ok: true, cell: result.value } : { ok: false, code: result.error.code };
}

/** What an ACCEPTED cell must satisfy, whatever bytes it came from. */
function assertWellFormed(cell: DecodedCell): void {
  for (const record of cell.records) {
    const { coords, ringOffsets, type } = record.geometry;
    expect(ringOffsets[0]).toBe(0);
    expect(coords.length).toBe(ringOffsets[ringOffsets.length - 1] * 2);
    for (let i = 1; i < ringOffsets.length; i += 1) {
      expect(ringOffsets[i]).toBeGreaterThan(ringOffsets[i - 1]);
    }
    if (type === 0) {
      expect(ringOffsets.length).toBe(2);
      expect(ringOffsets[1]).toBe(1);
    } else if (type === 1) {
      expect(ringOffsets.length).toBe(2);
      expect(ringOffsets[1]).toBeGreaterThanOrEqual(2);
    } else {
      expect(ringOffsets.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < ringOffsets.length; i += 1) {
        expect(ringOffsets[i] - ringOffsets[i - 1]).toBeGreaterThanOrEqual(3);
      }
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < coords.length; i += 2) {
      expect(Math.abs(coords[i])).toBeLessThanOrEqual(MAX_ABS_X);
      expect(Math.abs(coords[i + 1])).toBeLessThanOrEqual(MAX_ABS_Y);
      minX = Math.min(minX, coords[i]);
      maxX = Math.max(maxX, coords[i]);
      minY = Math.min(minY, coords[i + 1]);
      maxY = Math.max(maxY, coords[i + 1]);
    }
    expect(record.bbox[0]).toBeLessThanOrEqual(minX);
    expect(record.bbox[1]).toBeLessThanOrEqual(minY);
    expect(record.bbox[2]).toBeGreaterThanOrEqual(maxX);
    expect(record.bbox[3]).toBeGreaterThanOrEqual(maxY);
    expect(record.id).toBe(record.idType + String(record.idNumber));
    expect(Number.isSafeInteger(record.idNumber)).toBe(true);
    expect(typeof record.name).toBe('string');
    expect(record.classIndex).toBeLessThan(context.classes.length);
    expect(context.subs).toContain(record.sub);
    if (record.idMask !== null) {
      expect(record.idMask).toBeLessThan(128);
    }
  }
}

const smallValid = cellVectors.filter(v => v.expected.outcome === 'accept' && typeof v.hex === 'string' && (v.byteLength as number) <= 2500);

describe('robustness: the corpus', () => {
  test('the small valid synthetic vectors are the corpus (at least 15 of them)', () => {
    expect(smallValid.length).toBeGreaterThanOrEqual(15);
  });
});

describe('truncation: every proper prefix of a valid cell is rejected as TRUNCATED', () => {
  test.each(smallValid.map(v => [v.id, v] as [string, (typeof smallValid)[number]]))('%s', (_id, vector) => {
    const bytes = vectorBytes(vector);
    expect(run(bytes, vector.cellKey).ok).toBe(true);
    for (let length = 0; length < bytes.length; length += 1) {
      const outcome = run(bytes.subarray(0, length), vector.cellKey);
      expect(outcome).toEqual({ ok: false, code: 'TRUNCATED' });
    }
  });
});

describe('mutation: no input makes the decoder throw, hang or return something partial', () => {
  test('every single-bit flip of every small valid vector gives a result or a stable code, deterministically', () => {
    let decodes = 0;
    let accepted = 0;
    const codes = new Set<string>();
    for (const vector of smallValid) {
      const original = vectorBytes(vector);
      for (let at = 0; at < original.length; at += 1) {
        for (let bit = 0; bit < 8; bit += 1) {
          const mutated = Uint8Array.from(original);
          mutated[at] = mutated[at] + (mutated[at] % (2 ** (bit + 1)) >= 2 ** bit ? -(2 ** bit) : 2 ** bit);
          const first = run(mutated, vector.cellKey);
          const second = run(mutated, vector.cellKey);
          decodes += 1;
          if (first.ok) {
            accepted += 1;
            assertWellFormed(first.cell);
            expect(second.ok).toBe(true);
            expect(second.ok && canonicalJson(second.cell.records)).toBe(canonicalJson(first.cell.records));
          } else {
            codes.add(first.code);
            expect(CODES).toContain(first.code);
            expect(second).toEqual(first);
          }
        }
      }
    }
    expect(decodes).toBeGreaterThan(10000);
    expect(accepted).toBeGreaterThan(0);
    expect(codes.size).toBeGreaterThanOrEqual(6);
  });

  test('50,000 seeded random byte substitutions, insertions and deletions', () => {
    const next = generator(20261118);
    let accepted = 0;
    for (let i = 0; i < 50000; i += 1) {
      const vector = smallValid[next() % smallValid.length];
      const original = vectorBytes(vector);
      const list = Array.from(original);
      const edits = 1 + (next() % 3);
      for (let e = 0; e < edits; e += 1) {
        const at = next() % Math.max(1, list.length);
        const kind = next() % 3;
        if (kind === 0) {
          list[at] = next() % 256;
        } else if (kind === 1) {
          list.splice(at, 0, next() % 256);
        } else if (list.length > 0) {
          list.splice(at, 1);
        }
      }
      const outcome = run(Uint8Array.from(list), vector.cellKey);
      if (outcome.ok) {
        accepted += 1;
        assertWellFormed(outcome.cell);
      } else {
        expect(CODES).toContain(outcome.code);
      }
    }
    expect(accepted).toBeGreaterThanOrEqual(0);
  });

  test('30,000 random buffers behind a valid header never throw, and give only the approved codes', () => {
    const next = generator(424242);
    const seen = new Set<string>();
    for (let i = 0; i < 30000; i += 1) {
      const length = next() % 200;
      const bytes = new Uint8Array(3 + 1 + length);
      bytes[0] = 0x4f;
      bytes[1] = 0x43;
      bytes[2] = 0x02;
      bytes[3] = 1 + (next() % 4);
      for (let k = 4; k < bytes.length; k += 1) {
        bytes[k] = next() % 4 === 0 ? next() % 256 : [0, 1, 2, 0x24, 0x20, 0x7f, 0x80, 0xff][next() % 8];
      }
      const outcome = run(bytes, '-3_2');
      if (outcome.ok) {
        assertWellFormed(outcome.cell);
      } else {
        seen.add(outcome.code);
        expect(CODES).toContain(outcome.code);
      }
    }
    // Random bodies fail early, so only a few distinct codes occur; this only checks the fuzz is not degenerate.
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  test('random garbage of every length from 0 to 64 bytes never throws', () => {
    const next = generator(7);
    for (let length = 0; length <= 64; length += 1) {
      for (let round = 0; round < 50; round += 1) {
        const bytes = new Uint8Array(length);
        for (let k = 0; k < length; k += 1) {
          bytes[k] = next() % 256;
        }
        const outcome = run(bytes, '0_0');
        if (!outcome.ok) {
          expect(CODES).toContain(outcome.code);
        }
      }
    }
  });

  test('a rejected cell never exposes records (all or nothing)', () => {
    const vector = smallValid[0];
    const bytes = Uint8Array.from(vectorBytes(vector));
    bytes[bytes.length - 1] = 0xff;
    const result = decodeCell(Uint8Array.from([...bytes, 0]), parseKey(vector.cellKey), context);
    expect(result.ok).toBe(false);
    expect(Object.keys(result)).toEqual(['ok', 'error']);
  });
});

describe('manifest robustness: validateManifest never throws', () => {
  test('on random JSON-like values', () => {
    const next = generator(99);
    const make = (depth: number): unknown => {
      const choice = next() % 8;
      if (depth > 3 || choice < 2) {
        return [null, true, false, 0, 1, 2, -1, 2.5, 1e21, 'x', '', '2', NaN][next() % 13];
      }
      if (choice < 5) {
        return Array.from({ length: next() % 4 }, () => make(depth + 1));
      }
      const object: Record<string, unknown> = {};
      for (let k = next() % 5; k > 0; k -= 1) {
        object[['v', 'cells', 'classes', 'roles', '__proto__', 'constructor', 'idMaskBits', 'a'][next() % 8]] = make(depth + 1);
      }
      return object;
    };
    for (let i = 0; i < 20000; i += 1) {
      const result = validateManifest(make(0));
      if (!result.ok) {
        expect(['INVALID_MANIFEST', 'UNSUPPORTED_VERSION']).toContain(result.code);
      }
    }
  });

  test('on the synthetic manifest with one field replaced, removed or added', () => {
    const next = generator(5);
    const names = Object.keys(syntheticManifestInput);
    const values: unknown[] = [null, 0, 1, 2, '2', [], {}, [1], { a: 1 }, true, 'text', -1, 1e21];
    let valid = 0;
    for (let i = 0; i < 5000; i += 1) {
      const input: Record<string, unknown> = JSON.parse(JSON.stringify(syntheticManifestInput));
      const name = names[next() % names.length];
      const action = next() % 3;
      if (action === 0) {
        input[name] = values[next() % values.length];
      } else if (action === 1) {
        delete input[name];
      } else {
        input['extra' + (next() % 3)] = values[next() % values.length];
      }
      const result = validateManifest(input);
      if (result.ok) {
        valid += 1;
        // the only mutations that can stay valid replace a free-form or equal value
        expect(Object.keys(input).sort()).toEqual(names.slice().sort());
      } else {
        expect(['INVALID_MANIFEST', 'UNSUPPORTED_VERSION']).toContain(result.code);
      }
    }
    expect(valid).toBeGreaterThan(0);
  });
});
