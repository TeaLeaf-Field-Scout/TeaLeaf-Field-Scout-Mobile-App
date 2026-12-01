/**
 * @format
 *
 * Batch 5: Location/GPS icon consistency. One icon registry, the approved pins kept, `map` icons untouched, and the map
 * preview still switched off. Presentation only: no GPS, permission or coordinate behaviour is involved here.
 */

import { iconRegistry } from '../src/components/common/Icon';

declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const nodeFs = require('fs');
const nodePath = require('path');
const src = (...parts: string[]) => nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', ...parts), 'utf8');

describe('Location/GPS icons (Batch 5)', () => {
  test('the registry keeps the Figma location icons as Lucide MapPin and LocateFixed (no second icon source)', () => {
    expect(iconRegistry['map-pin'].lucideName).toBe('MapPin');
    expect(iconRegistry['locate-fixed'].lucideName).toBe('LocateFixed');
    expect(iconRegistry['map-pin'].source).toBe('figma');
    expect(iconRegistry['locate-fixed'].source).toBe('figma');
  });

  test('D3: the pin beside "Approximate place" and the empty-state pin are kept', () => {
    expect(src('features', 'observations', 'screens', 'ApproximateLocation.tsx')).toContain('<Icon name="map-pin"');
    expect(src('features', 'observations', 'screens', 'LocationStep.tsx')).toContain('icon="map-pin"');
  });

  test('D5: the map icons (Map tab, Map empty state, Home scope) are unchanged', () => {
    expect(src('components', 'navigation', 'BottomTabBar.tsx')).toMatch(/Map: 'map'/);
    // The Map empty state (shown by the Map tab's panel until a location is shown) keeps the `map` icon.
    expect(src('features', 'map', 'MapLocationPanel.tsx')).toContain('icon="map"');
    expect(src('features', 'home', 'components', 'ScopeSummary.tsx')).toContain('<Icon name="map"');
  });

  test('the Map tab locate button keeps its locate-fixed icon', () => {
    expect(src('features', 'map', 'MapLocationPanel.tsx')).toContain('icon="locate-fixed"');
  });

  test('D2: the marker colour change adds no request (the gate is covered by mapGate.test)', () => {
    const preview = src('services', 'map', 'MapPreview.tsx').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(preview).not.toMatch(/fetch\(|XMLHttpRequest|https?:\/\//);
    expect(preview).toContain('colors.action.primary');
    expect(preview).not.toContain('colors.action.destructive');
  });
});
