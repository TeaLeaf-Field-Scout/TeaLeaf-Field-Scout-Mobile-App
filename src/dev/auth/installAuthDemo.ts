// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see RootNavigator).
import { installDemoAuth } from './demoAuthAdapter';
import { installHarnessAuth } from './harnessAuthAdapter';
import { installDemoRecovery } from './demoRecovery';

/**
 * Registers every development-only simulation with its production port. A
 * production file never imports this one: a debug build loads it through a
 * guarded `require`, so a release bundle contains none of it.
 */
export function installAuthDemo(): void {
  installDemoAuth();
  // Worker IDs of the development harness (dev-user-...) sign in against it; every other ID keeps the demo answer.
  installHarnessAuth();
  installDemoRecovery();
}
