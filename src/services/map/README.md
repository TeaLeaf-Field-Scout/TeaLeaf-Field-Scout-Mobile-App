# Map preview (F3.3-D2)

> ## THE MAP PREVIEW IS ON FOR DEVELOPMENT AND PILOT USE ONLY (owner sign-off 2026-11-23)
>
> `MAP_PREVIEW_ENABLED` in `mapConfig.ts` is `true` **only** because of the owner's sign-off recorded in `MAP_PILOT_SIGNOFF`
> and in **`docs/MAP_SIGNOFF.md`** (read it first). Scope: **development and pilot only**. Production use, offline maps, a manual
> pin outside Inspections and any other provider are **not approved**; self-hosted tiles are planned for production and offline use.
>
> Conditions that are implemented: an accessible worker-facing privacy notice (a compact "Map privacy" link under the map opens a bottom sheet with the
> full text; since 2026-11-23 the map loads automatically on the Capture step and the Map tab, see `docs/MAP_SIGNOFF.md`), HTTPS only, a **bundled style**
> (`libertyStyle.json`) and a **host allow-list** (`mapHostPolicy.ts`: only `https://tiles.openfreemap.org/...`, by host not by path). The hosts the style contacts
> are listed in **`docs/MAP_HOSTS.md`** (VER-2, checked 2026-11-23).
>
> **OPEN ITEMS** (details in `docs/MAP_SIGNOFF.md`): OS-level HTTPS-only enforcement for the release build (the debug build allows
> cleartext for Metro; needs a native change and rebuild); the request policy is tested with mocks only until the owner
> authorises the device test (D-G); production hosting and offline are undecided; the Sinhala and Tamil privacy text needs
> native-speaker review.
>
> **The switch.** It is a literal in `mapConfig.ts`: `export const MAP_PREVIEW_ENABLED = true as boolean;`. No environment
> variable, build flag, `__DEV__` check, remote setting or runtime toggle can change it. `mapGate.test.tsx` fails if the gate is
> on without the sign-off, if the allowed host is not exactly `tiles.openfreemap.org`, or if the sign-off and host documents are
> missing. With the gate off (a test-only mock or a future build) the Location step shows "Map preview is not available yet.",
> `MapPreview` is not mounted, MapLibre is not loaded and nothing external is requested.
>
> **Before any production decision** the points in `docs/MAP_SIGNOFF.md` (open items) and a new provider approval (hosting, terms,
> privacy) are required again.

A compact, read-only MapLibre map under the Approximate Location section of the Location step. It is
a PICTURE of the recorded location, not a source of it: nothing about a recorded location, a
location attempt or the capture session can be changed from the map.

| File | Role |
|---|---|
| `mapConfig.ts` | The `MAP_PREVIEW_ENABLED` safety gate (`true`, pilot sign-off in `MAP_PILOT_SIGNOFF`), and the place that names the provider: ONE object, `MAP_PROVIDER` (id, name, style URL, `allowedHosts`, attribution `{ text, links? }` and the preview zoom), plus the provider-independent UI values (slow-load time, preview height). |
| `mapHostPolicy.ts` | The request policy: https only and only the allowed hosts; everything else is rewritten to a harmless path on the allowed host. Imports nothing. |
| `bundledStyles.ts`, `libertyStyle.json` | The bundled copy of the provider's style (a remote change cannot name other hosts). |
| `MapPinPicker.tsx` | The Inspection pin picker (owner approval 2026-12-01): the one map that reacts to a tap. It records nothing itself. |
| `MapPreview.tsx` | One of the two files that import MapLibre. Installs the request policy, draws the Figma marker (device position ring and dot for device GPS, green pin for manual selection) at the given coordinates and reports "loaded" or "failed". Reads the style, zoom and allowed hosts from `MAP_PROVIDER` (and the bundled style). Loaded on demand, only when the gate is on. |
| `../../features/observations/screens/LocationPreviewMap.tsx` | The gate, the disabled notice, and (when enabled) the states, the provenance caption, retry and the attribution: the credit text and its tappable links (both read from `MAP_PROVIDER`). A JavaScript error while the map is loaded or drawn is caught by `MapErrorBoundary` and shown as the failure state with "Try again". |

## Provider and status

- **Library:** `@maplibre/maplibre-react-native` 11.5.1 (MapLibre Native 13.6.1 on Android).
- **Style:** the stock OpenFreeMap "Liberty" style, `https://tiles.openfreemap.org/styles/liberty`,
  documented for MapLibre at https://openfreemap.org/quick_start/. No custom style.
