/**
 * @format
 */

import React from 'react';
import { StyleSheet, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { AppText } from '../src/components/common/AppText';
import { useAppStore } from '../src/store';
import {
  detectScript,
  fontFileFor,
  fontFiles,
  textStyle,
  typography,
} from '../src/theme';
import type { TypographyVariant } from '../src/theme';
import { SUPPORTED_LANGUAGES } from '../src/types';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isFile(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string): unknown;
  readFileSync(file: string, encoding: 'utf8'): string;
  existsSync(file: string): boolean;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: 'crypto'): {
  createHash(algorithm: 'sha256'): {
    update(data: unknown): { digest(encoding: 'hex'): string };
  };
};
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const canonical = path.join(root, 'assets', 'fonts');
const androidFonts = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'fonts');
const sha256 = (file: string) =>
  crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

interface Manifest {
  algorithm: string;
  fonts: { file: string; path: string; sha256: string }[];
  licences: { file: string; path: string; sha256: string }[];
}
const manifest: Manifest = JSON.parse(
  fs.readFileSync(path.join(canonical, 'checksums.json'), 'utf8'),
);

describe('bundled font files', () => {
  test('manifest lists exactly the 11 approved fonts and 4 licences', () => {
    expect(manifest.algorithm).toBe('SHA-256');
    expect(manifest.fonts).toHaveLength(11);
    expect(manifest.licences).toHaveLength(4);
  });

  test('manifest font names match the font families used in code', () => {
    const inCode = Object.values(fontFiles)
      .flatMap((weights) => Object.values(weights))
      .map((name) => `${name}.ttf`)
      .sort();
    expect(manifest.fonts.map((f) => f.file).sort()).toEqual(inCode);
  });

  test.each(manifest.fonts)('canonical $file matches its checksum', (font) => {
    expect(sha256(path.join(canonical, font.path))).toBe(font.sha256);
  });

  test.each(manifest.licences)('licence $file matches its checksum', (licence) => {
    expect(sha256(path.join(canonical, licence.path))).toBe(licence.sha256);
  });

  test.each(manifest.fonts)('Android copy of $file is byte-identical', (font) => {
    expect(sha256(path.join(androidFonts, font.file))).toBe(font.sha256);
  });

  test('the Android fonts folder holds exactly the approved files', () => {
    const present = fs
      .readdirSync(androidFonts, { withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => e.name)
      .sort();
    expect(present).toEqual(manifest.fonts.map((f) => f.file).sort());
  });
});

describe('font resolver', () => {
  const variants = Object.keys(typography) as TypographyVariant[];

  test.each(variants)('%s resolves in every language to the matching weight', (variant) => {
    const t = typography[variant];
    expect(fontFileFor(t.family, t.weight, 'en')).toBe(
      (fontFiles[t.family] as Record<number, string>)[t.weight],
    );
    expect(fontFileFor(t.family, t.weight, 'si')).toBe(
      fontFiles.NotoSansSinhala[t.weight as 400 | 500 | 600],
    );
    expect(fontFileFor(t.family, t.weight, 'ta')).toBe(
      fontFiles.NotoSansTamil[t.weight as 400 | 500 | 600],
    );
  });

  test('English keeps Poppins for headings and Inter for body (Figma)', () => {
    expect(textStyle('headingPage', 'en').fontFamily).toBe('Poppins-SemiBold');
    expect(textStyle('headingSubsection', 'en').fontFamily).toBe('Poppins-Medium');
    expect(textStyle('bodyDefault', 'en').fontFamily).toBe('Inter_18pt-Regular');
    expect(textStyle('helperError', 'en').fontFamily).toBe('Inter_18pt-Medium');
    expect(textStyle('labelButton', 'en').fontFamily).toBe('Inter_18pt-SemiBold');
  });

  test('Sinhala and Tamil keep Regular, Medium and SemiBold distinct', () => {
    expect(textStyle('bodyDefault', 'si').fontFamily).toBe('NotoSansSinhala-Regular');
    expect(textStyle('headingSubsection', 'si').fontFamily).toBe('NotoSansSinhala-Medium');
    expect(textStyle('headingPage', 'si').fontFamily).toBe('NotoSansSinhala-SemiBold');
    expect(textStyle('bodyDefault', 'ta').fontFamily).toBe('NotoSansTamil-Regular');
    expect(textStyle('helperError', 'ta').fontFamily).toBe('NotoSansTamil-Medium');
    expect(textStyle('labelNav', 'ta').fontFamily).toBe('NotoSansTamil-SemiBold');
  });

  test('no style sets fontWeight (the file name carries the weight)', () => {
    for (const language of SUPPORTED_LANGUAGES) {
      for (const variant of variants) {
        expect(textStyle(variant, language).fontWeight).toBeUndefined();
      }
    }
  });

  test('sizes and line heights do not depend on the language (letter spacing is Latin-only: 0 for Tamil and Sinhala)', () => {
    for (const variant of variants) {
      const en = textStyle(variant, 'en');
      for (const language of ['si', 'ta'] as const) {
        const other = textStyle(variant, language);
        expect(other.fontSize).toBe(en.fontSize);
        expect(other.lineHeight).toBe(en.lineHeight);
        expect(other.letterSpacing).toBe(0);
      }
    }
  });

  test('script detection', () => {
    expect(detectScript('Home')).toBeUndefined();
    expect(detectScript('සිංහල')).toBe('si');
    expect(detectScript('தமிழ்')).toBe('ta');
    expect(detectScript('OBS-003 සිංහල')).toBe('si');
    expect(detectScript('')).toBeUndefined();
  });
});

describe('AppText font selection', () => {
  const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

  async function render(element: React.ReactElement) {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(element);
    });
    mounted.push(renderer);
    const node = renderer.root.findByType(Text);
    return { node, style: StyleSheet.flatten(node.props.style) };
  }

  beforeEach(async () => {
    await ReactTestRenderer.act(() => {
      useAppStore.getState().setLanguage('en');
    });
  });

  afterEach(async () => {
    await ReactTestRenderer.act(() => {
      while (mounted.length) {
        mounted.pop()!.unmount();
      }
    });
  });

  test('English UI uses Inter for body text', async () => {
    const { style } = await render(<AppText>Home</AppText>);
    expect(style.fontFamily).toBe('Inter_18pt-Regular');
  });

  test('Sinhala UI language uses the Sinhala family for Latin text too', async () => {
    await ReactTestRenderer.act(() => {
      useAppStore.getState().setLanguage('si');
    });
    const { style } = await render(<AppText variant="headingPage">Home</AppText>);
    expect(style.fontFamily).toBe('NotoSansSinhala-SemiBold');
  });

  test('Sinhala text in an English UI still gets a Sinhala font', async () => {
    const { style } = await render(<AppText>සිංහල</AppText>);
    expect(style.fontFamily).toBe('NotoSansSinhala-Regular');
  });

  test('Tamil text in an English UI still gets a Tamil font', async () => {
    const { style } = await render(<AppText variant="labelField">தமிழ்</AppText>);
    expect(style.fontFamily).toBe('NotoSansTamil-SemiBold');
  });

  test('an explicit lang prop wins over text and UI language', async () => {
    const { style } = await render(<AppText lang="ta">English</AppText>);
    expect(style.fontFamily).toBe('NotoSansTamil-Regular');
  });

  test('mixed string children are detected', async () => {
    const { style } = await render(
      <AppText>
        {'Current: '}
        {'සිංහල'}
      </AppText>,
    );
    expect(style.fontFamily).toBe('NotoSansSinhala-Regular');
  });

  test('system font scaling is left enabled and tabular digits are kept', async () => {
    const { node, style } = await render(
      <AppText variant="numericDefault">12.5</AppText>,
    );
    expect(node.props.allowFontScaling).not.toBe(false);
    expect(node.props.maxFontSizeMultiplier).toBeUndefined();
    expect(style.fontVariant).toEqual(['tabular-nums']);
    expect(style.fontFamily).toBe('Inter_18pt-Medium');
  });
});
