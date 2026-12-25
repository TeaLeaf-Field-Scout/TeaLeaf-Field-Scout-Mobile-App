import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { AppBar } from '../../../components/navigation/AppBar';
import { AuthLayout } from '../components/AuthLayout';

/** Debug-only "Developer only" wrapper (label, and nothing drawn in the worker preview). Loaded through a guarded `require`; `null` in release. */
const DevOnly = __DEV__
  ? (require('../../../dev/DevOnly') as typeof import('../../../dev/DevOnly')).DevOnly
  : null;

export interface ResetSuccessScreenProps {
  onBackToSignIn: () => void;
  onBack: () => void;
  testID?: string;
}

/**
 * Forgot password, last step: "Password reset" (Figma 353:12404).
 *
 * PRESENTATION ONLY. Nothing was reset: there is no reset request behind this
 * milestone. The approved Figma text says "Password reset confirmed", so a
 * second message states plainly that this is a demonstration and that no
 * password was changed. That message is an addition to the Figma design and
 * needs the design owner's confirmation.
 */
export function ResetSuccessScreen({
  onBackToSignIn,
  onBack,
  testID = 'reset-success',
}: ResetSuccessScreenProps) {
  const { t } = useTranslation();
  return (
    <AuthLayout
      testID={testID}
      header={
        <AppBar title={t('auth.success.title')} onBack={onBack} backLabel={t('nav.back')} wrapTitle />
      }
      footer={
        <Button
          testID={`${testID}-back-to-sign-in`}
          label={t('auth.forgot.backToSignIn')}
          fullWidth
          onPress={onBackToSignIn}
        />
      }
    >
      <InlineMessage
        testID={`${testID}-banner`}
        tone="success"
        title={t('auth.success.bannerTitle')}
        body={t('auth.success.bannerBody')}
      />
      {/* Only a debug build has the demonstration adapter this describes. Labelled "Developer only"; hidden in the worker preview. */}
      {__DEV__ && DevOnly ? (
        <DevOnly testID={`${testID}-dev-only`}>
          <InlineMessage
            testID={`${testID}-demo-notice`}
            tone="info"
            title={t('auth.success.demoNotice')}
          />
        </DevOnly>
      ) : null}
    </AuthLayout>
  );
}
