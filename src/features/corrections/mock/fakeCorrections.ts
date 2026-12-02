import { emptyDetails } from '../../observations/capture/stepDetails';
import type { DetailsDraft } from '../../observations/capture/stepDetails';
import type { CorrectionRequest } from '../types';
import type { CorrectionsPort } from '../correctionsPort';

/**
 * DEBUG AND TEST ONLY. Synthetic correction requests and the controls a device check needs: `withdraw`, `supersede` and
 * `applyRevision` (the fake `RevisionApplied`). Everything is made up: ids, divisions, text. It is loaded lazily from
 * `correctionsPort.ts` under `__DEV__`, so a release bundle never contains it. Nothing here is an approved contract (8.28).
 */
const details = (patch: Partial<DetailsDraft> = {}): DetailsDraft => ({
  ...emptyDetails(),
  suspectedIssue: 'BLISTER_BLIGHT',
  severity: 'MODERATE',
  symptoms: [],
  notes: 'Synthetic note.',
  ...patch,
});

const photos = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `IMG-SYN-${i + 1}`, label: `Photo ${i + 1}` }));

export const SEED_CORRECTIONS: readonly CorrectionRequest[] = [
  {
    id: 'COR-SYN-1',
    observationId: 'OBS-SYN-1',
    correctionVersion: 1,
    revision: 1,
    status: 'Requested',
    message: 'Photo 2 is blurred. Please retake it, and confirm the symptoms you ticked.',
    items: ['Retake a clearer image', 'Confirm symptom details'],
    targetPhotoIds: ['IMG-SYN-2'],
    submitted: { division: 'Division SYN-A', details: details(), photos: photos(5) },
  },
  {
    id: 'COR-SYN-2',
    observationId: 'OBS-SYN-2',
    correctionVersion: 1,
    revision: 1,
    status: 'Requested',
    message: 'This looks like the wrong division.',
    items: ['Correct division'],
    submitted: { division: 'Division SYN-B', details: details({ suspectedIssue: 'GRAY_BLIGHT' }), photos: photos(5) },
  },
  {
    id: 'COR-SYN-3',
    observationId: 'OBS-SYN-3',
    correctionVersion: 2,
    revision: 2,
    status: 'Requested',
    message: 'Check the issue and the severity, and add one more photo of the underside of the leaf.',
    items: ['Other'],
    submitted: { division: 'Division SYN-A', details: details({ suspectedIssue: 'GRAY_BLIGHT', severity: 'LOW' }), photos: photos(6) },
  },
];

export interface FakeCorrections {
  port: CorrectionsPort;
  /** The supervisor withdraws the request. */
  withdraw(id: string): void;
  /** The supervisor cancels it and issues a new one: the version goes up and the message changes. */
  supersede(id: string, message?: string): void;
  /** The fake `RevisionApplied`: the submitted revision became effective. */
  applyRevision(id: string): void;
  /** Back to the seed. */
  reset(): void;
}

export function createFakeCorrections(seed: readonly CorrectionRequest[] = SEED_CORRECTIONS): FakeCorrections {
  let items: CorrectionRequest[] = seed.map(item => ({ ...item }));
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(listener => listener());
  const change = (id: string, patch: (item: CorrectionRequest) => CorrectionRequest) => {
    items = items.map(item => (item.id === id ? patch(item) : item));
    emit();
  };
  return {
    port: {
      async list() {
        return items.length ? { kind: 'loaded', items: items.map(item => ({ ...item })) } : { kind: 'empty' };
      },
      async get(id) {
        const found = items.find(item => item.id === id);
        return found ? { kind: 'found', correction: { ...found } } : { kind: 'notFound' };
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    withdraw: id => change(id, item => ({ ...item, status: 'Withdrawn' })),
    supersede: (id, message) =>
      change(id, item => ({ ...item, correctionVersion: item.correctionVersion + 1, message: message ?? `${item.message} (updated)` })),
    applyRevision: id => change(id, item => ({ ...item, status: 'Applied' })),
    reset() {
      items = seed.map(item => ({ ...item }));
      emit();
    },
  };
}

let shared: FakeCorrections | null = null;
/** The one fake the debug build uses (and the dev test panel drives). */
export function getFakeCorrections(): FakeCorrections {
  shared ??= createFakeCorrections();
  return shared;
}
