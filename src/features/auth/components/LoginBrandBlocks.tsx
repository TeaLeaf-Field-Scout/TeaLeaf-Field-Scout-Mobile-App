import React from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import type { IconName } from '../../../components/common/Icon';
import { APP_NAME } from '../../../app/config/env';
import { fontFiles, radius, spacing } from '../../../theme';
import { BRAND_LOGO_SOURCE } from './BrandHeader';
import { WORDMARK_ON_DARK_ACCENT, WORDMARK_ON_DARK_TEXT } from './BrandWordmark';
import { useAppStore } from '../../../store';
import { taglineSizes, useLoginMetrics } from './loginMetrics';

/**
 * The brand and marketing blocks of the restyled Login screen (owner decision 2026-11-23, docs/DEVIATIONS.md: an intentional
 * deviation from the Figma Login). They are drawn over the dark photo, so their text is white and the accent is the light leaf green.
 * Nothing here reads the account, the connection or any stored value: it is fixed, translated brand copy.
 */

/** The leaf icon beside the live-text wordmark "TeaLeaf" / "FIELD SCOUT" (the name is fixed text, never translated). */
export function LoginBrandHeader({ testID = 'login-brand' }: { testID?: string }) {
  const m = useLoginMetrics();
  return (
    <View testID={testID} accessible accessibilityRole="header" accessibilityLabel={APP_NAME} style={styles.brandRow}>
      <Image
        testID={`${testID}-logo`}
        source={BRAND_LOGO_SOURCE}
        accessible={false}
        importantForAccessibility="no"
        style={{ width: m.brandIcon, height: m.brandIcon }}
        resizeMode="contain"
        resizeMethod="resize"
      />
      <View testID={`${testID}-wordmark`} importantForAccessibility="no-hide-descendants" style={styles.brandText}>
        <Text maxFontSizeMultiplier={1.3} style={[styles.brandTitle, { fontSize: m.brandTitle.size, lineHeight: m.brandTitle.line }]}>
          <Text style={{ color: WORDMARK_ON_DARK_TEXT }}>Tea</Text>
          <Text style={{ color: WORDMARK_ON_DARK_ACCENT }}>Leaf</Text>
        </Text>
        <Text maxFontSizeMultiplier={1.3} style={[styles.brandSub, { fontSize: m.brandSub.size, lineHeight: m.brandSub.line }]}>
          FIELD SCOUT
        </Text>
      </View>
    </View>
  );
}

/** Eyebrow, headline, short green accent bar and subtitle. */
export function LoginTagline({ testID = 'login-tagline', step = 0 }: { testID?: string; step?: number }) {
  const { t } = useTranslation();
  const z = taglineSizes(step, useLoginMetrics());
  return (
    <View testID={testID} style={[styles.tagline, { gap: z.gap }]}>
      <AppText testID={`${testID}-eyebrow`} variant="caption" tracking={2.5} uppercase style={styles.eyebrow}>
        {t('auth.login.eyebrow')}
      </AppText>
      <AppText testID={`${testID}-headline`} variant="display" color="inverse" accessibilityRole="header" style={[styles.headline, { fontSize: z.headline.size, lineHeight: z.headline.line }]}>
        {t('auth.login.headline')}
      </AppText>
      <View testID={`${testID}-accent`} style={[styles.accentBar, { width: z.accent.width, height: z.accent.height }]} />
      <AppText testID={`${testID}-subtitle`} variant="bodySmall" color="inverse" style={{ fontSize: z.subtitle.size, lineHeight: z.subtitle.line }}>
        {t('auth.login.subtitle')}
      </AppText>
    </View>
  );
}

const FEATURES: ReadonlyArray<{ icon: IconName; key: 'featureObservations' | 'featureDecisions' | 'featureEstates' }> = [
  { icon: 'leaf', key: 'featureObservations' },
  { icon: 'chart-column', key: 'featureDecisions' },
  { icon: 'heart', key: 'featureEstates' },
];

/** The three feature items. At a large text size, or on a very narrow screen, they stack so no label is clipped or squeezed. */
export function LoginFeatures({ testID = 'login-features' }: { testID?: string }) {
  const { t } = useTranslation();
  const { fontScale, width } = useWindowDimensions();
  const m = useLoginMetrics();
  const indic = useAppStore(s => s.language) !== 'en';
  const stacked = fontScale >= 1.3 || width < 340;
  return (
    <View testID={testID} style={stacked ? styles.featuresStacked : styles.features}>
      {FEATURES.map((feature, index) => (
        <React.Fragment key={feature.key}>
          {index > 0 && !stacked ? <View style={styles.featureDivider} /> : null}
          <View testID={`${testID}-${feature.key}`} style={stacked ? styles.featureRow : styles.feature}>
            <View style={[styles.featureIcon, { width: m.tile, height: m.tile }]} accessible={false} importantForAccessibility="no-hide-descendants">
              <Icon name={feature.icon} size={m.featureIcon} color={WORDMARK_ON_DARK_ACCENT} />
            </View>
            <AppText variant="caption" color="inverse" style={[stacked ? styles.featureLabelRow : styles.featureLabel, indic ? styles.indicLine : null]}>
              {t(`auth.login.${feature.key}`)}
            </AppText>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[12] },
  brandText: { gap: 0 },
  brandTitle: { fontFamily: fontFiles.Poppins[600], includeFontPadding: false },
  brandSub: {
    fontFamily: fontFiles.Poppins[500],
    letterSpacing: 3,
    color: WORDMARK_ON_DARK_TEXT,
    includeFontPadding: false,
  },
  tagline: {},
  eyebrow: { color: WORDMARK_ON_DARK_TEXT, opacity: 0.92 },
  headline: { textShadowColor: 'rgba(0,0,0,0.35)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  accentBar: { width: 48, height: 3, borderRadius: radius.full, backgroundColor: WORDMARK_ON_DARK_ACCENT },
  features: { flexDirection: 'row', alignItems: 'flex-start' },
  featuresStacked: { gap: spacing[12] },
  feature: { flex: 1, alignItems: 'center', gap: spacing[4], paddingHorizontal: spacing[4] },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[12] },
  featureDivider: { width: 1, alignSelf: 'stretch', marginVertical: spacing[8], backgroundColor: 'rgba(255,255,255,0.28)' },
  featureIcon: {
    borderRadius: radius.control,
    borderWidth: 1.25,
    borderColor: WORDMARK_ON_DARK_ACCENT,
    backgroundColor: 'rgba(4,18,8,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureLabel: { textAlign: 'center' },
  // Tamil and Sinhala need more line height than Latin so the marks above and below the line are not clipped.
  indicLine: { lineHeight: 20 },
  featureLabelRow: { flex: 1 },
});
