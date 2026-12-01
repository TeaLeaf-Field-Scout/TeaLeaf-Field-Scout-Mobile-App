import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { InfoSheet } from '../../../components/disclosure/InfoSheet';
import { borderWidth, colors, radius, spacing } from '../../../theme';
import { getPlaceNamePort } from '../place/placeName';
import type { PlaceLanguage, PlaceNameResult } from '../place/placeName';

/**
 * "Approximate location" (F3.3-D1): the nearest known populated place to the RECORDED
 * coordinates, from the bundled offline gazetteer. It sits under the Recorded Location card and
 * never changes it.
 *
 * - It is display-only. A lookup that is slow, empty or failed changes nothing about the
 *   evidence and never blocks the worker.
 * - It is worded as an approximate NEARBY place, never as an address or the worker's town.
 * - It follows the app language. When the data has no name in that language, it says so and shows
 *   the Latin-script name labelled as such: nothing is translated, guessed or substituted silently.
 * - The distance to the matched place is not shown: place points are not exact.
 */

export const placeLanguageOf = (language: string | undefined): PlaceLanguage =>
  language?.startsWith('si') ? 'si' : language?.startsWith('ta') ? 'ta' : 'en';

/** `null` while the lookup is running. Re-runs when the coordinates or the language change. */
export function usePlaceName(latitude: number, longitude: number, language: PlaceLanguage): PlaceNameResult | null {
  const [state, setState] = useState<{ key: string; result: PlaceNameResult } | null>(null);
  const key = `${latitude},${longitude},${language}`;
  useEffect(() => {
    let live = true;
    const current = `${latitude},${longitude},${language}`;
    getPlaceNamePort()
      .lookup({ latitude, longitude, language })
      .then(result => {
        if (live) setState({ key: current, result });
      })
      .catch(() => {
        if (live) setState({ key: current, result: { kind: 'unavailable' } });
      });
    return () => {
      live = false;
    };
  }, [latitude, longitude, language]);
  return state !== null && state.key === key ? state.result : null;
}

export interface ApproximateLocationProps {
  latitude: number;
  longitude: number;
}

export function ApproximateLocation({ latitude, longitude }: ApproximateLocationProps) {
  const { t, i18n } = useTranslation();
  const language = placeLanguageOf(i18n.language);
  const result = usePlaceName(latitude, longitude, language);

  let body: React.ReactNode;
  if (result === null) {
    body = (
      <AppText variant="bodyDefault" color="secondary" testID="capture-place-loading">
        {t('capture.location.place.loading')}
      </AppText>
    );
  } else if (result.kind === 'found') {
    const { name, area } = result;
    body = (
      <>
        {name.status === 'inRequestedLanguage' ? (
          <AppText variant="headingSubsection" testID="capture-place-name">
            {name.text}
          </AppText>
        ) : (
          <>
            <AppText variant="bodyDefault" color="secondary" testID="capture-place-language-unavailable">
              {t('capture.location.place.noNativeName', { language: t(`languages.${name.requestedLanguage}`) })}
            </AppText>
            <AppText variant="bodySmall" color="secondary" testID="capture-place-latin-label">
              {t('capture.location.place.latinNameLabel')}
            </AppText>
            <AppText variant="headingSubsection" testID="capture-place-name">
              {name.latinText}
            </AppText>
          </>
        )}
        {area.status === 'available' && (area.district || area.province) ? (
          <AppText variant="bodySmall" color="secondary" testID="capture-place-area">
            {[area.district, area.province].filter(Boolean).join(', ')}
          </AppText>
        ) : null}
      </>
    );
  } else if (result.kind === 'noNearbyPlace') {
    body = (
      <AppText variant="bodyDefault" color="secondary" testID="capture-place-none">
        {t('capture.location.place.noNearby')}
      </AppText>
    );
  } else {
    // 'unavailable' and 'invalidCoordinates': the name cannot be found; the evidence is untouched.
    body = (
      <AppText variant="bodyDefault" color="secondary" testID="capture-place-unavailable">
        {t('capture.location.place.unavailable')}
      </AppText>
    );
  }

  return (
    <View testID="capture-place" style={styles.card}>
      <View style={styles.titleRow}>
        <Icon name="map-pin" size="md" color={colors.text.brand} testID="capture-place-icon" />
        <AppText variant="headingCard" accessibilityRole="header" testID="capture-place-title" style={styles.title}>
          {t('capture.location.place.title')}
        </AppText>
        <InfoSheet
          testID="capture-place-info"
          title={t('capture.location.placeInfo')}
          triggerLabel={t('capture.location.placeInfo')}
          closeLabel={t('capture.infoClose')}
        >
          <AppText variant="bodyDefault" testID="capture-place-explanation">
            {t('capture.location.place.explanation')}
          </AppText>
        </InfoSheet>
      </View>
      {body}
      <AppText variant="bodySmall" color="secondary" testID="capture-place-attribution">
        {t('capture.location.place.attribution')}
      </AppText>
    </View>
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  title: { flex: 1, minWidth: 0 },
});
