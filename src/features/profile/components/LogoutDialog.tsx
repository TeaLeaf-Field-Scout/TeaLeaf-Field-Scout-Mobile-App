import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { borderWidth, colors, elevation, radius, semanticSpacing, spacing } from '../../../theme';
import { useAuthStore } from '../../auth/authStore';
import { canKeepDraftOnSignOut, saveActiveDraftNow } from '../../observations/capture/draftPersistence';
import { discardCaptureSession, resetCaptureSession, useCaptureState } from '../../observations/capture/useCaptureSession';
import { useHasUnsentWork } from '../../sync/localWork';
import type { UnsentCount } from '../profileInfo';
import { unsentLineText } from '../unsentText';

export interface LogoutDialogProps {
  visible: boolean;
  /** Called when the worker chooses "Stay signed in", or presses the scrim or Back. Nothing is signed out. */
  onCancel: () => void;
  /**
   * The unsent-records figure WITH its provenance (sample, saved data, real, or unavailable), or `undefined` when none was
   * given. Only displayed; this dialog reads and deletes no records. An unknown figure leaves the line out (never 0).
   */
  unsent?: UnsentCount;
  testID?: string;
}

/**
 * The "Sign out?" confirmation (Figma 353:12463, dialog 353:12482): a centred
 * card on a scrim with stacked full-width actions, "Sign out" on top and
 * "Stay signed in" below.
 *
 * SIGN OUT = the existing `authStore.signOut()` and nothing else. That action only
 * sets `signedIn` to false in memory: it deletes no draft, observation, file or
 * database, and this dialog adds no storage or clean-up. The root navigator then
 * swaps the signed-in screens for the sign-in flow, so Back cannot return to the app.
 *
 * ACTIVE OBSERVATION WITH THE DATABASE AVAILABLE (DB-2 step 8, ruling D2-3). The observation is kept: "Save as draft & sign out"
 * saves it (the sign-out waits for the commit) and then signs out; it comes back from Drafts after the next sign-in. If the save
 * does not commit (disk full, a failure, no database) the worker stays signed in with a message and nothing is removed.
 * ACTIVE OBSERVATION WITHOUT THE DATABASE (a release build, a locked workspace). Nothing can be saved, so the screen never
 * says "saved": while an in-memory observation exists (nothing is saved as a draft: it would be lost), the dialog warns of
 * that instead. "Continue Observation", the scrim and Back keep the session untouched. "Discard Observation & Sign Out" only moves
 * to a second, explicit confirmation; only that confirmation signs out and then discards the session (`discardCaptureSession`,
 * the same action as the Discard dialog, which also releases its staged photos). No draft is created.
 *
 * Protection: a second press while the first is being handled is ignored (a ref
 * is set at once, before React re-renders), and if the sign-out throws the dialog
 * stays open with a message, still signed in, and the worker can try again.
 */
