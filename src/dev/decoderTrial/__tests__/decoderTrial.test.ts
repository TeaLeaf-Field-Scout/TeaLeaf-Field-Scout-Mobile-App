/**
 * Node-side checks of the Phase 2E trial harness (run by Jest under V8; NOT a device result).
 * They prove the harness's synthetic builders are byte-identical to the approved Jest encoder and the recorded vectors,
 * that the scenario expectations agree with the production decoder, and that the harness stays isolated.
 */

import { decodeCell, PROVISIONAL_LIMITS } from '../../../features/observations/nearby/layoutC';
import { base, CLASSES as ENCODER_CLASSES, encodeCell, SUBS as ENCODER_SUBS, SYNTHETIC_KEY } from '../../../features/observations/nearby/testing/syntheticEncoder';
import { boundaryDoc, vectorById } from '../../../features/observations/nearby/testing/fixtures';
import { joinPath, listDirectory, readText, sha256Hex, testDirectory } from '../../../features/observations/nearby/testing/nodeBridge';
import { CASES, RUN_ORDER } from '../scenarios';
import { buildBigRing, buildLines, buildManyRings, buildStringOverCap, buildV18, buildV19, CELL, CLASSES, SUBS, verifyDecoded } from '../synthetic';
import { LOG_PREFIX, TrialRunner } from '../runner';
import type { ResultRecord } from '../runner';

jest.setTimeout(300000);

const harnessDir = joinPath(testDirectory(), '..', '..', '..', '..', 'dev', 'decoderTrial');
const context = { classes: CLASSES, subs: SUBS };

describe('the on-device builders are byte-identical to the approved synthetic encoder and recorded vectors', () => {
  test('the class and sub-class tables equal the approved encoder tables and the key is the same cell', () => {
    expect(CLASSES).toEqual(ENCODER_CLASSES);
    expect(SUBS).toEqual(ENCODER_SUBS);
    expect(SYNTHETIC_KEY).toBe('-3_2');
    expect(CELL).toEqual({ ix: -3, iy: 2 });
  });

  test('V18 (length and SHA-256 recorded in the fixtures)', () => {
    const vector = vectorById('V18-records-at-count-cap');
    const bytes = buildV18().bytes;
    expect(bytes.length).toBe(vector.byteLength);
    expect(sha256Hex(bytes)).toBe(vector.sha256);
  });

  test('V19 at the 4 MiB cap, and I32 (V19 plus one byte)', () => {
    const v19 = vectorById('V19-cell-at-size-cap');
    const i32 = vectorById('I32-cell-over-size-cap');
    expect(sha256Hex(buildV19(0))).toBe(v19.sha256);
    expect(buildV19(0).length).toBe(4194304);
    expect(sha256Hex(buildV19(1))).toBe(i32.sha256);
  });

  test('I26 (a 65,536-byte name)', () => {
    const vector = vectorById('I26-string-over-cap');
    expect(sha256Hex(buildStringOverCap())).toBe(vector.sha256);
  });

  test('G01 and G02', () => {
    const g01 = boundaryDoc.cases.find(c => c.id === 'G01-ring-at-vertex-cap');
    const g02 = boundaryDoc.cases.find(c => c.id === 'G02-polygon-at-ring-cap');
    expect(sha256Hex(buildBigRing(1000000).bytes)).toBe(g01?.sha256);
    expect(sha256Hex(buildManyRings(65535).bytes)).toBe(g02?.sha256);
  });

  test('the line builder matches the approved encoder for the same records', () => {
    const count = 300;
    const records = [];
    for (let i = 0; i < count; i += 1) {
      const x0 = -29500 + (i % 1000);
      const y0 = 20000 + Math.floor(i / 1000);
      records.push(
        base({
          cls: 'street',
          sub: 'synthetic_road',
          idType: 'w',
          idNumber: 9000004000000 + i,
          name: 'Street ' + String(i).padStart(6, '0'),
          geometry: 'line',
          rings: [
            [
              [x0, y0],
              [x0 + 2, y0 + 1],
              [x0 + 4, y0],
            ],
          ],
        }),
      );
    }
    const expected = encodeCell(SYNTHETIC_KEY, records);
    expect(sha256Hex(buildLines(count, 'Street ', 3).bytes)).toBe(sha256Hex(expected));
  });
});

describe('scenario expectations agree with the production decoder (V8)', () => {
  test('there are 19 cases, all in the run order, with unique ids', () => {
    expect(CASES).toHaveLength(19);
    expect(RUN_ORDER).toHaveLength(19);
    expect(new Set(CASES.map(c => c.id)).size).toBe(19);
    expect([...RUN_ORDER].sort()).toEqual(CASES.map(c => c.id).sort());
  });

  test.each(CASES.filter(c => c.repeats === undefined).map(c => [c.id, c] as [string, (typeof CASES)[number]]))('%s', (_id, trial) => {
    const input = trial.build();
    const expected = trial.expected(input);
    const result = decodeCell(input.bytes, CELL, context);
    if (expected.outcome === 'accept') {
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.records.length).toBe(expected.records);
        if (input.expectation !== undefined) {
          expect(verifyDecoded(result.value, input.expectation)).toBeNull();
        }
      }
    } else {
      expect(result.ok).toBe(false);
      expect(result.ok ? null : result.error.code).toBe(expected.code);
    }
  });

  test('B1 is larger than the 4 MiB cap and B2 fits (the sizes decide the expected outcome)', () => {
    const b1 = CASES.find(c => c.id.startsWith('B1')) as (typeof CASES)[number];
    const b2 = CASES.find(c => c.id.startsWith('B2')) as (typeof CASES)[number];
    const in1 = b1.build();
    const in2 = b2.build();
    expect(in1.bytes.length).toBeGreaterThan(PROVISIONAL_LIMITS.maxCellBytes);
    expect(in2.bytes.length).toBeLessThanOrEqual(PROVISIONAL_LIMITS.maxCellBytes);
    expect(b1.expected(in1)).toEqual({ outcome: 'reject', code: 'LIMIT_EXCEEDED' });
    expect(b2.expected(in2)).toEqual({ outcome: 'accept', records: 100000 });
  });

  test('the digest check really detects a wrong decode', () => {
    const built = buildLines(50, 'Street ', 3);
    const result = decodeCell(built.bytes, CELL, context);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(verifyDecoded(result.value, built.expectation)).toBeNull();
      expect(verifyDecoded(result.value, { ...built.expectation, digest: '00000000' })).not.toBeNull();
      expect(verifyDecoded(result.value, { ...built.expectation, records: 51 })).not.toBeNull();
    }
  });
});

