/**
 * @format
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { StatusBadge } from '../src/components/feedback/StatusBadge';
import type { StatusBadgeProps } from '../src/components/feedback/StatusBadge';
import { useAppStore } from '../src/store';
import { colors, textStyle } from '../src/theme';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
interface DirEntry {
  name: string;
  isDirectory(): boolean;
}
declare const __dirname: string;
declare function require(id: 'fs'): {
  readdirSync(dir: string, options: { withFileTypes: true }): DirEntry[];
  readFileSync(file: string, encoding: 'utf8'): string;
};
declare function require(id: 'path'): { join(...parts: string[]): string };
const fs = require('fs');
const path = require('path');

const t = createTestRenderer();
afterEach(async () => {
  await t.unmountAll();
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('en');
  });
});

const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const lower = (v: unknown) => String(v).toLowerCase();

function Badge(props: Partial<StatusBadgeProps>) {
  return (
    <StatusBadge
      label="Sample"
      icon="clock"
      tone="info"
      accessibilityLabel="Sample badge"
      testID="b"
      {...props}
    />
  );
}

const pill = (r: ReactTestRenderer.ReactTestRenderer) => byTestId(r, 'b');
const labelText = (r: ReactTestRenderer.ReactTestRenderer, text: string) =>
  hostElements(r, 'Text').find((n) => n.children.join('') === text)!;

/**
 * Colours written out from the theme tokens, independent of the tone table in
 * the component, so a wrong entry in that table fails here.
 */
const TONES = {
  neutral: { surface: colors.status.neutralSurface, border: colors.status.neutral, foreground: colors.status.neutral },
  info: { surface: colors.status.infoSurface, border: colors.status.info, foreground: colors.status.info },
  success: { surface: colors.status.successSurface, border: colors.status.success, foreground: colors.status.success },
  // The border is the lighter amber; the text and icon stay on status.warning.
  warning: { surface: colors.status.warningSurface, border: colors.status.warningGraphic, foreground: colors.status.warning },
  error: { surface: colors.status.errorSurface, border: colors.status.error, foreground: colors.status.error },
} as const;

describe('StatusBadge: anatomy', () => {
  test('is a pill with a 1 dp border and the Figma padding and gap', async () => {
    const r = await t.render(<Badge />);
    const style = flat(pill(r));
    expect(style.flexDirection).toBe('row');
    expect(style.borderWidth).toBe(1);
    expect(style.paddingLeft).toBe(8);
    expect(style.paddingRight).toBe(12);
    expect(style.paddingVertical).toBe(4);
    expect(style.gap).toBe(6);
  });

  test('has a 16 dp icon and a Label/Status text', async () => {
    const r = await t.render(<Badge label="Sample" />);
    const svgs = r.root.findAllByType(Svg);
    expect(svgs).toHaveLength(1);
    expect(svgs[0].props.width).toBe(16);

    const style = flat(labelText(r, 'Sample'));
    const expected = textStyle('labelStatus', 'en');
    expect(style.fontFamily).toBe(expected.fontFamily);
    expect(style.fontSize).toBe(14);
    expect(style.lineHeight).toBe(20);
    expect(style.letterSpacing).toBe(0.1);
  });

  test('the corner radius draws the Figma pill on one line yet never cuts into the icon when wrapped', async () => {
    const r = await t.render(<Badge />);
    const { borderRadius } = flat(pill(r));
    // One line is 30 dp tall (half = 15 dp), and React Native clamps a radius to
    // half the height, so any radius of at least 15 dp is the Figma pill.
    expect(borderRadius).toBeGreaterThanOrEqual(15);
    // A radius of 999 would curve over the first-line icon of a wrapped badge.
    // At the icon's top (7 dp down, 9 dp in) the border must stay left of it.
    expect(borderRadius).toBeLessThanOrEqual(16);
    const r16 = borderRadius as number;
    const borderXAtIconTop = r16 - Math.sqrt(r16 * r16 - (r16 - 7) * (r16 - 7));
    expect(borderXAtIconTop).toBeLessThan(9);
  });

  test('hugs its content instead of stretching across the row', async () => {
    const r = await t.render(<Badge />);
    expect(flat(pill(r)).alignSelf).toBe('flex-start');
  });
});

