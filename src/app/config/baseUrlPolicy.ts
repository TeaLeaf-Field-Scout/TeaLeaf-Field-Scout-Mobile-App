/**
 * The base URL policy (A-1, PROPOSED): ONE pure function that decides whether a configured service address may ever be used.
 * No network, no storage, no platform API, and no host name of any development machine: the debug-only hosts are handed in by the
 * caller (they live under `src/dev`).
 *
 * RULES
 * - Only a string is considered. Any whitespace or control character refuses it.
 * - The scheme and the host are lower-cased first (`HTTPS://API.Example.test` is the same as `https://api.example.test`).
 * - Outside debug, only `https` is accepted. In debug, `https` is accepted too, and `http` only when the host is in `debugHttpHosts`.
 * - A host is required (letters, digits, `.` and `-`; it starts and ends with a letter or digit; no empty label).
 * - An optional port (1 to 65535), an optional path of plain URL characters (no `..`, no empty segment). No user info, query or fragment.
 * - The answer is the normalised address without a trailing `/`, or `null`. `null` means "do not send" (the transport answers `notSent`).
 */
export interface BaseUrlPolicy {
  /** True only in a debug build. */
  readonly debug: boolean;
  /** Hosts for which plain `http` is accepted, in a debug build only. Compared in lower case. */
  readonly debugHttpHosts?: readonly string[];
}

const SHAPE = /^(https?):\/\/([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::([0-9]{1,5}))?(\/[A-Za-z0-9\-._~/%]*)?$/i;

export function validateBaseUrl(raw: unknown, policy: BaseUrlPolicy): string | null {
  if (typeof raw !== 'string' || raw.length === 0) {
    return null;
  }
  const match = SHAPE.exec(raw);
  if (match === null) {
    return null;
  }
  const scheme = match[1].toLowerCase();
  const host = match[2].toLowerCase();
  const portText = match[3];
  const path = match[4] ?? '';

  if (host.includes('..')) {
    return null;
  }
  if (portText !== undefined) {
    const port = Number(portText);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return null;
    }
  }
  if (path.includes('//') || path.split('/').some(segment => segment === '..' || segment === '.')) {
    return null;
  }
  if (scheme === 'http') {
    const allowed = policy.debug === true && (policy.debugHttpHosts ?? []).some(h => h.toLowerCase() === host);
    if (!allowed) {
      return null;
    }
  }
  const trimmedPath = path.replace(/\/+$/, '');
  return `${scheme}://${host}${portText !== undefined ? `:${Number(portText)}` : ''}${trimmedPath}`;
}
