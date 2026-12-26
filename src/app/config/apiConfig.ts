/**
 * The service base URLs (mobile P0 slice 1; A-1, PROPOSED).
 *
 * `identityBaseUrl` (the Identity service) and `captureBaseUrl` (the Capture service) are each `string | null`. Both go through
 * `validateBaseUrl` ONCE, here, so no other module sees an unvalidated address. `API_BASE_URL` is the Capture address under its
 * older name (the transport and the Submit gate read it).
 *
 * RELEASE: `null` for both. No build-time source of a release address exists yet (that mechanism needs the owner's approval). When one
 * is approved it must hand its raw string to `validateBaseUrl` below: outside debug only `https` with a host is accepted, anything
 * else stays `null` and the transport refuses to send (`notSent`).
 * DEBUG: the addresses of the development harness, reached through `adb reverse`. They live in `src/dev/api` and are loaded with
 * `require` inside the `__DEV__` check (the same pattern as the Design Kit and the demo sign-in), so a release bundle contains
 * neither the addresses nor the module. In debug, plain `http` is accepted only for the hosts that module lists.
 */
import { validateBaseUrl } from './baseUrlPolicy';

const devConfig = __DEV__
  ? (require('../../dev/api/devApiConfig') as typeof import('../../dev/api/devApiConfig'))
  : null;

const policy = { debug: __DEV__, debugHttpHosts: devConfig?.DEV_ALLOWED_HTTP_HOSTS ?? [] };

export const identityBaseUrl: string | null = validateBaseUrl(devConfig?.DEV_IDENTITY_BASE_URL, policy);

export const captureBaseUrl: string | null = validateBaseUrl(devConfig?.DEV_API_BASE_URL, policy);

export const API_BASE_URL: string | null = captureBaseUrl;
