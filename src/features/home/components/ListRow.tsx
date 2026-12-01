import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import type { IconName } from '../../../components/common/Icon';
import { FocusRing } from '../../../components/selection/FocusRing';
import { borderWidth, colors, controlHeight, radius, spacing } from '../../../theme';

/** Figma List Row: the thumbnail is 48 x 48 dp with radius 8 (`radius.sm`). */
export const LIST_ROW_THUMBNAIL_SIZE = 48;
/** Figma: the trailing chevron sits in a 32 x 48 dp box. */
export const LIST_ROW_TRAILING_WIDTH = 32;

export interface ListRowProps {
  /** The first line, already translated or supplied by the caller (Figma: "My Tasks", "OBS-003"). */
  title: string;
  /** An optional second line (Figma: "Inspections assigned by your supervisor"). It wraps. */
  subtitle?: string;
  /**
   * An optional 48 dp thumbnail on the left showing this icon (Figma: the
   * observation rows show `image`).
   */
  leadingIcon?: IconName;
  /**
   * An optional status shown under the subtitle. The caller supplies it
   * ready-made, normally a `StatusBadge`. This row knows no status values.
   */
  status?: React.ReactNode;
  /**
   * An optional icon on the right. When the row is pressable and none is given,
   * a right chevron is shown (Figma). A row that is not pressable shows none
   * unless one is given.
   */
  trailingIcon?: IconName;
  /** A pressable row without the right chevron (short record rows). */
  hideChevron?: boolean;
  /**
   * Called when the row is pressed. Without it the row is plain content and is
   * not a button. This component navigates nowhere.
   */
  onPress?: () => void;
  /**
   * Spoken text of a pressable row. When omitted, a screen reader reads the
   * row's own text (title, subtitle and the status).
   */
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * List Row (Figma `List Row`, used for the My Tasks row and the recent
 * observation rows): optional thumbnail, a title, an optional subtitle, an
 * optional status, and an optional trailing icon.
 *
 * It is only presentation. Variants are limited to what Figma draws; there are
 * no task or sync states here, and the status is whatever the caller passes in.
 * The whole row is the touch target when it is pressable, it is at least 48 dp
 * high, and its text wraps instead of truncating, so the row grows.
 */
export function ListRow({
  title,
  subtitle,
  leadingIcon,
  status,
  trailingIcon,
  hideChevron = false,
  onPress,
  accessibilityLabel,
  testID = 'list-row',
}: ListRowProps) {
  const [focused, setFocused] = useState(false);
  const trailing = trailingIcon ?? (onPress && !hideChevron ? 'chevron-right' : undefined);

  const content = (pressed: boolean) => (
    <View
      style={[
        styles.row,
        { backgroundColor: pressed ? colors.background.surface : colors.background.surfaceRaised },
      ]}
    >
      {leadingIcon ? (
        <View testID={`${testID}-thumbnail`} style={styles.thumbnail}>
          <Icon name={leadingIcon} size="md" color={colors.text.muted} />
        </View>
      ) : null}
      <View style={styles.text}>
        <AppText variant="headingCard" color="primary" testID={`${testID}-title`}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="bodySmall" color="secondary" testID={`${testID}-subtitle`}>
            {subtitle}
          </AppText>
        ) : null}
        {status ? (
          <View testID={`${testID}-status`} style={styles.status}>
            {status}
          </View>
        ) : null}
      </View>
      {trailing ? (
        <View testID={`${testID}-trailing`} style={styles.trailing}>
          <Icon name={trailing} size="lg" color={colors.text.secondary} />
        </View>
      ) : null}
      {focused ? (
        <FocusRing
          testID={`${testID}-focus-ring`}
          controlRadius={radius.control}
          borderWidth={borderWidth.default}
        />
      ) : null}
    </View>
  );

  if (!onPress) {
    return (
      <View testID={testID} style={styles.pressable}>
        {content(false)}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={styles.pressable}
    >
      {({ pressed }) => content(pressed)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { alignSelf: 'stretch' },
  // Figma: horizontal, 12 dp gap, 12 / 8 / 12 / 12 padding (the chevron box supplies the right inset),
  // radius 12, 1 dp `border.default`, `surface-raised` fill (the `surface` fill while pressed).
  row: {
    minHeight: controlHeight.default,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[12],
    paddingTop: spacing[12],
    paddingRight: spacing[8],
    paddingBottom: spacing[12],
    paddingLeft: spacing[12],
    borderRadius: radius.control,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
  },
  thumbnail: {
    width: LIST_ROW_THUMBNAIL_SIZE,
    height: LIST_ROW_THUMBNAIL_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.background.surface,
  },
  // The text takes the remaining width and wraps; it never truncates.
  text: { flex: 1, minWidth: 0, gap: spacing[4] },
  // The status keeps its own width instead of stretching across the row.
  status: { alignSelf: 'flex-start' },
  trailing: {
    width: LIST_ROW_TRAILING_WIDTH,
    minHeight: controlHeight.default,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
