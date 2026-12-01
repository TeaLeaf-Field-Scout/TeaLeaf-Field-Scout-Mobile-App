# Map hosts (VER-2): what the OpenFreeMap "Liberty" style loads

Checked 2026-11-23 by reading the public style from a laptop (not from the app or the phone). Pilot provider decision: MapLibre + OpenFreeMap for development and pilot only; self-hosted tiles (for example Protomaps PMTiles) are planned for production and offline use.

## Result: one host

**`tiles.openfreemap.org`** is the only host named anywhere in the style, in its TileJSON and in its sprite and font addresses. No other host, no API key, no tracking or analytics address appears.

| What | Address pattern (HTTPS) | Notes |
|---|---|---|
| Style JSON | `https://tiles.openfreemap.org/styles/liberty` | 43,311 bytes, 111 layers, 2 sources. Contains `sources`, `sprite`, `glyphs`, `layers` and no other URL |
| Vector TileJSON | `https://tiles.openfreemap.org/planet` | Referenced by the source `openmaptiles` (`"url"`). TileJSON 3.0.0, zoom 0 to 14 |
| Vector tiles | `https://tiles.openfreemap.org/planet/<version>/{z}/{x}/{y}.pbf` | `<version>` is named by the TileJSON and **rotates** (value seen today: `20261115_080022_pt`), so it cannot be pinned in the app |
| Raster backdrop tiles | `https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png` | Source `ne2_shaded`, zoom 0 to 6 only (inline in the style) |
| Sprite | `https://tiles.openfreemap.org/sprites/ofm_f384/ofm` (+ `.json`, `.png`, `@2x`) | Version token `ofm_f384` is part of the path |
| Glyphs (fonts) | `https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf` | Font stacks used: Noto Sans Regular, Bold, Italic |

## Observed on the host (today)
- Served over HTTPS; responses send `Strict-Transport-Security: max-age=15552000; includeSubDomains; preload`.
- **The responses come through Cloudflare** (`Server: cloudflare`, `cf-cache-status`, `cf-ray` headers), with public caching (style 1 day, TileJSON 1 hour) and `access-control-allow-origin: *`. This **contradicts** the statement in `src/services/map/README.md` that the provider's repository says the host is not behind Cloudflare. The README must be corrected, and the privacy notice must name the provider and its CDN, because both can see the request data below. The provider's own documents say a CDN may be used; whether they change it later is not under our control.
- TileJSON attribution text: "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" (the app already shows this with links to OpenStreetMap and OpenMapTiles).

## What the providers can see when the map is shown
The phone's IP address; the tile, glyph and sprite addresses requested (which reveal the approximate area being viewed and when); ordinary request data such as the User-Agent. Not sent by the app: the worker's identity, Worker ID, photos, observation data or the exact GPS coordinates as such.

## Hardening that follows from this result
- The app must bundle the style (a remote style change could otherwise name other hosts) and must not follow any address outside `tiles.openfreemap.org` over HTTPS.
- The vector source keeps `"url": "https://tiles.openfreemap.org/planet"` because the tile path version rotates; the TileJSON is served by the same approved host.
- No API key is used or needed.
- **What the code does** (see `docs/MAP_SIGNOFF.md`): the style is bundled as `src/services/map/libertyStyle.json` (copied 2026-11-23); `src/services/map/mapHostPolicy.ts` rewrites every request that is not `https://tiles.openfreemap.org/...` to `https://tiles.openfreemap.org/__blocked__` (matching by host only, never by path, because the tile path version rotates). If the policy cannot be installed the map does not start. A test checks every address in the bundled style.
- **The request policy is tested with mocks and regular expressions only.** It has not been run against the real MapLibre on a device, and how MapLibre retries a refused request is not observed, until the owner authorises the device test (D-G).

## OPEN ITEM: HTTPS-only at operating-system level
The JavaScript allow-list and the HTTPS-only style test are the protection for the pilot. The Android **debug** build allows cleartext (http) traffic: its merged manifest has `usesCleartextTraffic="true"` (set by the React Native Gradle plugin so the debug app can reach Metro over http); the **release** build type sets it to `false`. OS-level enforcement (a network security config, or a release build with `usesCleartextTraffic=false`) is an **open item for the release-build step**. It needs a native change and a rebuild and was deliberately not done here.

## Not verified here
- Real traffic from the phone: **partly observed on 2026-11-23** (`docs/MAP_DEVICE_TEST_PROCEDURE.md`, section 7): one remote address, a Cloudflare address of `tiles.openfreemap.org`, and no other host; IP-level evidence only, with gaps listed there (the Capture-step load window was not validly watched, and the request policy has not been exercised on a device).
- The sprite image files and the font files were not downloaded; their addresses are taken from the style.
- The provider can change the style, TileJSON, sprite version or CDN at any time without notice (its public instance has no SLA). Re-run this check before any production decision.
