/**
 * @format
 */

import { MIGRATION_002_OUTBOX } from '../src/services/storage/schema/migration002';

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

  // Mobile P0 Submit slice: the real Submit action lives in src/features/observations/submit/. Everything there that imports the API layer
  // (SubmitHost, useSubmitObservation, submitErrors) is reachable ONLY through the guarded require in CaptureStepScreens.tsx.
  const SUBMIT_DIR = path.join(SRC, 'features', 'observations', 'submit');
  const inSubmit = (f: string) => f.startsWith(SUBMIT_DIR + path.sep);
  const GUARDED = ['SubmitHost', 'useSubmitObservation', 'submitErrors'];

  it('the Submit slice: SubmitHost is loaded only through a require inside an __DEV__ ternary with a null branch', () => {
    const screen = read(path.join(SRC, 'features', 'observations', 'screens', 'CaptureStepScreens.tsx'));
    expect(screen).toMatch(/const SubmitHost = __DEV__\s*\?\s*\(require\('\.\.\/submit\/SubmitHost'\)[\s\S]*?:\s*null;/);
  });

  it('the Submit slice: no file outside submit/ imports a guarded submit module (screens and Review import only the gate and types)', () => {
    for (const f of productionFiles.filter(file => !inSubmit(file))) {
      const text = read(f);
      const plain = text.replace(/__DEV__\s*\?\s*\(require\([^)]*\)[^;]*;/g, '');
      for (const name of GUARDED) {
        expect(`${f}: ${/from\s+['"][^'"]*\/submit\/(SubmitHost|useSubmitObservation|submitErrors)['"]/.test(plain)}`).toBe(`${f}: false`);
        expect(`${f}: ${new RegExp(`import\\s[^;]*['"][^'"]*${name}['"]`).test(plain)}`).toBe(`${f}: false`);
      }
    }
  });

  it('the Submit slice: submit/ imports nothing from src/dev and carries no harness string, loopback address or dev token path', () => {
    const files = productionFiles.filter(inSubmit);
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) {
      const text = read(f);
      expect(text).not.toMatch(/from\s+['"][^'"]*\/dev\//);
      expect(text).not.toMatch(/DEVELOPMENT HARNESS|DEV: |127\.0\.0\.1|\/dev\/token|harnessAuthAdapter/);
      expect(text).not.toMatch(/console\.|AsyncStorage|Keychain|op-sqlite|getAccessToken|Authorization/);
    }
  });

  it('the Submit slice: the only plain (unguarded) submit/ imports in the screens are the gate and the types', () => {
    const screen = read(path.join(SRC, 'features', 'observations', 'screens', 'CaptureStepScreens.tsx'));
    const imports = [...screen.matchAll(/^import[^;]*from\s+'\.\.\/submit\/(\w+)';/gm)].map(m => m[1]).sort();
    expect(imports).toEqual(['submitGate', 'submitUi']);
  });

  it('no production file calls the transport yet (nothing is sent automatically in this slice)', () => {
    const users = productionFiles.filter(f => !f.includes(`${path.sep}services${path.sep}api${path.sep}`) && /services\/api\/apiClient/.test(read(f)));
    expect(users).toEqual([]);
  });

  it('the installer of the development sign-in is reached only from RootNavigator behind __DEV__', () => {
    const users = productionFiles.filter(f => /installAuthDemo/.test(read(f)));
    expect(users.map(f => path.join(f))).toEqual([path.join(SRC, 'navigation', 'RootNavigator.tsx')]);
  });

  it('the create service, mapper and provisional catalogue are reached only from services/api, src/dev and the guarded submit/ folder', () => {
    const users = productionFiles.filter(
      f => !f.includes(`${path.sep}services${path.sep}api${path.sep}`) && !inSubmit(f) && !inOutbox(f) && /from\s+['"][^'"]*(captureService|pendingSubmissionRequest|provisionalCatalogueMapping)['"]/.test(read(f)),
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
    for (const name of ['captureService.ts', 'operationStore.ts', 'pendingSubmissionRequest.ts', 'provisionalCatalogueMapping.ts', 'receipt.ts', 'uploadPrecheck.ts', 'finalizeAnswer.ts', 'p0Chain.ts']) {
      const text = read(path.join(SRC, 'services', 'api', name));
      expect(text).not.toMatch(/console\.|AsyncStorage|Keychain|op-sqlite|getAccessToken/);
    }
  });

  it('the upload (slice 4) is called only from src/dev and services/api: no production screen uploads', () => {
    const users = productionFiles.filter(
      f => !f.includes(`${path.sep}services${path.sep}api${path.sep}`) && !inOutbox(f) && /\buploadPhoto\b|uploadPrecheck|XMLHttpRequest/.test(read(f)),
    );
    expect(users).toEqual([]);
  });

  it('the upload precheck is read only: it never deletes, moves or writes a file', () => {
    const text = read(path.join(SRC, 'services', 'api', 'uploadPrecheck.ts'));
    expect(text).not.toMatch(/unlink|moveFile|mkdir|writeFile|copyFile/);
    const service = read(path.join(SRC, 'services', 'api', 'captureService.ts'));
    expect(service).not.toMatch(/unlink|moveFile|mkdir|writeFile|copyFile/);
  });

  it('finalize (slice 5) and the chain runner are reached only from services/api, src/dev and the guarded submit/ folder: no production screen finalizes', () => {
    const users = productionFiles.filter(
      f => !f.includes(`${path.sep}services${path.sep}api${path.sep}`) && !inSubmit(f) && !inOutbox(f) && /\bfinalizeSubmission\b|runP0Chain|p0Chain|finalizeAnswer|\/finalize['"`]/.test(read(f)),
    );
    expect(users).toEqual([]);
  });

  // Outbox (slices O1-O2): the store is registered only by the debug persistence installer, which is itself reached only under __DEV__.
  const OUTBOX_DIR = path.join(SRC, 'features', 'outbox');
  const inOutbox = (f: string) => f.startsWith(OUTBOX_DIR + path.sep);

  it('the outbox files exist, import nothing from src/dev, and never log, call the network or touch a token or another storage', () => {
    const files = productionFiles.filter(inOutbox);
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const f of files) {
      const text = read(f);
      expect(`${f}: ${/from\s+['"][^'"]*\/dev\//.test(text)}`).toBe(`${f}: false`);
      expect(`${f}: ${/console\.|AsyncStorage|Keychain|react-native-fs|op-sqlite|getAccessToken|Authorization|apiClient|fetch\(|XMLHttpRequest|\/dev\/token|127\.0\.0\.1|localhost/.test(text)}`).toBe(`${f}: false`);
    }
  });

  it('only the debug persistence installer registers an outbox store: no production file outside the outbox folder imports the SQL repository or the setter', () => {
    const users = productionFiles.filter(f => !inOutbox(f) && /sqlOutboxRepository|setOutboxRepository|outboxRunner|sqlOperationStore|installOutboxRunner/.test(read(f)));
    expect(users).toEqual([]);
    const installer = read(path.join(SRC, 'dev', 'db', 'installPersistence.ts'));
    expect(installer).toMatch(/setOutboxRepository\(outbox\)/);
    expect(installer).toMatch(/startDebugOutboxRunner\(outbox\)/);
    expect(installer).toMatch(/stopDebugOutboxRunner\(\)/);
    // The runner is built only here, with the real access token handed in as a function (the outbox folder never reads the session itself).
    expect(read(path.join(SRC, 'dev', 'db', 'installOutboxRunner.ts'))).toMatch(/accessToken: \(\) => getAccessToken\(\)/);
    expect(read(path.join(OUTBOX_DIR, 'outboxRunner.ts'))).toMatch(/accessToken: \(\) => string \| null;/);
    expect(installer).toMatch(/if \(!__DEV__\)/);
    const importers = productionFiles.filter(f => /installPersistence/.test(read(f)));
    for (const f of importers) expect(read(f)).toMatch(/__DEV__/);
  });

  it('nothing in production calls the outbox yet (slice O1 and O2 add the store and the seam, not a caller)', () => {
    const users = productionFiles.filter(f => !inOutbox(f) && /features\/outbox\/|from\s+['"]\.\/outbox|from\s+['"]\.\.\/outbox/.test(read(f)));
    expect(users).toEqual([]);
  });

  it('the outbox store holder is unavailable by default and the production migrations are additive tables only', () => {
    const holder = read(path.join(OUTBOX_DIR, 'outboxStoreHolder.ts'));
    expect(holder).toMatch(/let repository: OutboxRepository = unavailableOutboxRepository;/);
    expect(MIGRATION_002_OUTBOX.statements).toHaveLength(4);
    for (const statement of MIGRATION_002_OUTBOX.statements) expect(statement.trim()).toMatch(/^CREATE (TABLE|INDEX)\s/);
  });

  it('the dev panel is the only caller of the chain runner', () => {
    const panel = read(path.join(SRC, 'dev', 'api', 'CreateReceiptDevPanel.tsx'));
    expect(panel).toMatch(/runP0Chain/);
    expect(panel).toMatch(/finalizeSubmission/);
  });
});
