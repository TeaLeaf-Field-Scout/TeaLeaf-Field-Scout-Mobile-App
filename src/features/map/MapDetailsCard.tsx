import React, { useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { OpenSettingsButton } from '../../components/common/OpenSettingsButton';
import { AppText } from '../../components/common/AppText';
import { Icon } from '../../components/common/Icon';
import { StatusWord } from '../../components/common/StatusWord';
import type { StatusThreshold } from '../../components/common/StatusWord';
import { InlineMessage } from '../../components/feedback/InlineMessage';
import { Switch } from '../../components/common/Switch';
import { borderWidth, colors, radius, spacing, touchTargetMin } from '../../theme';
import { PROVISIONAL_ACCURACY_LIMITS_METERS, classifyLocationAccuracy } from '../observations/capture/locationAccuracy';
import type { LocationEvidence } from '../observations/capture/ports';
import { placeLanguageOf, usePlaceName } from '../observations/screens/ApproximateLocation';
import { ProfileCard } from '../profile/components/ProfileCard';
import type { ProfileRow } from '../profile/components/ProfileCard';

/**
 * The Map tab's details card, drawn over the bottom of the map (owner rulings 2026-11-23 and the declutter batch 1): a COLLAPSIBLE
 * CARD with an expand/collapse BUTTON (no drag sheet, no new dependency).
 *
 * COLLAPSED: the nearby place name, the accuracy as a WORD, the update button (hidden while following), the expand chevron and the
 * "Follow my location" switch. A failed update says so in words (the last position is kept), and a low or missing accuracy
 * warning stays visible, because a safety message is never hidden.
 * EXPANDED, in this order: the nearby place name, the nearby road (from the map) when there is one, latitude and longitude, the
 * accuracy in metres, the low-accuracy warning (only when it applies), and the settings shortcut for a permission problem.
 *
 * HEIGHT. The card is capped (`maxHeight`, measured from the map area by the parent, never more than that) and everything under
 * the header scrolls INSIDE the card, so at the largest font size and in Sinhala and Tamil it can never grow past the top of the
 * map, over the page header, the title or the status bar.
 *
 * ACCURACY WORDS use the EXISTING provisional bands in `locationAccuracy.ts` (no new threshold is defined here). The exact number
 * is in the expanded details and is read aloud with the word.
 */

export interface MapDetailsCardProps {
  evidence: LocationEvidence;
  /** The source reported this fix as low accuracy (it still is shown, never recorded). */
  lowAccuracyReported: boolean;
  /** A later attempt failed (which problem): the last valid position is kept and this is said in words. */
  refreshProblem: 'permission' | 'gpsOff' | 'noFix' | 'unavailable' | null;
  busy: boolean;
  following: boolean;
  canFollow: boolean;
  onFollowChange(on: boolean): void;
  onUpdate(): void;
  /** The nearest road label drawn on the map, or null. Read by the map, shown here (expanded only). */
  road?: string | null;
  /** The most height the card may take (dp). Left out, it falls back to half the window. */
  maxHeight?: number;
  /** A permission problem: show the shortcut to the system settings. */
  needsSettings?: boolean;
  onOpenSettings?(): void;
}

/** The accuracy bands as words: the existing provisional limits, in ascending order. The words are the caller's (translated). */
export function accuracyThresholds(t: TFunction): readonly StatusThreshold[] {
  return [
    { max: PROVISIONAL_ACCURACY_LIMITS_METERS.excellent, word: t('map.accuracyWords.excellent') },
    { max: PROVISIONAL_ACCURACY_LIMITS_METERS.good, word: t('map.accuracyWords.good') },
    { max: PROVISIONAL_ACCURACY_LIMITS_METERS.fair, word: t('map.accuracyWords.fair') },
    { max: PROVISIONAL_ACCURACY_LIMITS_METERS.poor, word: t('map.accuracyWords.poor') },
  ];
}

export function rowsFor(evidence: LocationEvidence, t: TFunction): ProfileRow[] {
  // Latitude and longitude are shown with 5 decimals (about 1 m): DISPLAY ONLY, the values themselves are never rounded or changed.
  const coordinates: ProfileRow[] = [
    { testID: 'map-latitude', label: t('capture.location.rows.latitude'), value: evidence.latitude.toFixed(5) },
    { testID: 'map-longitude', label: t('capture.location.rows.longitude'), value: evidence.longitude.toFixed(5) },
  ];
  const accuracy: ProfileRow =
    evidence.accuracyMeters !== undefined
      ? {
          testID: 'map-accuracy',
          label: t('capture.location.rows.accuracy'),
          // Android reports a 32-bit float: show at most two decimals (display only).
          value: t('map.accuracyValue', { meters: Number(evidence.accuracyMeters.toFixed(2)) }),
        }
      : { testID: 'map-accuracy', label: t('capture.location.rows.accuracy'), value: t('profile.notAvailable'), unavailable: true };
  return [...coordinates, accuracy];
}

/** The nearby place name for the card header (the same offline gazetteer as the Location step); the existing fallbacks when there is none. */
function PlaceName({ evidence }: { evidence: LocationEvidence }) {
  const { t, i18n } = useTranslation();
  const result = usePlaceName(evidence.latitude, evidence.longitude, placeLanguageOf(i18n.language));
  if (result === null) {
    return (
      <AppText testID="map-place" variant="bodyDefault" color="secondary">
        {t('capture.location.place.loading')}
      </AppText>
    );
  }
  if (result.kind === 'found') {
    const name = result.name.status === 'inRequestedLanguage' ? result.name.text : result.name.latinText;
    return (
      <AppText testID="map-place" variant="headingSubsection">
        {name}
      </AppText>
    );
  }
  return (
    <AppText testID="map-place" variant="bodyDefault" color="secondary">
      {t(result.kind === 'unavailable' ? 'capture.location.place.unavailable' : 'capture.location.place.noNearby')}
    </AppText>
  );
}

export function MapDetailsCard({
  evidence,
  lowAccuracyReported,
  refreshProblem,
  busy,
  following,
  canFollow,
  onFollowChange,
  onUpdate,
  road = null,
  maxHeight,
  needsSettings = false,
  onOpenSettings,
}: MapDetailsCardProps) {
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);

  const accuracyClass = classifyLocationAccuracy(evidence.accuracyMeters);
  const unknownAccuracy = accuracyClass === 'UNKNOWN';
  // The warning shows for fair, poor and very poor (the existing bands) and whenever the source itself said "low accuracy".
  const lowAccuracy = lowAccuracyReported || accuracyClass === 'FAIR' || accuracyClass === 'POOR' || accuracyClass === 'VERY_POOR';
  const cap = maxHeight ?? Math.round(height * 0.5);
  const exact = evidence.accuracyMeters !== undefined ? t('map.accuracyValue', { meters: Number(evidence.accuracyMeters.toFixed(2)) }) : undefined;

  const toggle = () => {
    const next = !expanded;
    setExpanded(next);
    AccessibilityInfo.announceForAccessibility(t(next ? 'map.expandedAnnouncement' : 'map.collapsedAnnouncement'));
  };

  // A safety message is placed once: under the header while collapsed (so it is never hidden), and in its place in the expanded
  // order (after the accuracy in metres) while expanded.
  const warning = lowAccuracy ? (
    <InlineMessage testID="map-low-accuracy" tone="warning" title={t('map.lowAccuracyTitle')} body={t('map.lowAccuracyBody')} />
  ) : unknownAccuracy ? (
    <InlineMessage testID="map-no-accuracy" tone="info" title={t('map.noAccuracyTitle')} body={t('map.noAccuracyBody')} />
  ) : null;
  const settings =
    needsSettings && onOpenSettings ? (
      <OpenSettingsButton testID="map-open-settings" onPress={onOpenSettings} />
    ) : null;

  return (
    <View testID="map-details-card" style={[styles.card, { maxHeight: cap }]}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <PlaceName evidence={evidence} />
          <View style={styles.accuracyLine}>
            <AppText variant="bodySmall" color="secondary">
              {t('map.accuracyLabel')}
            </AppText>
            <StatusWord
              testID="map-summary"
              variant="labelField"
              value={evidence.accuracyMeters}
              thresholds={accuracyThresholds(t)}
              overflowWord={t('map.accuracyWords.veryPoor')}
              unknownWord={t('map.accuracyWords.unknown')}
              detailLabel={exact}
            />
          </View>
        </View>
        {following ? null : (
          <Pressable
            testID="map-update"
            accessibilityRole="button"
            accessibilityLabel={busy ? t('map.locating') : t('map.locateAgain')}
            accessibilityState={{ disabled: busy, busy }}
            disabled={busy}
            onPress={onUpdate}
            style={[styles.iconButton, busy ? styles.disabled : null]}
          >
            <Icon name="refresh-cw" size="lg" color={colors.text.primary} />
          </Pressable>
        )}
        <Pressable
          testID="map-card-toggle"
          accessibilityRole="button"
          accessibilityLabel={expanded ? t('map.collapse') : t('map.expand')}
          accessibilityState={{ expanded }}
          onPress={toggle}
          style={styles.iconButton}
        >
          <View style={expanded ? styles.flipped : undefined}>
            <Icon name="chevron-down" size="lg" color={colors.text.primary} />
          </View>
        </Pressable>
      </View>

      {/* Everything under the header scrolls INSIDE the card, so a tall card (large font, Sinhala, Tamil) never leaves the map. */}
      <ScrollView testID="map-card-scroll" style={styles.scroll} contentContainerStyle={styles.scrollContent} nestedScrollEnabled>
        {refreshProblem ? (
          <InlineMessage
            testID="map-refresh-failed"
            tone="warning"
            title={t('map.refreshFailedTitle')}
            body={`${t(`map.problem.${refreshProblem}.body`)} ${t('map.refreshFailedBody')}`}
          />
        ) : null}
        {expanded ? null : warning}
        {expanded ? null : settings}

        {canFollow ? (
          <View style={styles.followRow}>
            <AppText variant="bodyDefault" style={styles.followLabel}>
              {t('map.follow')}
            </AppText>
            <Switch
              testID="map-follow"
              accessibilityLabel={t('map.follow')}
              accessibilityHint={t('map.followHint')}
              value={following}
              onValueChange={onFollowChange}
              onText={t('switch.on')}
              offText={t('switch.off')}
            />
          </View>
        ) : null}

        {expanded ? (
          <View testID="map-card-body" style={styles.body}>
            {road !== null ? (
              // Read from the road labels the map has drawn near the marker: a label of the MAP, never an address.
              <AppText variant="bodySmall" color="secondary" testID="capture-map-nearby-road">
                {`${t('capture.location.map.nearbyRoad')}: ${road}`}
              </AppText>
            ) : null}
            <ProfileCard testID="map-location-card" title={t('map.yourLocation')} rows={rowsFor(evidence, t)} />
            {warning}
            {settings}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing[8],
    padding: spacing[12],
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
    overflow: 'hidden',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing[4] },
  headerText: { flex: 1, minWidth: 0, gap: spacing[4] },
  // The label and the word share a line and wrap onto two lines at the largest font size.
  accuracyLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing[8] },
  iconButton: { width: touchTargetMin, height: touchTargetMin, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },
  flipped: { transform: [{ rotate: '180deg' }] },
  // Grows with its content but gives height back when the card hits its cap: that is what makes it scroll inside the card.
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollContent: { gap: spacing[8] },
  followRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[8], minHeight: touchTargetMin },
  followLabel: { flex: 1, minWidth: 0 },
  body: { gap: spacing[8] },
});
