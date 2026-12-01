import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { recheckConnectivity, useConnectivity } from '../../../services/connectivity';
import { MAP_PREVIEW_ENABLED, MAP_SLOW_LOAD_MS } from '../../../services/map/mapConfig';
import type { PinPosition } from '../../../services/map/MapPinPicker';
import { colors, spacing } from '../../../theme';
import { assignmentKind } from '../../tasks/assignmentRules';
import { useMyTask } from '../../tasks/useMyTasks';
import { canOfferManualPin } from '../capture/manualPin';
import type { CaptureSession } from '../capture/session';
import { selectManualLocation } from '../capture/useCaptureSession';
import { CaptureMapAttribution, MapErrorBoundary } from './LocationPreviewMap';

/**
 * "Place pin on map", offered ONLY for an Inspection when GPS failed (contract 5.15). The type is checked twice: the
 * assignments source must say this assignment is an Inspection, and the session refuses a pin without an assignment.
 * The pin is saved with source `manual` and no accuracy. Coordinates are never typed.
 */
export function ManualPin({ session }: { session: CaptureSession }) {
  const { t } = useTranslation();
  const { result } = useMyTask(session.assignmentId);
  const [open, setOpen] = useState(false);
  const inspection = result.kind === 'found' && assignmentKind(result.item.task.type) === 'inspection';
  if (!MAP_PREVIEW_ENABLED || !inspection || !canOfferManualPin(session)) {
    return null;
  }
  const evidence = session.locationEvidence;
  return (
    <View testID="capture-manual-pin" style={styles.offer}>
      {evidence ? null : (
        <AppText variant="bodyDefault" color="secondary">
          {t('capture.location.pin.offer')}
        </AppText>
      )}
      <Button
        testID="capture-manual-pin-open"
        variant="secondary"
        icon="map-pin"
        label={t(evidence ? 'capture.location.pin.move' : 'capture.location.pin.place')}
        fullWidth
        onPress={() => setOpen(true)}
      />
      {open ? <PinDialog initial={evidence} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

/** Loads the picker (and MapLibre) only when it is opened. */
function PickerSurface(props: React.ComponentProps<typeof import('../../../services/map/MapPinPicker').MapPinPicker>) {
  const { MapPinPicker } = require('../../../services/map/MapPinPicker') as typeof import('../../../services/map/MapPinPicker');
  return <MapPinPicker {...props} />;
}

function PinDialog({ initial, onClose }: { initial: PinPosition | null; onClose: () => void }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const offline = useConnectivity() === 'offline';
  const [pin, setPin] = useState<PinPosition | null>(initial ? { latitude: initial.latitude, longitude: initial.longitude } : null);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    recheckConnectivity().catch(() => undefined);
    setStatus('loading');
    setAttempt(value => value + 1);
  };
  const unusable = status === 'failed' || (offline && status !== 'loaded');
  // MapLibre reports no failure without a connection, so a map that stays loading gets a Retry (the map is kept).
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (status !== 'loading') {
      return undefined;
    }
    const timer = setTimeout(() => setSlow(true), MAP_SLOW_LOAD_MS);
    return () => clearTimeout(timer);
  }, [status, attempt]);

  return (
    <Modal visible animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View testID="manual-pin-dialog" style={[styles.root, { paddingTop: insets.top + spacing[8], paddingBottom: insets.bottom + spacing[8] }]}>
        <AppText variant="headingSubsection" accessibilityRole="header">
          {t('capture.location.pin.title')}
        </AppText>
        <AppText variant="bodyDefault" testID="manual-pin-instructions">
          {t('capture.location.pin.instructions')}
        </AppText>
        <View style={styles.map}>
          {unusable ? (
            <>
              <InlineMessage
                testID="manual-pin-unavailable"
                tone={offline ? 'offline' : 'warning'}
                title={t('capture.location.map.failedTitle')}
                body={t('capture.location.pin.unavailable')}
              />
              <Button testID="manual-pin-retry" variant="secondary" label={t('capture.location.map.retry')} fullWidth onPress={retry} />
            </>
          ) : (
            <MapErrorBoundary key={attempt} onError={() => setStatus('failed')}>
              <PickerSurface
                pin={pin}
                onPick={setPin}
                onLoaded={() => setStatus('loaded')}
                onFailed={() => setStatus('failed')}
                accessibilityLabel={t('capture.location.pin.mapLabel')}
              />
            </MapErrorBoundary>
          )}
        </View>
        <AppText variant="bodyDefault" testID="manual-pin-state" accessibilityLiveRegion="polite">
          {t(stateKey(unusable, status, slow, pin !== null))}
        </AppText>
        {slow && !unusable ? <Button testID="manual-pin-retry" variant="secondary" label={t('capture.location.map.retry')} fullWidth onPress={retry} /> : null}
        <CaptureMapAttribution />
        <Button
          testID="manual-pin-confirm"
          label={t('capture.location.pin.use')}
          disabled={!pin || unusable || status !== 'loaded'}
          fullWidth
          onPress={() => {
            if (pin) {
              selectManualLocation(pin.latitude, pin.longitude);
            }
            onClose();
          }}
        />
        <Button testID="manual-pin-cancel" variant="secondary" label={t('capture.location.pin.cancel')} fullWidth onPress={onClose} />
      </View>
    </Modal>
  );
}

/** The one line under the map. */
function stateKey(unusable: boolean, status: 'loading' | 'loaded' | 'failed', slow: boolean, placed: boolean): string {
  if (!unusable && status === 'loading') {
    return slow ? 'capture.location.map.slowTitle' : 'capture.location.map.loading';
  }
  return placed && !unusable ? 'capture.location.pin.placed' : 'capture.location.pin.notPlaced';
}

const styles = StyleSheet.create({
  offer: { gap: spacing[8] },
  root: { flex: 1, gap: spacing[8], paddingHorizontal: spacing[16], backgroundColor: colors.background.canvas },
  map: { flex: 1, gap: spacing[8], minHeight: 160 },
});
