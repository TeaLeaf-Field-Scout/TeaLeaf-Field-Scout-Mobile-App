import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import type { InlineMessageTone } from '../../../components/feedback/InlineMessage';
import { TextField } from '../../../components/forms/TextField';
import { AppBar } from '../../../components/navigation/AppBar';
import { AuthLayout } from '../components/AuthLayout';

/** Debug-only "Developer only" wrapper (label, and nothing drawn in the worker preview). Loaded through a guarded `require`; `null` in release. */
const DevOnly = __DEV__
  ? (require('../../../dev/DevOnly') as typeof import('../../../dev/DevOnly')).DevOnly
  : null;

/**
 * The presentation states of the verification step (Figma 353:12335 default,
 * 12345 not accepted, 12355 paused, 12365 resend wait, 12375 service
 * unavailable). They are DEMONSTRATION states chosen by the caller: this
 * screen checks no code, runs no timer, counts no attempts and applies no
 * expiry or limit.
 */
export type VerifyCodeState =
  | 'default'
  | 'notAccepted'
  | 'paused'
  | 'resendWait'
  | 'unavailable';

export interface VerifyCodeScreenProps {
  state?: VerifyCodeState;
  /** Called with the typed code when "Verify code" is pressed on a non-blank field. */
  onVerify: (code: string) => void;
  onResend: () => void;
  /** "Try again" in the service-unavailable state. */
  onTryAgain: () => void;
  onBackToSignIn: () => void;
  onBack: () => void;
  testID?: string;
}

const BANNERS: Partial<
  Record<VerifyCodeState, { tone: InlineMessageTone; title: string; body: string }>
> = {
  notAccepted: {
    tone: 'error',
    title: 'auth.verify.notAcceptedTitle',
    body: 'auth.verify.notAcceptedBody',
  },
  paused: {
    tone: 'warning',
    title: 'auth.verify.pausedTitle',
    body: 'auth.verify.pausedBody',
  },
  resendWait: {
    tone: 'info',
    title: 'auth.verify.waitTitle',
    body: 'auth.verify.waitBody',
  },
  unavailable: {
    tone: 'error',
    title: 'auth.verify.unavailableTitle',
    body: 'auth.verify.unavailableBody',
  },
};

/**
 * Forgot password, step 2: "Verify your email". The typed code is kept in
 * this component only, and it survives every state change so nothing the
 * worker typed is lost (the service-unavailable text promises that).
 */
export function VerifyCodeScreen({
  state = 'default',
  onVerify,
  onResend,
  onTryAgain,
  onBackToSignIn,
  onBack,
  testID = 'verify',
}: VerifyCodeScreenProps) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const paused = state === 'paused';
  const banner = BANNERS[state];
  const blank = submitted && code.trim() === '';

  const fieldError =
    state === 'notAccepted'
      ? t('auth.verify.notAcceptedField')
      : blank
        ? t('auth.verify.codeRequired')
        : undefined;

  const verify = () => {
    if (paused) {
      return;
    }
    setSubmitted(true);
    if (code.trim() === '') {
      return;
    }
    onVerify(code.trim());
  };

  return (
    <AuthLayout
      testID={testID}
      header={
        <AppBar title={t('auth.verify.title')} onBack={onBack} backLabel={t('nav.back')} wrapTitle />
      }
      footer={
        state === 'unavailable' ? (
          <>
            <Button
              testID={`${testID}-try-again`}
              label={t('auth.verify.tryAgain')}
              fullWidth
              onPress={onTryAgain}
            />
            <Button
              testID={`${testID}-back-to-sign-in`}
              variant="secondary"
              label={t('auth.forgot.backToSignIn')}
              fullWidth
              onPress={onBackToSignIn}
            />
          </>
        ) : (
          <>
            <Button
              testID={`${testID}-verify`}
              label={t('auth.verify.verify')}
              fullWidth
              disabled={paused}
              onPress={verify}
            />
            {paused ? (
              <Button
                testID={`${testID}-back-to-sign-in`}
                variant="secondary"
                label={t('auth.forgot.backToSignIn')}
                fullWidth
                onPress={onBackToSignIn}
              />
            ) : (
              <Button
                testID={`${testID}-resend`}
                variant="secondary"
                label={t('auth.verify.resend')}
                fullWidth
                disabled={state === 'resendWait'}
                onPress={onResend}
              />
            )}
          </>
        )
      }
    >
      {banner ? (
        <InlineMessage
          testID={`${testID}-banner`}
          tone={banner.tone}
          title={t(banner.title)}
          body={t(banner.body)}
        />
      ) : (
        <AppText testID={`${testID}-intro`}>{t('auth.verify.intro')}</AppText>
      )}
      <TextField
        testID={`${testID}-code`}
        label={t('auth.verify.code')}
        placeholder={t('auth.verify.codePlaceholder')}
        value={code}
        onChangeText={setCode}
        error={fieldError}
        helper={paused ? t('auth.verify.pausedField') : undefined}
        disabled={paused}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="done"
        onSubmitEditing={verify}
      />
      {/* Only a debug build has the demonstration adapter this describes. Labelled "Developer only"; hidden in the worker preview. */}
      {__DEV__ && DevOnly ? (
        <DevOnly testID={`${testID}-dev-only`}>
          <InlineMessage
            testID={`${testID}-demo-notice`}
            tone="info"
            title={t('auth.verify.demoNotice')}
          />
        </DevOnly>
      ) : null}
    </AuthLayout>
  );
}
