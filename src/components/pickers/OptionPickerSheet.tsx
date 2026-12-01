import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, semanticSpacing, spacing } from '../../theme';
import { useReducedMotion } from '../../utils/useReducedMotion';
import { Button } from '../buttons/Button';
import { AppText } from '../common/AppText';
import { SelectionRowGroup } from '../selection/SelectionRowGroup';
import { rowGroupGap } from '../selection/selectionVisuals';

/**
 * One choice in the picker. The picker is generic: the options are always supplied by the parent (a versioned catalogue
 * entry maps straight onto this shape, `code` and `label`), never hardcoded here.
 */
export interface PickerOption {
  /** The stable code. This is the only thing the picker ever returns. Unique within the list. */
  readonly code: string;
  /** What the worker reads. Already translated by the parent; it is never returned or stored. */
  readonly label: string;
  /** Optional supporting line under the label. Already translated by the parent. */
  readonly description?: string;
}

export interface OptionPickerSheetProps {
  /** Whether the sheet is shown. The parent owns this: it hides the sheet after `onConfirm` or `onCancel`. */
  visible: boolean;
  /** The sheet heading, already translated. */
  title: string;
  /** The choices, in display order. Read, never changed or reordered. */
  options: readonly PickerOption[];
  /** The code that is selected when the sheet opens, or `null`/`undefined` for none. A code that matches no option selects nothing. */
  selectedCode?: string | null;
  /** Called with the chosen stable code when the worker confirms. It is not called for Cancel, the dimmed area or the back button. */
  onConfirm: (code: string) => void;
  /** Called when the worker cancels (Cancel, the dimmed area or the Android back button). The parent's value is untouched. */
  onCancel: () => void;
  /** Text of the confirm button, already translated (for example "Select"). */
  confirmLabel: string;
  /** Text of the cancel button, already translated. */
  cancelLabel: string;
  /** Spoken name of the dimmed area that closes the sheet, already translated. */
  closeLabel: string;
  /** Shown instead of the list when there are no options, already translated. The confirm button is disabled then. */
  emptyLabel?: string;
  /**
   * For an OPTIONAL choice: the text of a "clear" action, already translated. It is shown only while `selectedCode` holds a
   * choice and `onClear` is given. Pressing it calls `onClear` and nothing else; the parent clears its value and hides the sheet.
   */
  clearLabel?: string;
  onClear?: () => void;
  testID?: string;
}

/** The list never takes more than this share of the window height, so the title and the buttons always stay on screen. */
const SHEET_MAX_HEIGHT_RATIO = 0.85;
/** Gap between the title, the list and the buttons (the same 10 dp the other Figma sheets use). */
const SHEET_GAP = 10;

/**
 * Reusable single-choice picker (Figma "catalogue picker": a bottom sheet of Selection Rows). Dims the screen and slides a
 * rounded sheet up with a title, a scrolling list of options and Cancel / Select buttons.
 *
 * Selection is a DRAFT kept inside the sheet: pressing a row only changes what is highlighted. The parent hears nothing until
 * Select is pressed, which reports the stable `code` through `onConfirm`. Cancel, the dimmed area and the Android back button
 * report `onCancel` and nothing else, so the parent's earlier value is never changed by a cancelled pick. Each time the sheet
 * opens the draft starts again from `selectedCode`.
 *
 * Select is disabled while nothing valid is chosen and when there are no options. The component stores no label, keeps no
 * data of its own and never changes the options it is given. No animation runs while the system asks for reduced motion.
 *
 * Accessibility: the title is a header; the list is a radio group of radio rows with `checked` state (see
 * `SelectionRowGroup`); the dimmed area is a button named `closeLabel`; both buttons are 48 dp high; and the sheet is
 * announced as modal. A screen reader moves through the rows without leaving the sheet.
 */
export function OptionPickerSheet({
  visible,
  title,
  options,
  selectedCode,
  onConfirm,
  onCancel,
  confirmLabel,
  cancelLabel,
  closeLabel,
  emptyLabel,
  clearLabel,
  onClear,
  testID,
}: OptionPickerSheetProps) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const base = testID ?? 'option-picker';

  // `undefined` means "the worker has not picked anything in this opening": the sheet then shows the parent's `selectedCode`, so
  // it can never show a stale pick from an earlier opening (or from another field that shares this sheet). The pick is dropped
  // as soon as the sheet closes, so the next opening starts from the parent's value in its very first frame.
  const [picked, setPicked] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!visible) {
      setPicked(undefined);
    }
  }, [visible]);
  const draft = picked !== undefined ? picked : selectedCode ?? null;

  const choice = draft === null ? undefined : options.find(option => option.code === draft);
  const hasOptions = options.length > 0;

  return (
    <Modal
      transparent
      visible={visible}
      animationType={reducedMotion === false ? 'slide' : 'none'}
      onRequestClose={onCancel}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.root} testID={testID}>
        <Pressable
          testID={`${base}-scrim`}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onCancel}
          style={styles.scrim}
        />
        <View
          testID={`${base}-sheet`}
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { maxHeight: height * SHEET_MAX_HEIGHT_RATIO, paddingBottom: insets.bottom + spacing[16] },
          ]}
        >
          <AppText variant="headingSubsection" accessibilityRole="header">
            {title}
          </AppText>
          {hasOptions ? (
            <ScrollView
              testID={`${base}-scroll`}
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator
              keyboardShouldPersistTaps="handled"
            >
              <SelectionRowGroup
                testID={`${base}-options`}
                accessibilityLabel={title}
                itemGap={rowGroupGap.compact}
                value={choice?.code}
                onValueChange={setPicked}
                options={options.map(option => ({
                  value: option.code,
                  title: option.label,
                  subtitle: option.description,
                }))}
              />
            </ScrollView>
          ) : (
            <AppText testID={`${base}-empty`} variant="bodyDefault" color="secondary">
              {emptyLabel ?? ''}
            </AppText>
          )}
          {onClear && clearLabel && selectedCode ? (
            <Button testID={`${base}-clear`} variant="tertiary" label={clearLabel} fullWidth onPress={onClear} />
          ) : null}
          <View style={styles.footer}>
            <Button
              testID={`${base}-cancel`}
              variant="secondary"
              label={cancelLabel}
              onPress={onCancel}
              style={styles.footerButton}
              fullWidth
            />
            <Button
              testID={`${base}-confirm`}
              label={confirmLabel}
              disabled={choice === undefined}
              onPress={() => {
                if (choice !== undefined) {
                  onConfirm(choice.code);
                }
              }}
              style={styles.footerButton}
              fullWidth
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  // The dimmed background. The same forest tint at 50 % as the language sheet keeps the screen behind readable.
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
  // Takes only the room left between the title and the buttons, and scrolls when the list is longer.
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollContent: { paddingBottom: spacing[4] },
  footer: { flexDirection: 'row', gap: spacing[12] },
  footerButton: { flex: 1 },
});