export function LogoutDialog({ visible, onCancel, unsent, testID = 'logout-dialog' }: LogoutDialogProps) {
  const { t } = useTranslation();
  const signOut = useAuthStore(s => s.signOut);
  const submitting = useRef(false);
  const unsentLine = unsentLineText(t, unsent);
  const [failed, setFailed] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [draftFailed, setDraftFailed] = useState(false);
  const activeObservation = useCaptureState().kind === 'active';
  // Only when real stores are registered: otherwise nothing could be saved and the old "Discard" wording stays.
  const canKeepDraft = activeObservation && canKeepDraftOnSignOut();
  // Task entries and queued submissions live in memory only: signing out deletes them (`features/sync/localWork.ts`).
  const unsentWork = useHasUnsentWork();
  const atRisk = activeObservation || unsentWork;

  // A dialog that is opened again starts clean.
  useEffect(() => {
    if (visible) {
      submitting.current = false;
      setFailed(false);
      setDraftFailed(false);
      setConfirmingDiscard(false);
    }
  }, [visible]);

  const confirm = () => {
    if (submitting.current) {
      return;
    }
    submitting.current = true;
    try {
      signOut();
      // Signed out first: if signing out fails, the observation is still there.
      if (activeObservation) {
        discardCaptureSession();
      }
    } catch {
      submitting.current = false;
      setFailed(true);
    }
  };

  const saveDraftAndSignOut = async () => {
    if (submitting.current) {
      return;
    }
    submitting.current = true;
    setDraftFailed(false);
    try {
      // Nothing is signed out unless the draft is safely saved (or there was nothing to save).
      if (!(await saveActiveDraftNow())) {
        submitting.current = false;
        setDraftFailed(true);
        return;
      }
      signOut();
      resetCaptureSession(); // a reset KEEPS the draft; only the explicit Discard removes one
    } catch {
      submitting.current = false;
      setFailed(true);
    }
  };

  const warnTitle = canKeepDraft
    ? t('localData.signOut.title')
    : activeObservation
    ? t(confirmingDiscard ? 'profile.logoutDiscardTitle' : 'profile.logoutActiveTitle')
    : t(confirmingDiscard ? 'profile.logoutUnsentWorkConfirmTitle' : 'profile.logoutUnsentWorkTitle');
  const warnBody = canKeepDraft
    ? t('localData.signOut.body')
    : activeObservation
    ? t(confirmingDiscard ? 'profile.logoutDiscardBody' : 'profile.logoutActiveBody')
    : t('profile.logoutUnsentWorkBody');
  const keepLabel = activeObservation ? t('profile.logoutContinue') : t('profile.logoutStay');

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onCancel} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root} testID={testID}>
        <Pressable
          testID={`${testID}-scrim`}
          accessibilityRole="button"
          accessibilityLabel={keepLabel}
          onPress={onCancel}
          style={styles.scrim}
        />
        <View accessibilityViewIsModal style={styles.card}>
          <AppText variant="headingSubsection" accessibilityRole="header" testID={`${testID}-title`}>
            {atRisk ? warnTitle : t('profile.logoutTitle')}
          </AppText>
          <View style={styles.text}>
            <AppText variant="bodyDefault" color="secondary" testID={`${testID}-body`}>
              {atRisk ? warnBody : t('profile.logoutBody')}
            </AppText>
            {activeObservation && unsentWork ? (
              <AppText variant="bodyDefault" color="secondary" testID={`${testID}-unsent-work`}>
                {t('profile.logoutUnsentWorkBody')}
              </AppText>
            ) : null}
            {!atRisk && unsentLine !== null ? (
              <AppText variant="bodyDefault" color="secondary" testID={`${testID}-unsent`}>
                {unsentLine}
              </AppText>
            ) : null}
          </View>
          {failed ? (
            <InlineMessage testID={`${testID}-failed`} tone="error" title={t('profile.logoutFailed')} />
          ) : null}
          {draftFailed ? (
            <InlineMessage
              testID={`${testID}-draft-failed`}
              tone="error"
              title={t('localData.signOut.failedTitle')}
              body={t('localData.signOut.failedBody')}
            />
          ) : null}
          {canKeepDraft ? (
            <View style={styles.actions}>
              <Button testID={`${testID}-save-draft`} variant="primary" label={t('localData.signOut.confirm')} fullWidth onPress={saveDraftAndSignOut} />
              <Button testID={`${testID}-cancel`} variant="secondary" label={keepLabel} fullWidth onPress={onCancel} />
            </View>
          ) : atRisk ? (
            <View style={styles.actions}>
              <Button testID={`${testID}-cancel`} variant="primary" label={keepLabel} fullWidth onPress={onCancel} />
              {confirmingDiscard ? (
                <Button testID={`${testID}-confirm`} variant="secondary" label={t('profile.logoutDiscardConfirm')} fullWidth onPress={confirm} />
              ) : (
                <Button
                  testID={`${testID}-discard`}
                  variant="secondary"
                  label={t(activeObservation ? 'profile.logoutDiscard' : 'profile.logoutUnsentWorkDiscard')}
                  fullWidth
                  onPress={() => setConfirmingDiscard(true)}
                />
              )}
            </View>
          ) : (
            <View style={styles.actions}>
              <Button testID={`${testID}-confirm`} variant="primary" label={t('profile.signOut')} fullWidth onPress={confirm} />
              <Button testID={`${testID}-cancel`} variant="secondary" label={t('profile.logoutStay')} fullWidth onPress={onCancel} />
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing[32] },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay.scrim },
  // Figma: 24 dp padding, 16 dp gap, 16 dp radius, 1 dp border, overlay shadow.
  card: {
    gap: semanticSpacing.screenMargin,
    padding: spacing[24],
    borderRadius: radius.dialog,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
    boxShadow: [elevation.overlay],
  },
  text: { gap: spacing[8] },
  actions: { gap: spacing[8] },
});
