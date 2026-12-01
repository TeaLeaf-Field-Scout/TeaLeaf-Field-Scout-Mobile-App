import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { InlineMessage } from '../../../components/feedback/InlineMessage';
import { colors, radius, spacing, textStyle } from '../../../theme';
import { useReducedMotion } from '../../../utils/useReducedMotion';
import { BRAND_LOGO_SOURCE } from '../components/BrandHeader';
import { BrandWordmark, WORDMARK_ON_DARK_ACCENT, WORDMARK_ON_DARK_TEXT } from '../components/BrandWordmark';
import { PhotoBackdrop } from '../components/PhotoBackdrop';

/**
 * DEMONSTRATION TIMING, not a policy: how long the Splash shows before it hands
 * over to the next screen. There is no real initialisation behind it.
 */
export const SPLASH_DEMO_DELAY_MS = 1500;

/** The glossy leaf icon on the Splash (owner decision 2026-11-23). */
const SPLASH_LOGO_SIZE = 104;
const TRACK_WIDTH = 220;
const SEGMENT_WIDTH = 72;

export type SplashStatus = 'loading' | 'error';

export interface SplashScreenProps {
  /** `error` is the initialisation-error presentation state (Figma 353:12059). */
  status?: SplashStatus;
  /**
   * Called once after `transitionDelayMs` while loading. The navigation that
   * moves on to Login is wired later; this screen only reports that it is done.
   */
  onFinished?: () => void;
  /** Called by "Try again" in the error state. */
  onRetry?: () => void;
  transitionDelayMs?: number;
  testID?: string;
}

/** The indeterminate progress segment. It only moves when the system allows animation. */
function LoadingTrack() {
  const reducedMotion = useReducedMotion();
  const x = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reducedMotion !== false) {
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(x, {
        toValue: TRACK_WIDTH - SEGMENT_WIDTH,
        duration: 1200,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, x]);

  return (
    <View testID="splash-progress-track" style={styles.track}>
      <Animated.View style={[styles.segment, { transform: [{ translateX: x }] }]} />
    </View>
  );
}

/**
 * Splash (Figma "Splash / Initial Loading" 353:12040 and "Initialization
 * Error" 353:12059), restyled on 2026-11-23 by owner decision (docs/DEVIATIONS.md): the tea-estate photo under a dark gradient, the
 * brand name, the glossy leaf icon, the welcome message and a loading indicator. Only the background image, the logo and the
 * text colours (white on the dark photo) changed; the content and behaviour did not.
 *
 * The error state replaces the loading indicator with a message and "Try
 * again". Nothing here starts or checks a real initialisation.
 */
export function SplashScreen({
  status = 'loading',
  onFinished,
  onRetry,
  transitionDelayMs = SPLASH_DEMO_DELAY_MS,
  testID = 'splash',
}: SplashScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const finished = useRef(onFinished);
  finished.current = onFinished;

  useEffect(() => {
    if (status !== 'loading') {
      return undefined;
    }
    const timer = setTimeout(() => finished.current?.(), transitionDelayMs);
    return () => clearTimeout(timer);
  }, [status, transitionDelayMs]);

  return (
    <View testID={testID} style={styles.root}>
      {/* The tea-estate photo under a dark gradient (owner decision 2026-11-23): white text stays readable outdoors. */}
      <PhotoBackdrop prefix="splash" scrimOpacity={0.4} topHeight={460} topOpacity={0.6} bottomHeight={300} bottomOpacity={0.85} />

      <View style={[styles.content, { paddingTop: insets.top + spacing[48] }]}>
        <BrandWordmark testID="splash-brand-name" scale={1.1} tone="onDark" />
        <AppText variant="caption" tracking={1} style={styles.tagline}>
          {t('auth.brand.tagline')}
        </AppText>
        <View style={styles.divider} />
        <Image
          testID="splash-logo"
          source={BRAND_LOGO_SOURCE}
          accessible={false}
          importantForAccessibility="no"
          style={styles.logo}
          resizeMode="contain"
          resizeMethod="resize"
        />
        <Text style={styles.greeting} accessibilityRole="header">
          {t('auth.splash.welcome')}
        </Text>
        <AppText variant="bodyLarge" style={styles.message}>
          {t('auth.splash.message')}
        </AppText>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing[48] }]}>
        {status === 'loading' ? (
          <View
            testID="splash-loading"
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={t('auth.splash.loading')}
            style={styles.loading}
          >
            <Icon name="sprout" size="xl" color={colors.text.inverse} />
            <LoadingTrack />
            <AppText variant="bodySmall" style={styles.loadingLabel}>
              {t('auth.splash.loading')}
            </AppText>
          </View>
        ) : (
          <View testID="splash-error" style={styles.error}>
            <InlineMessage
              tone="error"
              title={t('auth.splash.errorTitle')}
              body={t('auth.splash.errorBody')}
            />
            <Button
              testID="splash-retry"
              label={t('auth.splash.retry')}
              fullWidth
              onPress={onRetry}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.brand.forest },
  content: { alignItems: 'center', gap: spacing[12], paddingHorizontal: spacing[24] },
  tagline: { textAlign: 'center', color: WORDMARK_ON_DARK_ACCENT },
  divider: {
    width: 40,
    height: 3,
    borderRadius: radius.full,
    backgroundColor: colors.brand.leaf,
  },
  logo: { width: SPLASH_LOGO_SIZE, height: SPLASH_LOGO_SIZE, marginTop: spacing[8] },
  // Figma: "Welcome!" is 30 dp, between the Display (32) and Heading/Page (24) styles.
  greeting: {
    ...textStyle('display', 'en'),
    fontSize: 30,
    lineHeight: 38,
    color: WORDMARK_ON_DARK_TEXT,
    textAlign: 'center',
  },
  message: { textAlign: 'center', color: WORDMARK_ON_DARK_TEXT },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingHorizontal: spacing[24],
  },
  loading: { alignItems: 'center', gap: spacing[12] },
  track: {
    width: TRACK_WIDTH,
    height: 6,
    borderRadius: radius.full,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  segment: {
    width: SEGMENT_WIDTH,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.brand.leaf,
  },
  loadingLabel: { color: colors.text.inverse },
  error: { alignSelf: 'stretch', gap: spacing[12] },
});
