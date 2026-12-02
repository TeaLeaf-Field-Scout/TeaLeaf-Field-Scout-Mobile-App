import React from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../../components/feedback/StatusBadge';
import type { RevisionState } from '../revisionState';
import type { CorrectionRequest } from '../types';

/**
 * The status chip of a review request. It reads the request status and the worker's own answer (`RevisionState`):
 *  - Requested and not answered: "Correction Requested" (ruling 4);
 *  - answered, not yet applied: "Revision Submitted" (ruling 3). It is NOT effective and never says Verified;
 *  - applied (the service reported `RevisionApplied`): "A reviewer is checking it." (contract 9.6), a different sentence on purpose;
 *  - withdrawn or superseded: said plainly. Any other status is shown as the raw text the service sent (contract 9.13).
 */
export function CorrectionChip({ correction, state, testID }: { correction: Pick<CorrectionRequest, 'status'>; state: RevisionState; testID?: string }) {
  const { t } = useTranslation();
  const status = correction.status.trim().toLowerCase();
  if (state.kind === 'applied') {
    return <StatusBadge testID={testID} tone="neutral" icon="clock" label={t('corrections.status.applied')} accessibilityLabel={t('corrections.status.applied')} />;
  }
  if (state.kind === 'submitted') {
    return <StatusBadge testID={testID} tone="info" icon="upload-cloud" label={t('corrections.status.submitted')} accessibilityLabel={t('corrections.status.submitted')} />;
  }
  if (status === 'requested') {
    return <StatusBadge testID={testID} tone="warning" icon="alert-triangle" label={t('corrections.status.requested')} accessibilityLabel={t('corrections.status.requested')} />;
  }
  if (status === 'withdrawn' || status === 'superseded') {
    const label = t(`corrections.status.${status}`);
    return <StatusBadge testID={testID} tone="neutral" icon="info" label={label} accessibilityLabel={label} />;
  }
  return <StatusBadge testID={testID} tone="neutral" icon="info" label={correction.status} accessibilityLabel={correction.status} />;
}
