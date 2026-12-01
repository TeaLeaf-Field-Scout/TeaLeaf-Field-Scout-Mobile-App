import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/buttons/Button';
import { OpenSettingsButton, openSystemSettings } from '../../components/common/OpenSettingsButton';
import { InlineMessage } from '../../components/feedback/InlineMessage';
import { ResultState } from '../../components/feedback/ResultState';
import { semanticSpacing, spacing } from '../../theme';
import { getCapturePorts } from '../observations/capture/ports';
import type { LocationEvidence, LocationResult } from '../observations/capture/ports';
import { LocationPreviewMap } from '../observations/screens/LocationPreviewMap';
import { MapDetailsCard } from './MapDetailsCard';
import { useFollowMyLocation } from './useFollowMyLocation';

/**
 * The Map tab's device-position part (Figma "Map / Current Location", "Permission Denied", "GPS Unavailable"). The map is
 * `LocationPreviewMap` (provider, gate, attribution, loading/offline/failed states); the position comes from the same
 * `LocationPort` the Capture step uses, so no GPS logic is duplicated here.
 *
 * NO POSITION YET: a short page (the `map` empty state or the problem message) with "Show my location". The position is asked
 * for ONLY when the worker taps it, never on opening the tab.
 * WITH A POSITION: a map that fills the tab (it does not scroll, so panning cannot fight a page scroll), the accuracy circle, a
 * re-centre control, the collapsible details card over the bottom of the map (`MapDetailsCard`, which also holds the settings
 * shortcut for a permission problem) and the short map credit with its ⓘ sheet under the card.
 *
 * THE LAST VALID POSITION IS KEPT. A later attempt that fails (no fix, GPS off, permission lost, following stopped by a problem)
 * never removes it: the map keeps showing it, the card says in words that the update failed, and Retry is there.
 * LIVE (optional): "Follow my location", default OFF, Map tab and foreground only (`useFollowMyLocation`); positions stay in
 * memory. Retry is hidden while following; a problem while following stops it and shows the problem with Retry.
 *
 * Nothing is invented: no position until the device reports one, no markers other than that position, no task targets and no
 * boundaries, and nothing is saved or recorded as evidence. The map can be panned and zoomed but that never changes a position.
 */

/** Failure kinds grouped by what the worker can do about them. */
function problemKey(result: LocationResult): 'permission' | 'gpsOff' | 'noFix' | 'unavailable' | null {
  switch (result.kind) {
    case 'permissionDenied':
    case 'permissionBlocked':
      return 'permission';
    case 'gpsDisabled':
      return 'gpsOff';
    case 'noFix':
    case 'timeout':
    case 'deviceUnavailable':
    case 'failed':
      return 'noFix';
    case 'unavailable':
      return 'unavailable';
    default:
      return null;
  }
}

export function MapLocationPanel() {
  const { t } = useTranslation();
  const [evidence, setEvidence] = useState<LocationEvidence | null>(null);
  const [lowAccuracyReported, setLowAccuracyReported] = useState(false);
  const [problem, setProblem] = useState<LocationResult | null>(null);
  const [busy, setBusy] = useState(false);

  const accept = (result: Extract<LocationResult, { kind: 'located' | 'lowAccuracy' }>) => {
    setEvidence(result.evidence);
    setLowAccuracyReported(result.kind === 'lowAccuracy');
    setProblem(null);
  };

  const follow = useFollowMyLocation({ onPosition: accept, onProblem: setProblem });

  const locate = () => {
    setBusy(true);
    getCapturePorts()
      .location.requestLocation()
      .catch((): LocationResult => ({ kind: 'failed' }))
      .then(result => {
        if (result.kind === 'located' || result.kind === 'lowAccuracy') {
          accept(result);
        } else {
          // A failed attempt never removes a valid position that is already shown.
          setProblem(result);
        }
        setBusy(false);
      });
  };

  const key = problem ? problemKey(problem) : null;
  const needsSettings = key === 'permission';

  if (evidence) {
    return (
      <View style={styles.full}>
        <LocationPreviewMap
          evidence={evidence}
          showNearbyRoad
          fullHeight
          renderOverlay={({ road, maxCardHeight }) => (
            <MapDetailsCard
              evidence={evidence}
              lowAccuracyReported={lowAccuracyReported}
              refreshProblem={key}
              busy={busy}
              following={follow.following}
              canFollow={follow.supported}
              onFollowChange={follow.setFollowing}
              onUpdate={locate}
              road={road}
              maxHeight={maxCardHeight}
              needsSettings={needsSettings}
              onOpenSettings={openSystemSettings}
            />
          )}
        />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.group} keyboardShouldPersistTaps="handled">
      {!key ? (
        // The Map empty state keeps its `map` icon (Batch 5 D5); the text says what to do.
        <ResultState testID="map-ready" tone="success" icon="map" title={t('map.readyTitle')} body={t('map.readyBody')} />
      ) : (
        <InlineMessage
          testID={`map-problem-${key}`}
          tone={key === 'unavailable' ? 'info' : 'warning'}
          title={t(`map.problem.${key}.title`)}
          body={t(`map.problem.${key}.body`)}
        />
      )}
      {needsSettings ? <OpenSettingsButton testID="map-open-settings" /> : null}
      <Button
        testID="map-locate"
        variant="primary"
        icon="locate-fixed"
        label={busy ? t('map.locating') : key ? t('map.locateAgain') : t('map.locate')}
        fullWidth
        disabled={busy}
        onPress={locate}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  group: { gap: semanticSpacing.screenMargin, padding: semanticSpacing.screenMargin },
  full: { flex: 1, gap: spacing[8], padding: spacing[8] },
});
