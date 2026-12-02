import { useSyncExternalStore } from 'react';
import type { CorrectionGetResult, CorrectionListResult } from './types';

/**
 * Where the screens get correction requests: the READ-ONLY corrections port. Nothing is written through it, and nothing is sent
 * anywhere: there is no approved endpoint (contract 8.28). A revision is queued in the local submission queue and stays there.
 *
 * - RELEASE default: `unavailable`. It says so plainly; it is not an empty list and never returns sample data.
 * - DEBUG default: a labelled fake with synthetic corrections (`mock/fakeCorrections.ts`), loaded lazily.
 * `subscribe` lets a screen follow a change the service reports (a withdrawal, a newer request, or `RevisionApplied`).
 */
export interface CorrectionsPort {
  list(): Promise<CorrectionListResult>;
  get(correctionId: string): Promise<CorrectionGetResult>;
  /** Called when anything about any correction changed. Returns the way to stop listening. */
  subscribe(listener: () => void): () => void;
}

export const unavailableCorrectionsPort: CorrectionsPort = {
  async list() {
    return { kind: 'unavailable' };
  },
  async get() {
    return { kind: 'unavailable' };
  },
  subscribe: () => () => undefined,
};

let active: CorrectionsPort | null = null;
let fakeActive = false;

/** The active port. `__DEV__` is read when it is first asked for, so a test can switch it. */
export function getCorrectionsPort(): CorrectionsPort {
  if (!active) {
    if (__DEV__) {
      const { getFakeCorrections } = require('./mock/fakeCorrections') as typeof import('./mock/fakeCorrections');
      active = getFakeCorrections().port;
      fakeActive = true;
    } else {
      active = unavailableCorrectionsPort;
      fakeActive = false;
    }
  }
  return active;
}

/** True while the labelled fake is the active port: drives the "Sample data" banner. */
export function isCorrectionsSampleActive(): boolean {
  getCorrectionsPort();
  return fakeActive;
}

/** Swap the port (tests now, the approved adapter later). `null` restores the build default. */
export function setCorrectionsPort(port: CorrectionsPort | null): void {
  active = port;
  fakeActive = false;
}

/** A counter that changes whenever the active port reports a change. */
let version = 0;
const listeners = new Set<() => void>();
let unsubscribe: (() => void) | null = null;
let subscribedTo: CorrectionsPort | null = null;

const attach = () => {
  const port = getCorrectionsPort();
  if (subscribedTo !== port) {
    unsubscribe?.();
    subscribedTo = port;
    unsubscribe = port.subscribe(() => {
      version += 1;
      listeners.forEach(listener => listener());
    });
  }
};

/** Re-renders when the port reports a change; the value is only a change counter. */
export function useCorrectionsVersion(): number {
  return useSyncExternalStore(
    listener => {
      attach();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => version,
    () => version,
  );
}
