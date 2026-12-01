/**
 * Design-token tests. Expected values are copied from the verified Figma
 * file (pages 6:2 Colour, 6:3 Typography, 6:4 Spacing & Geometry).
 */
import {
  borderWidth,
  brandPalette,
  colors,
  controlHeight,
  elevation,
  focusRing,
  focusRingRadius,
  fontFiles,
  iconSize,
  layout,
  PROVISIONAL_SEMANTIC_COLORS,
  radius,
  semanticSpacing,
  spacing,
  supplementaryPalette,
  textStyle,
  touchTargetMin,
  typography,
} from '../src/theme';

// Minimal local typings for the Node built-ins this test uses
// (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
  existsSync(file: string): boolean;
};
declare function require(id: 'path'): {
  join(...parts: string[]): string;
  sep: string;
};
const fs = require('fs');
const path = require('path');

const hex = (v: string) => v.toLowerCase();

describe('colour primitives', () => {
  test('brand palette matches the supplied values exactly', () => {
    expect(brandPalette).toEqual({
      green600: '#338732',
      green700: '#2C642B',
      green800: '#265526',
      forest900: '#214622',
      leaf: '#4C8A40',
      red700: '#BA1E0F',
      dangerRed800: '#A1120B',
      red900: '#800E08',
      surfaceGreen: '#EAF3E8',
      canvas: '#F6F8F4',
    });
  });

  test('supplementary (provisional) palette matches the Figma recommendations', () => {
    expect(supplementaryPalette).toEqual({
      neutral0: '#FFFFFF',
      neutral100: '#EDF0EB',
      neutral200: '#DCE3D9',
      neutral300: '#C9D2C6',
      neutral500: '#7A8577',
      neutral600: '#5A6458',
      neutral700: '#454E44',
      neutral900: '#1B2119',
      amber50: '#FFF4DC',
      amber600: '#B06F0A',
      amber800: '#7A4A00',
      blue50: '#E7F0F8',
      blue800: '#1D4E7A',
      red50: '#FBEBE9',
      scrim56: '#1B21198F',
      shadow12: '#1B21191F',
    });
  });
});

describe('semantic colours', () => {
  const expected: Record<string, Record<string, string>> = {
    brand: {
      primary: '#338732',
      primaryHover: '#2C642B',
      primaryPressed: '#265526',
      forest: '#214622',
      leaf: '#4C8A40',
    },
    background: {
      canvas: '#F6F8F4',
      surface: '#EAF3E8',
      surfaceRaised: '#FFFFFF',
      surfaceSubtle: '#EDF0EB',
      inverse: '#214622',
    },
    text: {
      primary: '#1B2119',
      secondary: '#454E44',
      muted: '#5A6458',
      inverse: '#FFFFFF',
      brand: '#2C642B',
      disabled: '#7A8577',
    },
    border: {
      default: '#C9D2C6',
      divider: '#DCE3D9',
      strong: '#7A8577',
      focus: '#214622',
      error: '#A1120B',
    },
    action: {
      primary: '#338732',
      primaryPressed: '#265526',
      secondary: '#FFFFFF',
      destructive: '#A1120B',
      destructivePressed: '#800E08',
      disabled: '#EDF0EB',
    },
    status: {
      success: '#2C642B',
      successSurface: '#EAF3E8',
      warning: '#7A4A00',
      warningGraphic: '#B06F0A',
      warningSurface: '#FFF4DC',
      error: '#A1120B',
      errorGraphic: '#BA1E0F',
      errorSurface: '#FBEBE9',
      info: '#1D4E7A',
      infoSurface: '#E7F0F8',
      neutral: '#5A6458',
      neutralSurface: '#EDF0EB',
    },
    overlay: { scrim: '#1B21198F' },
    effect: { shadow: '#1B21191F' },
  };

  test('every semantic token equals its Figma value', () => {
    expect(colors).toEqual(expected);
  });

  test('semantic tokens only reference defined primitives', () => {
    const all = new Set(
      [...Object.values(brandPalette), ...Object.values(supplementaryPalette)].map(hex),
    );
    for (const group of Object.values(colors)) {
      for (const value of Object.values(group)) {
        expect(all.has(hex(value))).toBe(true);
      }
    }
  });

  test('Green 600 is never a text colour', () => {
    for (const value of Object.values(colors.text)) {
      expect(hex(value)).not.toBe(hex(brandPalette.green600));
    }
    expect(colors.text.brand).toBe(brandPalette.green700);
  });

  test('input boundary token is the strong border, not the decorative one', () => {
    expect(colors.border.strong).not.toBe(colors.border.default);
  });

  test('provisional semantic tokens are identified; brand-derived ones are not', () => {
    expect(PROVISIONAL_SEMANTIC_COLORS).toEqual(
      expect.arrayContaining([
        'color/text/primary',
        'color/background/surfaceRaised',
        'color/status/warning',
        'color/overlay/scrim',
        'color/effect/shadow',
      ]),
    );
    expect(PROVISIONAL_SEMANTIC_COLORS).not.toContain('color/brand/primary');
    expect(PROVISIONAL_SEMANTIC_COLORS).not.toContain('color/text/brand');
    expect(PROVISIONAL_SEMANTIC_COLORS).not.toContain('color/border/error');
  });
});

