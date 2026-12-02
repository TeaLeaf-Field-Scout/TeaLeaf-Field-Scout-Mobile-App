import { useCallback, useEffect, useState } from 'react';
import { getCorrectionsPort, useCorrectionsVersion } from './correctionsPort';
import type { CorrectionGetResult, CorrectionListResult } from './types';

/** Reads every review request through the active port. Plain React state, no cache; it reads again when the port reports a change or on `reload`. */
export function useCorrections(): { result: CorrectionListResult | { kind: 'loading' }; reload: () => void } {
  const [result, setResult] = useState<CorrectionListResult | { kind: 'loading' }>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const changed = useCorrectionsVersion();

  useEffect(() => {
    let live = true;
    getCorrectionsPort()
      .list()
      .then(next => {
        if (live) setResult(next);
      })
      .catch(() => {
        if (live) setResult({ kind: 'error' });
      });
    return () => {
      live = false;
    };
  }, [attempt, changed]);

  const reload = useCallback(() => {
    setResult({ kind: 'loading' });
    setAttempt(n => n + 1);
  }, []);
  return { result, reload };
}

/** Reads ONE review request by id. The id is the only input. */
export function useCorrection(id: string | undefined): { result: CorrectionGetResult | { kind: 'loading' }; reload: () => void } {
  const [result, setResult] = useState<CorrectionGetResult | { kind: 'loading' }>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const changed = useCorrectionsVersion();

  useEffect(() => {
    let live = true;
    if (!id) {
      setResult({ kind: 'notFound' });
      return undefined;
    }
    getCorrectionsPort()
      .get(id)
      .then(next => {
        if (live) setResult(next);
      })
      .catch(() => {
        if (live) setResult({ kind: 'error' });
      });
    return () => {
      live = false;
    };
  }, [id, attempt, changed]);

  const reload = useCallback(() => {
    setResult({ kind: 'loading' });
    setAttempt(n => n + 1);
  }, []);
  return { result, reload };
}
