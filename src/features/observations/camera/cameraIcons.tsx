import React from 'react';
// Per-icon imports (like the shared `Icon` registry) keep the bundle to the icons used.
import ImageIcon from 'lucide-react-native/icons/image';
import Maximize2 from 'lucide-react-native/icons/maximize-2';
import Minimize2 from 'lucide-react-native/icons/minimize-2';
import Ratio from 'lucide-react-native/icons/ratio';
import Scan from 'lucide-react-native/icons/scan';
import X from 'lucide-react-native/icons/x';
import Zap from 'lucide-react-native/icons/zap';
import ZapOff from 'lucide-react-native/icons/zap-off';
import ZoomIn from 'lucide-react-native/icons/zoom-in';
import ZoomOut from 'lucide-react-native/icons/zoom-out';
import type { LucideIcon } from 'lucide-react-native';
import Svg, { ClipPath, Defs, G, Rect } from 'react-native-svg';
import { colors, iconSize, iconStrokeWidth } from '../../../theme';
import type { IconSizeToken } from '../../../theme';

/**
 * The glyphs of the camera controls (Camera module, C6.8 UX). The camera controls are icon-based so that their size and
 * alignment do not depend on the length of a translated label (Sinhala and Tamil labels are longer than English ones).
 *
 * These are Lucide icons, the same library as the shared `Icon` registry. They live HERE, not in that registry, because the
 * registry is a locked inventory (the Figma icon set plus owner-approved additions, pinned by `icon.test.tsx`). Moving these
 * into the shared registry is a decision for the project owner. Rendering follows the shared `Icon`: token sizes, the 2 dp
 * stroke, a semantic colour, and decorative by default (the CONTROL carries the accessibility label, never the glyph).
 */
export const cameraGlyphs = {
  'flash-on': Zap,
  'flash-off': ZapOff,
  // Flash AUTO is the flash glyph; the control adds a small "A" badge to tell it from "on".
  'flash-auto': Zap,
  aspect: Ratio,
  'leaf-guide': Scan,
  photos: ImageIcon,
  expand: Maximize2,
  collapse: Minimize2,
  close: X,
  'zoom-in': ZoomIn,
  'zoom-out': ZoomOut,
} as const satisfies Record<string, LucideIcon>;

/**
 * The BLUR glyph (C6.8 UI refinement): a rounded square whose lower part is a checkerboard, as in the approved reference
 * screenshot. It is drawn with `react-native-svg` (already a dependency, also used by Lucide) because Lucide has no such icon.
 * Same rules as the Lucide glyphs: token size, 2 dp-style outline, semantic colour, decorative (the control carries the label).
 * Geometry (24 x 24 viewBox): outline square 2.5..21.5 with radius 4.5; a 4 row x 8 column checkerboard of 2 x 2 cells fills
 * y 12..20 and x 4..20, clipped by the rounded square, so it never leaves the outline.
 */
export const BLUR_GLYPH = {
  viewBox: 24,
  outline: { x: 2.5, y: 2.5, size: 19, radius: 4.5 },
  cell: 2,
  columns: 8,
  rows: 4,
  originX: 4,
  originY: 12,
} as const;

/** The checkerboard cells that are filled: every other cell, starting filled at the top-left. */
export function blurGlyphCells(): { x: number; y: number }[] {
  const cells: { x: number; y: number }[] = [];
  for (let row = 0; row < BLUR_GLYPH.rows; row += 1) {
    for (let column = 0; column < BLUR_GLYPH.columns; column += 1) {
      if ((row + column) % 2 === 0) {
        cells.push({ x: BLUR_GLYPH.originX + column * BLUR_GLYPH.cell, y: BLUR_GLYPH.originY + row * BLUR_GLYPH.cell });
      }
    }
  }
  return cells;
}

function BlurGlyph({ dp, color, testID }: { dp: number; color: string; testID?: string }) {
  const { outline, cell } = BLUR_GLYPH;
  return (
    <Svg
      testID={testID}
      width={dp}
      height={dp}
      viewBox={`0 0 ${BLUR_GLYPH.viewBox} ${BLUR_GLYPH.viewBox}`}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Defs>
        <ClipPath id="blur-glyph-clip">
          <Rect x={outline.x} y={outline.y} width={outline.size} height={outline.size} rx={outline.radius} />
        </ClipPath>
      </Defs>
      <Rect
        x={outline.x}
        y={outline.y}
        width={outline.size}
        height={outline.size}
        rx={outline.radius}
        fill="none"
        stroke={color}
        strokeWidth={iconStrokeWidth}
      />
      <G clipPath="url(#blur-glyph-clip)">
        {blurGlyphCells().map(({ x, y }) => (
          <Rect key={`${x}-${y}`} x={x} y={y} width={cell} height={cell} fill={color} />
        ))}
      </G>
    </Svg>
  );
}

export type CameraGlyphName = keyof typeof cameraGlyphs | 'blur';

export interface CameraGlyphProps {
  name: CameraGlyphName;
  size?: IconSizeToken | number;
  color?: string;
  testID?: string;
}

export function CameraGlyph({ name, size = 'md', color = colors.text.inverse, testID }: CameraGlyphProps) {
  const dp = typeof size === 'number' ? size : iconSize[size];
  if (name === 'blur') {
    return <BlurGlyph dp={dp} color={color} testID={testID} />;
  }
  const Glyph: LucideIcon = cameraGlyphs[name];
  return (
    <Glyph
      size={dp}
      color={color}
      strokeWidth={iconStrokeWidth}
      testID={testID}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
