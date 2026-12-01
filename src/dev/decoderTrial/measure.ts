/**
 * Phase 2E trial harness: measurement helpers.
 *
 * Three kinds of figures are kept apart and never substituted for one another:
 *   1. Hermes / JavaScript heap figures: read here, from `HermesInternal`, when the engine exposes them.
 *   2. Android process memory (PSS, Java heap, native heap, peak RSS): NOT readable from JavaScript. They are sampled from
 *      outside with ADB (see README.md and scripts/sample-memory.sh) and matched to the `checkpoint` log lines by time.
 *   3. Estimates: never produced here.
 * Whatever the engine does not expose is reported as unavailable, not guessed.
 */

type NumberRecord = Record<string, number>;

interface HermesInternalShape {
  getInstrumentedStats?: () => Record<string, unknown>;
  getRuntimeProperties?: () => Record<string, unknown>;
}

declare const HermesInternal: HermesInternalShape | undefined;

export interface HeapSnapshot {
  /** false when the engine exposes nothing usable. */
  available: boolean;
  /** Numeric `getInstrumentedStats()` fields of the Hermes runtime, keyed by their engine names. */
  stats: NumberRecord;
  /** `performance.memory`, if this runtime has it. */
  performanceMemory: NumberRecord | null;
}

/** The engine statistic names this harness cares about (when present). */
const WANTED = ['js_heapSize', 'js_allocatedBytes', 'js_totalAllocatedBytes', 'js_numGCs', 'js_gcCPUTime', 'js_gcTime', 'js_mallocSizeEstimate', 'js_vaSize'];

export function heapSnapshot(): HeapSnapshot {
  const stats: NumberRecord = {};
  let performanceMemory: NumberRecord | null = null;
  try {
    const hermes = typeof HermesInternal === 'undefined' ? undefined : HermesInternal;
    const raw = hermes && hermes.getInstrumentedStats ? hermes.getInstrumentedStats() : null;
    if (raw) {
      for (const key of Object.keys(raw)) {
        const value = raw[key];
        if (typeof value === 'number' && WANTED.indexOf(key) >= 0) {
          stats[key] = value;
        }
      }
    }
  } catch {
    // a missing or failing probe simply means "not available"
  }
  try {
    const memory = (globalThis as unknown as { performance?: { memory?: Record<string, unknown> } }).performance?.memory;
    if (memory) {
      performanceMemory = {};
      for (const key of Object.keys(memory)) {
        const value = memory[key];
        if (typeof value === 'number') {
          performanceMemory[key] = value;
        }
      }
    }
  } catch {
    performanceMemory = null;
  }
  return { available: Object.keys(stats).length > 0 || performanceMemory !== null, stats, performanceMemory };
}

/** The difference between two snapshots for the fields both have (`after - before`). */
export function heapDelta(before: HeapSnapshot, after: HeapSnapshot): NumberRecord {
  const out: NumberRecord = {};
  for (const key of Object.keys(after.stats)) {
    if (typeof before.stats[key] === 'number') {
      out[key] = after.stats[key] - before.stats[key];
    }
  }
  return out;
}

/** What the engine exposes, for the very first log line (so an unavailable heap is stated, not assumed). */
export function engineInfo(): Record<string, unknown> {
  const info: Record<string, unknown> = {};
  try {
    const hermes = typeof HermesInternal === 'undefined' ? undefined : HermesInternal;
    info.hermes = hermes !== undefined;
    info.hasInstrumentedStats = !!(hermes && hermes.getInstrumentedStats);
    if (hermes && hermes.getRuntimeProperties) {
      const props = hermes.getRuntimeProperties();
      const keep: Record<string, unknown> = {};
      for (const key of Object.keys(props)) {
        const value = props[key];
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
          keep[key] = value;
        }
      }
      info.runtimeProperties = keep;
    }
    info.statKeys = heapSnapshot().stats;
    info.hasPerformanceMemory = heapSnapshot().performanceMemory !== null;
    info.hasGc = typeof (globalThis as unknown as { gc?: unknown }).gc === 'function';
  } catch {
    info.error = 'engine probe failed';
  }
  return info;
}

export function now(): number {
  return (globalThis as unknown as { performance: { now(): number } }).performance.now();
}

export interface TimingSummary {
  runs: number;
  firstMs: number;
  minMs: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
}

export function summarise(durations: number[]): TimingSummary {
  const sorted = durations.slice().sort((a, b) => a - b);
  const pick = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1) + 0.5))];
  return { runs: durations.length, firstMs: durations[0], minMs: sorted[0], medianMs: pick(0.5), p95Ms: pick(0.95), maxMs: sorted[sorted.length - 1] };
}

/**
 * Watches the JavaScript thread. A timer is asked to fire every 16 ms; the longest gap between two firings is the longest
 * the JS thread was blocked. A synchronous decode blocks it for its whole duration, by construction.
 */
export class TickMonitor {
  private timer: ReturnType<typeof setInterval> | null = null;
  private last = 0;
  private maxGap = 0;
  ticks = 0;

  start(): void {
    this.last = now();
    this.timer = setInterval(() => {
      const t = now();
      const gap = t - this.last;
      if (gap > this.maxGap) {
        this.maxGap = gap;
      }
      this.last = t;
      this.ticks += 1;
    }, 16);
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** The longest gap since the last call (also counting the time since the last tick), then resets. */
  takeMaxGap(): number {
    const open = now() - this.last;
    const gap = Math.max(this.maxGap, open);
    this.maxGap = 0;
    this.last = now();
    return gap;
  }
}
