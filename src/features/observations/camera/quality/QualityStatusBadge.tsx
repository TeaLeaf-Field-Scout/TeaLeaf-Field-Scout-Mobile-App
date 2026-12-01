import React from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../../../components/feedback/StatusBadge';
import { STATUS_ICON, STATUS_TONE, statusLabelKey, statusSpokenKey } from './photoQualityModel';
import type { DisplayStatus } from './photoQualityModel';

/**
 * The result badge of the photo quality screens: an icon AND a text (so a status is never told by colour alone) and one
 * spoken sentence. `subject` (for example "Photo 2") is added to the spoken sentence in a list, where several badges would
 * otherwise sound the same.
 */
export interface QualityStatusBadgeProps {
  status: DisplayStatus;
  subject?: string;
  testID?: string;
}

export function QualityStatusBadge({ status, subject, testID }: QualityStatusBadgeProps) {
  const { t } = useTranslation();
  const spoken = t(statusSpokenKey(status));
  return (
    <StatusBadge
      testID={testID}
      label={t(statusLabelKey(status))}
      icon={STATUS_ICON[status]}
      tone={STATUS_TONE[status]}
      accessibilityLabel={subject ? t('photoQuality.checking.rowLabel', { photo: subject, status: spoken }) : spoken}
    />
  );
}
