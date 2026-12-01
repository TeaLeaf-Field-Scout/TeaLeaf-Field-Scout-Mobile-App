import React from 'react';
import { Text, TextProps } from 'react-native';
import { useAppStore } from '../../store';
import {
  colors,
  detectScript,
  TextColorToken,
  textStyle,
  TypographyVariant,
} from '../../theme';
import type { AppLanguage } from '../../types';

/**
 * DEPRECATED aliases from the Phase 1 placeholder theme. They keep existing
 * screens working unchanged and map onto the Figma tokens. Remove them when
 * the screens are rebuilt (Stage 7).
 */
const legacyVariants = {
  title: 'headingPage',
  heading: 'headingSection',
  body: 'bodyDefault',
  label: 'labelField',
  caption: 'caption',
} as const satisfies Record<string, TypographyVariant>;

const legacyColors = {
  textPrimary: 'primary',
  textSecondary: 'secondary',
  onPrimary: 'inverse',
} as const satisfies Record<string, TextColorToken>;

type LegacyVariant = keyof typeof legacyVariants;
type LegacyColor = keyof typeof legacyColors;

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant | LegacyVariant;
  color?: TextColorToken | LegacyColor;
  /**
   * Force the script/font family for this text (for example a language name
   * shown in its own script). When omitted, the script of the text decides,
   * then the app's UI language.
   */
  lang?: AppLanguage;
  /** Tracked (letter-spaced) style: applied to Latin text only. Tamil and Sinhala always get 0 (spacing splits their glyph clusters). */
  tracking?: number;
  /** Upper-case transform: Latin text only (it does not exist for Tamil and Sinhala). */
  uppercase?: boolean;
}

/** Tamil and Sinhala: no letter spacing and no case transform. */
const INDIC_NO_TRACKING = { letterSpacing: 0, textTransform: 'none' } as const;

function resolveVariant(variant: AppTextProps['variant']): TypographyVariant {
  if (variant && variant in legacyVariants) {
    return legacyVariants[variant as LegacyVariant];
  }
  return (variant as TypographyVariant | undefined) ?? 'bodyDefault';
}

function resolveColor(color: AppTextProps['color']): TextColorToken {
  if (color && color in legacyColors) {
    return legacyColors[color as LegacyColor];
  }
  return (color as TextColorToken | undefined) ?? 'primary';
}

/** Plain text of string/number children, used only to detect the script. */
function plainText(children: React.ReactNode): string {
  return React.Children.toArray(children)
    .map((child) =>
      typeof child === 'string' || typeof child === 'number' ? String(child) : '',
    )
    .join('');
}

/**
 * Themed text. System font scaling is left at its default (enabled).
 */
export function AppText({ variant, color, lang, tracking, uppercase, style, children, ...rest }: AppTextProps) {
  const uiLanguage = useAppStore((s) => s.language);
  const language = lang ?? detectScript(plainText(children)) ?? uiLanguage;

  return (
    <Text
      {...rest}
      style={[
        textStyle(resolveVariant(variant), language),
        { color: colors.text[resolveColor(color)] },
        style,
        language === 'en'
          ? { ...(tracking !== undefined ? { letterSpacing: tracking } : null), ...(uppercase ? { textTransform: 'uppercase' as const } : null) }
          : INDIC_NO_TRACKING,
      ]}
    >
      {children}
    </Text>
  );
}
