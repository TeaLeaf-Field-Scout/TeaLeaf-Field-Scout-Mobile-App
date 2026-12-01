import React from 'react';
import { useTranslation } from 'react-i18next';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppScreen } from '../../../components/navigation/AppScreen';
import { useHomeSummary } from '../../home/useHomeSummary';
import { ProfileCard } from '../../profile/components/ProfileCard';
import { scopeFromHome } from '../../profile/profileInfo';

/**
 * My Division (read-only; the route keeps its name `ScopeSelect`). A worker has exactly ONE division, set by a Supervisor or
 * Administrator (PDF v1.9 s2): there is no list, no picker and no way to change it here. The screen says so and shows the division only
 * when the Home data source supplied it. It invents no division.
 */
export function ScopeSelectScreen() {
  const { t } = useTranslation();
  const { result } = useHomeSummary();
  const scope = scopeFromHome(result);

  return (
    <AppScreen title={t('routes.scopeSelect')} back>
      <InlineMessage testID="scope-unavailable" tone="info" title={t('scope.unavailableTitle')} body={t('scope.unavailableBody')} />
      {scope ? (
        <ProfileCard
          testID="scope-current"
          title={t('scope.currentTitle')}
          rows={[
            {
              testID: 'scope-current-value',
              label: t('profile.scope'),
              value: t('home.scopeSummary', { estate: scope.estate, division: scope.division }),
            },
          ]}
        />
      ) : null}
    </AppScreen>
  );
}
