import React from 'react';
import { useTranslation } from 'react-i18next';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppScreen } from '../../../components/navigation/AppScreen';

/**
 * Observation details. Observation records are not available in this version (History says the same), so a record cannot be
 * shown. The screen says that and shows nothing invented, not even the id it was opened with.
 */
export function ObservationDetailsScreen() {
  const { t } = useTranslation();

  return (
    <AppScreen title={t('routes.observationDetails')} back>
      <InlineMessage
        testID="observation-details-unavailable"
        tone="info"
        title={t('observationDetails.unavailableTitle')}
        body={t('observationDetails.unavailableBody')}
      />
    </AppScreen>
  );
}
