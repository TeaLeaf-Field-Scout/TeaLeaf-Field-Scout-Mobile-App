import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Spinner } from '../../../components/common/Spinner';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { spacing } from '../../../theme';
import type { CaptureService } from '../../../services/api/captureService';
import type { CaptureSession } from '../capture/session';
import type { OutboxSubmitDeps } from './outboxSubmit';
import { useSubmitObservation } from './useSubmitObservation';
import type { SubmitUi } from './submitUi';

/**
 * The real "Submit observation" controller (mobile P0 Submit slice). LOADED ONLY through a `__DEV__ ? require(...) : null` in
 * `CaptureStepScreens.tsx`, because it imports the API layer (`captureService`, `runP0Chain`) and, through them, the PROVISIONAL
 * catalogue mapping: a release bundle contains none of it. It renders nothing itself; it hands the Review layout what to show
 * (`SubmitUi`) through its render function.
 *
 * What the worker sees: a progress line per step (creating, uploading, finalizing, confirming), then either a success view with the
 * observation id, the revision id and the receipt state, or an error sentence chosen by the KIND of the typed failure (never a code,
 * status, token, coordinate, note or path). Failure keeps the session, the photo and the details.
 */
export interface SubmitHostProps {
  session: CaptureSession;
  /** Translated reasons that block Submit now (empty when it may be pressed). */
  blockedReasons: string[];
  /** Done after a CONFIRMED success: the caller discards the session (and with it the staged photo). Never called otherwise. */
  onDone: () => void;
  /** Outbox path: leave to the Capture tab after "Saved on this phone". The observation stays queued; only the in-memory session is dropped. */
  onLeave?: () => void;
  /** Shortcut to Disease & Symptoms. */
  onEdit: () => void;
  /** Tests inject a service; the app uses the shared one. */
  service?: CaptureService;
  /** Tests inject the outbox side; the app uses the registered store and runner (or none: the in-memory chain). */
  outbox?: OutboxSubmitDeps | null;
  children: (ui: SubmitUi) => React.ReactNode;
}

export function SubmitHost({ session, blockedReasons, onDone, onLeave, onEdit, service, outbox, children }: SubmitHostProps) {
  const { t } = useTranslation();
  const { state, submit } = useSubmitObservation(session, service, outbox);
  const running = state.kind === 'running';
  const blocked = blockedReasons.length > 0;

  let body: React.ReactNode;
  let primaryAction: React.ReactNode = null;

  if (state.kind === 'success') {
    body = (
      <View testID="submit-success" style={styles.stack}>
        <InlineMessage tone="success" title={t(state.replay ? 'submit.success.already' : 'submit.success.title')} body={t('submit.success.body')} />
        <View style={styles.rows}>
          <AppText variant="bodySmall" color="secondary">{t('submit.success.observationId')}</AppText>
          <AppText variant="headingSubsection" testID="submit-observation-id" selectable>{state.finalized.observationId}</AppText>
          <AppText variant="bodySmall" color="secondary">{t('submit.success.revisionId')}</AppText>
          <AppText variant="headingSubsection" testID="submit-revision-id" selectable>{state.finalized.revisionId}</AppText>
          <AppText variant="bodySmall" color="secondary">{t('submit.success.status')}</AppText>
          <AppText variant="headingSubsection" testID="submit-receipt-state">
            {t(state.receiptState === 'finalized' ? 'submit.success.finalized' : 'submit.success.other')}
          </AppText>
        </View>
      </View>
    );
    primaryAction = <Button testID="submit-done" label={t('submit.done')} fullWidth onPress={onDone} />;
  } else if (state.kind === 'saved') {
    // Outbox path: the observation is kept on this phone and is sent by itself. The session is left only by this button.
    body = (
      <View testID="submit-saved" style={styles.stack}>
        <InlineMessage tone="offline" title={t('submit.saved.title')} body={t('submit.saved.body')} />
      </View>
    );
    primaryAction = <Button testID="submit-leave" label={t('submit.leave')} fullWidth onPress={onLeave ?? onDone} />;
  } else if (state.kind === 'running') {
    body = (
      <View testID="submit-progress" accessibilityLiveRegion="polite" accessibilityRole="progressbar" style={[styles.stack, styles.progress]}>
        <Spinner size="lg" />
        <AppText variant="headingSubsection" testID="submit-progress-text">{t(`submit.progress.${state.phase}`)}</AppText>
        <AppText variant="bodySmall" color="secondary">{t('submit.progress.keepOpen')}</AppText>
      </View>
    );
    primaryAction = <Button testID="submit-button" label={t('submit.submitting')} fullWidth disabled onPress={() => undefined} />;
  } else {
    const error = state.kind === 'error' ? state.error : null;
    body = (
      <View style={styles.stack}>
        {error ? (
          <View testID="submit-error" style={styles.stack}>
            <InlineMessage tone={error.kind === 'tryAgain' ? 'offline' : 'error'} title={t('submit.error.title')} body={t(error.messageKey)} />
            {error.canEdit ? <Button testID="submit-edit" variant="secondary" label={t('submit.edit')} fullWidth onPress={onEdit} /> : null}
          </View>
        ) : (
          <InlineMessage testID="submit-ready" tone="info" title={t('submit.ready.title')} body={t('submit.ready.body')} />
        )}
        {blocked ? (
          <View testID="submit-blocked" style={styles.stack}>
            <AppText variant="bodyDefault">{t('submit.blockedTitle')}</AppText>
            {blockedReasons.map(reason => (
              <AppText key={reason} variant="bodySmall" color="secondary">{`• ${reason}`}</AppText>
            ))}
          </View>
        ) : null}
      </View>
    );
    const offered = error === null || error.canRetry;
    if (offered) {
      primaryAction = (
        <Button
          testID="submit-button"
          label={error && error.kind !== 'fix' ? t('submit.retry') : t('submit.button')}
          fullWidth
          disabled={blocked}
          onPress={submit}
        />
      );
    }
  }

  return <>{children({ locked: running, hideBack: state.kind === 'success' || state.kind === 'saved', primaryAction, body })}</>;
}

const styles = StyleSheet.create({
  stack: { gap: spacing[12] },
  rows: { gap: spacing[4] },
  progress: { alignItems: 'center', paddingVertical: spacing[16] },
});
