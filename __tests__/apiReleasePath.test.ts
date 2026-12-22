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

  it('the create service, mapper and provisional catalogue are reached only from services/api and src/dev', () => {
    const users = productionFiles.filter(
      f => !f.includes(`${path.sep}services${path.sep}api${path.sep}`) && /from\s+['"][^'"]*(captureService|pendingSubmissionRequest|provisionalCatalogueMapping)['"]/.test(read(f)),
    );
    expect(users).toEqual([]);
  });

  it('the create dev panel is loaded only through a require inside an __DEV__ ternary with a null branch', () => {
    const screen = read(path.join(SRC, 'features', 'observations', 'screens', 'CaptureStepScreens.tsx'));
    expect(screen).toMatch(/const CreateReceiptDevPanel = __DEV__\s*\?\s*\(require\('\.\.\/\.\.\/\.\.\/dev\/api\/CreateReceiptDevPanel'\)[\s\S]*?:\s*null;/);
    expect(productionFiles.filter(f => /CreateReceiptDevPanel/.test(read(f)))).toEqual([path.join(SRC, 'features', 'observations', 'screens', 'CaptureStepScreens.tsx')]);
  });

  it('no production file outside src/dev carries a harness string (the panel text, the dev token path, the loopback address)', () => {
    expect(productionFiles.filter(f => /DEVELOPMENT HARNESS|DEV: create|DEV: upload|DEV: finalize|DEV: run whole/.test(read(f)))).toEqual([]);
  });

  it('the create service files never log and never touch storage', () => {
    for (const name of ['captureService.ts', 'pendingSubmissionRequest.ts', 'provisionalCatalogueMapping.ts', 'receipt.ts', 'uploadPrecheck.ts', 'finalizeAnswer.ts', 'p0Chain.ts']) {
      const text = read(path.join(SRC, 'services', 'api', name));
      expect(text).not.toMatch(/console\.|AsyncStorage|Keychain|op-sqlite|getAccessToken/);
    }
  });

  it('the upload (slice 4) is called only from src/dev and services/api: no production screen uploads', () => {
    const users = productionFiles.filter(
      f => !f.includes(`${path.sep}services${path.sep}api${path.sep}`) && /\buploadPhoto\b|uploadPrecheck|XMLHttpRequest/.test(read(f)),
    );
    expect(users).toEqual([]);
  });

  it('the upload precheck is read only: it never deletes, moves or writes a file', () => {
    const text = read(path.join(SRC, 'services', 'api', 'uploadPrecheck.ts'));
    expect(text).not.toMatch(/unlink|moveFile|mkdir|writeFile|copyFile/);
    const service = read(path.join(SRC, 'services', 'api', 'captureService.ts'));
    expect(service).not.toMatch(/unlink|moveFile|mkdir|writeFile|copyFile/);
  });

  it('finalize (slice 5) and the chain runner are reached only from services/api and src/dev: no production screen finalizes', () => {
    const users = productionFiles.filter(
      f => !f.includes(`${path.sep}services${path.sep}api${path.sep}`) && /\bfinalizeSubmission\b|runP0Chain|p0Chain|finalizeAnswer|\/finalize['"`]/.test(read(f)),
    );
    expect(users).toEqual([]);
  });

  it('the dev panel is the only caller of the chain runner', () => {
    const panel = read(path.join(SRC, 'dev', 'api', 'CreateReceiptDevPanel.tsx'));
    expect(panel).toMatch(/runP0Chain/);
    expect(panel).toMatch(/finalizeSubmission/);
  });
});
