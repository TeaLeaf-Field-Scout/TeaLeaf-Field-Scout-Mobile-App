import React from 'react';
import { useRoute } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { PlaceholderBanner } from '../../components/common/PlaceholderBanner';
import { AppScreen } from '../../components/navigation/AppScreen';
import { FLOW_ROUTES } from '../routes';
import type { FlowRouteName } from '../routes';

/**
 * The body of every flow route that is not built yet (Milestone 1). It shows
 * the translated route title in the App Bar (with Back) and a visible notice,
 * so a route can be reached and left but never looks finished. A later
 * milestone replaces it, route by route.
 */
export function RoutePlaceholderScreen() {
  const { t } = useTranslation();
  const route = useRoute();
  const key = FLOW_ROUTES[route.name as FlowRouteName];

  return (
    <AppScreen title={key ? t(key) : route.name} back>
      <PlaceholderBanner message={t('placeholder.notice')} />
    </AppScreen>
  );
}
