// DEBUG ONLY. Loaded by `installPersistence.ts`, which is itself loaded through `require` inside `__DEV__`; a release bundle drops it.
// Registers the outbox runner over the open debug workspace (slice O3), with the photo lookup and the photo release (slice O4).
import { AppState } from 'react-native';
import type { NativeEventSubscription } from 'react-native';
import { clearSessionLoss, reportSessionLoss } from '../../features/auth/sessionLoss';
import { getAccessToken, getSession, subscribeSession } from '../../features/auth/sessionPort';
import { createOutboxPhotos } from '../../features/outbox/outboxPhotos';
import { createOutboxRunner } from '../../features/outbox/outboxRunner';
import type { OutboxRunner } from '../../features/outbox/outboxRunner';
import { setOutboxRunner } from '../../features/outbox/outboxStoreHolder';
import { createSqlOperationStore } from '../../features/outbox/sqlOperationStore';
import type { OutboxRepository, OwnerScope } from '../../features/outbox/outboxTypes';
import { createCaptureService } from '../../services/api/captureService';
import type { LocalDatabase } from '../../services/storage/LocalDatabase';
import { randomUuid } from '../../utils/randomUuid';

let runner: OutboxRunner | null = null;
let subscription: NativeEventSubscription | null = null;
let unsubscribeSession: (() => void) | null = null;

const scopeOf = (): OwnerScope | null => {
  const session = getSession();
  return session ? { owner: session.subject, estateId: session.estateId, divisionId: session.divisionId } : null;
};

/** Starts the runner for the open workspace. It runs only while the app is in the foreground. */
export function startDebugOutboxRunner(repo: OutboxRepository, getDatabase: () => LocalDatabase | null): OutboxRunner {
  stopDebugOutboxRunner();
  const photos = createOutboxPhotos({ getDatabase });
  const store = createSqlOperationStore({
    repo,
    getScope: scopeOf,
    now: Date.now,
    uuid: randomUuid,
    resolvePhotoUri: photos.resolve,
    preload: photos.warm,
  });
  const service = createCaptureService({ store });
  const created = createOutboxRunner({
    repo,
    store,
    service,
    getSession,
    accessToken: () => getAccessToken(),
    now: Date.now,
    random: Math.random,
    afterDone: photos.release,
    reportLoss: reportSessionLoss,
    clearLoss: clearSessionLoss,
  });
  runner = created;
  setOutboxRunner(created);
  created.setForeground(AppState.currentState === 'active');
  subscription = AppState.addEventListener('change', state => {
    created.setForeground(state === 'active');
    if (state === 'active') {
      created.trigger('foreground').catch(() => undefined);
    }
  });
  // O5: a session that appears (a sign-in, after paused entries waited for it) asks for a pass that resumes this owner's paused entries.
  unsubscribeSession = subscribeSession(() => {
    if (getSession() !== null) {
      created.trigger('session').catch(() => undefined);
    }
  });
  created.trigger('session').catch(() => undefined);
  return created;
}

/** Sign-out and lock: the runner stops (no timer, no listener). Nothing is deleted. */
export function stopDebugOutboxRunner(): void {
  subscription?.remove();
  subscription = null;
  unsubscribeSession?.();
  unsubscribeSession = null;
  runner?.setForeground(false);
  runner = null;
  setOutboxRunner(null);
}

export const getDebugOutboxRunner = (): OutboxRunner | null => runner;
