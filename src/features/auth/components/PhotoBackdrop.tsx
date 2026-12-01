import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { onPhoto } from '../../../theme';

/**
 * The background of the Splash and Login screens (owner decision 2026-11-23, docs/DEVIATIONS.md): the tea-estate photo drawn to cover
 * the screen under a DARK gradient, so white text stays readable outdoors.
 *
 * The photo is the optimised 1080 x 1935 JPEG (`brand/login-splash-background.jpg`). The darkening is three plain layers: a flat dark
 * scrim over the whole picture, a gradient fading down from the top and a gradient rising from the bottom. They are drawn with
 * `react-native-svg` gradients and a plain view (no blur, no shadow), so they cost almost nothing on a low-end phone.
 *
 * Every layer is decorative: hidden from screen readers and ignoring touches. Test ids are `<prefix>-background`, `<prefix>-scrim`,
 * `<prefix>-overlay-top` and `<prefix>-overlay-bottom`.
 */
export const PHOTO_BACKDROP_SOURCE = require('../../../../assets/images/brand/login-splash-background.jpg');

/** The dark green used for every layer (a very dark shade of the brand forest, so the photo keeps its green character). */
const SHADE = onPhoto.shade;

export interface PhotoBackdropProps {
  /** Prefix of the test ids, for example `splash` or `login`. */
  prefix: string;
  /** Opacity of the flat scrim over the whole photo (0 to 1). */
  scrimOpacity?: number;
  /** Height in dp of the top and bottom gradients, and the opacity at their darkest edge. */
  topHeight?: number;
  topOpacity?: number;
  bottomHeight?: number;
  bottomOpacity?: number;
}

function Fade({
  testID,
  position,
  height,
  opacity,
}: {
  testID: string;
  position: 'top' | 'bottom';
  height: number;
  opacity: number;
}) {
  // The darkest edge is at the screen edge: top is dark to clear, bottom is clear to dark.
  const stops =
    position === 'top'
      ? [
          { offset: 0, opacity },
          { offset: 0.6, opacity: opacity * 0.55 },
          { offset: 1, opacity: 0 },
        ]
      : [
          { offset: 0, opacity: 0 },
          { offset: 0.4, opacity: opacity * 0.55 },
          { offset: 1, opacity },
        ];
  return (
    <View
      testID={testID}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.fade, { height }, position === 'top' ? styles.top : styles.bottom]}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={`g-${position}`} x1="0" y1="0" x2="0" y2="1">
            {stops.map(s => (
              <Stop key={s.offset} offset={s.offset} stopColor={SHADE} stopOpacity={s.opacity} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#g-${position})`} />
      </Svg>
    </View>
  );
}

export function PhotoBackdrop({
  prefix,
  scrimOpacity = 0.35,
  topHeight = 420,
  topOpacity = 0.6,
  bottomHeight = 420,
  bottomOpacity = 0.85,
}: PhotoBackdropProps) {
  return (
    <>
      <Image
        testID={`${prefix}-background`}
        source={PHOTO_BACKDROP_SOURCE}
        accessible={false}
        importantForAccessibility="no"
        style={styles.photo}
        resizeMode="cover"
        // Let Android decode the photo at the displayed size.
        resizeMethod="resize"
      />
      <View
        testID={`${prefix}-scrim`}
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={[styles.scrim, { backgroundColor: SHADE, opacity: scrimOpacity }]}
      />
      <Fade testID={`${prefix}-overlay-top`} position="top" height={topHeight} opacity={topOpacity} />
      <Fade testID={`${prefix}-overlay-bottom`} position="bottom" height={bottomHeight} opacity={bottomOpacity} />
    </>
  );
}

const styles = StyleSheet.create({
  photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  scrim: { ...StyleSheet.absoluteFill },
  fade: { position: 'absolute', left: 0, right: 0 },
  top: { top: 0 },
  bottom: { bottom: 0 },
});
