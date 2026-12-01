/**
 * The map provider configuration (F3.3-D2): the ONLY place that names the map provider.
 *
 * Everything that belongs to a provider lives in ONE object, `MAP_PROVIDER` (id, name, style URL,
 * attribution and the preview zoom that suits its tiles). The map code reads the provider only
 * through that object, so replacing the provider is a change to this file (plus the README and the
 * tests that state the initial provider's values). It never touches GPS capture, the accuracy
 * classification, location acceptance or the capture session. Read `README.md` in this folder
 * before changing it: an external tile provider sees the phone's IP address and the map areas
 * viewed, and the approvals listed in `location-map-preview-approval-and-implementation-plan.md`
 * must be in place before any external request is made.
 *
 * STATUS (2026-11-23). The owner signed off the map preview for DEVELOPMENT AND PILOT USE ONLY, with
 * OpenFreeMap (provider), MapLibre (renderer) and the Liberty style, on the conditions recorded in
 * `docs/MAP_SIGNOFF.md` and in `MAP_PILOT_SIGNOFF` below: a worker-facing privacy notice, HTTPS only, a bundled
 * style and a host allow-list (`mapHostPolicy.ts`). Production and offline use are NOT approved (self-hosted tiles
 * are planned). The public OpenStreetMap tile servers must NOT be used as a substitute (their policy forbids offline
 * and heavy use, and allows blocking). OpenFreeMap's public instance states it offers no SLA, so the map UI must keep
 * working without it. The hosts the style contacts are listed in `docs/MAP_HOSTS.md`.
 */

/**
 * THE SAFETY GATE. `true` ONLY because of the pilot sign-off in `MAP_PILOT_SIGNOFF` (and `docs/MAP_SIGNOFF.md`);
 * `mapGate.test` fails if the gate is on without that sign-off, or if anything but the allowed host is named.
 *
 * It is a literal, on purpose: there is no environment variable, build flag, `__DEV__` check,
 * remote setting or runtime switch that can turn it on or off, so no build can change external map
 * requests by accident. Changing it means editing this line in a reviewed change. The
 * `as boolean` only keeps the type wide so the code that reads it is not treated as constant.
 */
export const MAP_PREVIEW_ENABLED = true as boolean;

/**
 * The record that makes the gate legitimate. The owner's sign-off, its scope and its conditions live here and in
 * `docs/MAP_SIGNOFF.md`; the gate test checks both. Dates are ISO (YYYY-MM-DD).
 */
export const MAP_PILOT_SIGNOFF = Object.freeze({
  scope: 'development and pilot only',
  approvedBy: 'project owner',
  date: '2026-11-23',
  provider: 'openfreemap-liberty',
  document: 'docs/MAP_SIGNOFF.md',
  conditions: Object.freeze([
    'accessible worker-facing privacy notice (on-demand "Map privacy" sheet beside the map)',
    'https only, bundled style, host allow-list',
    'attribution visible with links',
    'read-only preview: it never changes a recorded location',
    'manual pin for Inspections only, in a separate picker (owner, 2026-12-01)',
  ]),
});

/** The credit a provider requires next to its map. Shown as visible text by the preview. */
export interface MapAttribution {
  /** The visible credit text, as the provider and its data sources require. */
  text: string;
  /**
   * Links to the credit and licence pages of the data sources, shown as tappable links under the credit
   * text. The provider and the data sources ask for a link or an easy-to-find licence entry (documentation
   * read 2026-11-20; legal review is still pending). Each link opens in the device's browser only when the
   * user taps it. Every url must be https. Optional: a provider without links shows the text alone.
   */
  links?: ReadonlyArray<MapAttributionLink>;
}

/** One tappable credit link. */
export interface MapAttributionLink {
  /** The visible, untranslated credit name, as the data source words it. */
  label: string;
  /** An https address of the credit or licence page. Opened only by a user tap. */
  url: string;
}

