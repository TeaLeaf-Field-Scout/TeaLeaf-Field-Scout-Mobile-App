/**
 * The map's request policy: HTTPS only, and only the hosts the provider configuration allows.
 *
 * Why. The map loads a style, TileJSON, tiles, sprites and fonts. Whatever address any of them names would otherwise be
 * fetched. This policy is installed on MapLibre's request pipeline (see `MapPreview.tsx`) and rewrites every request that
 * is not `https://<allowed host>/...` to a harmless path on the first allowed host. It matches by HOST ONLY: tile paths
 * carry a rotating version, so a path rule would break.
 *
 * What a refused request does. It is not sent anywhere else: it becomes `https://<allowed host>/__blocked__`, a path the
 * provider answers with "not found". MapLibre treats a "not found" tile as an empty tile and a missing style resource as a
 * failed load (shown as the map's failure state with "Try again"); neither is a retry loop that contacts another host.
 * This has been checked with mocks and regular expressions only. It has NOT been run against the real MapLibre on a device
 * (that needs the separately authorised device test, D-G).
 *
 * This file imports nothing, so the configuration, the preview and the tests can all use it.
 */

/** The id of the transform, stable so installing it twice updates it in place. */
export const MAP_HOST_POLICY_ID = 'tealeaf-map-host-allowlist';

/** The path a refused request is sent to (on an allowed host). */
export const BLOCKED_PATH = '/__blocked__';

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True for a plain host name (letters, digits, dots, hyphens): no scheme, port, path, user-info or wildcard. */
export function isPlainHost(host: string): boolean {
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host);
}

/** Whether `url` is an https address on one of `hosts` (exact host, nothing before the first slash but the host). */
export function isAllowedMapUrl(url: string, hosts: ReadonlyArray<string>): boolean {
  return hosts.some(host => isPlainHost(host) && url.startsWith(`https://${host}/`));
}

/** The request transform for MapLibre's `TransformRequestManager.addUrlTransform`. */
export interface MapHostTransform {
  id: string;
  /** Applies to every URL that does NOT start with `https://<allowed host>/`. */
  match: string;
  /** The whole URL. */
  find: string;
  /** Where a refused request goes. */
  replace: string;
}

/**
 * Builds the transform for `hosts`. Throws for an empty list or an invalid host name: a map with no valid allow-list must
 * not start (the caller treats a throw as a map failure), so a mistake can never turn the policy into "allow everything".
 */
export function buildHostPolicyTransform(hosts: ReadonlyArray<string>): MapHostTransform {
  if (hosts.length === 0 || !hosts.every(isPlainHost)) {
    throw new Error('Map host allow-list is empty or contains an invalid host');
  }
  const alternatives = hosts.map(escapeRegex).join('|');
  return {
    id: MAP_HOST_POLICY_ID,
    match: `^(?!https://(?:${alternatives})/)`,
    find: '^.*$',
    replace: `https://${hosts[0]}${BLOCKED_PATH}`,
  };
}
