import { useEffect } from 'react';
import { getRememberedWorkerIdPort } from '../../services/preferences/rememberedWorkerId';
import { useAuthStore } from './authStore';

/**
 * Restores the remembered Worker ID once at start-up (AT-03). It only pre-fills the Worker ID field and turns the Remember checkbox on:
 * it never signs anyone in and grants no offline access. It does not block the first screen. A read failure means nothing is restored.
 */
export function useRememberedIdHydration(): void {
  useEffect(() => {
    let cancelled = false;
    getRememberedWorkerIdPort()
      .load()
      .then(id => {
        if (!cancelled && id) {
          useAuthStore.getState().hydrateRememberedWorkerId(id);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
}
