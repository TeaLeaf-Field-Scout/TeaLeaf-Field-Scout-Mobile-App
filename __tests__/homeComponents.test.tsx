/**
 * @format
 *
 * Dashboard D1: the five presentational Home components (HomeAppBar,
 * ScopeSummary, StatTile, ListRow, SkeletonCard). Each is checked for what it
 * renders, what the props do, accessibility, and that it holds no data, behaviour
 * or navigation of its own.
 */

import React from 'react';
import { Image, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Icon } from '../src/components/common/Icon';
import { StatusBadge } from '../src/components/feedback/StatusBadge';
import { HomeAppBar, HOME_APP_BAR_LOGO_SIZE } from '../src/features/home/components/HomeAppBar';
import {
  ListRow,
  LIST_ROW_THUMBNAIL_SIZE,
  LIST_ROW_TRAILING_WIDTH,
} from '../src/features/home/components/ListRow';
import { ScopeSummary } from '../src/features/home/components/ScopeSummary';
import {
  SkeletonCard,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
} from '../src/features/home/components/SkeletonCard';
import { StatTile, STAT_TILE_MIN_HEIGHT } from '../src/features/home/components/StatTile';
import { useAppStore } from '../src/store';
import { borderWidth, colors, radius, spacing, textStyle } from '../src/theme';
import type { AppLanguage } from '../src/types';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const nodeFs = require('fs');
const nodePath = require('path');

const t = createTestRenderer();
afterEach(async () => {
  await t.unmountAll();
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('en');
  });
});

type Renderer = ReactTestRenderer.ReactTestRenderer;
const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const iconNames = (r: Renderer) => r.root.findAllByType(Icon).map(i => i.props.name);
const has = (r: Renderer, id: string) =>
  r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
/** The pressable (composite) element that carries the press handler for a testID. */
const pressable = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  return found[found.length - 1];
};
/** The nearest host (native) ancestor of a node whose flattened style satisfies `match`. */
const hostAncestor = (
  node: ReactTestRenderer.ReactTestInstance,
  match: (style: Record<string, unknown>) => boolean,
) => {
  let current = node.parent;
  while (current) {
    if (typeof current.type === 'string' && match(flat(current))) {
      return current;
    }
    current = current.parent;
  }
  throw new Error('No matching host ancestor');
};
const pressablesOf = (r: Renderer) =>
  r.root.findAll(n => typeof n.props.onPress === 'function' && typeof n.type !== 'string');
const sourceOf = (name: string) =>
  nodeFs.readFileSync(
    nodePath.join(__dirname, '..', 'src', 'features', 'home', 'components', `${name}.tsx`),
    'utf8',
  );

// ---------------------------------------------------------------------------
// HomeAppBar
// ---------------------------------------------------------------------------