- **Status: OpenFreeMap is the approved provider for development and pilot use only; the map is on for the pilot** (see the notice above). The public
  OpenFreeMap instance states that it offers no SLA. Its availability is not guaranteed, so the app
  never depends on the map. Production hosting (self-hosted tiles or a paid provider) is **not decided**.
- The public OpenStreetMap tile servers are **not** used and must not be used as a substitute.
- To change provider, replace the values of `MAP_PROVIDER` in `mapConfig.ts` (see "Changing the provider" below).
  No other file contains a tile, style, glyph or sprite address.

## Changing the provider

The provider is isolated to this folder's configuration and rendering. **GPS capture, the accuracy classification, location
acceptance, the capture session and the location adapter never import or mention the map or a provider** (the tests in
`mapProviderIndependence.test.tsx` check this), so a provider change never touches them.

1. Get the approvals for the new provider (see the approval plan): terms, licensing and attribution, privacy of its requests,
   hosting, and any key policy. A key must never be committed.
2. Replace the values of `MAP_PROVIDER` in `mapConfig.ts`: `id`, `name`, `styleUrl` (it must be a style MapLibre can load;
   a provider that is not MapLibre-compatible would need a change confined to `MapPreview.tsx`), `attribution.text`
   (and `attribution.links` for the credit and licence pages the provider and its data sources ask to be linked; the preview already renders whatever links are configured) and `previewZoom`
   (re-check it against the new tiles).
3. Review the hosts the new style references (they decide what is contacted) and update the privacy section below.
4. Update the tests that state the INITIAL provider's values (`locationPreviewMap.test.tsx` and `mapProviderIndependence.test.tsx`
   assert the OpenFreeMap style, attribution and zoom) and the "only `mapConfig.ts` names the provider" test if the new
   provider's name differs.
5. Re-run the map tests (`mapGate`, `locationPreviewMap`, `mapFailureHandling`, `mapProviderIndependence`) and re-verify on a device
   under the approved procedure. The gate stays `false` until that is approved.

## Attribution

### What is shown (implemented)