describe('StatusBadge: tones', () => {
  for (const [tone, expected] of Object.entries(TONES)) {
    test(`${tone}: surface, border, text and icon`, async () => {
      const r = await t.render(<Badge tone={tone as StatusBadgeProps['tone']} label="Sample" />);
      const style = flat(pill(r));
      expect(lower(style.backgroundColor)).toBe(lower(expected.surface));
      expect(lower(style.borderColor)).toBe(lower(expected.border));
      expect(lower(flat(labelText(r, 'Sample')).color)).toBe(lower(expected.foreground));
      expect(lower(r.root.findAllByType(Svg)[0].props.stroke)).toBe(lower(expected.foreground));
    });
  }

  test('any icon from the registry can be used with any tone', async () => {
    const r = await t.render(<Badge icon="lock" tone="success" />);
    expect(r.root.findAllByType(Svg)).toHaveLength(1);
  });
});

describe('StatusBadge: wrapping and language', () => {
  test('a long label wraps: no line limit, no fixed height, and it can shrink', async () => {
    const long = 'A long sample label that has to wrap onto a second line';
    const r = await t.render(<Badge label={long} />);
    const text = labelText(r, long);
    expect(text.props.numberOfLines).toBeUndefined();
    expect(text.props.ellipsizeMode).toBeUndefined();
    expect(flat(text).flexShrink).toBe(1);

    const style = flat(pill(r));
    expect(style.height).toBeUndefined();
    expect(style.minHeight).toBeUndefined();
    expect(style.maxHeight).toBeUndefined();
  });

  test('the icon stays on the first line (top aligned) when the label wraps', async () => {
    const r = await t.render(<Badge />);
    expect(flat(pill(r)).alignItems).toBe('flex-start');
  });

  test('system font scaling stays on', async () => {
    const r = await t.render(<Badge label="Sample" />);
    expect(labelText(r, 'Sample').props.allowFontScaling).not.toBe(false);
  });

  test('a Sinhala label uses Noto Sans Sinhala', async () => {
    const r = await t.render(<Badge label="සිංහල නියැදි පෙළ" />);
    expect(flat(labelText(r, 'සිංහල නියැදි පෙළ')).fontFamily).toBe(textStyle('labelStatus', 'si').fontFamily);
  });

  test('a Tamil label uses Noto Sans Tamil', async () => {
    const r = await t.render(<Badge label="தமிழ் மாதிரி உரை" />);
    expect(flat(labelText(r, 'தமிழ் மாதிரி உரை')).fontFamily).toBe(textStyle('labelStatus', 'ta').fontFamily);
  });
});

