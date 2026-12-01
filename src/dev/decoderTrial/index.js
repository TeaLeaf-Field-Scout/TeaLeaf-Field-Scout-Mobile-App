/**
 * Phase 2E trial app entry (a separate Metro / Gradle entry; the application's own index.js is not used or changed).
 *
 * The trial app reuses the native shell, whose main component is named "TeaLeafFieldScoutFoundation", so the trial
 * component is registered under that name. It mounts NOTHING of the TeaLeaf application.
 */
import { AppRegistry } from 'react-native';
import { TrialEntry } from './TrialEntry';

AppRegistry.registerComponent('TeaLeafFieldScoutFoundation', () => TrialEntry);
