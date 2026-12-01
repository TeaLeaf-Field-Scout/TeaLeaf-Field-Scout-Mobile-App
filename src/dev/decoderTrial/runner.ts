/**
 * Phase 2E trial harness: runs the scenarios one at a time and reports them.
 *
 * Every report is one JSON line in the device log, behind the fixed prefix PHASE2E_TRIAL, written as soon as it exists, so
 * the completed scenarios survive if a later one crashes the process. `scenario_start` is logged BEFORE a scenario builds
 * its input, so after a crash the last `scenario_start` without a `result` names the culprit.
 *
 * Nothing here touches the application, its database or its services. Synthetic data only.
 */

import { Platform } from 'react-native';
import { decodeCell } from '../../features/observations/nearby/layoutC';
import type { DecodedCell } from '../../features/observations/nearby/layoutC';
import { engineInfo, heapDelta, heapSnapshot, now, summarise, TickMonitor } from './measure';
import type { HeapSnapshot, TimingSummary } from './measure';
import { CASES, caseById, RUN_ORDER } from './scenarios';
import type { Expected, TrialCase } from './scenarios';
import { CELL, CLASSES, SUBS, verifyDecoded } from './synthetic';

export const LOG_PREFIX = 'PHASE2E_TRIAL';

/** The provisional trial targets (NOT final acceptance limits). The Android PSS target is evaluated outside the app. */
export const PROVISIONAL_TARGETS = { decodeMs: 1000, maxBlockMs: 2000, peakPssMiB: 400 };

/** How long the runner waits (JS idle) before and after a scenario so an outside sampler can read stable process memory. */
export const DEFAULT_SETTLE_MS = 1500;

export interface ActualOutcome {
  outcome: 'accept' | 'reject' | 'threw';
  records?: number;
  code?: string;
  message?: string;
}

export interface ResultRecord {
  ev: 'result';
  session: string;
  id: string;
  group: string;
  title: string;
  inputBytes: number;
  expected: Expected;
  actual: ActualOutcome;
  /** The outcome matches the expectation AND, for an accept, the decoded content matches the independent digest. */
  match: boolean;
  verify: string | null;
  /** The decoder call only (the input was built before timing). For repeated runs: the first run. */
  decodeMs: number;
  repeat?: TimingSummary;
  /** JS-thread blocking: the longest gap between 16 ms timer ticks while the scenario ran. */
  maxBlockMs: number;
  /** Hermes heap figures (engine statistics), NOT Android process memory. */
  hermesBefore: HeapSnapshot['stats'];
  hermesAfter: HeapSnapshot['stats'];
  hermesDelta: HeapSnapshot['stats'];
  /** Evaluated against the provisional trial targets. Meaningful only for a release (non-dev) build. */
  withinProvisionalTargets: { decodeMs: boolean; maxBlockMs: boolean };
  dev: boolean;
}

export interface Hooks {
  status: (text: string) => void;
  result: (record: ResultRecord) => void;
}

const session = Date.now().toString(36);

function emit(payload: Record<string, unknown>): void {
  console.log(LOG_PREFIX + ' ' + JSON.stringify({ session, t: Date.now(), ...payload }));
}

function sleep(ms: number): Promise<void> {
  return new Promise<void>(resolve => {
    setTimeout(resolve, ms);
  });
}

const context = { classes: CLASSES, subs: SUBS };

function isDev(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ === true;
}

export function logStartup(): void {
  emit({
    ev: 'startup',
    dev: isDev(),
    os: Platform.OS,
    osVersion: Platform.Version,
    constants: Platform.constants ? { release: (Platform.constants as { Release?: string }).Release, model: (Platform.constants as { Model?: string }).Model } : null,
    engine: engineInfo(),
    targets: PROVISIONAL_TARGETS,
    note: 'dev=true means a debug build: its timings and memory are NOT valid for acceptance',
  });
}

function decodeOnce(bytes: Uint8Array): { cell: DecodedCell | null; actual: ActualOutcome } {
  try {
    const decoded = decodeCell(bytes, CELL, context);
    if (decoded.ok) {
      return { cell: decoded.value, actual: { outcome: 'accept', records: decoded.value.records.length } };
    }
    return { cell: null, actual: { outcome: 'reject', code: decoded.error.code } };
  } catch (error) {
    return { cell: null, actual: { outcome: 'threw', message: String(error).slice(0, 200) } };
  }
}

function matches(expected: Expected, actual: ActualOutcome): boolean {
  if (expected.outcome === 'accept') {
    return actual.outcome === 'accept' && actual.records === expected.records;
  }
  return actual.outcome === 'reject' && actual.code === expected.code;
}

export class TrialRunner {
  readonly monitor = new TickMonitor();
  private busy = false;

  constructor(private readonly hooks: Hooks, private readonly settleMs: number = DEFAULT_SETTLE_MS) {}

  isBusy(): boolean {
    return this.busy;
  }