Under the map the preview shows the credit as visible text, verbatim from OpenFreeMap's TileJSON
(https://tiles.openfreemap.org/planet, checked 2026-11-18), in the localized frame "Map: …" / "සිතියම: …" / "வரைபடம்: …":

> OpenFreeMap © OpenMapTiles Data from OpenStreetMap

Below it are two tappable links, configured as `MAP_PROVIDER.attribution.links` in `mapConfig.ts` (a `MapAttributionLink` is
`{ label, url }`; the field is optional, and a provider without links shows the text alone):

| Visible label | Opens |
|---|---|
| © OpenStreetMap contributors | https://www.openstreetmap.org/copyright (OpenStreetMap copyright and licence page) |
| © OpenMapTiles | https://openmaptiles.org/ (the project page; the documented attribution page returned 404 when read on 2026-11-20) |

No link to openfreemap.org is shown: OpenFreeMap says its own part of the credit is optional, and adding it was outside the approved scope.

**Behaviour** (`AttributionLink` in `LocationPreviewMap.tsx`):

- A link opens **only when the user taps it**. Rendering the card opens nothing, and the tap is the user's action, not a map, style,
  tile, glyph or sprite request by the app.
- Only an **https** address is opened; anything else (for example http or ftp) is ignored.
- It opens in the **device's system browser** through `Linking.openURL`. A rejected or throwing open (no browser, no connection)
  is swallowed, so a credit link can never break the Location step.
- The links render only where the credit line renders, that is when a map card is shown. With the gate off nothing is rendered.

**Accessibility:** each link has role `link`, an accessibility label equal to its visible label, and a localized hint
(`capture.location.map.attributionLinkHint`): "Opens in your browser" in English, with Sinhala and Tamil translations. Each is at least
44 dp high (the touch-target token) with extra hit slop, and uses the brand colour with an underline. The links follow the app language
only through the hint and the "Map:" frame; the credit names themselves are not translated. **The Sinhala and Tamil hints are
unreviewed by a native speaker.**

MapLibre's built-in attribution button, logo and compass are switched off so the credit is always visible rather than behind a control.

### Status (implementation is not verification)

| Item | Status |
|---|---|
| Credit text and the two links | **Implemented and tested locally** (Jest: `mapAttributionLinks.test.tsx` and the other map suites; TypeScript and ESLint clean) |
| Look, tap behaviour and screen-reader (TalkBack) behaviour on a phone | **Not verified on a physical device** |
| Legal review of the wording, placement and ODbL consequences | **PENDING.** Nothing here claims legal compliance has been approved |
| Hosts the Liberty style references (provider-host verification, VER-2) | **Done 2026-11-23**: one host, `tiles.openfreemap.org` (`docs/MAP_HOSTS.md`) |
| Map preview | **On for development and pilot only** (`MAP_PREVIEW_ENABLED = true`, sign-off in `docs/MAP_SIGNOFF.md`) |

Documentation sources, dates and the open items are in the design folder (`location-map-preview-technical-review.md` sections 6 and 7).
Re-check the attribution and its links if the style or provider changes.

## External tile privacy

**This is an external service. Identity/Security approved it for the pilot on 2026-11-23 on the conditions in `docs/MAP_SIGNOFF.md` (privacy notice, HTTPS only, bundled style).**

When a map is shown, the app asks `tiles.openfreemap.org` for the style,
vector tiles, fonts (glyphs) and sprites. **Checked 2026-11-23 (VER-2, `docs/MAP_HOSTS.md`): the style names one host, `tiles.openfreemap.org`, and its responses come through Cloudflare** (the response headers show Cloudflare). This **corrects** earlier text here that said, from the provider's repository README, that the host is not behind Cloudflare. The provider can change its CDN at any time. The provider and any CDN in the path can therefore see:

- the phone's **IP address**;
- the **map tiles requested**, which reveal the **approximate area** around the recorded location
  (at the preview zoom this is a neighbourhood-sized area);
- ordinary technical request data (for example the User-Agent and timing).

What is NOT sent: the worker's identity, profile or credentials, observation records, photos, or the
exact GPS coordinates as such (only the tile addresses that cover the area). No geocoding service is
used; the place name comes from the offline gazetteer on the device.

What this still allows: a tile request tells the provider that a device at some IP address looked at a
given area, at a given time. For an estate-based workforce that can indicate where fieldwork happens.

Other points:

- Tiles are fetched only when a map is shown on the Location step, and only for the area in view.
- The native map library keeps its own on-device tile cache for viewed areas. Its size and location
  have not been verified; it is separate from the observation database and is removed on uninstall.
  `OfflineManager` can cap or clear it (not used in D2).
- A worker-facing privacy notice names OpenFreeMap and its CDN (Cloudflare); it opens from the "Map privacy" link under the map (`capture.location.map.privacy`).
- Nothing here is offline-capable: with no internet, an uncached map does not draw (see below).
- The provider's own terms apply: OpenFreeMap asks for a unique User-Agent and for large downloads
  to be arranged with the maintainer. Offline packs are NOT part of D2.

## Offline behaviour (D2 boundary)

The map does not work offline and the UI does not claim it does. With no connection (or when the map
service fails) the card shows a localized message and a "Try again" button. The recorded coordinates,
the Recorded Location card and the approximate place name stay available and unchanged, GPS acquisition
is independent of the map, and Next is never blocked by the map. Offline map packs are a later phase.

## Interaction

- **Capture-step preview** (default): panning, rotating and tilting are switched off; pinch and double-tap zoom stay on. The camera is
  centred on the marker. This keeps the page scrollable and stops a gesture from drawing the marker away from the recorded point.
- **Map tab** (`interactive`): the screen does not scroll, so panning is on too (rotation and tilt stay off); the camera is moved by the
  worker and eased by ref (`recenterKey` and a new position), never fought by props. A pan or zoom NEVER changes a position: the map has no
  press, long-press or region handler. Manual pin selection is not in this component: it is `MapPinPicker.tsx`, for Inspections only.
- **Accuracy circle** (`accuracyCircle.ts`): a 64-point GeoJSON polygon of radius = the reported accuracy, drawn from the app's own
  `LocationPort` evidence (MapLibre's user-location layer is not used). No circle when the accuracy is unknown or 0.
- **Live location**: `LocationPort.watchLocation` (optional) is used by "Follow my location" on the Map tab only; default off, foreground
  only, throttled in `services/location/geo.ts`, in memory only. See `docs/test-reports/MAP_FINAL_AUDIT.md`.
- **Offline packs**: design only (`docs/MAP_OFFLINE_PLAN.md`); `offlineMapService.ts` is the `unavailable` seam.

## Android build note

MapLibre raises the app's `okhttp` from 4.9.2 to 4.12.0 (Gradle conflict resolution; accepted). Build
from the `C:\TLFS-Frontend` junction: the long repository path breaks op-sqlite's CMake build.
