import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppScreen } from '../../../components/navigation/AppScreen';
import { MapLocationPanel } from '../MapLocationPanel';

/**
 * Map. The worker can ask for their own device position (`MapLocationPanel`); the map is drawn there, loads by itself
 * (the worker opened this tab on purpose) and shows the third-party privacy notice and the attribution. It is a picture only:
 * it never changes a recorded location. No boundaries, task targets or fabricated position, distance or ETA are ever drawn.
 */
export function MapScreen() {
  const { t } = useTranslation();

  return (
    <AppScreen title={t('tabs.map')} bare>
      <MapLocationPanel />
    </AppScreen>
  );
}
