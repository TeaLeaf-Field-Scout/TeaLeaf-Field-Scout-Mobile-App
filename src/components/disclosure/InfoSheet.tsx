import React, { useCallback, useState } from 'react';
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, semanticSpacing, spacing, touchTargetMin } from '../../theme';
import { useReducedMotion } from '../../utils/useReducedMotion';
import { Button } from '../buttons/Button';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';

/**
 * A small "ⓘ" button that opens a bottom sheet with the longer explanation, so the screen itself stays short.
 *
 * GENERIC. It knows nothing about maps, locations or any feature: the caller supplies already-translated text and the content.
 * The sheet follows the same pattern as the language and Map privacy sheets: a transparent modal, a dimmed area that closes it,
 * a rounded top, the home-indicator inset, and no animation while the system asks for reduced motion.
 *
 * ACCESSIBILITY
 * - The ⓘ is a 48 dp button (`touchTargetMin`) named `triggerLabel`; its `expanded` state follows the sheet.
 * - Opening and closing are announced (`openAnnouncement` / `closeAnnouncement`, when given).
 * - The sheet is a modal view; its title is a header; the dimmed area and the Close button both close it.
 * - The Android back button closes it (`onRequestClose`).
 * - The content scrolls INSIDE the sheet and the sheet never takes more than `SHEET_MAX_HEIGHT_RATIO` of the window height, so the
 *   title and the Close button stay on screen at the largest font size.
 * - Text uses `AppText`, so Sinhala and Tamil get no letter spacing and no case transform.
 *
 * It is uncontrolled by default. Give `visible` and `onVisibleChange` to control it (for example to open it from elsewhere).
 */

export const SHEET_MAX_HEIGHT_RATIO = 0.85;

export interface InfoSheetProps {
  /** The sheet heading. Already translated. */
  title: string;
  /** Spoken name of the ⓘ button. Already translated. */
  triggerLabel: string;
  /** Text of the Close button, also the spoken name of the dimmed area. Already translated. */
  closeLabel: string;
  /** Announced when the sheet opens (optional). Already translated. */
  openAnnouncement?: string;
  /** Announced when the sheet closes (optional). Already translated. */
  closeAnnouncement?: string;
  /** The sheet body. It scrolls when it is taller than the space. */
  children: React.ReactNode;
  /** Controlled visibility. Leave out to let the component keep its own state. */
  visible?: boolean;
  onVisibleChange?: (visible: boolean) => void;
  /** Placement of the trigger inside its parent. */
  triggerStyle?: StyleProp<ViewStyle>;
  /** The trigger icon colour (for example on top of a map). */
  triggerColor?: string;
  testID?: string;
}

function announce(text: string | undefined) {
  if (text) {
    AccessibilityInfo.announceForAccessibility(text);
  }
}

export function InfoSheet({
  title,
  triggerLabel,
  closeLabel,
  openAnnouncement,
  closeAnnouncement,
  children,
  visible,
  onVisibleChange,
  triggerStyle,
  triggerColor = colors.text.brand,
  testID = 'info-sheet',
}: InfoSheetProps) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [internal, setInternal] = useState(false);
  const open = visible ?? internal;

  const setOpen = useCallback(
    (next: boolean) => {
      if (visible === undefined) {
        setInternal(next);
      }
      onVisibleChange?.(next);
      announce(next ? openAnnouncement : closeAnnouncement);
    },
    [visible, onVisibleChange, openAnnouncement, closeAnnouncement],
  );

  return (
    <>
      <Pressable
        testID={`${testID}-trigger`}
        accessibilityRole="button"
        accessibilityLabel={triggerLabel}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={[styles.trigger, triggerStyle]}
      >
        <Icon name="info" size="md" color={triggerColor} />
      </Pressable>
      <Modal
        transparent
        visible={open}
        animationType={reducedMotion === false ? 'slide' : 'none'}
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
        navigationBarTranslucent
      >
        <View style={styles.root} testID={testID}>
          <Pressable
            testID={`${testID}-scrim`}
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
            onPress={() => setOpen(false)}
            style={styles.scrim}
          />
          <View
            accessibilityViewIsModal
            style={[styles.sheet, { maxHeight: Math.round(height * SHEET_MAX_HEIGHT_RATIO), paddingBottom: insets.bottom + spacing[8] }]}
          >
            <AppText variant="headingSubsection" accessibilityRole="header" testID={`${testID}-title`}>
              {title}
            </AppText>
            <ScrollView testID={`${testID}-body`} style={styles.body} contentContainerStyle={styles.bodyContent}>
              {children}
            </ScrollView>
            <Button testID={`${testID}-close`} variant="secondary" label={closeLabel} fullWidth onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { width: touchTargetMin, height: touchTargetMin, alignItems: 'center', justifyContent: 'center' },
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(33, 70, 34, 0.5)' },
  sheet: {
    gap: spacing[12],
    paddingTop: spacing[20],
    paddingHorizontal: semanticSpacing.screenMargin,
    borderTopLeftRadius: radius.dialog,
    borderTopRightRadius: radius.dialog,
    backgroundColor: colors.background.surfaceRaised,
  },
  // `flexShrink: 1` lets the body give up height to the title and the button instead of pushing them off the sheet.
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { gap: spacing[12] },
});