describe('HomeAppBar', () => {
  const props = () => ({
    title: 'Field Scout',
    language: 'en' as AppLanguage,
    onLanguagePress: jest.fn(),
    languageLabel: 'Language',
    onProfilePress: jest.fn(),
    profileLabel: 'Profile',
    onLogoutPress: jest.fn(),
    logoutLabel: 'Log out',
  });
  const bar = (over: Partial<ReturnType<typeof props>> = {}) =>
    t.render(<HomeAppBar {...props()} {...over} />);

  test('shows the logo, the title, the language selector and the two actions', async () => {
    const r = await bar();
    expect(has(r, 'home-app-bar-logo')).toBe(true);
    expect(texts(r)).toContain('Field Scout');
    expect(has(r, 'home-app-bar-language')).toBe(true);
    expect(has(r, 'home-app-bar-profile')).toBe(true);
    expect(has(r, 'home-app-bar-logout')).toBe(true);
  });

  test('the logo is the approved green asset at 32 dp, decorative and kept in proportion', async () => {
    const r = await bar();
    const logo = r.root.findAllByType(Image)[0];
    expect(logo.props.source).toBe(
      require('../assets/images/brand/tealeaf-field-scout-logo-green.png'),
    );
    expect(logo.props.source).not.toBe(require('../assets/images/brand/tealeaf-logo.png'));
    expect(logo.props.source).not.toBe(
      require('../assets/images/brand/tealeaf-field-scout-logo.png'),
    );
    expect(HOME_APP_BAR_LOGO_SIZE).toBe(32);
    expect(flat(logo)).toMatchObject({ width: 32, height: 32 });
    expect(logo.props.resizeMode).toBe('contain');
    expect(logo.props.accessible).toBe(false);
    expect(logo.props.importantForAccessibility).toBe('no');
  });

  test('the title is Poppins SemiBold 20, one line with an ellipsis, a header whose label is the full text', async () => {
    const r = await bar({ title: 'A much longer Home title that cannot fit' });
    const title = byTestId(r, 'home-app-bar-title');
    const expected = textStyle('headingSection', 'en');
    expect(flat(title)).toMatchObject({
      fontFamily: expected.fontFamily,
      fontSize: 20,
      lineHeight: 28,
      color: colors.text.primary,
    });
    expect(title.props.numberOfLines).toBe(1);
    expect(title.props.ellipsizeMode).toBe('tail');
    expect(title.props.accessibilityRole).toBe('header');
    expect(title.props.accessibilityLabel).toBe('A much longer Home title that cannot fit');
  });

  test('the language selector is the existing LanguageSelector and only reports a press', async () => {
    const p = props();
    const r = await t.render(<HomeAppBar {...p} />);
    expect(texts(r)).toContain('EN');
    expect(iconNames(r)).toEqual(expect.arrayContaining(['globe', 'chevron-down']));
    const selector = byTestId(r, 'home-app-bar-language');
    expect(selector.props.accessibilityLabel).toBe('Language');
    expect(selector.props.accessibilityRole).toBe('button');
    await ReactTestRenderer.act(() => pressable(r, 'home-app-bar-language').props.onPress({}));
    expect(p.onLanguagePress).toHaveBeenCalledTimes(1);
    // It opens no sheet and does not change the language by itself.
    expect(r.root.findAllByType(Modal)).toHaveLength(0);
    expect(useAppStore.getState().language).toBe('en');
  });

  test.each([
    ['si', 'සිං'],
    ['ta', 'தமிழ்'],
  ] as const)('the selector shows the %s label from the existing options', async (language, label) => {
    const r = await bar({ language });
    expect(texts(r)).toContain(label);
  });

  test('Profile and Logout are 48 x 48 dp buttons with their own spoken names and icons', async () => {
    const r = await bar();
    for (const [id, name, label] of [
      ['home-app-bar-profile', 'user', 'Profile'],
      ['home-app-bar-logout', 'log-out', 'Log out'],
    ] as const) {
      const action = byTestId(r, id);
      expect(action.props.accessibilityRole).toBe('button');
      expect(action.props.accessibilityLabel).toBe(label);
      expect(flat(action)).toMatchObject({ width: 48, height: 48 });
      expect(iconNames(r)).toContain(name);
    }
  });

  test('each action calls only its own callback, once', async () => {
    const p = props();
    const r = await t.render(<HomeAppBar {...p} />);
    await ReactTestRenderer.act(() => pressable(r, 'home-app-bar-profile').props.onPress({}));
    expect(p.onProfilePress).toHaveBeenCalledTimes(1);
    expect(p.onLogoutPress).not.toHaveBeenCalled();
    expect(p.onLanguagePress).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() => pressable(r, 'home-app-bar-logout').props.onPress({}));
    expect(p.onLogoutPress).toHaveBeenCalledTimes(1);
    expect(p.onProfilePress).toHaveBeenCalledTimes(1);
  });

  test('keyboard focus shows a ring on an action and hides it on blur', async () => {
    const r = await bar();
    expect(has(r, 'home-app-bar-profile-focus-ring')).toBe(false);
    await ReactTestRenderer.act(() => pressable(r, 'home-app-bar-profile').props.onFocus());
    expect(has(r, 'home-app-bar-profile-focus-ring')).toBe(true);
    await ReactTestRenderer.act(() => pressable(r, 'home-app-bar-profile').props.onBlur());
    expect(has(r, 'home-app-bar-profile-focus-ring')).toBe(false);
  });

  test('narrow screens: only the title shrinks, so it can never overlap a control', async () => {
    const r = await bar();
    expect(flat(byTestId(r, 'home-app-bar-title'))).toMatchObject({ flex: 1, minWidth: 0 });
    expect(flat(r.root.findAllByType(Image)[0]).flexShrink).toBe(0);
    for (const id of ['home-app-bar-profile', 'home-app-bar-logout']) {
      expect(flat(byTestId(r, id)).flexShrink).toBe(0);
    }
    const selectorBox = hostAncestor(byTestId(r, 'home-app-bar-language'), style => style.flexShrink === 0);
    expect(flat(selectorBox).flexShrink).toBe(0);
    // The fixed items: 16 left + 32 logo + 8 + [title] + 8 + the selector + 2 x 48 + 4 right. Even with a
    // generous 110 dp selector that leaves room for the title on the 280 dp minimum width.
    const fixed = 16 + 32 + 8 + 8 + 110 + 48 + 48 + 4;
    expect(280 - fixed).toBeGreaterThan(0);
    const row = byTestId(r, 'home-app-bar').children[0] as unknown as { props: { style?: unknown } };
    expect(flat(row)).toMatchObject({
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing[8],
      paddingLeft: spacing[16],
      paddingRight: spacing[4],
      minHeight: 56,
    });
  });

  test('the bar sits below the top inset with the canvas colour and a divider', async () => {
    let r!: Renderer;
    await ReactTestRenderer.act(async () => {
      r = ReactTestRenderer.create(
        <SafeAreaProvider
          initialMetrics={{
            frame: { x: 0, y: 0, width: 393, height: 852 },
            insets: { top: 24, left: 0, right: 0, bottom: 0 },
          }}
        >
          <HomeAppBar {...props()} />
        </SafeAreaProvider>,
      );
    });
    const style = flat(byTestId(r, 'home-app-bar'));
    expect(style).toMatchObject({
      paddingTop: 24,
      backgroundColor: colors.background.canvas,
      borderBottomColor: colors.border.divider,
      borderBottomWidth: borderWidth.default,
    });
    await ReactTestRenderer.act(() => r.unmount());
  });

  test('it does not use the authentication branding components', () => {
    const source = sourceOf('HomeAppBar');
    expect(source).not.toMatch(/BrandHeader|BrandWordmark|features\/auth/);
    expect(source).toContain('tealeaf-field-scout-logo-green.png');
    expect(source).not.toContain('tealeaf-logo.png');
  });
});

