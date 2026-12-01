// DEBUG ONLY. Loaded through `require` inside a `__DEV__` check (see MoreScreen).
import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button } from '../components/buttons/Button';
import type { RootStackParamList } from '../navigation/types';

/** Opens the Design Kit. Shown only in debug builds. */
export function DesignKitEntry() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return (
    <Button
      label="Design Kit (debug)"
      variant="tertiary"
      icon="sprout"
      fullWidth
      testID="open-design-kit"
      onPress={() => navigation.navigate('DesignKit')}
    />
  );
}
