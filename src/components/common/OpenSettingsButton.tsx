import React from 'react';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../buttons/Button';

/**
 * Opens the phone's settings for this app. Used wherever a permission problem can only be fixed there: the Map tab and the Capture
 * Location step. Opening the system settings must never throw into a screen, so a failure is ignored.
 */
export function openSystemSettings(): void {
  try {
    Linking.openSettings().catch(() => undefined);
  } catch {
    // Opening the system settings must never throw into the screen.
  }
}

export interface OpenSettingsButtonProps {
  testID: string;
  /** Replaces the default action (opening the system settings); a screen passes its own only when it already holds one. */
  onPress?: () => void;
}

/** The "Open settings" button: a secondary, full-width, 48 dp action with the shared label (`map.openSettings`, en/si/ta). */
export function OpenSettingsButton({ testID, onPress = openSystemSettings }: OpenSettingsButtonProps) {
  const { t } = useTranslation();
  return <Button testID={testID} variant="secondary" label={t('map.openSettings')} fullWidth onPress={onPress} />;
}