// ---------------------------------------------------------------------------
// ScopeSummary
// ---------------------------------------------------------------------------

describe('ScopeSummary', () => {
  test('shows the supplied scope line and the optional secondary line, exactly as given', async () => {
    const r = await t.render(<ScopeSummary summary="Scope line X-1 · Z" meta="Meta line Q" />);
    expect(texts(r)).toEqual(['Scope line X-1 · Z', 'Meta line Q']);
    expect(iconNames(r)).toEqual(['map']);
  });

  test('the secondary line is optional', async () => {
    const r = await t.render(<ScopeSummary summary="Only the scope line" />);
    expect(texts(r)).toEqual(['Only the scope line']);
    expect(has(r, 'scope-summary-meta')).toBe(false);
  });

  test('typography: Poppins SemiBold 16 for the scope line, Inter 14 for the meta', async () => {
    const r = await t.render(<ScopeSummary summary="S" meta="M" />);
    expect(flat(byTestId(r, 'scope-summary-summary'))).toMatchObject({
      fontFamily: textStyle('headingCard', 'en').fontFamily,
      fontSize: 16,
      color: colors.text.primary,
    });
    expect(flat(byTestId(r, 'scope-summary-meta'))).toMatchObject({
      fontFamily: textStyle('bodySmall', 'en').fontFamily,
      fontSize: 14,
      color: colors.text.secondary,
    });
  });

  test('uses the Figma card geometry and the surface tokens', async () => {
    const r = await t.render(<ScopeSummary summary="S" meta="M" />);
    expect(flat(byTestId(r, 'scope-summary'))).toMatchObject({
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing[12],
      paddingVertical: spacing[12],
      paddingHorizontal: spacing[16],
      borderRadius: radius.control,
      borderWidth: borderWidth.default,
      borderColor: colors.border.default,
      backgroundColor: colors.background.surface,
    });
    expect(r.root.findAllByType(Icon)[0].props.color).toBe(colors.text.brand);
  });

  test('the text wraps instead of truncating, so long or Sinhala/Tamil text grows the card', async () => {
    const r = await t.render(
      <ScopeSummary summary="සිංහල හෝ දිගු පෙළක්" meta="தமிழ் நீண்ட உரை" />,
    );
    for (const id of ['scope-summary-summary', 'scope-summary-meta']) {
      expect(byTestId(r, id).props.numberOfLines).toBeUndefined();
    }
    expect(flat(hostAncestor(byTestId(r, 'scope-summary-summary'), style => style.flex === 1))).toMatchObject({
      flex: 1,
      minWidth: 0,
    });
  });

  test('it is read-only: no button, input, selector or press handler of any kind', async () => {
    const r = await t.render(<ScopeSummary summary="S" meta="M" />);
    expect(r.root.findAllByType(Pressable)).toHaveLength(0);
    expect(r.root.findAllByType(TextInput)).toHaveLength(0);
    expect(pressablesOf(r)).toHaveLength(0);
    const roles = r.root
      .findAll(n => typeof n.props.accessibilityRole === 'string')
      .map(n => n.props.accessibilityRole);
    for (const role of ['button', 'radio', 'combobox', 'adjustable', 'menu', 'menuitem']) {
      expect(roles).not.toContain(role);
    }
    const source = sourceOf('ScopeSummary');
    expect(source).not.toMatch(/Pressable|TextInput|onPress|onChange|useState/);
  });

  test('it is one accessible element that reads both lines, unless a label is given', async () => {
    const both = await t.render(<ScopeSummary summary="S1" meta="M1" />);
    const node = byTestId(both, 'scope-summary');
    expect(node.props.accessible).toBe(true);
    expect(node.props.accessibilityLabel).toBe('S1. M1');
    const only = await t.render(<ScopeSummary summary="Only" testID="s2" />);
    expect(byTestId(only, 's2').props.accessibilityLabel).toBe('Only');
    const custom = await t.render(<ScopeSummary summary="S" meta="M" accessibilityLabel="Spoken" testID="s3" />);
    expect(byTestId(custom, 's3').props.accessibilityLabel).toBe('Spoken');
  });
});

