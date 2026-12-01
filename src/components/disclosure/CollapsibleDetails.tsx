import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { borderWidth, colors, radius, spacing, touchTargetMin } from '../../theme';
import { AppText } from '../common/AppText';
import { Icon } from '../common/Icon';

/**
 * A "Details" expander: a header row that opens and closes a block of secondary content in place (no new screen).
 *
 * GENERIC. It knows nothing about any feature: the caller supplies the already-translated label and the content.
 *
 * ERRORS OPEN IT (rule for every screen). When a field inside has a validation error the caller passes `errorOpen`. The expander
 * opens by itself each time `errorOpen` turns from false to true, so an error can never sit hidden behind a collapsed header.
 * The worker can still close it afterwards; it opens again only when a NEW error appears. The content is mounted only while it
 * is open, so a field that must be focused has to be reached after `errorOpen` has opened the block.
 *
 * ACCESSIBILITY
 * - The header is a button at least `touchTargetMin` (48 dp) high with `accessibilityState.expanded`.
 * - Opening and closing are announced (`expandedAnnouncement` / `collapsedAnnouncement`, when given).
 * - The label wraps (it is never cut) and the chevron stays on its own side, so the row stacks at the largest font size and in
 *   Sinhala and Tamil. `AppText` gives Indic text no letter spacing and no case transform.
 * - Reading order equals visual order: header, then the content.
 */

export interface CollapsibleDetailsProps {
  /** The header text (for example "Details"). Already translated. */
  label: string;
  /** testID of the header text, when the text itself needs one. */
  labelTestID?: string;
  children: React.ReactNode;
  /** Open this time (and every time it turns true again): a field inside has an error. */
  errorOpen?: boolean;
  /** The state before the first interaction. */
  defaultOpen?: boolean;
  /** Called after each open/close, with the new state. */
  onToggle?: (open: boolean) => void;
  /** Announced when it opens (optional). Already translated. */
  expandedAnnouncement?: string;
  /** Announced when it closes (optional). Already translated. */
  collapsedAnnouncement?: string;
  testID?: string;
}

export function CollapsibleDetails({
  label,
  labelTestID,
  children,
  errorOpen = false,
  defaultOpen = false,
  onToggle,
  expandedAnnouncement,
  collapsedAnnouncement,
  testID = 'collapsible-details',
}: CollapsibleDetailsProps) {
  const [open, setOpen] = useState(defaultOpen || errorOpen);
  const wasError = useRef(errorOpen);

  useEffect(() => {
    if (errorOpen && !wasError.current) {
      setOpen(true);
      onToggle?.(true);
    }
    wasError.current = errorOpen;
  }, [errorOpen, onToggle]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    onToggle?.(next);
    const text = next ? expandedAnnouncement : collapsedAnnouncement;
    if (text) {
      AccessibilityInfo.announceForAccessibility(text);
    }
  };

  return (
    <View testID={testID} style={styles.root}>
      <Pressable
        testID={`${testID}-header`}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={toggle}
        style={styles.header}
      >
        <AppText testID={labelTestID} accessibilityRole={labelTestID ? 'header' : undefined} variant="labelField" style={styles.label}>
          {label}
        </AppText>
        <View style={open ? styles.flipped : undefined}>
          <Icon name="chevron-down" size="lg" color={colors.text.primary} />
        </View>
      </Pressable>
      {open ? (
        <View testID={`${testID}-body`} style={styles.body}>
          {children}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
  },
  header: {
    minHeight: touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[8],
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[8],
  },
  // `flex: 1` + `minWidth: 0` lets a long label wrap instead of pushing the chevron off the row.
  label: { flex: 1, minWidth: 0 },
  flipped: { transform: [{ rotate: '180deg' }] },
  body: { gap: spacing[8], paddingHorizontal: spacing[12], paddingBottom: spacing[12] },
});
