import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import { LANGUAGE_OPTIONS } from '../../../components/common/languageOptions';
import { SelectionRow } from '../../../components/selection/SelectionRow';
import { colors, radius, semanticSpacing, spacing } from '../../../theme';
import type { AppLanguage } from '../../../types';
import { useReducedMotion } from '../../../utils/useReducedMotion';

export interface LanguageSheetProps {
  visible: boolean;
  /** The current app language. */
  selected: AppLanguage;
  /**
   * Called with the chosen language. The caller applies it with the existing
   * `appStore.setLanguage`; this sheet keeps no language state of its own.
   */
  onSelect: (language: AppLanguage) => void;
  onClose: () => void;
  /** The sheet heading, already translated (Figma: "Choose app language"). */
  title: string;
  /** Spoken name of the dimmed area that closes the sheet, already translated. */
  closeLabel: string;
  /**
   * A short note under the list, already translated. It must only say what is
   * true (for example that some translations are provisional), never that a
   * translation has been approved.
   */
  note?: string;
  testID?: string;
}

/** Figma: the title, the rows and the note are 10 dp apart. */
const SHEET_GAP = 10;
/** Figma: the selected check sits 16 dp from the right edge of the row. */
const CHECK_INSET = 16;

/**
 * Language bottom sheet (Figma Login / Language Sheet). Dims the screen and
 * slides a rounded sheet up with the three languages: each row shows the name
 * in its own script with the English name below it, and the selected language
 * has the Selection Row's selected style plus a trailing check.
 *
 * Choosing a language reports it and closes the sheet. Pressing the dimmed
 * area or the Android back button closes it without a change. No animation
 * runs while the system asks for reduced motion.
 */
export function LanguageSheet({
  visible,
  selected,
  onSelect,
  onClose,
  title,
  closeLabel,
  note,
  testID,
}: LanguageSheetProps) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const base = testID ?? 'language-sheet';

  return (
    <Modal
      transparent
      visible={visible}
      animationType={reducedMotion === false ? 'slide' : 'none'}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.root} testID={testID}>
        <Pressable
          testID={`${base}-scrim`}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
          style={styles.scrim}
        />
        <View
          style={[
            styles.sheet,
            // Figma: 42 dp below the last item, which includes the home indicator.
            { paddingBottom: insets.bottom + spacing[8] },
          ]}
        >
          <AppText variant="headingSubsection" accessibilityRole="header">
            {title}
          </AppText>
          <View
            testID={`${base}-options`}
            accessibilityRole="radiogroup"
            accessibilityLabel={title}
            style={styles.rows}
          >
            {LANGUAGE_OPTIONS.map(option => {
              const isSelected = option.value === selected;
              return (
                <View key={option.value}>
                  <SelectionRow
                    testID={`${base}-row-${option.value}`}
                    title={option.nativeName}
                    subtitle={option.englishName}
                    accessibilityLabel={option.nativeName}
                    selected={isSelected}
                    onPress={() => {
                      onSelect(option.value);
                      onClose();
                    }}
                  />
                  {isSelected ? (
                    <View
                      testID={`${base}-check-${option.value}`}
                      pointerEvents="none"
                      accessible={false}
                      importantForAccessibility="no-hide-descendants"
                      style={styles.check}
                    >
                      <Icon
                        name="check-circle"
                        size="lg"
                        color={colors.action.primary}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
          {note ? (
            <AppText
              testID={`${base}-note`}
              variant="bodySmall"
              color="secondary"
            >
              {note}
            </AppText>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  // The dimmed background. Forest at 50 % keeps the screen behind readable.
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(33, 70, 34, 0.5)',
  },
  sheet: {
    gap: SHEET_GAP,
    paddingTop: spacing[20],
    paddingHorizontal: semanticSpacing.screenMargin,
    borderTopLeftRadius: radius.dialog,
    borderTopRightRadius: radius.dialog,
    backgroundColor: colors.background.surfaceRaised,
  },
  rows: { gap: SHEET_GAP },
  check: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: CHECK_INSET,
    justifyContent: 'center',
  },
});