// ---------------------------------------------------------------------------
// StatTile
// ---------------------------------------------------------------------------

describe('StatTile', () => {
  test('shows the supplied icon, number and label', async () => {
    const r = await t.render(<StatTile icon="file-text" value={7} label="Label A" />);
    expect(texts(r)).toEqual(['7', 'Label A']);
    expect(iconNames(r)).toEqual(['file-text']);
  });

  test.each([0, 1, 3, 25, 1234])('shows %s exactly as given (zero is a normal value)', async value => {
    const r = await t.render(<StatTile icon="clock" value={value} label="L" />);
    expect(texts(r)[0]).toBe(String(value));
  });

  test('works for the three Figma uses with different icons and words', async () => {
    const r = await t.render(
      <View>
        <StatTile testID="a" icon="file-text" value={2} label="A label" />
        <StatTile testID="b" icon="clock" value={3} label="B label" />
        <StatTile testID="c" icon="alert-circle" value={1} label="C label" />
      </View>,
    );
    expect(iconNames(r)).toEqual(['file-text', 'clock', 'alert-circle']);
    expect(texts(r)).toEqual(['2', 'A label', '3', 'B label', '1', 'C label']);
  });

  test('typography: Poppins SemiBold 24 for the number, Inter 14 for the label', async () => {
    const r = await t.render(<StatTile icon="clock" value={3} label="L" />);
    expect(flat(byTestId(r, 'stat-tile-value'))).toMatchObject({
      fontFamily: textStyle('headingPage', 'en').fontFamily,
      fontSize: 24,
      lineHeight: 32,
      color: colors.text.primary,
    });
    expect(flat(byTestId(r, 'stat-tile-label'))).toMatchObject({
      fontFamily: textStyle('bodySmall', 'en').fontFamily,
      fontSize: 14,
      color: colors.text.secondary,
    });
    expect(r.root.findAllByType(Icon)[0].props.size).toBe('md');
    expect(r.root.findAllByType(Icon)[0].props.color).toBe(colors.text.secondary);
  });

  test('uses the Figma tile geometry and the theme tokens', async () => {
    const r = await t.render(<StatTile icon="clock" value={3} label="L" />);
    expect(STAT_TILE_MIN_HEIGHT).toBe(106);
    expect(flat(byTestId(r, 'stat-tile'))).toMatchObject({
      flex: 1,
      minHeight: 106,
      gap: spacing[4],
      padding: spacing[12],
      borderRadius: radius.control,
      borderWidth: borderWidth.default,
      borderColor: colors.border.default,
      backgroundColor: colors.background.surfaceRaised,
    });
  });

  test('three tiles in a row with an 8 dp gap share the width equally; a parent style can adjust a tile', async () => {
    const r = await t.render(
      <View style={{ flexDirection: 'row', gap: spacing[8] }}>
        <StatTile testID="a" icon="clock" value={1} label="A" />
        <StatTile testID="b" icon="clock" value={2} label="B" style={{ opacity: 0.5 }} />
        <StatTile testID="c" icon="clock" value={3} label="C" />
      </View>,
    );
    for (const id of ['a', 'b', 'c']) {
      expect(flat(byTestId(r, id)).flex).toBe(1);
      expect(flat(byTestId(r, id)).minWidth).toBe(0);
    }
    expect(flat(byTestId(r, 'b')).opacity).toBe(0.5);
  });

  test('a long or wrapped label is not truncated', async () => {
    const r = await t.render(<StatTile icon="clock" value={3} label="A much longer label that wraps over lines" />);
    expect(byTestId(r, 'stat-tile-label').props.numberOfLines).toBeUndefined();
  });

  test('it is one accessible element that reads the name and the number together, unless a label is given', async () => {
    const zero = await t.render(<StatTile icon="clock" value={0} label="Label A" testID="t1" />);
    expect(byTestId(zero, 't1').props.accessible).toBe(true);
    expect(byTestId(zero, 't1').props.accessibilityLabel).toBe('Label A: 0');
    const custom = await t.render(
      <StatTile icon="clock" value={3} label="L" accessibilityLabel="Three waiting" testID="t2" />,
    );
    expect(byTestId(custom, 't2').props.accessibilityLabel).toBe('Three waiting');
  });

  test('it holds no data and no behaviour: nothing to press, no default numbers or words', async () => {
    const r = await t.render(<StatTile icon="clock" value={4} label="Only this" />);
    expect(pressablesOf(r)).toHaveLength(0);
    expect(texts(r)).toEqual(['4', 'Only this']);
    const source = sourceOf('StatTile');
    expect(source).not.toMatch(/useState|useEffect|fetch|useQuery|onPress|Pressable/);
  });
});

