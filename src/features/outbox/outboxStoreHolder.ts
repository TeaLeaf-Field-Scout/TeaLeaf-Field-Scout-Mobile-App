import { OUTBOX_REPOSITORY_METHODS } from './outboxTypes';
import type { OutboxRunner } from './outboxRunner';
import type { OutboxRepository } from './outboxTypes';

/**
 * The active outbox store, the same pattern as the draft stores: UNAVAILABLE by default. A release build, a locked workspace
 * and a workspace that was never opened all leave it unavailable, so every call answers `unavailable` and nothing is stored.
 * Only the debug persistence installer (`src/dev/db/installPersistence.ts`, loaded under `__DEV__`) registers a real one.
 */
const unavailable = { status: 'unavailable' } as const;

export const unavailableOutboxRepository: OutboxRepository = Object.fromEntries(
  OUTBOX_REPOSITORY_METHODS.map(name => [name, async () => unavailable]),
) as unknown as OutboxRepository;

let repository: OutboxRepository = unavailableOutboxRepository;

export const getOutboxRepository = (): OutboxRepository => repository;

/** True while a real store is registered (a workspace is open in a debug build). */
export const isOutboxAvailable = (): boolean => repository !== unavailableOutboxRepository;

/** Registers the store, or restores the unavailable one with `null`. */
export function setOutboxRepository(next: OutboxRepository | null): void {
  repository = next ?? unavailableOutboxRepository;
}

/** The runner of the open workspace (slice O4), registered next to the store by the same installer; null when none runs. */
let runner: OutboxRunner | null = null;
export const getOutboxRunner = (): OutboxRunner | null => runner;
export function setOutboxRunner(next: OutboxRunner | null): void {
  runner = next;
}