describe('StatusBadge: accessibility', () => {
  test('is one accessible text element that speaks the given sentence', async () => {
    const r = await t.render(<Badge accessibilityLabel="Sample status, spoken in full" />);
    const props = pill(r).props;
    expect(props.accessible).toBe(true);
    expect(props.accessibilityRole).toBe('text');
    expect(props.accessibilityLabel).toBe('Sample status, spoken in full');
  });

  test('the icon is decorative and hidden from screen readers', async () => {
    const r = await t.render(<Badge />);
    const svg = r.root.findAllByType(Svg)[0];
    expect(svg.props.accessible).toBe(false);
    expect(svg.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  test('the badge is not interactive', async () => {
    const r = await t.render(<Badge />);
    const props = pill(r).props;
    expect(props.onPress).toBeUndefined();
    expect(props.onStartShouldSetResponder).toBeUndefined();
    expect(props.accessibilityState).toBeUndefined();
  });
});

describe('StatusBadge type contracts', () => {
  test('the spoken label, a valid tone and a registry icon are required', () => {
    const cases = [
      // @ts-expect-error accessibilityLabel is required
      <StatusBadge label="x" icon="clock" tone="info" />,
      // @ts-expect-error unknown tone
      <StatusBadge label="x" icon="clock" tone="offline" accessibilityLabel="x" />,
      // @ts-expect-error unknown icon
      <StatusBadge label="x" icon="not-an-icon" tone="info" accessibilityLabel="x" />,
      // @ts-expect-error the badge takes no press handler
      <StatusBadge label="x" icon="clock" tone="info" accessibilityLabel="x" onPress={() => undefined} />,
      <StatusBadge label="x" icon="clock" tone="info" accessibilityLabel="x" />,
    ];
    expect(cases).toHaveLength(5);
  });
});

describe('feedback components carry no status vocabulary', () => {
  const root = path.join(__dirname, '..', 'src');
  const files: { name: string; text: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        files.push({ name: full, text: fs.readFileSync(full, 'utf8') });
      }
    }
  };
  walk(path.join(root, 'components', 'feedback'));
  files.push({
    name: 'FeedbackSection.tsx',
    text: fs.readFileSync(path.join(root, 'dev', 'sections', 'FeedbackSection.tsx'), 'utf8'),
  });

  // The upload, review, task, quarantine and correction values in the Figma
  // Screen Kit. They belong to the modules that own those states, not here.
  // "approved" is also ordinary English: the Design Kit's documentation notes
  // say "not an approved Figma change", "approved for this implementation stage
  // only" and "not an approved change to the Figma specification", so exactly
  // those phrases are exempt (case-insensitive): "approved Figma", "approved for
  // this implementation stage" and "an approved change to". "Approved" on its own
  // is still a status word (Figma: "Approved, not yet applied").
  const VOCABULARY =
    /\b(draft|pending|syncing|failed|held|quarantined|synced|submitted|in review|verified|flagged|requested|resubmitted|(?<!\ban )approved(?! figma| for this implementation stage)|(?<=\ban )approved(?! change to| figma| for this implementation stage)|applied|rejected|cancelled|assigned|in progress|completed|declined|ingested|released|reclassified)\b/i;

  const code = (text: string) =>
    text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

  test('the component and Design Kit sources are found', () => {
    expect(files.map((f) => f.name.split(/[\\/]/).slice(-1)[0]).sort()).toEqual([
      'FeedbackSection.tsx',
      'InlineMessage.tsx',
      'ResultState.tsx',
      'StatusBadge.tsx',
      'feedbackTones.ts',
    ]);
  });

  test('no upload, review or task status word appears in code or sample text', () => {
    const offenders = files
      .filter((f) => VOCABULARY.test(code(f.text)))
      .map((f) => f.name.split(/[\\/]/).slice(-1)[0]);
    expect(offenders).toEqual([]);
  });

  test('the guard itself recognises the vocabulary it is meant to catch', () => {
    for (const word of ['Pending', 'Synced', 'In review', 'Assigned', 'Quarantined', 'Approved']) {
      expect(VOCABULARY.test(`label="${word}"`)).toBe(true);
    }
    expect(VOCABULARY.test('label="Sample"')).toBe(false);
    // The exemptions are only for the documentation notes' wording.
    expect(VOCABULARY.test('not an approved Figma change')).toBe(false);
    expect(VOCABULARY.test('NOT AN APPROVED FIGMA CHANGE')).toBe(false);
    expect(VOCABULARY.test('approved for this implementation stage only')).toBe(false);
    expect(VOCABULARY.test('Approved For This Implementation Stage')).toBe(false);
    expect(VOCABULARY.test('it is not an approved change to the Figma specification')).toBe(false);
    expect(VOCABULARY.test('It Is Not An Approved Change To The Figma Specification')).toBe(false);
    // Standalone status vocabulary is still caught, including near the exempt words.
    expect(VOCABULARY.test('Approved, not yet applied')).toBe(true);
    expect(VOCABULARY.test('label="Approved"')).toBe(true);
    expect(VOCABULARY.test('an approved record')).toBe(true);
    expect(VOCABULARY.test('approved for review')).toBe(true);
    expect(VOCABULARY.test('approved change to the record')).toBe(true);
  });
});
