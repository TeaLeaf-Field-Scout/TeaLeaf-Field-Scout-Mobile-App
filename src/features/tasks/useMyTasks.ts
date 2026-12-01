import { useCallback, useEffect, useState } from 'react';
import { getTasksSource } from './tasksSource';
import type { MyTaskResult, TasksResult } from './types';

/**
 * Reads the signed-in worker's own tasks from the active `TasksSource`.
 * Plain React state: no network, storage or database, and no cache. `reload`
 * asks the source again (used by the error state's retry).
 */
export function useMyTasks(): { result: TasksResult; reload: () => void } {
  const [result, setResult] = useState<TasksResult>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setResult({ kind: 'loading' });
    getTasksSource()
      .listMyTasks()
      .then((next) => {
        if (live) setResult(next);
      })
      .catch(() => {
        if (live) setResult({ kind: 'error' });
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { result, reload };
}

/**
 * Reads ONE of the signed-in worker's own tasks by its id. The id is the only
 * input: there is no way to ask for another worker's Assignment.
 */
export function useMyTask(taskId: string | undefined): { result: MyTaskResult; reload: () => void } {
  const [result, setResult] = useState<MyTaskResult>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    if (!taskId) {
      setResult({ kind: 'notFound' });
      return undefined;
    }
    setResult({ kind: 'loading' });
    getTasksSource()
      .getMyTask(taskId)
      .then((next) => {
        if (live) setResult(next);
      })
      .catch(() => {
        if (live) setResult({ kind: 'error' });
      });
    return () => {
      live = false;
    };
  }, [taskId, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { result, reload };
}
