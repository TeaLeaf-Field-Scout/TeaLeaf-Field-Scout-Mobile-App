// DEBUG ONLY. Loaded by `installPersistence.ts`, which is itself loaded through `require` inside `__DEV__`; a release bundle drops it.
// Registers the outbox runner (slice O3) over the open debug workspace. Nothing enqueues entries yet (slice O4), so in this build the
// runner finds nothing to send; the wiring exists so that the foreground and session triggers are real before the enqueue lands.
import { AppState } from 'react-native';
import type { NativeEventSubscription } from 'react-native';
import { getAccessToken, getSession } from '../../features/auth/sessionPort';
import { createOutboxRunner } from '../../features/outbox/outboxRunner';
import type { OutboxRunner } from '../../features/outbox/outboxRunner';
import { createSqlOperationStore } from '../../features/outbox/sqlOperationStore';
import type { OutboxRepository, OwnerScope } from '../../features/outbox/outboxTypes';
import { createCaptureService } from '../../services/api/captureService';
import { randomUuid } from '../../utils/randomUuid';

let runner: OutboxRunner | null = null;
let subscription: NativeEventSubscription | null = null;

const scopeOf = (): OwnerScope | null => {
  const session = getSession();
  return session ? { owner: session.subject, estateId: session.estateId, divisionId: session.divisionId } : null;
};

/** Starts the runner for the open workspace. It runs only while the app is in the foreground. */
export function startDebugOutboxRunner(repo: OutboxRepository): OutboxRunner {
  stopDebugOutboxRunner();
  const store = createSqlOperationStore({ repo, getScope: scopeOf, now: Date.now, uuid: randomUuid, resolvePhotoUri: () => null });
  const service = createCaptureService({ store });
  const created = createOutboxRunner({
    repo,
    store,
    service,
    getSession,
    accessToken: () => getAccessToken(),
    now: Date.now,
    random: Math.random,
  });
  runner = created;
  created.setForeground(AppState.currentState === 'active');
  subscription = AppState.addEventListener('change', state => {
    created.setForeground(state === 'active');
    if (state === 'active') {
      created.trigger('foreground').catch(() => undefined);
    }
  });
  created.trigger('session').catch(() => undefined);
  return created;
}

/** Sign-out and lock: the runner stops (no timer, no listener). Nothing is deleted. */
export function stopDebugOutboxRunner(): void {
  subscription?.remove();
  subscription = null;
  runner?.setForeground(false);
  runner = null;
}

export const getDebugOutboxRunner = (): OutboxRunner | null => runner;