describe('the runner reports structured, prefixed JSON and keeps completed results', () => {
  test('runOne logs scenario_start, checkpoints and a result line, and the result matches its expectation', async () => {
    const lines: string[] = [];
    const spy = jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      lines.push(String(args[0]));
    });
    const results: ResultRecord[] = [];
    const runner = new TrialRunner({ status: () => undefined, result: r => results.push(r) }, 0);
    const first = await runner.runOne('E1-truncated-small');
    const second = await runner.runOne('E3-bad-magic');
    const third = await runner.runOne('A-v18');
    spy.mockRestore();

    expect(first?.match).toBe(true);
    expect(second?.match).toBe(true);
    expect(third?.match).toBe(true);
    expect(third?.inputBytes).toBe(1636006);
    expect(third?.actual).toEqual({ outcome: 'accept', records: 100000 });
    expect(results).toHaveLength(3);

    const parsed = lines.filter(l => l.startsWith(LOG_PREFIX + ' ')).map(l => JSON.parse(l.slice(LOG_PREFIX.length + 1)));
    expect(parsed.length).toBe(lines.length);
    const kinds = parsed.map(p => p.ev);
    expect(kinds.filter(k => k === 'scenario_start')).toHaveLength(3);
    expect(kinds.filter(k => k === 'result')).toHaveLength(3);
    expect(kinds.filter(k => k === 'checkpoint')).toHaveLength(6);
    // a scenario_start always comes before its own result, so a crash is attributable
    expect(kinds.indexOf('scenario_start')).toBeLessThan(kinds.indexOf('result'));
    const result = parsed.find(p => p.ev === 'result' && p.id === 'A-v18');
    expect(typeof result.decodeMs).toBe('number');
    expect(result.expected).toEqual({ outcome: 'accept', records: 100000 });
    expect(result.dev).toBe(true);
    expect(new Set(parsed.map(p => p.session)).size).toBe(1);
    for (const line of lines) {
      expect(line.length).toBeLessThan(3800); // logcat truncates a line near 4 KB
    }
  });

  test('a repeated scenario reports a timing summary and per-run durations', async () => {
    const lines: string[] = [];
    const spy = jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      lines.push(String(args[0]));
    });
    const trial = CASES.find(c => c.id === 'D50-v18-repeat') as (typeof CASES)[number];
    const original = trial.repeats;
    trial.repeats = 4;
    const runner = new TrialRunner({ status: () => undefined, result: () => undefined }, 0);
    const record = await runner.runOne('D50-v18-repeat');
    trial.repeats = original;
    spy.mockRestore();
    expect(record?.match).toBe(true);
    expect(record?.repeat?.runs).toBe(4);
    const samples = lines.filter(l => l.includes('"ev":"repeat_samples"')).map(l => JSON.parse(l.slice(LOG_PREFIX.length + 1)));
    expect(samples[0].durationsMs).toHaveLength(4);
    expect(samples[0].mismatches).toBe(0);
  });
});

describe('the harness is isolated and removable', () => {
  const sources = listDirectory(harnessDir).filter(name => /\.(ts|tsx|js)$/.test(name));

  test('the folder holds exactly the approved files', () => {
    expect(listDirectory(harnessDir).sort()).toEqual(
      ['README.md', 'TrialEntry.tsx', '__tests__', 'android', 'index.js', 'measure.ts', 'metro.config.js', 'runner.ts', 'scenarios.ts', 'scripts', 'synthetic.ts'].sort(),
    );
  });

  test.each(sources)('%s imports only react, react-native, siblings and the Layout C public API', name => {
    const text = readText(joinPath(harnessDir, name));
    const specifiers = (text.match(/(?:from|require\()\s*'([^']+)'/g) || []).map(s => s.replace(/^(?:from|require\()\s*'/, '').replace(/'$/, ''));
    for (const spec of specifiers) {
      const allowed =
        spec === 'react' ||
        spec === 'react-native' ||
        spec.startsWith('./') ||
        spec === '../../features/observations/nearby/layoutC' ||
        spec === '@react-native/metro-config' ||
        spec === 'path';
      expect([name, spec, allowed]).toEqual([name, spec, true]);
    }
  });

  test('no harness source touches the application, the database, the Location screen, real data or the file system', () => {
    for (const name of sources) {
      const text = readText(joinPath(harnessDir, name)).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      for (const banned of [/op-sqlite/, /src\/app/, /\/app\/App/, /location/i, /_TeaLeaf-Data/, /\bfs\b/, /nearby\/testing/, /nearby\/fixtures/, /fetch\(/, /XMLHttpRequest/]) {
        expect([name, String(banned), banned.test(text)]).toEqual([name, String(banned), false]);
      }
    }
  });
});
