// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see MoreScreen).
import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button } from '../components/buttons/Button';
import type { RootStackParamList } from '../navigation/types';
import { useWorkerPreview } from './workerPreview';

/** The one developer row in More: opens the Developer tools screen. Draws nothing while the worker preview is on. */
export function DevToolsEntry() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const preview = useWorkerPreview();
  if (preview) {
    return null;
  }
  return (
    <Button
      label="Developer tools (debug)"
      variant="tertiary"
      icon="sprout"
      fullWidth
      testID="open-dev-tools"
      onPress={() => navigation.navigate('DevTools')}
    />
  );
}
