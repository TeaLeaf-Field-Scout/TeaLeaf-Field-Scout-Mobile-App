import React from 'react';
import type { GestureResponderEvent, StyleProp, ViewStyle } from 'react-native';
import { Button } from './Button';

export interface AppButtonProps {
  label: string;
  variant?: 'primary' | 'secondary';
  onPress?: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * @deprecated Compatibility adapter for the Phase 1 button. Use `Button`
 * (Figma Screen Kit) in new code. Kept, full width as before, so existing
 * screens keep working until they are rebuilt in Stage 7; it now renders the
 * Figma button visuals.
 */
export function AppButton({ variant = 'primary', ...rest }: AppButtonProps) {
  return <Button {...rest} variant={variant} fullWidth />;
}
