import { create } from 'zustand';
import { useAuthStore } from '../auth/authStore';

/**
 * The Task the worker started on this device. IN MEMORY ONLY: it is lost when the app closes (keeping it needs the local
 * database, phase DB-2) and is cleared at sign-out. An Inspection needs no entry here: its observation in progress
 * carries the assignment ID itself.
 */
export const useStartedTask = create<{ taskId?: string }>(() => ({}));

export function markTaskStarted(taskId: string): void {
  useStartedTask.setState({ taskId });
}

export function clearStartedTask(): void {
  useStartedTask.setState({ taskId: undefined });
}

// The next worker to sign in must not inherit it.
useAuthStore.subscribe((state) => {
  if (!state.signedIn) clearStartedTask();
});
