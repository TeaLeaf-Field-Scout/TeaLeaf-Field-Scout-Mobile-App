import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { spacing } from '../../../theme';
import { BrandWordmark } from './BrandWordmark';

/**
 * The TeaLeaf Field Scout logo: since 2026-11-23 the glossy leaf icon (the derived 512 x 512 transparent PNG, see `assets/images/ASSETS.md`).
 * This is the one shared reference to the logo file: screens import it from here. The earlier green logo is kept in `assets/images/brand/`.
 */
export const BRAND_LOGO_SOURCE = require('../../../../assets/images/brand/tealeaf-leaf-icon.png');

/** The logo is drawn at 79 x 79 dp: the earlier 72 dp plus about 10%. */
export const BRAND_LOGO_SIZE = 79;

/** Smaller logo for Login while the keyboard is open, so the form keeps its room. */
export const BRAND_LOGO_COMPACT_SIZE = 56;

export interface BrandHeaderProps {
  /**
   * Draw the logo above the wordmark. Defaults to true. Login hides it while the
   * keyboard is open (Figma "Keyboard Open"); the wordmark always stays.
   */
  showLogo?: boolean;
  /**
   * Draw the logo at the smaller keyboard-open size (aspect ratio and centring are
   * unchanged). Login sets it while the keyboard is open instead of hiding the logo.
   */
  compact?: boolean;
  testID?: string;
}

/**
 * Logo above the wordmark (Login "Brand" block). The logo is decorative: the
 * wordmark is what a screen reader reads, as a heading.
 */
export function BrandHeader({ showLogo = true, compact = false, testID }: BrandHeaderProps) {
  const size = compact ? BRAND_LOGO_COMPACT_SIZE : BRAND_LOGO_SIZE;
  return (
    <View testID={testID} style={[styles.root, compact && styles.rootCompact]}>
      {showLogo ? (
        <Image
          testID={`${testID ?? 'brand-header'}-logo`}
          source={BRAND_LOGO_SOURCE}
          accessible={false}
          importantForAccessibility="no"
          style={{ width: size, height: size }}
          resizeMode="contain"
          // The file is large; let Android decode it at the displayed size.
          resizeMethod="resize"
        />
      ) : null}
      <BrandWordmark testID={`${testID ?? 'brand-header'}-wordmark`} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: spacing[12] },
  rootCompact: { gap: spacing[8] },
});
