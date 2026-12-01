import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../components/buttons/Button';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { MAP_PROVIDER } from '../../../services/map/mapConfig';
import { colors, radius, semanticSpacing, spacing, touchTargetMin } from '../../../theme';
import { useReducedMotion } from '../../../utils/useReducedMotion';

/**
 * The "Map privacy" notice, opened on demand from the compact link below the map (owner decision 2026-11-23: the long
 * paragraph left the screen; the full text is one tap away and just as complete). Its text names the provider and its CDN
 * (read from `MAP_PROVIDER`, so it stays correct if the provider changes) and says what they can see and what is not sent.
 *
 * It is a bottom sheet in the same style as the language sheet: a transparent modal, a dimmed area that closes it, a rounded
 * top and the home-indicator inset. No animation runs while the system asks for reduced motion.
 */

/** The 48 dp touch target of the link (Figma control height). */
const LINK_MIN_HEIGHT = Math.max(touchTargetMin, 48);

/** The compact "ⓘ Map privacy" link under the map. It only opens the sheet: it requests nothing. */
export function MapPrivacyLink({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const label = t('capture.location.map.privacyLink');
  return (
    <Pressable
      testID="capture-map-privacy-link"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={spacing[4]}
      style={styles.link}
    >
      <Icon name="info" size="md" color={colors.text.brand} />
      <AppText variant="bodySmall" color="brand" style={styles.linkText}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function MapPrivacySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const title = t('capture.location.map.privacyLink');
  const close = t('capture.location.map.privacyClose');

  return (
    <Modal
      transparent
      visible={visible}
      animationType={reducedMotion === false ? 'slide' : 'none'}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.root} testID="capture-map-privacy-sheet">
        <Pressable
          testID="capture-map-privacy-sheet-scrim"
          accessibilityRole="button"
          accessibilityLabel={close}
          onPress={onClose}
          style={styles.scrim}
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing[8] }]}>
          <AppText variant="headingSubsection" accessibilityRole="header" testID="capture-map-privacy-sheet-title">
            {title}
          </AppText>
          <AppText variant="bodyDefault" testID="capture-map-privacy">
            {t('capture.location.map.privacy', { provider: MAP_PROVIDER.name, cdn: MAP_PROVIDER.cdn })}
          </AppText>
          <Button testID="capture-map-privacy-close" variant="secondary" label={close} fullWidth onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  link: {
    minHeight: LINK_MIN_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    columnGap: spacing[8],
  },
  linkText: { textDecorationLine: 'underline' },
  root: { flex: 1, justifyContent: 'flex-end' },
  // The dimmed background. Forest at 50 % keeps the screen behind readable (same as the language sheet).
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(33, 70, 34, 0.5)',
  },
  sheet: {
    gap: spacing[12],
    paddingTop: spacing[20],
    paddingHorizontal: semanticSpacing.screenMargin,
    borderTopLeftRadius: radius.dialog,
    borderTopRightRadius: radius.dialog,
    backgroundColor: colors.background.surfaceRaised,
  },
});
