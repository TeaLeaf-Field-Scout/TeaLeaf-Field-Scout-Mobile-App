import * as api from '../index';
import { isDirectory, joinPath, listDirectory, readText, testDirectory } from '../../testing/nodeBridge';

const layoutDir = joinPath(testDirectory(), '..', 'layoutC');
const srcDir = joinPath(testDirectory(), '..', '..', '..', '..');

const PRODUCTION = ['errors', 'limits', 'reader', 'utf8', 'manifest', 'cellKey', 'types', 'decodeCell', 'cellSource', 'index'].map(n => n + '.ts');

/** Removes block comments, line comments and string literals so the scans see code only. */
function codeOnly(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    const d = source[i + 1];
    if (c === '/' && d === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? source.length : end + 2;
    } else if (c === '/' && d === '/') {
      const end = source.indexOf('\n', i);
      i = end < 0 ? source.length : end;
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < source.length && source[j] !== c) {
        j += source[j] === '\\' ? 2 : 1;
      }
      out += c + c;
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

const files = PRODUCTION.map(name => ({ name, raw: readText(joinPath(layoutDir, name)) }));

describe('production folder layout', () => {
  test('layoutC holds exactly the 10 sources, the README and __tests__', () => {
    expect(listDirectory(layoutDir).sort()).toEqual([...PRODUCTION, 'README.md', '__tests__'].sort());
  });
});

describe('forbidden constructs in the decoder sources', () => {
  const banned: Array<[string, RegExp]> = [
    ['Buffer', /\bBuffer\b/],
    ['BigInt', /\bBigInt\b/],
    ['TextDecoder', /\bTextDecoder\b/],
    ['TextEncoder', /\bTextEncoder\b/],
    ['fetch', /\bfetch\b/],
    ['XMLHttpRequest', /\bXMLHttpRequest\b/],
    ['require(', /\brequire\s*\(/],
    ['process', /\bprocess\b/],
    ['window', /\bwindow\b/],
    ['document', /\bdocument\b/],
    ['Math.random', /Math\.random/],
    ['Date.now', /Date\.now/],
    ['setTimeout', /\bsetTimeout\b/],
    ['any type', /:\s*any\b|\bas\s+any\b|<any>/],
    ['spread-argument call', /\(\s*\.\.\./],
    ['eval', /\beval\s*\(/],
  ];

  test.each(files.map(f => [f.name, f.raw] as [string, string]))('%s', (name, raw) => {
    const code = codeOnly(raw);
    for (const [label, pattern] of banned) {
      expect([name, label, pattern.test(code)]).toEqual([name, label, false]);
    }
    const applies = code.match(/\.apply\s*\(/g) || [];
    if (name === 'utf8.ts') {
      expect(code.match(/String\.fromCharCode\.apply\s*\(/g) || []).toHaveLength(applies.length);
    } else {
      expect(applies).toHaveLength(0);
    }
  });
});

describe('imports and lint exemptions', () => {
  test.each(files.map(f => [f.name, f.raw] as [string, string]))('%s imports only sibling modules', (_name, raw) => {
    const specifiers = (raw.match(/from\s+'([^']+)'/g) || []).map(s => s.slice(s.indexOf("'") + 1, -1));
    for (const spec of specifiers) {
      expect(spec).toMatch(/^\.\/[A-Za-z0-9]+$/);
    }
  });

  test('the only eslint-disable is no-bitwise in decodeCell.ts', () => {
    for (const f of files) {
      const hits = f.raw.match(/eslint-disable[^\n]*/g) || [];
      if (f.name === 'decodeCell.ts') {
        expect(hits).toHaveLength(1);
        expect(hits[0]).toMatch(/eslint-disable no-bitwise/);
      } else {
        expect(hits).toHaveLength(0);
      }
    }
  });

  test('no function calls itself (no recursion)', () => {
    for (const f of files) {
      const code = codeOnly(f.raw);
      const declared = code.match(/function\s+([A-Za-z0-9_]+)\s*[<(]/g) || [];
      for (const decl of declared) {
        const name = (decl.match(/function\s+([A-Za-z0-9_]+)/) as RegExpMatchArray)[1];
        const start = code.indexOf(decl);
        let depth = 0;
        let bodyStart = -1;
        let end = code.length;
        for (let i = code.indexOf('{', code.indexOf(')', start)); i < code.length; i += 1) {
          if (code[i] === '{') {
            depth += 1;
            if (bodyStart < 0) {
              bodyStart = i;
            }
          } else if (code[i] === '}') {
            depth -= 1;
            if (depth === 0) {
              end = i;
              break;
            }
          }
        }
        const body = code.slice(bodyStart + 1, end);
        expect([f.name, name, new RegExp('\\b' + name + '\\s*\\(').test(body)]).toEqual([f.name, name, false]);
      }
    }
  });
});

describe('public API', () => {
  test('index exports exactly the 20 approved runtime names', () => {
    expect(Object.keys(api).sort()).toEqual(
      [
        'CELL_MARGIN_METERS',
        'LAYOUT_C_ERROR_CODES',
        'PROVISIONAL_LIMITS',
        'cellCoordOf',
        'cellIndexOf',
        'cellKeyOf',
        'cellOrigin',
        'contextOf',
        'createCellLoader',
        'createMemoryCellSource',
        'decodeCell',
        'expectedCellCount',
        'floorDiv',
        'isCellListed',
        'parseCellKey',
        'quantize',
        'roundHalfAwayFromZero',
        'selectCells',
        'validateManifest',
        'withLimits',
      ].sort(),
    );
  });
});

describe('isolation: nothing outside nearby uses the decoder yet', () => {
  function walk(dir: string, out: string[]): void {
    for (const name of listDirectory(dir)) {
      const path = joinPath(dir, name);
      if (isDirectory(path)) {
        walk(path, out);
      } else if (/\.(ts|tsx|js|jsx)$/.test(name)) {
        out.push(path);
      }
    }
  }

  test('no source file outside observations/nearby mentions layoutC', () => {
    const all: string[] = [];
    walk(srcDir, all);
    expect(all.length).toBeGreaterThan(50);
    const nearby = joinPath(testDirectory(), '..');
    for (const file of all) {
      // The only other consumer is the isolated Phase 2E device-trial harness (separate entry, not the app).
      if (file.startsWith(nearby) || /[\\/]src[\\/]dev[\\/]decoderTrial[\\/]/.test(file)) {
        continue;
      }
      expect([file, /nearby\/layoutC|nearby[\\/]layoutC/.test(readText(file))]).toEqual([file, false]);
    }
  });
});
