import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { OpenSettingsButton } from '../../../components/common/OpenSettingsButton';
import { statusWordFor } from '../../../components/common/StatusWord';
import { CollapsibleDetails } from '../../../components/disclosure/CollapsibleDetails';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import type { InlineMessageTone } from '../../../components/feedback/InlineMessage';
import { spacing } from '../../../theme';
import { HomeEmptyState } from '../../home/components/HomeEmptyState';
import { accuracyThresholds } from '../../map/MapDetailsCard';
import { ProfileCard } from '../../profile/components/ProfileCard';
import type { ProfileRow } from '../../profile/components/ProfileCard';
import type { LocationEvidence } from '../capture/ports';
import type { CaptureSession, LocationAttemptState } from '../capture/session';
import { accuracyClassOfEvidence } from '../capture/locationPolicy';
import {
  dismissApproximateGuidance,
  isApproximateGuidanceDismissed,
  readLocationPermissionLevel,
  subscribeApproximateGuidance,
} from '../capture/locationPermissionLevel';
import type { LocationPermissionLevel } from '../capture/locationPermissionLevel';
import { acceptLocationCandidate, requestDeviceLocation, useCaptureState } from '../capture/useCaptureSession';
import { ApproximateLocation } from './ApproximateLocation';
import { LocationPreviewMap } from './LocationPreviewMap';
import { ManualPin } from './ManualPin';

/**
 * The Location step content (F3.3-B), shown inside the wizard layout of the
 * `CaptureLocation` route.
 *
 * It shows two INDEPENDENT things, as the session keeps them:
 * - the last valid EVIDENCE (`session.locationEvidence`), or an honest empty state;
 * - the outcome of the LATEST ATTEMPT (`session.location`).
 * A failed or low-accuracy attempt is shown as such WHILE the earlier evidence stays
 * on screen. Nothing is invented: no coordinates, accuracy, time or success is ever
 * shown that the session does not hold, and a missing optional value is left out.
 *
 * SHORT SCREEN. Warnings stay visible above one status line ("Location recorded · Good · Device GPS"); the coordinates,
 * the exact accuracy, the times and the explanation are under "Details".
 *
 * The actions are "get my location" through the `LocationPort` and, while a low-accuracy or
 * unknown-accuracy candidate is pending, "Retry GPS" and "Use this location anyway" (P4). When the permission is denied or blocked
 * the same "Open settings" action as the Map tab is offered (`OpenSettingsButton`: the only place the phone can fix it). For an
 * Inspection whose GPS failed, `ManualPin` offers a pin on the map; no other observation gets one. Nothing here is saved or
 * submitted.
 */

const pad = (value: number, width = 2) => String(value).padStart(width, '0');

/**
 * A time as the worker's local `YYYY-MM-DD HH:mm:ss`, from epoch milliseconds. The project
 * has no shared absolute-time formatter, so this is deliberately locale-neutral (the same
 * digits in English, Sinhala and Tamil, and no dependence on `Intl` support).
 */
