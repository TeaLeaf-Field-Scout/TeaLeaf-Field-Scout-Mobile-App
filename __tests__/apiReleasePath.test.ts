/**
 * @format
 */

// This is a module (not a global script), so the local typings below stay local.
export {};

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string; sep: string };
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const DEV_DIR = `${path.sep}src${path.sep}dev${path.sep}`;

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

/** Source text without comments, so a comment that names a forbidden thing is not a use of it. */
const read = (file: string) =>
  fs
    .readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

const productionFiles = walk(SRC).filter(f => /\.(ts|tsx)$/.test(f) && !f.includes(DEV_DIR) && !/__tests__/.test(f));

describe('release path: nothing of the development transport or sign-in outside src/dev', () => {
  it('finds production files to scan', () => {
    expect(productionFiles.length).toBeGreaterThan(100);
  });

  it('the development token path appears only under src/dev', () => {
    expect(productionFiles.filter(f => read(f).includes('/dev/token'))).toEqual([]);
  });

  it('the development API address appears only under src/dev (no loopback address or port 3002 elsewhere)', () => {
    expect(productionFiles.filter(f => /127\.0\.0\.1|localhost|:3002/.test(read(f)))).toEqual([]);
  });

  it('no production file imports from src/dev with an import statement', () => {
    const offenders = productionFiles.filter(f => /^\s*import[^;]*from\s+['"][^'"]*\/dev\//m.test(read(f)));
    expect(offenders).toEqual([]);
  });

  it('every production require of src/dev sits behind __DEV__', () => {
    const offenders = productionFiles.filter(f => {
      const text = read(f);
      return /require\(\s*['"][^'"]*\/dev\//.test(text) && !text.includes('__DEV__');
    });
    expect(offenders).toEqual([]);
  });

  it('the API base URL config is null in release and loads the debug address only through a __DEV__ require', () => {
    const text = read(path.join(SRC, 'app', 'config', 'apiConfig.ts'));
    expect(text).toMatch(/__DEV__\s*\?\s*\(require\(['"]\.\.\/\.\.\/dev\/api\/devApiConfig['"]\)/);
    expect(text).toMatch(/:\s*null;/);
  });

  it('the transport has no token logging: no console call and no storage in the api and session files', () => {
    for (const file of [path.join(SRC, 'services', 'api', 'apiClient.ts'), path.join(SRC, 'services', 'api', 'apiErrors.ts'), path.join(SRC, 'features', 'auth', 'sessionPort.ts')]) {
      const text = read(file);
      expect(text).not.toMatch(/console\./);
      expect(text).not.toMatch(/AsyncStorage|Keychain|react-native-fs|op-sqlite/);
    }
  });

  it('no production file calls the transport yet (nothing is sent automatically in this slice)', () => {
    const users = productionFiles.filter(f => !f.includes(`${path.sep}services${path.sep}api${path.sep}`) && /services\/api\/apiClient/.test(read(f)));
    expect(users).toEqual([]);
  });

  it('the installer of the development sign-in is reached only from RootNavigator behind __DEV__', () => {
    const users = productionFiles.filter(f => /installAuthDemo/.test(read(f)));
    expect(users.map(f => path.join(f))).toEqual([path.join(SRC, 'navigation', 'RootNavigator.tsx')]);
  });
});
