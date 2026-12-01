import { DatabaseError } from './databaseErrors';

/**
 * Encryption key handling for the SQLCipher database.
 *
 * Verified format (M2-0, T5): SQLCipher RAW key syntax, `x'<64 hex>'`, which is
 * exactly 32 bytes used directly with no key derivation. A bare 64-hex string
 * would instead be treated as a passphrase and run through the KDF, which is a
 * different key; it is never produced here. Case does not matter to SQLCipher;
 * keys are normalised to lower case.
 *
 * Fail-closed rules (every one throws DatabaseError before any file access):
 * missing, empty, non-string, malformed, wrong length (not exactly 64 hex
 * characters) and degenerate (all bytes equal) keys are rejected. An empty key
 * is never passed on, because the driver would silently open plaintext SQLite.
 */

const HEX_KEY = /^[0-9a-f]{64}$/;
const SINGLE_BYTE_REPEATED = /^([0-9a-f]{2})\1{31}$/;

const secrets = new WeakMap<DatabaseKey, string>();

export class DatabaseKey {
  private constructor(hex: string) {
    secrets.set(this, hex);
  }

  /**
   * Validates a 64-character hex string (as stored in the Keychain) and wraps
   * it. The input is never echoed in an error.
   */
  static fromHex(input: unknown): DatabaseKey {
    if (input instanceof DatabaseKey) {
      return input;
    }
    if (input === null || input === undefined) {
      throw new DatabaseError('KEY_MISSING', 'No database key was provided.');
    }
    if (typeof input !== 'string') {
      throw new DatabaseError('KEY_MALFORMED', 'The database key is not a string.');
    }
    if (input.length === 0) {
      throw new DatabaseError('KEY_EMPTY', 'The database key is empty.');
    }
    if (input.length !== 64) {
      throw new DatabaseError(
        'KEY_WRONG_LENGTH',
        'The database key must be exactly 64 hex characters (32 bytes).',
      );
    }
    const hex = input.toLowerCase();
    if (!HEX_KEY.test(hex)) {
      throw new DatabaseError('KEY_MALFORMED', 'The database key must contain only hex digits.');
    }
    if (SINGLE_BYTE_REPEATED.test(hex)) {
      throw new DatabaseError('KEY_WEAK', 'The database key is degenerate (one repeated byte).');
    }
    return new DatabaseKey(hex);
  }

  /** The bare hex form, for storing the key in the Keychain. Handle with care. */
  exposeHex(): string {
    return secrets.get(this) as string;
  }

  /** The SQLCipher raw-key form passed to the driver: x'<64 hex>'. */
  toSqlcipherRawKey(): string {
    return `x'${secrets.get(this)}'`;
  }

  toString(): string {
    return '[DatabaseKey redacted]';
  }

  toJSON(): string {
    return '[DatabaseKey redacted]';
  }

  // util.inspect / console.log in Node and Metro tooling.
  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return '[DatabaseKey redacted]';
  }
}

/** A source of cryptographically secure random bytes (fills the array). */
export type RandomFill = (bytes: Uint8Array) => Uint8Array;

/** The platform secure random source (never Math.random); throws RANDOM_UNAVAILABLE if absent. */
export function defaultRandomFill(): RandomFill {
  const cryptoApi = (globalThis as { crypto?: { getRandomValues?: RandomFill } }).crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new DatabaseError(
      'RANDOM_UNAVAILABLE',
      'A secure random source is not available (react-native-get-random-values must be loaded first).',
    );
  }
  return bytes => cryptoApi.getRandomValues!(bytes);
}

/**
 * Generates a new key from exactly 32 cryptographically secure random bytes.
 * Math.random is never used. The source is injectable for tests only.
 */
export function generateDatabaseKey(fill?: RandomFill): DatabaseKey {
  const random = fill ?? defaultRandomFill();
  const bytes = new Uint8Array(32);
  random(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  bytes.fill(0);
  // A failed RNG (all zero / constant) is rejected by the same validation.
  return DatabaseKey.fromHex(hex);
}

/** Replaces any occurrence of a key's raw forms inside a string. */
export function redactKey(text: string, key: DatabaseKey): string {
  const hex = key.exposeHex();
  return text.split(hex).join('[key]').split(hex.toUpperCase()).join('[key]');
}