describe('contrast (WCAG, ratios documented in Figma page 6:2)', () => {
  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const luminance = (h: string) =>
    0.2126 * channel(parseInt(h.slice(1, 3), 16)) +
    0.7152 * channel(parseInt(h.slice(3, 5), 16)) +
    0.0722 * channel(parseInt(h.slice(5, 7), 16));
  const ratio = (fg: string, bg: string) => {
    const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  };

  test.each([
    ['inverse text on primary button', colors.text.inverse, colors.action.primary, 4.51],
    ['Green 600 on canvas (fails as text)', colors.brand.primary, colors.background.canvas, 4.22],
    ['brand text on surface', colors.text.brand, colors.background.surface, 6.23],
    ['forest on canvas', colors.brand.forest, colors.background.canvas, 10.01],
    ['error on raised surface', colors.status.error, colors.background.surfaceRaised, 8.06],
    ['warning on warning surface', colors.status.warning, colors.status.warningSurface, 6.85],
    ['info on info surface', colors.status.info, colors.status.infoSurface, 7.52],
    ['primary text on canvas', colors.text.primary, colors.background.canvas, 15.37],
    ['muted text on raised surface', colors.text.muted, colors.background.surfaceRaised, 6.18],
    ['strong border on surface', colors.border.strong, colors.background.surface, 3.39],
    ['default border on canvas (decorative only)', colors.border.default, colors.background.canvas, 1.45],
    ['surface vs canvas (needs a border)', colors.background.surface, colors.background.canvas, 1.06],
  ])('%s', (_label, fg, bg, documented) => {
    expect(Math.abs(ratio(fg, bg) - documented)).toBeLessThan(0.011);
  });

  test('documented pass/fail rules hold', () => {
    expect(ratio(colors.text.inverse, colors.action.primary)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(colors.brand.primary, colors.background.canvas)).toBeLessThan(4.5);
    expect(ratio(colors.border.strong, colors.background.surface)).toBeGreaterThanOrEqual(3);
    expect(ratio(colors.border.default, colors.background.canvas)).toBeLessThan(3);
  });
});

