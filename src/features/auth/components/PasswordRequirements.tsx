import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { AppText } from '../../../components/common/AppText';
import { Icon } from '../../../components/common/Icon';
import {
  borderWidth,
  colors,
  elevation,
  radius,
  semanticSpacing,
  spacing,
} from '../../../theme';
import { PASSWORD_RULE_IDS } from '../passwordRules';
import type { PasswordEvaluation, PasswordRuleId } from '../passwordRules';

export interface PasswordRequirementsLabels {
  /** Heading (Figma: "Password Requirements"). */
  title: string;
  /** One line per rule (Figma: "At least 12 characters", ...). */
  rules: Record<PasswordRuleId, string>;
  /** Progress while some rules are unmet (Figma: "3 of 5 requirements met"). */
  progress: string;
  /** Shown only when all five rules pass (Figma: "All requirements met"). */
  allMet: string;
  /** Spoken after a rule that is satisfied / not yet satisfied. */
  metLabel: string;
  unmetLabel: string;
}

export interface PasswordRequirementsProps {
  /** From `evaluatePasswordRules`. The password itself is never passed here. */
  evaluation: PasswordEvaluation;
  /** All text is translated by the caller. */
  labels: PasswordRequirementsLabels;
  testID?: string;
}

/** Figma "Anchor pointer": a 14 x 8 triangle, 24 dp from the left, 7 dp above the card. */
export const POINTER_WIDTH = 14;
export const POINTER_HEIGHT = 8;
const POINTER_LEFT = 24;
const POINTER_TOP = -7;

/**
 * Live password requirements popover (Figma Forgot Password / Set New
 * Password): a raised white card with a pointer on its top edge, directed at
 * the New password field above it.
 *
 * It stays IN the page flow, between the two fields. It is not a floating
 * overlay, so it can never cover the New password input or the Confirm field,
 * and it scrolls with the form when the keyboard is open.
 *
 * Each rule shows a plain tick when satisfied and a cross when not, and says
 * so to a screen reader, so a rule's state is never shown by colour alone. The
 * "all requirements met" line replaces the progress line only when all five
 * rules pass.
 *
 * UI only: it does not claim the Identity service enforces these rules.
 */
export function PasswordRequirements({
  evaluation,
  labels,
  testID,
}: PasswordRequirementsProps) {
  const base = testID ?? 'password-requirements';
  return (
    <View testID={testID} style={styles.card}>
      <View
        testID={`${base}-pointer`}
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={styles.pointer}
      >
        <Svg width={POINTER_WIDTH} height={POINTER_HEIGHT}>
          <Polygon
            points={`0,${POINTER_HEIGHT} ${POINTER_WIDTH / 2},0 ${POINTER_WIDTH},${POINTER_HEIGHT}`}
            fill={colors.background.surfaceRaised}
            stroke={colors.border.default}
            strokeWidth={borderWidth.default}
          />
        </Svg>
      </View>
      <AppText variant="headingCard" accessibilityRole="header">
        {labels.title}
      </AppText>
      <AppText
        testID={`${base}-progress`}
        variant="labelField"
        color={evaluation.allMet ? 'brand' : 'secondary'}
        accessibilityLiveRegion="polite"
      >
        {evaluation.allMet ? labels.allMet : labels.progress}
      </AppText>
      <View style={styles.rules}>
        {PASSWORD_RULE_IDS.map(id => {
          const met = evaluation.results[id];
          return (
            <View
              key={id}
              testID={`${base}-rule-${id}`}
              accessible
              accessibilityLabel={`${labels.rules[id]}, ${
                met ? labels.metLabel : labels.unmetLabel
              }`}
              style={styles.rule}
            >
              <View style={styles.icon}>
                <Icon
                  name={met ? 'check' : 'x'}
                  size="sm"
                  color={met ? colors.status.success : colors.text.secondary}
                />
              </View>
              <AppText
                variant="bodySmall"
                color={met ? 'primary' : 'secondary'}
                style={styles.ruleText}
              >
                {labels.rules[id]}
              </AppText>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing[8],
    padding: semanticSpacing.cardPadding,
    borderRadius: radius.card,
    borderWidth: borderWidth.default,
    borderColor: colors.border.default,
    backgroundColor: colors.background.surfaceRaised,
    // Figma: Elevation/2 (a 4 dp drop shadow, 16 dp blur). A shadow never
    // defines the boundary on its own, so the border stays.
    boxShadow: [elevation.overlay],
  },
  pointer: {
    position: 'absolute',
    top: POINTER_TOP,
    left: POINTER_LEFT,
  },
  // Figma: the five rules are 4 dp apart.
  rules: { gap: spacing[4] },
  rule: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: semanticSpacing.inlineGap,
  },
  // Figma: the 16 dp icon sits 2 dp below the top of the 20 dp text line.
  icon: { marginTop: 2 },
  ruleText: { flex: 1 },
});
