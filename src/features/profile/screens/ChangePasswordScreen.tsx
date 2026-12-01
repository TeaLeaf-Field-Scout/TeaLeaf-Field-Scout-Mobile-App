import React, { useEffect, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { TextField } from '../../../components/forms/TextField';
import type { TextInputHandle } from '../../../components/forms/TextField';
import { AppBar } from '../../../components/navigation/AppBar';
import { AuthLayout } from '../../auth/components/AuthLayout';
import { PasswordRequirements } from '../../auth/components/PasswordRequirements';
import { PASSWORD_RULE_IDS, evaluatePasswordRules } from '../../auth/passwordRules';
import { isPasswordChangeConnected, requestPasswordChange } from '../changePasswordPort';

/** What the last request to the authentication service reported. `null` before any request. */
type Outcome = 'unavailable' | 'currentRejected' | 'changed' | null;

/**
 * Change password (Figma section 14: "Change Password" Default 353:20680, New
 * Password Focused 353:20691, Mismatch 353:20703, Ready 353:20714, Current Password
 * Not Accepted 353:20726, Success 353:20738). Reached from Profile.
 *
 * WHAT IS REAL. Today there is NO password-update service: the port's default
 * adapter answers "unavailable". So the form, the live five-rule checklist, the
 * show/hide controls and the match check all work, but pressing "Update password"
 * can only report that updating is not available. Nothing is sent, nothing is
 * compared with a stored or hardcoded password, and nothing is saved or logged.
 *
 * THE TWO BACKEND-DRIVEN STATES ("Current password not accepted" and "Password
 * updated") are built, but are shown ONLY when the registered adapter reports
 * them. Client-side checks can never know the current password is wrong, and can
 * never confirm an update. They are not reachable until an adapter exists.
 *
 * VALIDATION. "Update password" is disabled until a current password is typed,
 * all five rules pass (the existing `passwordRules.ts`, a UI checklist and not
 * the real policy) and the confirmation matches. All three values live only in
 * this component's state: they are never stored or logged, and are gone when the
 * screen closes. After a successful update the fields are cleared.
 *
 * Not decided (Figma note AUTH-REC-08): whether other sessions end after a
 * password change. Nothing here touches the session or the auth store.
 */
export function ChangePasswordScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [newFocused, setNewFocused] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const nextRef = useRef<TextInputHandle>(null);
  const confirmRef = useRef<TextInputHandle>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const evaluation = evaluatePasswordRules(next);
  const mismatch = confirm !== '' && confirm !== next;
  const ready = current !== '' && evaluation.allMet && confirm !== '' && !mismatch;
  // As on Set new password: the checklist shows while the field is focused, while rules are unmet, and when ready.
  const showChecklist = newFocused || ready || (next !== '' && !evaluation.allMet);
  const connected = isPasswordChangeConnected();

  const goBack = () => navigation.goBack();

  const submit = () => {
    // Invalid forms cannot submit, and a second press while a request is pending is ignored.
    if (!ready || submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    Promise.resolve()
      .then(() => requestPasswordChange(current, next))
      .then(result => result.kind)
      .catch((): Outcome => 'unavailable')
      .then(kind => {
        submittingRef.current = false;
        if (!mounted.current) {
          return;
        }
        setSubmitting(false);
        setOutcome(kind);
        if (kind === 'changed') {
          setCurrent('');
          setNext('');
          setConfirm('');
        }
      });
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
    // Nothing is saved or sent, so Android must not offer to save or suggest a password here.
    importantForAutofill: 'no' as const,
    autoComplete: 'off' as const,
    textContentType: 'none' as const,
  };

  const header = (
    <AppBar title={t('routes.changePassword')} onBack={goBack} backLabel={t('nav.back')} testID="app-bar" wrapTitle />
  );

  if (outcome === 'changed') {
    // Figma "Success". Only reachable when a real adapter reports `changed`.
    return (
      <AuthLayout
        testID="change-password"
        header={header}
        footer={<Button testID="change-password-done" label={t('changePassword.done')} fullWidth onPress={goBack} />}
      >
        <InlineMessage
          testID="change-password-success"
          tone="success"
          title={t('changePassword.successTitle')}
          body={t('changePassword.successBody')}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      testID="change-password"
      header={header}
      footer={
        <Button
          testID="change-password-update"
          label={t('changePassword.update')}
          fullWidth
          disabled={!ready || submitting}
          onPress={submit}
        />
      }
    >
      {outcome === 'currentRejected' ? (
        // Figma "Current Password Not Accepted": only after the service said so.
        <InlineMessage
          testID="change-password-rejected"
          tone="error"
          title={t('changePassword.rejectedTitle')}
          body={t('changePassword.rejectedBody')}
        />
      ) : null}
      {!connected || outcome === 'unavailable' ? (
        <InlineMessage
          testID="change-password-unavailable"
          tone={outcome === 'unavailable' ? 'warning' : 'info'}
          title={t('changePassword.unavailableTitle')}
          body={t('changePassword.unavailableBody')}
        />
      ) : null}
      <TextField
        {...common}
        testID="change-password-current"
        label={t('changePassword.currentPassword')}
        value={current}
        onChangeText={value => {
          setCurrent(value);
          if (outcome === 'currentRejected') {
            setOutcome(null);
          }
        }}
        error={outcome === 'currentRejected' ? t('changePassword.rejectedField') : undefined}
        returnKeyType="next"
        onSubmitEditing={() => nextRef.current?.focus()}
      />
      <TextField
        {...common}
        ref={nextRef}
        testID="change-password-new"
        label={t('auth.newPassword.newPassword')}
        value={next}
        onChangeText={setNext}
        onFocus={() => setNewFocused(true)}
        onBlur={() => setNewFocused(false)}
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
      />
      {showChecklist ? (
        <PasswordRequirements
          testID="change-password-requirements"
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
        testID="change-password-confirm"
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