export function formatEvidenceTime(epochMillis: number): string {
  const date = new Date(epochMillis);
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

const TONES: Record<LocationAttemptState['kind'], InlineMessageTone> = {
  notInitialized: 'info',
  requesting: 'info',
  located: 'success',
  lowAccuracy: 'warning',
  unavailable: 'info',
  permissionDenied: 'warning',
  permissionBlocked: 'warning',
  gpsDisabled: 'warning',
  noFix: 'warning',
  timeout: 'warning',
  deviceUnavailable: 'warning',
  failed: 'error',
};

/**
 * The recorded location in one line: "Location recorded · Good · Device GPS". The word comes from the existing provisional
 * accuracy bands; a manually selected point has no accuracy and so no word. The exact figures are under "Details".
 */
export function useRecordedLocationLine(evidence: LocationEvidence | null): string {
  const { t } = useTranslation();
  const parts = [t('capture.location.attempt.located.title')];
  if (evidence !== null) {
    if (evidence.source === 'device') {
      parts.push(
        statusWordFor(evidence.accuracyMeters, accuracyThresholds(t), t('map.accuracyWords.unknown'), t('map.accuracyWords.veryPoor')).word,
      );
    }
    parts.push(t(`capture.location.source.${evidence.source}`));
  }
  return parts.join(' · ');
}

/** The outcome of the latest attempt. Every kind has its own wording. */
export function LocationAttemptMessage({ attempt, evidence }: { attempt: LocationAttemptState; evidence: LocationEvidence | null }) {
  const { t } = useTranslation();
  const kind = attempt.kind;
  const hasEvidence = evidence !== null;
  const recordedLine = useRecordedLocationLine(evidence);
  if (kind === 'located') {
    // Its longer sentence is under "Details".
    return <InlineMessage testID="capture-location-attempt-located" tone={TONES.located} title={recordedLine} />;
  }
  // After an attempt that did not produce a location, say that the earlier one is still kept.
  const keptEarlier = hasEvidence && kind !== 'requesting' && kind !== 'notInitialized';
  const body = t(`capture.location.attempt.${kind}.body`);
  return (
    <InlineMessage
      testID={`capture-location-attempt-${kind}`}
      tone={TONES[kind]}
      title={t(`capture.location.attempt.${kind}.title`)}
      body={keptEarlier ? `${body} ${t('capture.location.earlierKept')}` : body}
    />
  );
}

/**
 * A pending low-accuracy or unknown-accuracy CANDIDATE (P4). It is NOT recorded: the worker sees its real values (or
 * "Not available" when the phone gave no accuracy, never 0 m), that it has not replaced any recorded location, and two
 * explicit actions: Retry GPS, and "Use this location anyway" (the only way it becomes the recorded location).
 * Meaning is carried by the icon and the words, never by colour alone.
 */
export function LocationCandidate({ candidate, hasEvidence }: { candidate: LocationEvidence; hasEvidence: boolean }) {
  const { t } = useTranslation();
  const unknown = accuracyClassOfEvidence(candidate) === 'UNKNOWN';
  const notes = [unknown ? t('capture.location.candidate.unknownBody') : t('capture.location.attempt.lowAccuracy.body')];
  if (hasEvidence) {
    notes.push(t('capture.location.candidate.notReplaced'), t('capture.location.earlierKept'));
  }
  const rows: ProfileRow[] = [
    { label: t('capture.location.rows.latitude'), value: String(candidate.latitude), testID: 'capture-location-candidate-latitude' },
    { label: t('capture.location.rows.longitude'), value: String(candidate.longitude), testID: 'capture-location-candidate-longitude' },
    {
      label: t('capture.location.rows.accuracy'),
      value:
        candidate.accuracyMeters !== undefined
          ? t('capture.location.accuracyValue', { meters: Number(candidate.accuracyMeters.toFixed(2)) })
          : t('capture.location.candidate.accuracyUnavailable'),
      testID: 'capture-location-candidate-accuracy',
    },
  ];
  return (
    <>
      <InlineMessage
        testID="capture-location-attempt-lowAccuracy"
        tone="warning"
        title={unknown ? t('capture.location.candidate.unknownTitle') : t('capture.location.attempt.lowAccuracy.title')}
        body={notes.join(' ')}
      />
      <ProfileCard testID="capture-location-candidate" title={t('capture.location.candidate.cardTitle')} rows={rows} />
      <Button
        testID="capture-location-candidate-retry"
        variant="secondary"
        icon="locate-fixed"
        label={t('capture.location.candidate.retry')}
        fullWidth
        onPress={() => {
          requestDeviceLocation().catch(() => {});
        }}
      />
      <Button
        testID="capture-location-candidate-accept"
        variant="tertiary"
        label={t('capture.location.candidate.useAnyway')}
        accessibilityHint={t('capture.location.candidate.useAnywayHint')}
        fullWidth
        onPress={() => {
          acceptLocationCandidate();
        }}
      />
    </>
  );
}

/**
 * The accuracy notice for the RECORDED location (derived from its stored accuracy, never stored): a moderate-accuracy
 * warning for FAIR, a low-accuracy warning when a POOR / VERY_POOR fix was explicitly accepted, and a neutral
 * "not reported" notice for an accepted UNKNOWN fix. EXCELLENT, GOOD and manual selections show nothing.
 */
export function LocationAccuracyNotice({ evidence }: { evidence: LocationEvidence }) {
  const { t } = useTranslation();
  const accuracyClass = accuracyClassOfEvidence(evidence);
  let kind: 'fair' | 'low' | 'unknown' | null = null;
  if (accuracyClass === 'FAIR') {
    kind = 'fair';
  } else if (accuracyClass === 'POOR' || accuracyClass === 'VERY_POOR') {
    kind = 'low';
  } else if (accuracyClass === 'UNKNOWN') {
    kind = 'unknown';
  }
  if (kind === null) {
    return null;
  }
  return (
    <InlineMessage
      testID={`capture-location-accuracy-notice-${kind}`}
      tone={kind === 'unknown' ? 'info' : 'warning'}
      title={t(`capture.location.accuracyNotice.${kind}Title`)}
      body={t(`capture.location.accuracyNotice.${kind}Body`)}
    />
  );
}

/**
 * Guidance shown ONLY while the phone has granted approximate location without precise (P5). Passive and dismissible
 * ("Got it", hidden for the rest of this run of the app): it never asks for or changes a permission, never blocks the
 * step, and does not promise or predict any accuracy ("may be less accurate"). The accuracy of each fix is still
 * classified from the value the device reported. Re-read after each attempt ends, because a permission dialog may have
 * changed the level; reading is a status check only and never prompts.
 */
export function ApproximatePermissionGuidance({ attemptKind }: { attemptKind: LocationAttemptState['kind'] }) {
  const { t } = useTranslation();
  const [level, setLevel] = useState<LocationPermissionLevel>('unknown');
  const dismissed = useSyncExternalStore(subscribeApproximateGuidance, isApproximateGuidanceDismissed, isApproximateGuidanceDismissed);
  useEffect(() => {
    let current = true;
    readLocationPermissionLevel()
      .then(next => {
        if (current) {
          setLevel(next);
        }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [attemptKind]);
  if (level !== 'approximate' || dismissed) {
    return null;
  }
  return (
    <>
      <InlineMessage
        testID="capture-location-approximate-guidance"
        tone="info"
        title={t('capture.location.approximateGuidance.title')}
        body={t('capture.location.approximateGuidance.body')}
      />
      <Button
        testID="capture-location-approximate-guidance-dismiss"
        variant="tertiary"
        label={t('capture.location.approximateGuidance.dismiss')}
        onPress={dismissApproximateGuidance}
      />
    </>
  );
}

/** The last valid evidence, with only the values it actually has. */
export function LocationEvidenceCard({ evidence }: { evidence: LocationEvidence }) {
  const { t } = useTranslation();
  const rows: ProfileRow[] = [
    { label: t('capture.location.rows.source'), value: t(`capture.location.source.${evidence.source}`), testID: 'capture-location-source' },
    { label: t('capture.location.rows.latitude'), value: String(evidence.latitude), testID: 'capture-location-latitude' },
    { label: t('capture.location.rows.longitude'), value: String(evidence.longitude), testID: 'capture-location-longitude' },
  ];
  if (evidence.accuracyMeters !== undefined) {
    rows.push({
      label: t('capture.location.rows.accuracy'),
      // Android reports accuracy as a 32-bit float, which widens to digits like 6.599999904632568: show at most two decimals (display only; the stored value is untouched).
      value: t('capture.location.accuracyValue', { meters: Number(evidence.accuracyMeters.toFixed(2)) }),
      testID: 'capture-location-accuracy',
    });
  }
  rows.push({ label: t('capture.location.rows.obtainedAt'), value: formatEvidenceTime(evidence.obtainedAt), testID: 'capture-location-obtained-at' });
  if (evidence.deviceFixTime !== undefined) {
    rows.push({
      label: t('capture.location.rows.deviceFixTime'),
      value: formatEvidenceTime(evidence.deviceFixTime),
      testID: 'capture-location-device-fix-time',
    });
  }
  return <ProfileCard testID="capture-location-evidence" title={t('capture.location.evidenceTitle')} rows={rows} />;
}

/**
 * The Location step body. Rendered only while a session is in progress.
 *
 * ORDER (top to bottom):
 * 1. the map preview of the recorded location;
 * 2. the "Update my location" button, which uses the one existing GPS request flow;
 * 3. the accuracy warning of the recorded location, when one applies;
 * 4. the outcome of the latest attempt (for a recorded location: the one status line);
 * 5. the approximate nearby place name (offline);
 * 6. "Details": the evidence as the session holds it, and why a location is recorded.
 * With no evidence the map card, the button, the outcome and an honest empty state are shown, then "Details".
 */
export function LocationStepContent({ session }: { session: CaptureSession }) {
  const { t } = useTranslation();
  const attempt = session.location;
  const evidence = session.locationEvidence;
  const busy = attempt.kind === 'requesting';

  return (
    <View style={styles.content}>
      <LocationPreviewMap evidence={evidence} />
      {busy ? (
        <Button
          testID="capture-location-action"
          variant="primary"
          label={t('capture.location.action')}
          loading
          loadingLabel={t('capture.location.actionBusy')}
          fullWidth
        />
      ) : (
        <Button
          testID="capture-location-action"
          variant="primary"
          label={t('capture.location.action')}
          fullWidth
          onPress={() => {
            requestDeviceLocation().catch(() => {});
          }}
        />
      )}
      <ApproximatePermissionGuidance attemptKind={attempt.kind} />
      {evidence !== null ? <LocationAccuracyNotice evidence={evidence} /> : null}
      {attempt.kind === 'lowAccuracy' ? (
        <LocationCandidate candidate={attempt.candidate} hasEvidence={evidence !== null} />
      ) : (
        <LocationAttemptMessage attempt={attempt} evidence={evidence} />
      )}
      {attempt.kind === 'permissionDenied' || attempt.kind === 'permissionBlocked' ? (
        <OpenSettingsButton testID="capture-location-open-settings" />
      ) : null}
      <ManualPin session={session} />
      {evidence !== null ? (
        <ApproximateLocation latitude={evidence.latitude} longitude={evidence.longitude} />
      ) : (
        <HomeEmptyState testID="capture-location-empty" icon="map-pin" title={t('capture.location.emptyTitle')} body={t('capture.location.emptyBody')} />
      )}
      <CollapsibleDetails testID="capture-location-details" label={t('capture.location.details')}>
        {evidence !== null ? (
          <>
            {attempt.kind === 'located' ? (
              <AppText variant="bodyDefault" testID="capture-location-recorded-note">
                {t('capture.location.attempt.located.body')}
              </AppText>
            ) : null}
            <LocationEvidenceCard evidence={evidence} />
          </>
        ) : null}
        <AppText variant="bodyDefault" color="secondary" testID="capture-location-explanation">
          {t('capture.location.explanation')}
        </AppText>
      </CollapsibleDetails>
    </View>
  );
}

/** Reads the session itself, for the route screen. */
export function LocationStepFromSession() {
  const state = useCaptureState();
  return state.kind === 'active' ? <LocationStepContent session={state.session} /> : null;
}

const styles = StyleSheet.create({
  content: { gap: spacing[16] },
});
