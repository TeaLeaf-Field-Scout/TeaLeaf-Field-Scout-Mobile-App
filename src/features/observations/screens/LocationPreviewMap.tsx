import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { Spinner } from '../../../components/common/Spinner';
import { InfoSheet } from '../../../components/disclosure/InfoSheet';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { recheckConnectivity, useConnectivity } from '../../../services/connectivity';
import { MAP_PREVIEW_ENABLED, MAP_PROVIDER, MAP_SLOW_LOAD_MS } from '../../../services/map/mapConfig';
import { borderWidth, colors, radius, spacing, touchTargetMin } from '../../../theme';
import { isValidLocationEvidence } from '../capture/locationEvidence';
import type { LocationEvidence } from '../capture/ports';
import { MapPrivacyLink, MapPrivacySheet } from './MapPrivacySheet';

/**
 * "Location preview" (F3.3-D2): a compact map showing where the RECORDED location is. It sits
 * under the Approximate Location section and never changes anything above it.
 *
 * - The map is a picture of the evidence, not a source of it. It reads the evidence it is given and
 *   writes nothing: no recorded location, attempt or session state can be changed from here.
 * - Nothing is invented: with no (or invalid) evidence it shows a message, never a default place.
 * - A map that cannot load (no internet, provider unavailable) shows a localized message and a
 *   retry button. It never touches the evidence and never blocks the worker.
 * - The provenance (Device GPS or Manual Selection) is stated in words beside the marker.
 * - MapLibre reports no failure when there is no connection (it keeps retrying), so a map that is
 *   still loading after `MAP_SLOW_LOAD_MS` says it may be unavailable and offers "Try again".
 * - Map tab, after the first full render: panning or zooming into tiles that never arrive leaves a blank view and no event that says
 *   "failed". MapLibre reports every frame as full or not, so a view that stays "not full" for `MAP_SLOW_LOAD_MS` gets the same slow
 *   message with Retry; while offline the "needs an internet connection" message shows at once. Both sit over the map (the tiles that
 *   are there stay visible) and go away by themselves.
 * - The provider's attribution is shown as visible text, read from the one provider configuration object
 *   (`MAP_PROVIDER` in `mapConfig.ts`). The map works only online: nothing is cached for offline use in this
 *   phase, and the UI does not claim otherwise.
 * - A JavaScript error while the map is loaded or drawn (the map module missing, a native module that fails to
 *   start) is caught by `MapErrorBoundary` and shown as the same failure state with "Try again". The map can
 *   therefore never take the Location step down: GPS, the evidence card, the place name and Next stay usable.
 */

/**
 * One tappable credit link. It opens the page in the device's browser ONLY when the user taps it; nothing is opened
 * automatically and the map never requests it. Only an https address is opened, and a failure to open (no browser, no
 * connection) is swallowed: a credit link can never break the step.
 */