  async runOne(id: string): Promise<ResultRecord | null> {
    if (this.busy) {
      return null;
    }
    this.busy = true;
    this.monitor.start();
    try {
      return await this.execute(caseById(id));
    } finally {
      this.monitor.stop();
      this.busy = false;
      this.hooks.status('idle');
    }
  }

  async runAll(): Promise<ResultRecord[]> {
    if (this.busy) {
      return [];
    }
    this.busy = true;
    this.monitor.start();
    const results: ResultRecord[] = [];
    emit({ ev: 'run_all_start', cases: RUN_ORDER.length });
    try {
      for (const id of RUN_ORDER) {
        results.push(await this.execute(caseById(id)));
      }
      emit({ ev: 'run_all_end', matched: results.filter(r => r.match).length, total: results.length });
    } finally {
      this.monitor.stop();
      this.busy = false;
      this.hooks.status('idle');
    }
    return results;
  }

  /** Measures one scenario, then (with every local released) waits so retained memory can be sampled from outside. */
  private async execute(trial: TrialCase): Promise<ResultRecord> {
    const record = await this.measure(trial);
    this.hooks.status(trial.id + ': settling after');
    await sleep(this.settleMs);
    emit({ ev: 'checkpoint', name: trial.id + ':after', hermes: heapSnapshot().stats });
    return record;
  }

  private async measure(trial: TrialCase): Promise<ResultRecord> {
    emit({ ev: 'scenario_start', id: trial.id, group: trial.group, title: trial.title });
    this.hooks.status(trial.id + ': building input');
    await sleep(50);

    // 1. build the synthetic input BEFORE any timing
    const input = trial.build();
    const expected = trial.expected(input);
    const bytes = input.bytes;

    // 2. a settle window so an outside sampler can read process memory with the input built and the decoder idle
    emit({ ev: 'checkpoint', name: trial.id + ':before', inputBytes: bytes.length, hermes: heapSnapshot().stats });
    this.hooks.status(trial.id + ': settling');
    await sleep(this.settleMs);

    // 3. the timed decode
    this.hooks.status(trial.id + ': decoding');
    await sleep(20);
    this.monitor.takeMaxGap();
    const hermesBefore = heapSnapshot();
    let decodeMs = 0;
    let repeat: TimingSummary | undefined;
    let outcome: { cell: DecodedCell | null; actual: ActualOutcome };
    if (trial.repeats === undefined) {
      const t0 = now();
      outcome = decodeOnce(bytes);
      decodeMs = now() - t0;
    } else {
      const durations: number[] = [];
      const samples: Array<Record<string, number>> = [];
      outcome = { cell: null, actual: { outcome: 'accept', records: 0 } };
      let mismatches = 0;
      for (let run = 1; run <= trial.repeats; run += 1) {
        const t0 = now();
        const one = decodeOnce(bytes);
        durations.push(now() - t0);
        if (!matches(expected, one.actual)) {
          mismatches += 1;
        }
        if (run === 1 || run % 10 === 0 || run === trial.repeats) {
          samples.push({ run, ...heapSnapshot().stats });
        }
        if (run === trial.repeats) {
          outcome = one;
        }
        if (run % 5 === 0) {
          await sleep(0); // let the UI and the log breathe; not part of any decoder timing
        }
        if (run % 25 === 0) {
          emit({ ev: 'progress', id: trial.id, run, lastMs: durations[durations.length - 1] });
        }
      }
      decodeMs = durations[0];
      repeat = summarise(durations);
      emit({ ev: 'repeat_samples', id: trial.id, durationsMs: durations.map(d => Math.round(d * 10) / 10), hermesSamples: samples, mismatches });
    }
    const maxBlockMs = this.monitor.takeMaxGap();
    const hermesAfter = heapSnapshot();

    // 4. verification, outside the timed section
    let verify: string | null = null;
    if (expected.outcome === 'accept' && outcome.cell !== null && input.expectation !== undefined) {
      verify = verifyDecoded(outcome.cell, input.expectation);
    }
    const match = matches(expected, outcome.actual) && verify === null;

    const record: ResultRecord = {
      ev: 'result',
      session,
      id: trial.id,
      group: trial.group,
      title: trial.title,
      inputBytes: bytes.length,
      expected,
      actual: outcome.actual,
      match,
      verify,
      decodeMs: Math.round(decodeMs * 100) / 100,
      repeat,
      maxBlockMs: Math.round(maxBlockMs * 10) / 10,
      hermesBefore: hermesBefore.stats,
      hermesAfter: hermesAfter.stats,
      hermesDelta: heapDelta(hermesBefore, hermesAfter),
      withinProvisionalTargets: { decodeMs: decodeMs < PROVISIONAL_TARGETS.decodeMs, maxBlockMs: maxBlockMs < PROVISIONAL_TARGETS.maxBlockMs },
      dev: isDev(),
    };
    emit(record as unknown as Record<string, unknown>);
    this.hooks.result(record);

    return record;
  }
}

export { CASES };
