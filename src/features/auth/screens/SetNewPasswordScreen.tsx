import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { TextField } from '../../../components/forms/TextField';
import type { TextInputHandle } from '../../../components/forms/TextField';
import { AppBar } from '../../../components/navigation/AppBar';
import { AuthLayout } from '../components/AuthLayout';
import { PasswordRequirements } from '../components/PasswordRequirements';
import { PASSWORD_RULE_IDS, evaluatePasswordRules } from '../passwordRules';

export interface SetNewPasswordScreenProps {
  /**
   * Called when "Reset password" is pressed while all five rules pass and both
   * fields match. NOTHING is reset here and the passwords are not passed on:
   * the caller only moves the demonstration on to the success screen.
   *
   * The caller may return a promise. If it resolves to `false` the reset did not
   * happen: the typed passwords are kept so the worker can try again. Any other
   * result (or no promise) clears both fields, as before.
   */
  onSubmit: () => void | Promise<boolean | void>;
  /**
   * The reset could not be completed because the service was unavailable. Shows the
   * existing "Couldn't reach the service" message above the fields. No retry rule,
   * timer or limit is implied: the worker simply presses Reset password again.
   */
  unavailable?: boolean;
  onBack: () => void;
  testID?: string;
}

/**
 * Forgot password, step 3: "Set new password" (Figma 353:12385 default,
 * 12395 mismatch, 12412 ready).
 *
 * - The Password Requirements checklist shows while the New password field is
 *   focused, while it still has unmet rules, and in the ready state. After a
 *   field loses focus with all rules met but a mismatch, it is hidden (the
 *   mismatch frame).
 * - "Reset password" stays disabled until all five rules pass AND the
 *   confirmation matches. These are UI rules only; Identity/Auth must enforce
 *   the real policy.
 * - Both passwords live only in this component's state and are cleared when it
 *   unmounts or the form is submitted. They are never stored or logged.
 */
export function SetNewPasswordScreen({
  onSubmit,
  onBack,
  unavailable = false,
  testID = 'new-password',
}: SetNewPasswordScreenProps) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [newFocused, setNewFocused] = useState(false);
  const confirmRef = useRef<TextInputHandle>(null);

  const evaluation = evaluatePasswordRules(password);
  const mismatch = confirm !== '' && confirm !== password;
  const ready = evaluation.allMet && confirm !== '' && !mismatch;
  const showChecklist =
    newFocused || ready || (password !== '' && !evaluation.allMet);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const clearFields = () => {
    setPassword('');
    setConfirm('');
  };

  const submit = () => {
    if (!ready) {
      return;
    }
    const result = onSubmit();
    if (result && typeof (result as Promise<boolean | void>).then === 'function') {
      // Wait for the answer: a failed reset keeps what was typed.
      (result as Promise<boolean | void>).then(outcome => {
        if (outcome !== false && mounted.current) {
          clearFields();
        }
      });
    } else {
      clearFields();
    }
  };

  const common = {
    required: true as const,
    requiredLabel: t('auth.common.required'),
    secure: true as const,
    showPasswordLabel: t('auth.common.showPassword'),
    hidePasswordLabel: t('auth.common.hidePassword'),
    autoCapitalize: 'none' as const,
    autoCorrect: false,
    spellCheck: false,
    // Nothing is reset in this milestone, so Android must not offer to save or suggest a
    // password here. When a real Identity reset exists, new-password hints can be reconsidered.
    importantForAutofill: 'no' as const,
    autoComplete: 'off' as const,
    textContentType: 'none' as const,
  };

  return (
    <AuthLayout
      testID={testID}
      header={
        <AppBar
          title={t('auth.newPassword.title')}
          onBack={onBack}
          backLabel={t('nav.back')}
          wrapTitle
        />
      }
      footer={
        <Button
          testID={`${testID}-reset`}
          label={t('auth.newPassword.reset')}
          fullWidth
          disabled={!ready}
          onPress={submit}
        />
      }
    >
      {unavailable ? (
        <InlineMessage
          testID={`${testID}-unavailable`}
          tone="error"
          // The same wording as the verification step's "service unavailable" state.
          title={t('auth.verify.unavailableTitle')}
          body={t('auth.verify.unavailableBody')}
        />
      ) : null}
      <TextField
        {...common}
        testID={`${testID}-new`}
        label={t('auth.newPassword.newPassword')}
        value={password}
        onChangeText={setPassword}
        onFocus={() => setNewFocused(true)}
        onBlur={() => setNewFocused(false)}
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
      />
      {showChecklist ? (
        <PasswordRequirements
          testID={`${testID}-requirements`}
          evaluation={evaluation}
          labels={{
            title: t('auth.newPassword.requirementsTitle'),
            rules: Object.fromEntries(
              PASSWORD_RULE_IDS.map(id => [id, t(`auth.newPassword.rules.${id}`)]),
            ) as Record<(typeof PASSWORD_RULE_IDS)[number], string>,
            progress: t('auth.newPassword.progress', {
              met: evaluation.metCount,
              total: evaluation.total,
            }),
            allMet: t('auth.newPassword.allMet'),
            metLabel: t('auth.newPassword.met'),
            unmetLabel: t('auth.newPassword.unmet'),
          }}
        />
      ) : null}
      <TextField
        {...common}
        ref={confirmRef}
        testID={`${testID}-confirm`}
        label={t('auth.newPassword.confirm')}
        value={confirm}
        onChangeText={setConfirm}
        error={mismatch ? t('auth.newPassword.mismatch') : undefined}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
    </AuthLayout>
  );
}
