/**
 * @format
 */
import { getOfflineMapService, setOfflineMapService, unavailableOfflineMapService } from '../offlineMapService';
import type { OfflineMapService, OfflineRegion } from '../offlineMapService';

declare const __dirname: string;
const fs = require('fs') as { readFileSync(p: string, e: 'utf8'): string; readdirSync(p: string): string[]; statSync(p: string): { isDirectory(): boolean } };
const path = require('path') as { join(...p: string[]): string; sep: string };

const REGION: OfflineRegion = { id: 'test', name: 'Test region', bounds: [79.4, 5.4, 79.6, 5.6], minZoom: 8, maxZoom: 12 };

afterEach(() => setOfflineMapService(null));

describe('OfflineMapService: unavailable by default', () => {
  test('the default says it is not available, and every call answers without doing anything', async () => {
    const service = getOfflineMapService();
    expect(service).toBe(unavailableOfflineMapService);
    expect(service.isAvailable()).toBe(false);
    expect(await service.listPacks()).toEqual([]);
    expect(await service.estimate(REGION)).toBeNull();
    const progress = jest.fn();
    expect(await service.download(REGION, progress)).toEqual({ kind: 'unavailable' });
    expect(progress).not.toHaveBeenCalled();
    expect(await service.remove('test')).toEqual({ kind: 'unavailable' });
  });

  test('a real service can be registered later, and null goes back to the default', async () => {
    const fake: OfflineMapService = {
      isAvailable: () => true,
      listPacks: async () => [],
      estimate: async () => ({ tileCount: 10, bytes: 1000 }),
      download: async () => ({ kind: 'ok' }),
      remove: async () => ({ kind: 'ok' }),
    };
    setOfflineMapService(fake);
    expect(getOfflineMapService().isAvailable()).toBe(true);
    setOfflineMapService(null);
    expect(getOfflineMapService().isAvailable()).toBe(false);
  });

  test('the service file is provider independent and makes no request: no map, network or storage import', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'offlineMapService.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(source).not.toMatch(/maplibre|fetch\(|XMLHttpRequest|AsyncStorage|from 'react-native'|openfreemap/i);
  });

  test('no screen offers or promises offline maps yet (nothing outside the service reads it)', () => {
    const root = path.join(__dirname, '..', '..', '..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name) && !/__tests__/.test(full)) files.push(full);
      }
    };
    walk(root);
    const users = files.filter(f => /offlineMapService/.test(fs.readFileSync(f, 'utf8'))).map(f => f.split(path.sep).pop());
    expect(users).toEqual([]);
  });
});

describe('provider independence of the location code', () => {
  test('GPS, accuracy and capture code never import the map; MapLibre stays inside src/services/map', () => {
    const root = path.join(__dirname, '..', '..', '..');
    const check = (dir: string, forbidden: RegExp) => {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) {
          if (name !== '__tests__') check(full, forbidden);
        } else if (/\.(ts|tsx)$/.test(name)) {
          expect(fs.readFileSync(full, 'utf8')).not.toMatch(forbidden);
        }
      }
    };
    check(path.join(root, 'services', 'location'), /services\/map|\.\.\/map\/|maplibre/i);
    check(path.join(root, 'features', 'observations', 'capture'), /services\/map|maplibre|MapPreview|LocationPreviewMap/i);
  });
});