function AttributionLink({ label, url, index }: { label: string; url: string; index: number }) {
  const { t } = useTranslation();
  const open = () => {
    if (!/^https:[/][/]/.test(url)) {
      return;
    }
    try {
      Promise.resolve(Linking.openURL(url)).catch(() => undefined);
    } catch {
      // Opening a credit page must never throw into the Location step.
    }
  };
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityHint={t('capture.location.map.attributionLinkHint')}
      onPress={open}
      hitSlop={spacing[4]}
      testID={`capture-map-attribution-link-${index}`}
      style={styles.link}
    >
      <AppText variant="bodySmall" color="brand" style={styles.linkText}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** `slow`: still loading after `MAP_SLOW_LOAD_MS`. The map stays mounted and may still load. */
type MapStatus = 'loading' | 'slow' | 'loaded' | 'failed';

/**
 * Loads `MapPreview` (and with it MapLibre) on demand. It is called only on the path that mounts a
 * map, which the gate below reaches only when `MAP_PREVIEW_ENABLED` is on. With the gate off the
 * module is never required, so MapLibre is not even loaded, let alone initialised.
 */
function loadMapPreview(): typeof import('../../../services/map/MapPreview').MapPreview {
  return (require('../../../services/map/MapPreview') as typeof import('../../../services/map/MapPreview')).MapPreview;
}

/**
 * Catches a JavaScript error thrown while the map is loaded or rendered and reports it as a map failure. It wraps only
 * the map, so nothing outside the map card can be affected. A native crash inside the map view is not a JavaScript
 * error and is outside what this can catch.
 */
export class MapErrorBoundary extends React.Component<{ onError: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Loads the map module and draws the map. It is rendered inside `MapErrorBoundary`, so a load or render error is caught. */
function MapSurface({
  latitude,
  longitude,
  source,
  accuracyMeters,
  interactive,
  fill,
  recenterKey,
  label,
  onLoaded,
  onRendered,
  onFrame,
  onFailed,
  onNearbyRoad,
}: {
  latitude: number;
  longitude: number;
  source: LocationEvidence['source'];
  accuracyMeters?: number;
  interactive: boolean;
  fill: boolean;
  recenterKey: number;
  label: string;
  onLoaded: () => void;
  onRendered?: () => void;
  onFrame?: (fully: boolean) => void;
  onFailed: () => void;
  onNearbyRoad?: (road: string | null) => void;
}) {
  const MapPreview = loadMapPreview();
  return (
    <MapPreview
      latitude={latitude}
      longitude={longitude}
      source={source}
      accuracyMeters={accuracyMeters}
      interactive={interactive}
      fill={fill}
      recenterKey={recenterKey}
      accessibilityLabel={label}
      onLoaded={onLoaded}
      onRendered={onRendered}
      onFrame={onFrame}
      onFailed={onFailed}
      onNearbyRoad={onNearbyRoad}
    />
  );
}

/**
 * THE SAFETY GATE (Phase 2C Stage 0.1). With `MAP_PREVIEW_ENABLED` off this shows a plain "not available yet" notice: no
 * map is mounted, MapLibre is not loaded, no style URL is read and nothing external is requested. It shows no loading
 * indicator and does not look at the evidence, so GPS, the evidence card, the place name and Next are all unaffected. The
 * gate is on only for the pilot sign-off recorded in `mapConfig.ts` and `docs/MAP_SIGNOFF.md`.
 *
 * The map loads by itself as soon as a recorded (valid) location exists, on the Capture step and on the Map tab; with no location
 * there is no map. The worker-facing privacy notice is one tap away ("Map privacy" link under the map, owner decision 2026-11-23).
 * `showNearbyRoad` (the Map tab) adds a "Nearby road (from map)" line read from the tiles already on screen.
 */
export interface LocationPreviewMapProps {
  evidence: LocationEvidence | null;
  showNearbyRoad?: boolean;
  /**
   * The Map tab: a map that fills the height it is given, can be panned and zoomed (the tab does not scroll), and has a re-centre
   * control. The Capture-step preview leaves this off: a small, non-draggable map that cannot trap the page scroll.
   */
  fullHeight?: boolean;
  /** Full height only: drawn over the bottom of the map (the collapsible details card). */
  mapOverlay?: React.ReactNode;
  /**
   * Full height only: like `mapOverlay`, but drawn by a function that receives what only the map knows (the nearest road label, and
   * the most height the card may take so it can never grow past the top of the map). Wins over `mapOverlay` when both are given.
   */
  renderOverlay?: (context: MapOverlayContext) => React.ReactNode;
}

/** What the map tells the card drawn over it (full height only). */
export interface MapOverlayContext {
  /** The nearest road label drawn on the map, or null. */
  road: string | null;
  /** The most height the card may take, from the measured map area; undefined until the map area has been measured. */
  maxCardHeight?: number;
}

/**
 * Space inside the map area that the card must leave free (full height only): the credit row under the card (48 dp + gap), the
 * bottom margin, and the strip at the top where the re-centre button sits. The card is capped to the area minus this, so it can
 * never reach the top of the map, let alone the page header or the status bar.
 */
export const MAP_CARD_RESERVED_HEIGHT = touchTargetMin + spacing[4] + spacing[8] + touchTargetMin + spacing[8] * 2;
const MIN_CARD_HEIGHT = 120;

export function LocationPreviewMap({ evidence, showNearbyRoad = false, fullHeight = false, mapOverlay, renderOverlay }: LocationPreviewMapProps) {
  return MAP_PREVIEW_ENABLED ? (
    <EnabledLocationPreviewMap
      evidence={evidence}
      showNearbyRoad={showNearbyRoad}
      fullHeight={fullHeight}
      mapOverlay={mapOverlay}
      renderOverlay={renderOverlay}
    />
  ) : (
    <MapPreviewDisabled />
  );
}

function MapPreviewDisabled() {
  const { t } = useTranslation();
  return (
    <View testID="capture-map" style={styles.card}>
      <AppText variant="headingCard" accessibilityRole="header" testID="capture-map-title">
        {t('capture.location.map.title')}
      </AppText>
      <Notice testID="capture-map-disabled" text={t('capture.location.map.disabled')} />
    </View>
  );
}

/**
 * The Map tab's credit (full height only): a short "© OpenStreetMap" text that is always on the map, and an ⓘ that opens the full
 * credit in a sheet. The sheet holds the sentence that says what the map shows, the full attribution line (OpenFreeMap,
 * OpenMapTiles, OpenStreetMap data), BOTH credit links, the place-data credit and the Map privacy link: everything is one tap away.
 * It sits under the details card, so the card never hides it. The credit text is read from the one provider configuration.
 */
function MapCredit({ onOpenPrivacy }: { onOpenPrivacy: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <View testID="map-credit" style={styles.credit}>
      <AppText testID="map-credit-text" variant="bodySmall" color="primary" style={styles.creditText}>
        {t('map.creditShort')}
      </AppText>
      <InfoSheet
        testID="map-credit-sheet"
        visible={open}
        onVisibleChange={setOpen}
        title={t('map.creditInfoTitle')}
        triggerLabel={t('map.creditInfoLabel')}
        closeLabel={t('map.creditInfoClose')}
        openAnnouncement={t('map.creditInfoOpened')}
        closeAnnouncement={t('map.creditInfoClosed')}
      >
        <AppText variant="bodyDefault" testID="map-credit-sentence">
          {t('map.creditSentence')}
        </AppText>
        <AppText variant="bodySmall" color="secondary" testID="capture-map-attribution">
          {t('capture.location.map.attribution', { credits: MAP_PROVIDER.attribution.text })}
        </AppText>
        {MAP_PROVIDER.attribution.links?.length ? (
          <View testID="capture-map-attribution-links" style={styles.links}>
            {MAP_PROVIDER.attribution.links.map((link, index) => (
              <AttributionLink key={link.url} label={link.label} url={link.url} index={index} />
            ))}
          </View>
        ) : null}
        <AppText variant="bodySmall" color="secondary" testID="map-place-attribution">
          {t('capture.location.place.attribution')}
        </AppText>
        <MapPrivacyLink
          onPress={() => {
            setOpen(false);
            onOpenPrivacy();
          }}
        />
      </InfoSheet>
    </View>
  );
}

/**
 * Is the view on screen still missing tiles? `stalled` turns true when frames have been "not full" for `MAP_SLOW_LOAD_MS`; one full
 * frame clears it. A new map (`attempt`) starts clean, and a changed connection gives the tiles a fresh wait. Only transitions set
 * state: MapLibre reports a frame many times a second while the worker pans.
 */
function useStalledView(connectivity: string, attempt: number) {
  const [stalled, setStalled] = useState(false);
  const incomplete = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const restart = useCallback(() => {
    clearTimeout(timer.current);
    setStalled(false);
    if (incomplete.current) {
      timer.current = setTimeout(() => setStalled(true), MAP_SLOW_LOAD_MS);
    }
  }, []);
  const onFrame = useCallback(
    (fully: boolean) => {
      const missing = !fully;
      if (incomplete.current !== missing) {
        incomplete.current = missing;
        restart();
      }
    },
    [restart],
  );
  useEffect(() => {
    incomplete.current = false;
    restart();
  }, [attempt, restart]);
  useEffect(restart, [connectivity, restart]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { stalled, onFrame };
}

/** The real preview, reachable only when the gate is on. */
function EnabledLocationPreviewMap({
  evidence,
  showNearbyRoad,
  fullHeight,
  mapOverlay,
  renderOverlay,
}: {
  evidence: LocationEvidence | null;
  showNearbyRoad: boolean;
  fullHeight: boolean;
  mapOverlay?: LocationPreviewMapProps['mapOverlay'];
  renderOverlay?: LocationPreviewMapProps['renderOverlay'];
}) {
  const { t } = useTranslation();
  // The Map tab shows your CURRENT position (nothing is recorded there), so it has its own wording; the Capture step says "recorded".
  const copy = fullHeight ? 'map.tab' : 'capture.location.map';
  const connectivity = useConnectivity();
  const [status, setStatus] = useState<MapStatus>('loading');
  const [privacyOpen, setPrivacyOpen] = useState(false);
  // The nearest road label drawn on the map (Map tab only); null until the map has drawn, or when there is none.
  const [road, setRoad] = useState<string | null>(null);
  // Bumped by "Try again": mounts a fresh map.
  const [attempt, setAttempt] = useState(0);
  const { stalled, onFrame } = useStalledView(connectivity, attempt);
  // Bumped by the re-centre control (full height only): eases the camera back to the marker.
  const [recenterKey, setRecenterKey] = useState(0);
  // The measured height of the map area (full height only): the details card is capped by it, so it can never leave the map.
  const [areaHeight, setAreaHeight] = useState<number | null>(null);

  const latitude = evidence?.latitude;
  const longitude = evidence?.longitude;
  // A NEW recorded location starts a new load. The first run (mount) is skipped: the status already starts as
  // 'loading', and resetting it then would overwrite a failure that `MapErrorBoundary` reported during the first render.
  // A map that is ALREADY showing keeps showing while the position moves (Retry GPS, Follow): the marker, the circle and the camera
  // follow it without a reload. Only a map that is still loading, slow or failed starts a fresh load.
  const shownCoordinates = useRef<string | null>(null);
  const statusRef = useRef<MapStatus>(status);
  statusRef.current = status;
  useEffect(() => {
    const key = `${latitude},${longitude}`;
    if (shownCoordinates.current !== null && shownCoordinates.current !== key) {
      setRoad(null);
      if (statusRef.current !== 'loaded') {
        if (statusRef.current === 'failed') {
          setAttempt(value => value + 1); // the error boundary is held by `attempt`: a new map replaces the failed one
        }
        setStatus('loading');
      }
    }
    shownCoordinates.current = key;
  }, [latitude, longitude]);

  // Whether a map is actually mounted: valid evidence, and not the offline message.
  const mapMounted =
    evidence !== null && isValidLocationEvidence(evidence) && !(connectivity === 'offline' && status !== 'loaded');

  // A map that has not reported "loaded" in time is flagged as possibly unavailable (it is not removed).
  useEffect(() => {
    if (status !== 'loading' || !mapMounted) {
      return undefined;
    }
    const timer = setTimeout(() => setStatus(current => (current === 'loading' ? 'slow' : current)), MAP_SLOW_LOAD_MS);
    return () => clearTimeout(timer);
  }, [status, mapMounted, latitude, longitude, attempt]);

  // With no map on screen (offline, failed) the details card is drawn in the page instead of over the map, so it is never lost.
  const maxCardHeight = areaHeight === null ? undefined : Math.max(MIN_CARD_HEIGHT, areaHeight - MAP_CARD_RESERVED_HEIGHT);
  const overlayNode = fullHeight ? (renderOverlay ? renderOverlay({ road, maxCardHeight }) : mapOverlay ?? null) : null;
  const inFlowOverlay = overlayNode;
  // Capture step only: the marker caption and the nearby road, opened from the title row.
  let mapNotes: React.ReactNode = null;
  let body: React.ReactNode;
  if (evidence === null) {
    body = <Notice testID="capture-map-empty" text={t('capture.location.map.noLocation')} />;
  } else if (!isValidLocationEvidence(evidence)) {
    // Never plotted, never "fixed": an invalid coordinate is refused.
    body = <Notice testID="capture-map-invalid" text={t(`${copy}.invalidLocation`)} />;
  } else if (connectivity === 'offline' && status !== 'loaded') {
    body = fullHeight ? (
      <>
        {/* Map tab, offline: a short message with Retry (re-checks the connection, then reloads). The details card and the credit stay. */}
        <InlineMessage testID="capture-map-offline" tone="offline" title={t('map.tab.offlineTitle')} body={t(`${copy}.offline`)} />
        <Button
          testID="capture-map-retry"
          variant="secondary"
          label={t('capture.location.map.retry')}
          fullWidth
          onPress={async () => {
            await recheckConnectivity();
            setStatus('loading');
            setRoad(null);
            setAttempt(value => value + 1);
          }}
        />
        {inFlowOverlay}
        <MapCredit onOpenPrivacy={() => setPrivacyOpen(true)} />
        <MapPrivacySheet visible={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      </>
    ) : (
      <>
        <Notice testID="capture-map-offline" text={t(`${copy}.offline`)} />
        {inFlowOverlay}
      </>
    );
  } else {
    // Map tab: Retry first re-checks the connection (the port reads the network again), then starts a fresh load. If the phone is still
    // offline the offline message stays. The Capture step keeps its immediate retry.
    const reload = () => {
      setStatus('loading');
      setRoad(null);
      setAttempt(value => value + 1);
    };
    const retry = async () => {
      if (fullHeight) {
        await recheckConnectivity();
      }
      reload();
    };
    // Map tab, a map that has already rendered: Retry while still offline throws nothing away (the tiles on screen stay).
    const retryShownMap = async () => {
      if ((await recheckConnectivity()) !== 'offline') {
        reload();
      }
    };
    // What the box over the Map tab's map says, if anything.
    let notice: 'loading' | 'slow' | 'offline' | null = null;
    if (status === 'loading' || status === 'slow') {
      notice = status;
    } else if (status === 'loaded') {
      notice = connectivity === 'offline' ? 'offline' : stalled ? 'slow' : null;
    }
    // The marker is only claimed while a map is (or is about to be) on screen.
    if (!fullHeight && (status === 'loading' || status === 'loaded')) {
      mapNotes = (
        <InfoSheet
          testID="capture-map-info"
          title={t('capture.location.map.info')}
          triggerLabel={t('capture.location.map.info')}
          closeLabel={t('capture.infoClose')}
        >
          <AppText variant="bodyDefault" testID="capture-map-caption">
            {t(`${copy}.markerCaption`, { source: t(`capture.location.source.${evidence.source}`) })}
          </AppText>
          {showNearbyRoad && status === 'loaded' && road !== null ? (
            // Read from the road labels the map has drawn near the marker: a label of the MAP, never an address.
            <AppText variant="bodyDefault" testID="capture-map-nearby-road">
              {`${t('capture.location.map.nearbyRoad')}: ${road}`}
            </AppText>
          ) : null}
        </InfoSheet>
      );
    }
    body = (
      <>
        {status === 'failed' ? (
          <>
            <InlineMessage
              testID="capture-map-error"
              tone="warning"
              title={t('capture.location.map.failedTitle')}
              body={t(`${copy}.failedBody`)}
            />
            <Button testID="capture-map-retry" variant="secondary" label={t('capture.location.map.retry')} fullWidth onPress={retry} />
            {inFlowOverlay}
            {/* The credit and the privacy link stay reachable while the map fails (a request was attempted). */}
            {fullHeight ? <MapCredit onOpenPrivacy={() => setPrivacyOpen(true)} /> : null}
          </>
        ) : (
          <View
            style={fullHeight ? styles.mapArea : undefined}
            onLayout={fullHeight ? (event: LayoutChangeEvent) => setAreaHeight(Math.round(event.nativeEvent.layout.height)) : undefined}
          >
            <MapErrorBoundary key={attempt} onError={() => setStatus('failed')}>
              <MapSurface
                latitude={evidence.latitude}
                longitude={evidence.longitude}
                source={evidence.source}
                accuracyMeters={evidence.accuracyMeters}
                interactive={fullHeight}
                fill={fullHeight}
                recenterKey={recenterKey}
                label={t(`${copy}.mapLabel`)}
                // The Capture step is "loaded" when the style has loaded. The Map tab waits until the map has RENDERED (tiles drawn): a map whose
                // style loaded but whose tiles never come is not "loaded", so after MAP_SLOW_LOAD_MS the slow message and Retry show.
                onLoaded={fullHeight ? () => undefined : () => setStatus('loaded')}
                onRendered={fullHeight ? () => setStatus('loaded') : undefined}
                onFrame={fullHeight ? onFrame : undefined}
                onFailed={() => setStatus('failed')}
                onNearbyRoad={showNearbyRoad ? setRoad : undefined}
              />
            </MapErrorBoundary>
            {fullHeight ? (
              <>
                {/* Re-centre: eases the camera back to the marker. It moves the VIEW only; the recorded location is never touched. */}
                <Pressable
                  testID="map-recenter"
                  accessibilityRole="button"
                  accessibilityLabel={t('map.recenter')}
                  onPress={() => setRecenterKey(value => value + 1)}
                  style={styles.recenter}
                >
                  <Icon name="locate-fixed" size="lg" color={colors.text.primary} />
                </Pressable>
                {/* The details card, with the credit under it so the card never hides the credit. */}
                <View style={styles.overlay}>
                  {overlayNode}
                  <MapCredit onOpenPrivacy={() => setPrivacyOpen(true)} />
                </View>
                {/* A visible loading state (the first load can take 10-20 s) and the short messages with Retry. Drawn after the card, so
                    the card never covers Retry; a message sits at the top so the position and the tiles that are there stay visible. */}
                {notice !== null ? (
                  <View pointerEvents="box-none" style={[styles.statusOverlay, notice !== 'loading' && styles.statusOverlayTop]}>
                    <View style={styles.statusBox} accessibilityLiveRegion="polite">
                      {notice === 'loading' ? (
                        <>
                          <Spinner size="md" />
                          <AppText variant="bodyDefault" testID="capture-map-loading">
                            {t('capture.location.map.loading')}
                          </AppText>
                          <AppText variant="bodySmall" color="secondary">
                            {t('map.loadingHint')}
                          </AppText>
                        </>
                      ) : (
                        <>
                          {notice === 'offline' ? (
                            <InlineMessage testID="capture-map-offline" tone="offline" title={t('map.tab.offlineTitle')} body={t(`${copy}.offline`)} />
                          ) : (
                            <InlineMessage testID="capture-map-slow" tone="info" title={t('map.tab.slowTitle')} body={t(`${copy}.slowBody`)} />
                          )}
                          <Button
                            testID="capture-map-retry"
                            variant="secondary"
                            label={t('capture.location.map.retry')}
                            fullWidth
                            onPress={status === 'loaded' ? retryShownMap : retry}
                          />
                        </>
                      )}
                    </View>
                  </View>
                ) : null}
              </>
            ) : status === 'loading' ? (
              <AppText variant="bodySmall" color="secondary" style={styles.loading} testID="capture-map-loading">
                {t('capture.location.map.loading')}
              </AppText>
            ) : null}
          </View>
        )}
        {fullHeight ? null : (
          <>
            <MapPrivacyLink onPress={() => setPrivacyOpen(true)} />
            {status === 'slow' ? (
              <>
                <InlineMessage
                  testID="capture-map-slow"
                  tone="info"
                  title={t('capture.location.map.slowTitle')}
                  body={t(`${copy}.slowBody`)}
                />
                <Button testID="capture-map-retry" variant="secondary" label={t('capture.location.map.retry')} fullWidth onPress={retry} />
              </>
            ) : null}
            <AttributionBlock />
          </>
        )}
        <MapPrivacySheet visible={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      </>
    );
  }

  return (
    <View testID="capture-map" style={fullHeight ? [styles.card, styles.cardFull] : styles.card}>
      {fullHeight ? null : (
        <View style={styles.titleRow}>
          <AppText variant="headingCard" accessibilityRole="header" testID="capture-map-title" style={styles.title}>
            {t('capture.location.map.title')}
          </AppText>
          {mapNotes}
        </View>
      )}
      {body}
    </View>
  );
}

/** The provider's credit and its links, as visible text. */
function AttributionBlock() {
  const { t } = useTranslation();
  return (
    <>
      <AppText variant="bodySmall" color="secondary" testID="capture-map-attribution">
        {t('capture.location.map.attribution', { credits: MAP_PROVIDER.attribution.text })}
      </AppText>
      {MAP_PROVIDER.attribution.links?.length ? (
        <View testID="capture-map-attribution-links" style={styles.links}>
          {MAP_PROVIDER.attribution.links.map((link, index) => (
            <AttributionLink key={link.url} label={link.label} url={link.url} index={index} />
          ))}
        </View>
      ) : null}
    </>
  );
}

/** The credit, the links and "Map privacy" for another map of the same provider (the Inspection pin picker). */
export function CaptureMapAttribution() {
  const [privacyOpen, setPrivacyOpen] = useState(false);
  return (
    <>
      <MapPrivacyLink onPress={() => setPrivacyOpen(true)} />
      <AttributionBlock />
      <MapPrivacySheet visible={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </>
  );
}

function Notice({ testID, text }: { testID: string; text: string }) {
  return (
    <AppText variant="bodyDefault" color="secondary" testID={testID}>
      {text}
    </AppText>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing[8],
    padding: spacing[16],
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing[16] },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  title: { flex: 1, minWidth: 0 },
  link: { minHeight: touchTargetMin, justifyContent: 'center' },
  linkText: { textDecorationLine: 'underline' },
  loading: { position: 'absolute', left: spacing[8], top: spacing[8] },
  cardFull: { flex: 1, padding: spacing[8] },
  mapArea: { flex: 1 },
  recenter: {
    position: 'absolute',
    top: spacing[8],
    right: spacing[8],
    width: touchTargetMin,
    height: touchTargetMin,
    borderRadius: radius.full,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: { position: 'absolute', left: spacing[8], right: spacing[8], bottom: spacing[8], gap: spacing[4] },
  // The visible loading / slow state, centred on the map. `box-none` lets a pan reach the map around the box.
  statusOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: spacing[16] },
  // Messages start below the re-centre button.
  statusOverlayTop: { justifyContent: 'flex-start', paddingTop: touchTargetMin + spacing[8] * 2 },
  statusBox: {
    alignItems: 'center',
    gap: spacing[8],
    padding: spacing[16],
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
  // The short credit on the map: a pill with its own background, so it stays legible over any tile colour and in sun glare.
  credit: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTargetMin,
    paddingLeft: spacing[12],
    borderRadius: radius.full,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
  creditText: { flexShrink: 1 },
});
