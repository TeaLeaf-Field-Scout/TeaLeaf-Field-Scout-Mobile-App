/**
 * The signed-in session, held IN MEMORY ONLY (mobile P0, slice 2).
 *
 * - Nothing here is written to a disk, the Keychain, AsyncStorage or a log. It is lost when the app closes and cleared at sign-out
 *   (`authStore.signOut`) and whenever a sign-in does not complete.
 * - The access token is NOT part of the session view: `getSession()` returns the public part only (so a logged or serialised
 *   session cannot leak it); the transport asks `getAccessToken()` and nothing else does.
 * - Estate and division come ONLY from here (the sign-in answer). The app never assigns them.
 * - Release builds have no provider that fills it, so it stays empty.
 */
export interface SessionInfo {
  /** Epoch milliseconds when the access token stops being valid. */
  expiresAt: number;
  estateId: string;
  divisionId: string;
  /** What the app may show (a user label). Never a credential. */
  userLabel: string;
  /**
   * The stable identifier of the signed-in user (the token subject). It is the owner of that user's outbox entries. It is an
   * identifier, not a credential, and unlike `userLabel` it must never be changed for display.
   */
  subject: string;
}

export interface NewSession extends SessionInfo {
  accessToken: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let token: string | null = null;
let info: SessionInfo | null = null;
const listeners = new Set<() => void>();

const announce = () => listeners.forEach(listener => listener());

/** Why a session was refused (never echoes a value). */
export class SessionRejected extends Error {
  constructor() {
    super('The session was not accepted.');
    this.name = 'SessionRejected';
  }
}

/** Holds a session. Throws `SessionRejected` (and holds nothing) when a field is missing or malformed. */
export function setSession(next: NewSession): void {
  const valid =
    typeof next.accessToken === 'string' &&
    next.accessToken.length > 0 &&
    Number.isFinite(next.expiresAt) &&
    typeof next.estateId === 'string' &&
    UUID.test(next.estateId) &&
    typeof next.divisionId === 'string' &&
    UUID.test(next.divisionId) &&
    typeof next.userLabel === 'string' &&
    typeof next.subject === 'string' &&
    next.subject.trim().length > 0;
  if (!valid) {
    clearSession();
    throw new SessionRejected();
  }
  token = next.accessToken;
  info = Object.freeze({
    expiresAt: next.expiresAt,
    estateId: next.estateId,
    divisionId: next.divisionId,
    userLabel: next.userLabel,
    subject: next.subject,
  });
  announce();
}

export function clearSession(): void {
  if (token === null && info === null) {
    return;
  }
  token = null;
  info = null;
  announce();
}

/** The public part of the session, or `null` when nobody is signed in. Never contains the token. */
export function getSession(): SessionInfo | null {
  return info;
}

/** The bearer token for the transport, or `null` when there is no session or it has expired. */
export function getAccessToken(now: number = Date.now()): string | null {
  if (token === null || info === null || now >= info.expiresAt) {
    return null;
  }
  return token;
}

export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
