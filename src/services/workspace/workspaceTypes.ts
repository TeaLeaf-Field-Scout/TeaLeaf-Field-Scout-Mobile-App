import { DatabaseError } from '../storage/databaseErrors';
import { defaultRandomFill } from '../storage/databaseKey';
import type { RandomFill } from '../storage/databaseKey';

/**
 * Shared types and validation for the multi-company workspace layer.
 *
 * A workspace is the device-side container for ONE account in ONE company:
 * one encrypted database, one key, one registry entry. Account and company
 * references are opaque strings from Identity (contract pending): the only
 * assumptions made here are "non-empty, bounded, no control characters".
 * They are secrets in the sense of the project rules: never logged, never put
 * in a Keychain service name, never put in an error message.
 */

/** Random, opaque identifier of a workspace: exactly 32 lower-case hex characters. */
export type WorkspaceId = string;

export const WORKSPACE_ID_PATTERN = /^[0-9a-f]{32}$/;

/** Internal technical states only. Never shown as backend vocabulary. */
export type WorkspaceState =
  | 'CREATING'
  | 'ACTIVE'
  | 'ACCESS_EXPIRED'
  | 'ACCESS_REVOKED'
  | 'LOCKED_KEY_MISSING'
  | 'KEY_STORE_CORRUPTED'
  | 'KEY_STORE_UNAVAILABLE'
  | 'UNREADABLE'
  | 'MAPPING_MISSING'
  | 'MAPPING_CONFLICT'
  | 'SUPERSEDED';

export const WORKSPACE_STATES: readonly WorkspaceState[] = [
  'CREATING',
  'ACTIVE',
  'ACCESS_EXPIRED',
  'ACCESS_REVOKED',
  'LOCKED_KEY_MISSING',
  'KEY_STORE_CORRUPTED',
  'KEY_STORE_UNAVAILABLE',
  'UNREADABLE',
  'MAPPING_MISSING',
  'MAPPING_CONFLICT',
  'SUPERSEDED',
];

/** What the (later, persistent) registry stores. Nothing here identifies a person or company. */
export interface WorkspaceRecord {
  workspaceId: WorkspaceId;
  /** Integer 1..9999. */
  generation: number;
  state: WorkspaceState;
  /** Integer 0..1_000_000. */
  unsyncedCount: number;
  /** Integer epoch milliseconds. */
  lastUsedAt: number;
}

export type WorkspaceErrorCode = 'INVALID_REF' | 'INVALID_WORKSPACE_ID' | 'INVALID_RECORD';

/** Programming/input errors only. Operational outcomes are returned as results, not thrown. */
export class WorkspaceError extends Error {
  readonly code: WorkspaceErrorCode;

  constructor(code: WorkspaceErrorCode, message: string) {
    super(message);
    this.name = 'WorkspaceError';
    this.code = code;
    Object.setPrototypeOf(this, WorkspaceError.prototype);
  }
}

export interface WorkspaceRefs {
  accountRef: string;
  companyRef: string;
}

const MAX_REF_LENGTH = 256;
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/** Validates one opaque reference. The value is never echoed in the error. */
export function assertValidRef(value: unknown, what: 'account' | 'company'): asserts value is string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > MAX_REF_LENGTH ||
    hasControlCharacter(value) ||
    value !== value.trim()
  ) {
    throw new WorkspaceError('INVALID_REF', `The ${what} reference is not valid.`);
  }
}

export function assertValidRefs(refs: WorkspaceRefs): void {
  assertValidRef(refs?.accountRef, 'account');
  assertValidRef(refs?.companyRef, 'company');
}

export function isWorkspaceId(value: unknown): value is WorkspaceId {
  return typeof value === 'string' && WORKSPACE_ID_PATTERN.test(value);
}

export function assertWorkspaceId(value: unknown): asserts value is WorkspaceId {
  if (!isWorkspaceId(value)) {
    throw new WorkspaceError('INVALID_WORKSPACE_ID', 'The workspace id is not valid.');
  }
}

/** Generates a new random workspace id from the secure source (never derived from any reference). */
export function generateWorkspaceId(fill?: RandomFill): WorkspaceId {
  const random = fill ?? defaultRandomFill();
  const bytes = new Uint8Array(16);
  random(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  bytes.fill(0);
  if (!WORKSPACE_ID_PATTERN.test(hex) || /^0+$/.test(hex) || /^(..)\1{15}$/.test(hex)) {
    // A failed random source (all zero or constant) must not produce an id.
    throw new DatabaseError('RANDOM_UNAVAILABLE', 'The secure random source returned unusable data.');
  }
  return hex;
}

/** The database file of a workspace generation. Contains only the random id. */
export function databaseNameFor(workspaceId: WorkspaceId, generation: number): string {
  assertWorkspaceId(workspaceId);
  return `ws_${workspaceId}-g${generation}.db`;
}

/** Key store service names contain only the random id and the generation. */
export const KEY_SERVICE_PREFIX = 'tealeaf.ws.';

export function metaServiceFor(workspaceId: WorkspaceId): string {
  assertWorkspaceId(workspaceId);
  return `${KEY_SERVICE_PREFIX}${workspaceId}.meta`;
}

export function keyServiceFor(workspaceId: WorkspaceId, generation: number): string {
  assertWorkspaceId(workspaceId);
  return `${KEY_SERVICE_PREFIX}${workspaceId}.key.g${generation}`;
}

const SERVICE_PATTERN = /^tealeaf\.ws\.([0-9a-f]{32})\.(?:(meta)|key\.g([1-9][0-9]{0,3}))$/;

export type ParsedService =
  | { kind: 'meta'; workspaceId: WorkspaceId }
  | { kind: 'key'; workspaceId: WorkspaceId; generation: number };

/** Parses one of this app's service names, or returns undefined for anything else. */
export function parseService(service: string): ParsedService | undefined {
  const match = SERVICE_PATTERN.exec(service);
  if (!match) {
    return undefined;
  }
  return match[2]
    ? { kind: 'meta', workspaceId: match[1] }
    : { kind: 'key', workspaceId: match[1], generation: Number(match[3]) };
}

const MAX_GENERATION = 9999;
const MAX_UNSYNCED = 1_000_000;
const MAX_EPOCH_MS = 8.64e15;

/**
 * Validates a registry record. The same rules apply to the in-memory registry
 * (tests) and the persistent registry (A4′). There is no free-text field, so
 * a name, reference, token or key cannot be stored in a record.
 */
export function assertValidRecord(record: unknown): asserts record is WorkspaceRecord {
  const fail = () => {
    throw new WorkspaceError('INVALID_RECORD', 'The workspace record is not valid.');
  };
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    return fail();
  }
  const keys = Object.keys(record).sort().join(',');
  if (keys !== 'generation,lastUsedAt,state,unsyncedCount,workspaceId') {
    return fail();
  }
  const r = record as Record<string, unknown>;
  if (!isWorkspaceId(r.workspaceId)) {
    return fail();
  }
  if (!Number.isInteger(r.generation) || (r.generation as number) < 1 || (r.generation as number) > MAX_GENERATION) {
    return fail();
  }
  if (typeof r.state !== 'string' || !WORKSPACE_STATES.includes(r.state as WorkspaceState)) {
    return fail();
  }
  if (!Number.isInteger(r.unsyncedCount) || (r.unsyncedCount as number) < 0 || (r.unsyncedCount as number) > MAX_UNSYNCED) {
    return fail();
  }
  if (!Number.isInteger(r.lastUsedAt) || (r.lastUsedAt as number) < 0 || (r.lastUsedAt as number) > MAX_EPOCH_MS) {
    return fail();
  }
}
