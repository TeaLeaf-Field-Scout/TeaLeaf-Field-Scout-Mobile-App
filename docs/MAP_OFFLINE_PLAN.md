# Offline map packs: design only (NOT implemented)

Status: **design only.** Nothing is downloaded, cached for offline use, or promised in the UI. The code has one seam,
`src/services/map/offlineMapService.ts` (`OfflineMapService`), whose default is `unavailable`. Written 2026-11-23.

## 1. Why nothing is built yet

- The public **OpenFreeMap instance must not be used for bulk or offline downloads**: it is a free, best-effort service with no SLA, and
  pre-fetching whole regions is exactly the load it asks not to receive. Its terms and the ODbL data licence must be re-read before any
  production decision (`docs/MAP_HOSTS.md`, `docs/MAP_SIGNOFF.md`).
- **No production tile source exists yet.** `docs/MAP_SIGNOFF.md` approves OpenFreeMap for development and pilot viewing only, and lists
  offline maps as not approved.
- Two decisions are open: **D-B** (is offline map viewing required for the pilot?) and **D-E** (live updates; the foreground "Follow my
  location" on the Map tab is now built, see `docs/MAP_SIGNOFF.md`). Offline packs follow from D-B.

## 2. What would be used: MapLibre `OfflineManager`

`@maplibre/maplibre-react-native` (installed, 11.5.1) already ships `OfflineManager`, so no new dependency is expected.

- `createPack({ mapStyle, bounds: [west, south, east, north], minZoom, maxZoom, metadata }, onProgress, onError)` starts a download of the
  style, sprites, glyphs and the tiles inside the bounds for the zoom range, and reports progress.
- `getPacks()`, `deletePack(id)`, `invalidatePack(id)` (refresh changed tiles) manage them. `setTileCountLimit(n)` caps one install's tile
  count (a hard stop against an oversized region); `setMaximumAmbientCacheSize`, `clearAmbientCache`, `invalidateAmbientCache` manage the
  automatic cache of tiles the worker has simply looked at.
- The style used for a pack must be the **bundled style** (the host allow-list and the `https` rule keep applying), pointed at the chosen
  tile source. Today `libertyStyle.json` names OpenFreeMap hosts; a production style would name the self-hosted host instead and the host
  allow-list in `mapConfig.ts` changes with it (a sign-off item, not a code shortcut).

## 3. Tile-count limits and size estimation

- A pack is a pyramid of tiles: for each zoom level z in [minZoom, maxZoom], the number of tiles covering the bounds is about
  `(x2 - x1 + 1) * (y2 - y1 + 1)` with `x = floor((lon + 180) / 360 * 2^z)` and `y` the Web-Mercator row. Each level has roughly **4 times** the
  tiles of the one above, so **maxZoom is what decides the size**.
- **Estimation method** (the `OfflineMapService.estimate` contract, shown to the worker before any download): compute the tile count with the
  formula above (pure arithmetic, no network), multiply by a measured **average tile size** for the chosen source and zoom band (vector
  tiles in Sri Lanka roughly tens of kilobytes at low zoom, smaller in sea or empty areas; measure on the real source), add the style, sprite
  and glyph overhead. Show "about N MB" and refuse above a hard limit (for example the tile-count limit) with a plain message.
- Example sizing exercise to do before any decision: an estate-division region of about 10 x 10 km at zoom 10 to 16, measured on the chosen
  source. (No figure is given here because none has been measured; do not quote one until it is.)

## 4. Worker experience (when and if built)

- **Wi-Fi only by default**: start a download only on an unmetered connection; a clear, optional "also use mobile data" is a separate owner
  decision. Warn about size first (section 3). Large downloads must never start by themselves.
- **Progress and control**: a progress bar with percent, "Pause/Cancel", and a visible failure state with "Try again". A cancelled or failed
  pack is removed, so no half-pack is left looking complete.
- **Delete and storage**: a list of packs with their size and date, a "Delete" per pack and "Delete all". Show total storage used. Packs are
  app data on the device and go when the app data is cleared.
- **Honest labelling**: the map says when it is showing saved tiles and how old they are; outside a pack there is still no map offline. Until a
  pack exists and is complete, no screen may promise offline maps (`isAvailable()` is false).
- Localised (en/si/ta) strings and the same touch-target and large-font rules as the rest of the app.

## 5. Tile source, hosting and licence

- **Licence**: OpenStreetMap data is ODbL; the attribution "(c) OpenStreetMap contributors" (and OpenMapTiles where used) must stay visible with
  its links; derived databases have share-alike effects, which Legal must confirm for a pack stored on devices.
- **Self-hosted Sri Lanka tiles** are the recommended production path: for example a single **Protomaps PMTiles** file (an OpenStreetMap
  extract of Sri Lanka rendered to vector tiles) served from the company's own storage or CDN over HTTPS, with a MapLibre style that
  names only that host. Benefits: no third-party load, predictable availability, no per-request third-party visibility, and (with PMTiles
  range requests) simple hosting. Costs: someone must build, host, update and monitor it; glyphs and sprites must be hosted too; the host
  allow-list changes.
- An alternative is a paid hosted tile provider under a contract that allows offline caching. Its terms must say so explicitly.
- Whatever the source, an update schedule (how often the extract is rebuilt) and a version/age shown in the app are needed.

## 6. Privacy

- A download reveals to the tile host the **area** requested (the region's bounds), the IP address and the time, like any tile request, but
  all at once. With a self-hosted source this stays inside the company. With a third party it is a bigger disclosure than viewing a few
  tiles: this is why the public instance is excluded.
- Packs hold map tiles only: no worker, observation or location data. Where the worker is, is never sent; the region is chosen from a list or
  a fixed estate area, not from the GPS position, unless the owner decides otherwise. Nothing about a pack is logged with coordinates.
- Pack metadata must not contain worker identifiers.

## 7. Testing plan

- Unit: tile-count and size estimate arithmetic; the limit refusing an oversized region; the service contract (`unavailable` default,
  registration, no network import); the state machine for download / cancel / fail / delete (with a fake service).
- Component: the UI (when it exists) with a fake service: Wi-Fi-only gating, progress, failure and delete, en/si/ta, large font, TalkBack labels.
- Device (needs owner approval): a real download over Wi-Fi of a small region from the approved source; airplane mode viewing; storage
  growth and delete; behaviour when storage is low; a download interrupted by leaving the app or losing Wi-Fi.
- Contract test (exists): GPS, accuracy and capture code never import the map; MapLibre stays inside `src/services/map`.

## 8. Open decisions

| ID | Question | Notes |
| --- | --- | --- |
| **D-B** | Is offline map viewing required for the pilot? | Decides whether to build packs now or later. |
| D-A (production) | Which tile source: self-hosted PMTiles (recommended) or a contracted provider? | Needed before any bulk download. |
| **D-E** | Live updates | Foreground "Follow my location" is built (opt-in, default off); background tracking is not requested and is out of scope. |
| Hosting | Who builds, hosts and updates the tile file? | Cost and ownership. |
| Region policy | Which regions can a worker download (estate divisions)? Wi-Fi only? | Affects size and privacy. |
| Legal | ODbL effects of storing packs on devices | Legal approval. |
| Security | Any change to the host allow-list and the OS-level HTTPS item for the new host | Needs the release-build check. |

## 9. What exists in code today

`OfflineMapService` (interface and the `unavailable` default, plus `getOfflineMapService` / `setOfflineMapService`) and its tests. No download
code, no UI, no storage, no network use.