// ---------------------------------------------------------------------------
// ListRow
// ---------------------------------------------------------------------------

describe('ListRow', () => {
  test('a title-only row shows just the title: no thumbnail, subtitle, status or trailing icon, and it is not a button', async () => {
    const r = await t.render(<ListRow title="Only a title" />);
    expect(texts(r)).toEqual(['Only a title']);
    expect(has(r, 'list-row-thumbnail')).toBe(false);
    expect(has(r, 'list-row-subtitle')).toBe(false);
    expect(has(r, 'list-row-status')).toBe(false);
    expect(has(r, 'list-row-trailing')).toBe(false);
    expect(iconNames(r)).toEqual([]);
    expect(byTestId(r, 'list-row').props.accessibilityRole).toBeUndefined();
    expect(pressablesOf(r)).toHaveLength(0);
  });

  test('title and subtitle: Poppins SemiBold 16 and Inter 14 in the primary and secondary text colours', async () => {
    const r = await t.render(<ListRow title="Title A" subtitle="Subtitle B" />);
    expect(texts(r)).toEqual(['Title A', 'Subtitle B']);
    expect(flat(byTestId(r, 'list-row-title'))).toMatchObject({
      fontFamily: textStyle('headingCard', 'en').fontFamily,
      fontSize: 16,
      color: colors.text.primary,
    });
    expect(flat(byTestId(r, 'list-row-subtitle'))).toMatchObject({
      fontFamily: textStyle('bodySmall', 'en').fontFamily,
      fontSize: 14,
      color: colors.text.secondary,
    });
  });

  test('text wraps instead of truncating, so a long title or subtitle makes the row taller', async () => {
    const r = await t.render(<ListRow title="A very long title" subtitle="A very long subtitle that wraps" />);
    expect(byTestId(r, 'list-row-title').props.numberOfLines).toBeUndefined();
    expect(byTestId(r, 'list-row-subtitle').props.numberOfLines).toBeUndefined();
    expect(flat(hostAncestor(byTestId(r, 'list-row-title'), style => style.flex === 1))).toMatchObject({ flex: 1, minWidth: 0 });
  });

  test('an optional leading icon is a 48 dp rounded thumbnail on the surface colour', async () => {
    const r = await t.render(<ListRow title="T" leadingIcon="image" />);
    expect(LIST_ROW_THUMBNAIL_SIZE).toBe(48);
    expect(flat(byTestId(r, 'list-row-thumbnail'))).toMatchObject({
      width: 48,
      height: 48,
      borderRadius: radius.sm,
      backgroundColor: colors.background.surface,
    });
    const icon = r.root.findAllByType(Icon)[0];
    expect(icon.props).toMatchObject({ name: 'image', size: 'md', color: colors.text.muted });
  });

  test('an optional status is shown under the subtitle exactly as supplied, with no value of its own', async () => {
    const r = await t.render(
      <ListRow
        title="OBS-X"
        subtitle="Meta line"
        status={<StatusBadge label="Status Z" icon="check-circle" tone="success" accessibilityLabel="Status Z spoken" />}
      />,
    );
    expect(texts(r)).toEqual(['OBS-X', 'Meta line', 'Status Z']);
    expect(has(r, 'list-row-status')).toBe(true);
    expect(flat(byTestId(r, 'list-row-status')).alignSelf).toBe('flex-start');
    const noStatus = await t.render(<ListRow title="OBS-Y" subtitle="Meta" testID="r2" />);
    expect(has(noStatus, 'r2-status')).toBe(false);
  });

  test('a pressable row shows a right chevron in a 32 x 48 box by default; a different icon can be given', async () => {
    const r = await t.render(<ListRow title="T" onPress={() => {}} />);
    expect(iconNames(r)).toEqual(['chevron-right']);
    expect(LIST_ROW_TRAILING_WIDTH).toBe(32);
    expect(flat(byTestId(r, 'list-row-trailing'))).toMatchObject({ width: 32, minHeight: 48 });
    const custom = await t.render(<ListRow title="T" trailingIcon="chevron-down" testID="r2" />);
    expect(iconNames(custom)).toEqual(['chevron-down']);
    expect(has(custom, 'r2-trailing')).toBe(true);
  });

  test('pressing calls the callback once; the row is a button; its spoken label is used when given', async () => {
    const onPress = jest.fn();
    const r = await t.render(<ListRow title="T" subtitle="S" accessibilityLabel="Spoken row" onPress={onPress} />);
    const row = byTestId(r, 'list-row');
    expect(row.props.accessibilityRole).toBe('button');
    expect(row.props.accessibilityLabel).toBe('Spoken row');
    await ReactTestRenderer.act(() => pressable(r, 'list-row').props.onPress({}));
    expect(onPress).toHaveBeenCalledTimes(1);
    const unlabeled = await t.render(<ListRow title="T" onPress={() => {}} testID="r2" />);
    expect(byTestId(unlabeled, 'r2').props.accessibilityLabel).toBeUndefined();
  });

  test('the whole row is the target and is at least 48 dp high', async () => {
    const r = await t.render(<ListRow title="T" onPress={() => {}} />);
    const box = r.root.findAll(n => typeof n.type === 'string' && flat(n).minHeight === 48 && flat(n).borderWidth === 1)[0];
    expect(box).toBeDefined();
    expect(flat(byTestId(r, 'list-row')).alignSelf).toBe('stretch');
  });

  test('card geometry and tokens: 12 / 8 / 12 / 12 padding, 12 dp gap, radius 12, 1 dp default border, raised surface', async () => {
    const r = await t.render(<ListRow title="T" onPress={() => {}} />);
    const box = r.root.findAll(n => typeof n.type === 'string' && flat(n).borderWidth === 1)[0];
    expect(flat(box)).toMatchObject({
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing[12],
      paddingTop: spacing[12],
      paddingRight: spacing[8],
      paddingBottom: spacing[12],
      paddingLeft: spacing[12],
      borderRadius: radius.control,
      borderColor: colors.border.default,
      backgroundColor: colors.background.surfaceRaised,
    });
  });

  test('while pressed the row fills with the surface colour; its size does not change', async () => {
    const r = await t.render(<ListRow title="T" onPress={() => {}} />);
    const holder = r.root.findAll(n => n.props.testID === 'list-row' && typeof n.props.children === 'function')[0];
    const render = holder.props.children as (s: { pressed: boolean }) => React.ReactElement;
    const idle = await t.render(render({ pressed: false }));
    const pressed = await t.render(render({ pressed: true }));
    const box = (x: Renderer) => x.root.findAll(n => typeof n.type === 'string' && flat(n).borderWidth === 1)[0];
    expect(flat(box(idle)).backgroundColor).toBe(colors.background.surfaceRaised);
    expect(flat(box(pressed)).backgroundColor).toBe(colors.background.surface);
    expect(flat(box(pressed)).minHeight).toBe(flat(box(idle)).minHeight);
  });

  test('keyboard focus shows a ring on a pressable row and hides it on blur', async () => {
    const r = await t.render(<ListRow title="T" onPress={() => {}} />);
    expect(has(r, 'list-row-focus-ring')).toBe(false);
    await ReactTestRenderer.act(() => pressable(r, 'list-row').props.onFocus());
    expect(has(r, 'list-row-focus-ring')).toBe(true);
    await ReactTestRenderer.act(() => pressable(r, 'list-row').props.onBlur());
    expect(has(r, 'list-row-focus-ring')).toBe(false);
  });

  test('it does not navigate or know any task or status rule', async () => {
    // Rendering without a NavigationContainer works only because the row never reaches for navigation.
    const r = await t.render(<ListRow title="My Tasks" subtitle="Anything" onPress={() => {}} />);
    expect(texts(r)).toEqual(['My Tasks', 'Anything']);
    const source = sourceOf('ListRow');
    expect(source).not.toMatch(/useNavigation|navigate\(|features\/tasks|useQuery|fetch/);
  });
});

// ---------------------------------------------------------------------------
// SkeletonCard
// ---------------------------------------------------------------------------

describe('SkeletonCard', () => {
  test('draws three grey bars with the Figma widths, 12 dp high with a 6 dp radius', async () => {
    const r = await t.render(<SkeletonCard />);
    expect(SKELETON_BAR_HEIGHT).toBe(12);
    expect([...SKELETON_BAR_WIDTHS]).toEqual([220, 280, 96]);
    [220, 280, 96].forEach((width, index) => {
      expect(flat(byTestId(r, `skeleton-card-bar-${index}`))).toMatchObject({
        width,
        height: 12,
        borderRadius: 6,
        backgroundColor: colors.background.surfaceSubtle,
      });
    });
  });

  test('the bars are capped at the card width, so a narrow screen cannot overflow', async () => {
    const r = await t.render(<SkeletonCard />);
    for (const index of [0, 1, 2]) {
      expect(flat(byTestId(r, `skeleton-card-bar-${index}`)).maxWidth).toBe('100%');
    }
  });

  test('the card uses the Figma card geometry and tokens', async () => {
    const r = await t.render(<SkeletonCard />);
    expect(flat(byTestId(r, 'skeleton-card'))).toMatchObject({
      alignSelf: 'stretch',
      gap: spacing[8],
      padding: spacing[16],
      borderRadius: radius.control,
      borderWidth: borderWidth.default,
      borderColor: colors.border.default,
      backgroundColor: colors.background.surfaceRaised,
    });
  });

  test('it is hidden from screen readers and shows no text', async () => {
    const r = await t.render(<SkeletonCard />);
    const card = byTestId(r, 'skeleton-card');
    expect(card.props.accessible).toBe(false);
    expect(card.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(card.props.accessibilityElementsHidden).toBe(true);
    expect(hostElements(r, 'Text')).toHaveLength(0);
  });

  test('several can be stacked, each with its own test ids', async () => {
    const r = await t.render(
      <View>
        <SkeletonCard testID="s1" />
        <SkeletonCard testID="s2" />
        <SkeletonCard testID="s3" />
        <SkeletonCard testID="s4" />
      </View>,
    );
    for (const id of ['s1', 's2', 's3', 's4']) {
      expect(has(r, id)).toBe(true);
      expect(has(r, `${id}-bar-2`)).toBe(true);
    }
  });

  test('it has no data, timer, animation or loading logic', () => {
    expect(sourceOf('SkeletonCard')).not.toMatch(
      /Animated|setTimeout|setInterval|useEffect|useState|fetch|useQuery|onPress|requestAnimationFrame/,
    );
  });
});

// ---------------------------------------------------------------------------
// All five
// ---------------------------------------------------------------------------

describe('the five Home components together', () => {
  const FILES = ['HomeAppBar', 'ScopeSummary', 'StatTile', 'ListRow', 'SkeletonCard'];

  test.each(FILES)('%s uses theme tokens only: no raw colour and no disabled font scaling', name => {
    const source = sourceOf(name);
    expect(source).toMatch(/from '..\/..\/..\/theme'/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/rgba?\(/);
    expect(source).not.toMatch(/allowFontScaling\s*=\s*\{?\s*false/);
  });

  test.each(FILES)('%s is presentational: no service, store, navigation, mock data or backend', name => {
    const source = sourceOf(name);
    expect(source).not.toMatch(
      /services\/|from '..\/..\/..\/store|useNavigation|@react-navigation|react-query|authStore|workspace|tasksSource|features\/tasks|features\/auth|sample|mock/i,
    );
  });

  test.each(FILES)('%s is not referenced by the root or tab navigators (the Home screen uses it)', name => {
    for (const file of ['navigation/RootNavigator.tsx', 'navigation/MainTabNavigator.tsx']) {
      const content = nodeFs.readFileSync(nodePath.join(__dirname, '..', 'src', file), 'utf8');
      expect(content).not.toContain(name);
    }
  });
});
