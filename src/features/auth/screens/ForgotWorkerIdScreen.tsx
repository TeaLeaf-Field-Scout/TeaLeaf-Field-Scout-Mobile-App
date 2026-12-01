import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { TextField } from '../../../components/forms/TextField';
import { AppBar } from '../../../components/navigation/AppBar';
import { useConnectivity } from '../../../services/connectivity';
import { AuthLayout } from '../components/AuthLayout';

export type ForgotWorkerIdStatus = 'idle' | 'sending';

export interface ForgotWorkerIdScreenProps {
  /** `sending` is the Sending presentation state (Figma 353:12326). */
  status?: ForgotWorkerIdStatus;
  /** Pre-fills the field (for example the Worker ID typed on Login). */
  initialWorkerId?: string;
  /**
   * Called with the Worker ID when "Send verification code" is pressed on a
   * non-blank field. Nothing is sent from here: the caller decides what
   * happens next (this milestone only demonstrates the flow).
   */
  onSend: (workerId: string) => void;
  onBackToSignIn: () => void;
  onBack: () => void;
  testID?: string;
}

/**
 * Forgot password, step 1: the Worker ID (Figma 353:12306 default, 353:12316
 * offline, 353:12326 sending).
 *
 * Recovery needs a connection, so while the connectivity port says `offline`
 * the field and "Send verification code" are disabled and cannot act, and the
 * offline banner explains why. It never sends anything, and the text it shows
 * is the same whether or not a Worker ID exists.
 */
export function ForgotWorkerIdScreen({
  status = 'idle',
  initialWorkerId = '',
  onSend,
  onBackToSignIn,
  onBack,
  testID = 'forgot',
}: ForgotWorkerIdScreenProps) {
  const { t } = useTranslation();
  const offline = useConnectivity() === 'offline';
  const sending = status === 'sending';
  const [workerId, setWorkerId] = useState(initialWorkerId);
  const [submitted, setSubmitted] = useState(false);

  const missing = submitted && workerId.trim() === '';

  const send = () => {
    if (offline || sending) {
      return;
    }
    setSubmitted(true);
    if (workerId.trim() === '') {
      return;
    }
    onSend(workerId.trim());
  };

  return (
    <AuthLayout
      testID={testID}
      header={
        <AppBar title={t('auth.forgot.title')} onBack={onBack} backLabel={t('nav.back')} wrapTitle />
      }
      footer={
        sending ? (
          <Button
            testID={`${testID}-send`}
            label={t('auth.forgot.send')}
            fullWidth
            loading
            loadingLabel={t('auth.forgot.sending')}
          />
        ) : (
          <>
            <Button
              testID={`${testID}-send`}
              label={t('auth.forgot.send')}
              fullWidth
              disabled={offline}
              onPress={send}
            />
            <Button
              testID={`${testID}-back-to-sign-in`}
              variant="secondary"
              label={t('auth.forgot.backToSignIn')}
              fullWidth
              onPress={onBackToSignIn}
            />
          </>
        )
      }
    >
      {offline ? (
        <InlineMessage
          testID={`${testID}-offline-banner`}
          tone="offline"
          title={t('auth.forgot.offlineTitle')}
          body={t('auth.forgot.offlineBody')}
        />
      ) : (
        <AppText testID={`${testID}-intro`}>
          {sending ? t('auth.forgot.sendingIntro') : t('auth.forgot.intro')}
        </AppText>
      )}
      <TextField
        testID={`${testID}-worker-id`}
        label={t('auth.login.workerId')}
        required
        requiredLabel={t('auth.common.required')}
        placeholder={t('auth.login.workerIdPlaceholder')}
        value={workerId}
        onChangeText={setWorkerId}
        error={missing ? t('auth.login.workerIdRequired') : undefined}
        disabled={offline}
        readOnly={sending}
        readOnlyLabel={t('auth.forgot.readOnly')}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="send"
        onSubmitEditing={send}
      />
    </AuthLayout>
  );
}