/** Everything the preview needs to know about ONE map provider. */
export interface MapProvider {
  /** A short stable identifier (for logs and tests only). */
  id: string;
  /** The provider's display name. */
  name: string;
  /**
   * Where the style comes from. When `bundledStyles.ts` holds a copy for this provider's `id`, that copy is what the map
   * loads (a remote change cannot name other hosts); otherwise this URL is loaded. Either way the host allow-list applies.
   */
  styleUrl: string;
  /**
   * The ONLY hosts the map may contact (exact host names, https only). Every other request is refused by the request
   * policy in `mapHostPolicy.ts`. Matched by host, never by path (tile paths carry a rotating version).
   */
  allowedHosts: ReadonlyArray<string>;
  /** The content-delivery network the provider's responses come through (observed; the worker-facing privacy notice names it). */
  cdn: string;
  /**
   * The ids of the style's road label layers. Used only to read a nearby road name from the tiles ALREADY on screen
   * (`nearbyRoad.ts`, a local query of what is rendered: no request is made and nothing is sent). `names` carry a road name,
   * `refs` only a road number. Optional: without it no road line is shown.
   */
  roadLayers?: { names: ReadonlyArray<string>; refs: ReadonlyArray<string> };
  attribution: MapAttribution;
  /** The preview zoom that suits this provider's tiles (a UI choice, not a requirement). */
  previewZoom: number;
}

/**
 * THE INITIAL PROVIDER: OpenFreeMap with the stock "Liberty" style, documented for MapLibre at
 * https://openfreemap.org/quick_start/. The style references (and the app therefore requests, when a
 * map is shown) the vector tiles, glyphs and sprites on tiles.openfreemap.org.
 *
 * - `attribution.text` is the attribution of the selected source, verbatim from OpenFreeMap's TileJSON
 *   (https://tiles.openfreemap.org/planet, `attribution`, checked 2026-11-18): OpenFreeMap,
 *   (c) OpenMapTiles, and "Data from OpenStreetMap". It must be visible on the map. Re-check it, and
 *   whether a link is required, against the provider's current requirements.
 * - `previewZoom` 14: the OpenFreeMap vector tiles are published up to zoom 14, and MapLibre enlarges
 *   them beyond that, so 14 shows the neighbourhood around the recorded point without over-enlarging.
 *   The preview does not claim more precision than the evidence has. Re-check it for another provider.
 */
export const MAP_PROVIDER: MapProvider = Object.freeze({
  id: 'openfreemap-liberty',
  name: 'OpenFreeMap',
  styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
  // VER-2 (docs/MAP_HOSTS.md): the style, its TileJSON, tiles, sprite and glyphs are all on this one host.
  allowedHosts: Object.freeze(['tiles.openfreemap.org']),
  // Observed 2026-11-23 (docs/MAP_HOSTS.md): the responses come through Cloudflare.
  cdn: 'Cloudflare',
  // Layer ids of the bundled Liberty style (source-layer transportation_name); a test checks that they exist.
  roadLayers: Object.freeze({
    names: Object.freeze(['highway-name-major', 'highway-name-minor', 'highway-name-path']),
    refs: Object.freeze(['highway-shield-non-us', 'highway-shield-us-interstate', 'road_shield_us']),
  }),
  attribution: Object.freeze({
    text: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
    links: Object.freeze([
      // OpenStreetMap: the copyright and licence page (data sources and the ODbL).
      Object.freeze({ label: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' }),
      // OpenMapTiles: the project page its licence asks the credit to link to.
      Object.freeze({ label: '© OpenMapTiles', url: 'https://openmaptiles.org/' }),
    ]),
  }),
  previewZoom: 14,
});

/**
 * How long the preview waits for the map to report it has loaded before it says the map may be
 * unavailable (milliseconds). A UI hint only, NOT a requirement or a provider limit: MapLibre
 * does not report a failure when there is no connection, it simply keeps retrying, so without
 * this the card would say "Loading map…" for ever. The map keeps trying after the hint is shown.
 */
export const MAP_SLOW_LOAD_MS = 15_000;

/** Where the Inspection pin picker opens when there is no pin yet: the whole island, zoomed out. Nobody's location. */
export const PIN_PICKER_START = Object.freeze({ longitude: 80.7, latitude: 7.9, zoom: 6.5 });

/** The height of the compact preview, in dp. */
export const MAP_PREVIEW_HEIGHT = 200;
