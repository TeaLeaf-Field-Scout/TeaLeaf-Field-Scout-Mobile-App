/**
 * OFFLINE MAP PACKS: the seam only (design in docs/MAP_OFFLINE_PLAN.md). NOTHING is downloaded or cached by this file.
 *
 * The public OpenFreeMap instance must not be used for bulk or offline downloads, and no production tile source exists yet, so the
 * default service is `unavailable`: every call answers `unavailable` without touching the network or the disk. A real service
 * (for example MapLibre's OfflineManager over a self-hosted Sri Lanka tile source) can be registered later without changing the
 * UI or state code, and no screen may promise offline maps while `isAvailable()` is false.
 *
 * Provider independent: no MapLibre import here. Regions are plain bounds and zoom levels.
 */

export interface OfflineRegion {
  id: string;
  /** Shown to the worker, already translated by the caller. */
  name: string;
  /** [west, south, east, north] in degrees. */
  bounds: [number, number, number, number];
  minZoom: number;
  maxZoom: number;
}

export type OfflinePackState = 'downloading' | 'complete' | 'failed';

export interface OfflinePackInfo {
  id: string;
  state: OfflinePackState;
  /** 0..1 while downloading. */
  progress: number;
  /** Bytes on the device, when known. */
  bytes?: number;
}

export type OfflineMapResult = { kind: 'ok' } | { kind: 'unavailable' } | { kind: 'failed' };

export interface OfflineMapService {
  /** False for the default service: the UI must then offer nothing and promise nothing. */
  isAvailable(): boolean;
  listPacks(): Promise<OfflinePackInfo[]>;
  /** The expected tile count and size BEFORE a download (so the worker can decide, Wi-Fi only), or null when it cannot be known. */
  estimate(region: OfflineRegion): Promise<{ tileCount: number; bytes: number } | null>;
  download(region: OfflineRegion, onProgress: (pack: OfflinePackInfo) => void): Promise<OfflineMapResult>;
  remove(id: string): Promise<OfflineMapResult>;
}

/** The default: offline maps are not available. Never touches the network, the disk or the map module. */
export const unavailableOfflineMapService: OfflineMapService = {
  isAvailable: () => false,
  listPacks: async () => [],
  estimate: async () => null,
  download: async () => ({ kind: 'unavailable' }),
  remove: async () => ({ kind: 'unavailable' }),
};

let current: OfflineMapService = unavailableOfflineMapService;

export const getOfflineMapService = (): OfflineMapService => current;

/** Registers a real service (or `null` to go back to the default). Nothing registers one yet. */
export function setOfflineMapService(service: OfflineMapService | null): void {
  current = service ?? unavailableOfflineMapService;
}
