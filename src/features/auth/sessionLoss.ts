/**
 * Why the signed-in session was lost while work was waiting to be sent (O5, PROPOSED). In memory only.
 *
 * - `expired`: no usable access token on this phone (it ran out, or the session is gone).
 * - `rejected`: the server did not accept the token or the session.
 * - `revoked`: the server says this device is no longer allowed.
 *
 * It holds ONE word and nothing else: no token, no claim, no subject, no estate, no division, no time. Nothing here is written to a disk
 * or a log. READING is for screens (`getSessionLoss`, `subscribeSessionLoss`); the writers are called by the outbox runner (handed in
 * as a dependency by the debug installer) and by the sign-out and reset of the auth store.
 */
export type SessionLossReason = 'expired' | 'rejected' | 'revoked';

let reason: SessionLossReason | null = null;
const listeners = new Set<() => void>();

const announce = () => listeners.forEach(listener => listener());

export function getSessionLoss(): SessionLossReason | null {
  return reason;
}

export function subscribeSessionLoss(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Writer. A value that is not one of the three words is ignored. */
export function reportSessionLoss(next: SessionLossReason): void {
  if (next !== 'expired' && next !== 'rejected' && next !== 'revoked') {
    return;
  }
  if (reason === next) {
    return;
  }
  reason = next;
  announce();
}

/** Writer. */
export function clearSessionLoss(): void {
  if (reason === null) {
    return;
  }
  reason = null;
  announce();
}
