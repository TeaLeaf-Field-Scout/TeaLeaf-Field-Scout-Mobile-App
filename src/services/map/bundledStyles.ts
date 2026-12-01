import openFreeMapLiberty from './libertyStyle.json';

/**
 * Map styles shipped inside the app, keyed by the provider id in `MAP_PROVIDER`. A bundled style cannot be changed from the
 * outside, so a change on the provider's server cannot make the app contact another host (the request policy in
 * `mapHostPolicy.ts` is a second line of defence). `libertyStyle.json` is a copy of the OpenFreeMap "Liberty" style taken on
 * 2026-11-23; every address in it is https on `tiles.openfreemap.org` (checked by a test, listed in docs/MAP_HOSTS.md).
 * Re-check the host list before replacing it with a newer copy.
 */
export const BUNDLED_STYLES: Readonly<Record<string, object>> = Object.freeze({
  'openfreemap-liberty': openFreeMapLiberty,
});