describe('typography', () => {
  // [variant, figma name, family, weight, size, lineHeight, letterSpacing]
  const expected = [
    ['display', 'Type/Display', 'Poppins', 600, 32, 40, 0],
    ['headingPage', 'Type/Heading/Page', 'Poppins', 600, 24, 32, 0],
    ['headingSection', 'Type/Heading/Section', 'Poppins', 600, 20, 28, 0],
    ['headingSubsection', 'Type/Heading/Subsection', 'Poppins', 500, 18, 26, 0],
    ['headingCard', 'Type/Heading/Card', 'Poppins', 600, 16, 24, 0],
    ['bodyLarge', 'Type/Body/Large', 'Inter', 400, 18, 28, 0],
    ['bodyDefault', 'Type/Body/Default', 'Inter', 400, 16, 24, 0],
    ['bodySmall', 'Type/Body/Small', 'Inter', 400, 14, 20, 0],
    ['labelField', 'Type/Label/Field', 'Inter', 600, 14, 20, 0.1],
    ['labelButton', 'Type/Label/Button', 'Inter', 600, 16, 24, 0.1],
    ['labelStatus', 'Type/Label/Status', 'Inter', 600, 14, 20, 0.1],
    ['helperDefault', 'Type/Helper/Default', 'Inter', 400, 14, 20, 0],
    ['helperError', 'Type/Helper/Error', 'Inter', 500, 14, 20, 0],
    ['caption', 'Type/Caption', 'Inter', 400, 12, 16, 0.2],
    ['numericDefault', 'Type/Numeric/Default', 'Inter', 500, 16, 24, 0],
    ['labelNav', 'Type/Label/Nav', 'Inter', 600, 12, 16, 0.2],
  ] as const;

  test('there are exactly 16 styles', () => {
    expect(Object.keys(typography)).toHaveLength(16);
  });

  test.each(expected)('%s', (variant, figmaName, family, weight, size, lineHeight, tracking) => {
    const t = typography[variant];
    expect(t.figmaName).toBe(figmaName);
    expect(t.family).toBe(family);
    expect(t.weight).toBe(weight);
    expect(t.fontSize).toBe(size);
    expect(t.lineHeight).toBe(lineHeight);
    expect(t.letterSpacing).toBe(tracking);
  });

  test('line heights sit on the 4 dp grid, except one documented Figma value', () => {
    // Figma page 6:3 says line heights sit on the 4 px grid, but its own
    // Heading/Subsection style is 18/26. The verified Figma value is kept; this
    // is recorded as an open design question rather than silently "fixed".
    const offGrid = Object.entries(typography)
      .filter(([, t]) => t.lineHeight % 4 !== 0)
      .map(([name, t]) => `${name}:${t.lineHeight}`);
    expect(offGrid).toEqual(['headingSubsection:26']);
  });

  test('only Numeric/Default uses tabular digits', () => {
    expect(textStyle('numericDefault').fontVariant).toEqual(['tabular-nums']);
    expect(textStyle('bodyDefault').fontVariant).toBeUndefined();
  });

  test('font file names come from the approved font set', () => {
    const files = new Set(
      Object.values(fontFiles).flatMap((weights) => Object.values(weights)),
    );
    expect(files.size).toBe(11);
    for (const t of Object.values(typography)) {
      expect(files.has(t.fontFamily as never)).toBe(true);
    }
  });
});

describe('spacing, size, radius, border and focus', () => {
  test('spacing scale', () => {
    expect(Object.values(spacing)).toEqual([4, 8, 12, 16, 20, 24, 32, 40, 48, 64]);
  });

  test('semantic spacing', () => {
    expect(semanticSpacing).toEqual({
      inlineGap: 8,
      fieldGap: 4,
      controlPaddingX: 16,
      cardPadding: 16,
      listItemGap: 12,
      screenMargin: 16,
      sectionGap: 24,
      modalPadding: 24,
      pageRhythm: 32,
    });
  });

  test('control heights and touch target', () => {
    expect(controlHeight).toEqual({ compact: 40, default: 48, capture: 56 });
    expect(touchTargetMin).toBe(48);
  });

  test('icon sizes', () => {
    expect(iconSize).toEqual({ sm: 16, md: 20, lg: 24, xl: 32 });
  });

  test('radius', () => {
    expect(radius).toEqual({ none: 0, sm: 8, control: 12, card: 16, dialog: 16, full: 999 });
  });

  test('border widths and focus ring', () => {
    expect(borderWidth).toEqual({ default: 1, strong: 2 });
    expect(focusRing).toEqual({ width: 2, offset: 2, color: '#214622' });
    expect(focusRingRadius(radius.control)).toBe(14);
  });

  test('layout limits', () => {
    expect(layout).toEqual({ minComponentWidth: 280, contentMaxWidth: 600, dialogMaxWidth: 560 });
  });
});

describe('elevation', () => {
  test('exactly two documented levels', () => {
    expect(Object.keys(elevation)).toEqual(['raised', 'overlay']);
    expect(elevation.raised).toEqual({
      offsetX: 0,
      offsetY: 1,
      blurRadius: 3,
      spreadRadius: 0,
      color: '#1B21191F',
    });
    expect(elevation.overlay).toEqual({
      offsetX: 0,
      offsetY: 4,
      blurRadius: 16,
      spreadRadius: 0,
      color: '#1B21191F',
    });
  });
});

describe('source hygiene', () => {
  const srcRoot = path.join(__dirname, '..', 'src');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        files.push(full);
      }
    }
  };
  walk(srcRoot);

  test('no raw hex colours outside src/theme', () => {
    const offenders = files
      .filter((f) => !f.includes(`${path.sep}theme${path.sep}`))
      .filter((f) => /#[0-9a-fA-F]{3,8}\b/.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  test('font scaling is never disabled', () => {
    const offenders = files.filter((f) =>
      /allowFontScaling\s*=\s*\{?\s*false/.test(fs.readFileSync(f, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
