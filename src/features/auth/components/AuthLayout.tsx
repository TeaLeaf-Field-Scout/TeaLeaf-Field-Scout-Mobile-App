import React from 'react';
import { ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardOverlap } from '../../../components/layout/useKeyboardOverlap';
import { borderWidth, colors, semanticSpacing, spacing } from '../../../theme';

export interface AuthLayoutProps {
  /**
   * An App Bar. It owns the top safe-area inset, so pass one for the Forgot
   * Password screens. Without one (Login) this layout adds the inset itself.
   */
  header?: React.ReactNode;
  /** Like `header`, but a function that receives whether the keyboard is open. Used instead of `header`. */
  renderHeader?: (state: { keyboardOpen: boolean }) => React.ReactNode;
  /**
   * The scrolling body. A function receives whether the on-screen keyboard is
   * open (the same signal the layout already uses to lift itself), so a screen
   * can tighten its own content while typing.
   */
  children: React.ReactNode | ((state: { keyboardOpen: boolean }) => React.ReactNode);
  /** Pinned actions under the body (Figma "Footer actions"). */
  footer?: React.ReactNode;
  /**
   * Like `footer`, but a function that receives whether the on-screen keyboard is open, so a screen can keep only its main
   * action while typing (the footer sits on top of the keyboard and takes room from the form). Used instead of `footer`.
   */
  renderFooter?: (state: { keyboardOpen: boolean }) => React.ReactNode;
  /** Style of the scrolling content (padding and gap differ per screen). */
  contentStyle?: StyleProp<ViewStyle>;
  /** Applied to the content, after `contentStyle`, only while the keyboard is open. */
  keyboardContentStyle?: StyleProp<ViewStyle>;
  /**
   * Horizontal padding of the pinned footer. Defaults to the screen margin
   * (16 dp); Login passes 20 dp, as in Figma.
   */
  footerPaddingHorizontal?: number;
  /**
   * Extra space under the footer actions, in dp, that lifts the footer (separator and
   * buttons) upwards. Applies only while the keyboard is closed: with the keyboard open the
   * footer already sits directly on top of it. Defaults to 0.
   */
  footerLift?: number;
  testID?: string;
}

/**
 * Layout of the authentication screens: an optional header, a vertically
 * scrolling body and a footer pinned under it (Figma "Body (scrolls
 * vertically)" and "Footer actions").
 *
 * This is LOCAL to the authentication feature on purpose: the shared `Screen`
 * has no footer, and it is not changed here. It reuses the existing keyboard
 * hook unchanged: when the keyboard covers the bottom of the screen the whole
 * layout, footer included, is lifted above it, so the pinned button stays
 * visible (Figma "Keyboard Open"). The hook's focus handling still scrolls the
 * focused field into view inside the body.
 *
 * KEYBOARD RISK: this follows the same measurement approach as `Screen`, but it
 * has NOT been tried on a physical device yet (Redmi 13C test pending). See the
 * Phase 2 report.
 */
export function AuthLayout({
  header,
  renderHeader,
  children,
  footer,
  renderFooter,
  contentStyle,
  keyboardContentStyle,
  footerPaddingHorizontal,
  footerLift = 0,
  testID,
}: AuthLayoutProps) {
  const insets = useSafeAreaInsets();
  const { ref, overlap, scrollProps } = useKeyboardOverlap();
  const keyboardOpen = overlap > 0;
  const footerContent = renderFooter ? renderFooter({ keyboardOpen }) : footer;

  return (
    <View ref={ref} testID={testID} style={[styles.root, { paddingBottom: overlap }]}>
      {(renderHeader ? renderHeader({ keyboardOpen }) : header) ?? <View style={{ height: insets.top }} />}
      <ScrollView
        {...scrollProps}
        style={styles.scroll}
        contentContainerStyle={[styles.content, contentStyle, keyboardOpen && keyboardContentStyle]}
        keyboardShouldPersistTaps="handled"
      >
        {typeof children === 'function' ? children({ keyboardOpen }) : children}
      </ScrollView>
      {footerContent ? (
        <View
          testID={testID ? `${testID}-footer` : undefined}
          style={[
            styles.footer,
            footerPaddingHorizontal === undefined
              ? null
              : { paddingHorizontal: footerPaddingHorizontal },
            // The keyboard already covers the bottom inset.
            {
              paddingBottom: keyboardOpen
                ? spacing[8]
                : insets.bottom + spacing[8] + footerLift,
            },
          ]}
        >
          {footerContent}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background.canvas },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: semanticSpacing.screenMargin,
    paddingTop: spacing[16],
    paddingBottom: spacing[24],
    gap: spacing[16],
  },
  footer: {
    gap: spacing[8],
    paddingTop: spacing[12],
    paddingHorizontal: semanticSpacing.screenMargin,
    borderTopWidth: borderWidth.default,
    borderTopColor: colors.border.divider,
    backgroundColor: colors.background.canvas,
  },
});
