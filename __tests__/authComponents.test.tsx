/**
 * @format
 */

import React from 'react';
import { Image, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { Icon } from '../src/components/common/Icon';
import {
  BrandHeader,
  BRAND_LOGO_SIZE,
  BRAND_LOGO_SOURCE,
} from '../src/features/auth/components/BrandHeader';
import {
  BrandWordmark,
  WORDMARK_DARK_GREEN,
  WORDMARK_GREEN,
} from '../src/features/auth/components/BrandWordmark';
import {
  CONNECTION_BADGE_HEIGHT,
  ConnectionBadge,
} from '../src/features/auth/components/ConnectionBadge';
import {
  POINTER_HEIGHT,
  POINTER_WIDTH,
  PasswordRequirements,
} from '../src/features/auth/components/PasswordRequirements';
import type { PasswordRequirementsLabels } from '../src/features/auth/components/PasswordRequirements';
import { evaluatePasswordRules, PASSWORD_RULE_IDS } from '../src/features/auth/passwordRules';
import { useAppStore } from '../src/store';
import { borderWidth, colors, elevation, fontFiles, textStyle } from '../src/theme';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';

const t = createTestRenderer();
afterEach(async () => {
  await t.unmountAll();
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('en');
  });
});

const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
/** The text of every Text element whose children are plain strings (not a Text wrapping other Text). */
const textsOf = (r: ReactTestRenderer.ReactTestRenderer) =>
  hostElements(r, 'Text')
    .filter(n => n.children.every(child => typeof child === 'string'))
    .map(n => n.children.join(''));

describe('PasswordRequirements', () => {
  const labels: PasswordRequirementsLabels = {
    title: 'Password Requirements',
    rules: {
      minLength: 'At least 12 characters',
      uppercase: 'At least one uppercase letter (A–Z)',
      lowercase: 'At least one lowercase letter (a–z)',
      digit: 'At least one number (0–9)',
      special: 'At least one special character',
    },
    progress: '3 of 5 requirements met',
    allMet: 'All requirements met',
    metLabel: 'met',
    unmetLabel: 'not met',
  };
  const render = (password: string, over: Partial<PasswordRequirementsLabels> = {}) =>
    t.render(
      <PasswordRequirements
        evaluation={evaluatePasswordRules(password)}
        labels={{ ...labels, ...over }}
        testID="pr"
      />,
    );
  const rule = (r: ReactTestRenderer.ReactTestRenderer, id: string) => byTestId(r, `pr-rule-${id}`);

  test('shows the heading, the progress line and all five rules', async () => {
    const r = await render('');
    const texts = textsOf(r);
    expect(texts).toContain('Password Requirements');
    expect(texts).toContain('3 of 5 requirements met');
    for (const id of PASSWORD_RULE_IDS) {
      expect(texts).toContain(labels.rules[id]);
    }
    expect(PASSWORD_RULE_IDS).toHaveLength(5);
  });

  test('an empty password: every rule is spoken as not met and the "all met" line is absent', async () => {
    const r = await render('');
    for (const id of PASSWORD_RULE_IDS) {
      expect(rule(r, id).props.accessibilityLabel).toBe(`${labels.rules[id]}, not met`);
    }
    expect(textsOf(r)).not.toContain('All requirements met');
  });

  test('a rule that is met is spoken as met, the others as not met', async () => {
    const r = await render('a');
    expect(rule(r, 'lowercase').props.accessibilityLabel).toBe(
      'At least one lowercase letter (a–z), met',
    );
    expect(rule(r, 'uppercase').props.accessibilityLabel).toBe(
      'At least one uppercase letter (A–Z), not met',
    );
  });

  test('a met rule uses a different icon from an unmet rule (not colour alone)', async () => {
    const unmet = await render('');
    const met = await render('Abcdefgh1!xy');
    const iconProps = (r: ReactTestRenderer.ReactTestRenderer, id: string) =>
      JSON.stringify(rule(r, id).findAll(n => (n.type as unknown) === 'RNSVGPath').map(n => n.props.d));
    expect(iconProps(met, 'digit')).not.toBe(iconProps(unmet, 'digit'));
  });

  test('"All requirements met" replaces the progress line only when all five pass', async () => {
    const partial = await render('Abcdefgh1!x');
    expect(textsOf(partial)).toContain('3 of 5 requirements met');
    expect(textsOf(partial)).not.toContain('All requirements met');

    const full = await render('Abcdefgh1!xy');
    expect(textsOf(full)).toContain('All requirements met');
    expect(textsOf(full)).not.toContain('3 of 5 requirements met');
    expect(flat(byTestId(full, 'pr-progress')).color).toBe(colors.text.brand);
  });

  test('the progress line is announced politely when it changes', async () => {
    const r = await render('');
    expect(byTestId(r, 'pr-progress').props.accessibilityLiveRegion).toBe('polite');
  });

  test('shows Sinhala and Tamil labels from the caller without altering them', async () => {
    const r = await render('', {
      title: 'මුරපද අවශ්‍යතා',
      progress: '5 න් 3ක් සම්පූර්ණයි',
      rules: { ...labels.rules, minLength: 'අවම වශයෙන් අක්ෂර 12ක්', digit: 'குறைந்தது ஒரு இலக்கம்' },
    });
    const texts = textsOf(r);
    for (const s of ['මුරපද අවශ්‍යතා', '5 න් 3ක් සම්පූර්ණයි', 'අවම වශයෙන් අක්ෂර 12ක්', 'குறைந்தது ஒரு இலக்கம்']) {
      expect(texts).toContain(s);
    }
  });

  test('never receives or shows the password', async () => {
    const r = await render('Sup3r-Secret-Value!');
    expect(JSON.stringify(r.toJSON())).not.toContain('Sup3r-Secret-Value');
  });
});

describe('PasswordRequirements: Figma popover', () => {
  const labels: PasswordRequirementsLabels = {
    title: 'Password Requirements',
    rules: {
      minLength: 'a',
      uppercase: 'b',
      lowercase: 'c',
      digit: 'd',
      special: 'e',
    },
    progress: '3 of 5',
    allMet: 'All',
    metLabel: 'met',
    unmetLabel: 'not met',
  };
  const render = (password: string) =>
    t.render(
      <PasswordRequirements
        evaluation={evaluatePasswordRules(password)}
        labels={labels}
        testID='pr'
      />,
    );
  const paths = (node: { findAll: (p: (n: { type: unknown }) => boolean) => { props: { d?: string } }[] }) =>
    node.findAll(n => (n.type as unknown) === 'RNSVGPath').map(n => n.props.d);

  test('has a pointer on its top edge, directed at the field above, hidden from screen readers', async () => {
    const r = await render('');
    const pointer = byTestId(r, 'pr-pointer');
    expect(pointer.props.accessible).toBe(false);
    expect(pointer.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(pointer.props.pointerEvents).toBe('none');
    expect(flat(pointer)).toMatchObject({ position: 'absolute', left: 24, top: -7 });
    expect([POINTER_WIDTH, POINTER_HEIGHT]).toEqual([14, 8]);
    const polygon = r.root.findAll(n => (n.type as unknown) === 'RNSVGPolygon' || n.props.points !== undefined);
    expect(polygon.length).toBeGreaterThan(0);
  });

  test('is a raised card: Elevation/2 shadow, 16 dp radius, 1 dp border', async () => {
    const r = await render('');
    const card = byTestId(r, 'pr');
    expect(flat(card).boxShadow).toEqual([elevation.overlay]);
    expect(flat(card)).toMatchObject({
      borderRadius: 16,
      borderWidth: borderWidth.default,
      borderColor: colors.border.default,
      backgroundColor: colors.background.surfaceRaised,
    });
  });

  test('a met rule shows a plain tick and an unmet rule a cross, exactly like the Icon registry', async () => {
    const tick = await t.render(<Icon name='check' size='sm' />);
    const cross = await t.render(<Icon name='x' size='sm' />);
    const r = await render('a');
    expect(paths(byTestId(r, 'pr-rule-lowercase'))).toEqual(paths(tick.root));
    expect(paths(byTestId(r, 'pr-rule-digit'))).toEqual(paths(cross.root));
    expect(paths(tick.root)).not.toEqual(paths(cross.root));
  });

  test('keeps the same five rules, labels and spoken met/unmet states', async () => {
    const r = await render('Abcdefgh1!xy');
    for (const id of PASSWORD_RULE_IDS) {
      expect(byTestId(r, `pr-rule-${id}`).props.accessibilityLabel).toBe(`${labels.rules[id]}, met`);
    }
    const none = await render('');
    expect(byTestId(none, 'pr-rule-special').props.accessibilityLabel).toBe('e, not met');
    expect(textStyle('bodySmall', 'en').fontSize).toBe(14);
  });
});

describe('ConnectionBadge', () => {
  const render = (state: 'online' | 'offline' | 'unknown') =>
    t.render(
      <ConnectionBadge
        state={state}
        onlineLabel="Online"
        offlineLabel="Offline"
        onlineAccessibilityLabel="You are online"
        offlineAccessibilityLabel="You are offline"
        testID="cb"
      />,
    );

  test('online shows the word "Online" and its spoken sentence', async () => {
    const r = await render('online');
    expect(textsOf(r)).toEqual(['Online']);
    expect(byTestId(r, 'cb').props.accessibilityLabel).toBe('You are online');
  });

  test('offline shows the word "Offline" and its spoken sentence', async () => {
    const r = await render('offline');
    expect(textsOf(r)).toEqual(['Offline']);
    expect(byTestId(r, 'cb').props.accessibilityLabel).toBe('You are offline');
  });

  test('online and offline differ in icon and word, not only colour', async () => {
    const online = await render('online');
    const offline = await render('offline');
    const paths = (r: ReactTestRenderer.ReactTestRenderer) =>
      JSON.stringify(r.root.findAll(n => (n.type as unknown) === 'RNSVGPath').map(n => n.props.d));
    expect(paths(online)).not.toBe(paths(offline));
    expect(textsOf(online)).not.toEqual(textsOf(offline));
  });

  test.each(['online', 'offline'] as const)(
    '%s badge is the 38 dp Figma pill, not the 30 dp status badge',
    async state => {
      const r = await render(state);
      const pill = flat(byTestId(r, 'cb'));
      expect(CONNECTION_BADGE_HEIGHT).toBe(38);
      expect(pill.minHeight).toBe(38);
      // 20 dp label + 8 dp above and below + 1 dp border each side = 38 dp.
      expect(
        (textStyle('labelStatus', 'en').lineHeight as number) +
          2 * (pill.paddingVertical as number) +
          2 * (pill.borderWidth as number),
      ).toBe(38);
      expect(pill.borderRadius).toBe(999);
    },
  );

  test('unknown renders nothing: no badge claims a connection that is not known', async () => {
    const r = await render('unknown');
    expect(r.toJSON()).toBeNull();
  });
});

describe('BrandHeader', () => {
  test('shows the new logo image and the wordmark as one heading', async () => {
    const r = await t.render(<BrandHeader testID="bh" />);
    const logo = r.root.findAllByType(Image)[0];
    expect(logo).toBeDefined();
    expect(logo.props.source).toBeDefined();
    expect(flat(logo)).toMatchObject({ width: BRAND_LOGO_SIZE, height: BRAND_LOGO_SIZE });
    expect(BRAND_LOGO_SIZE).toBe(79); // 72 dp + about 10%
    expect(Math.round(72 * 1.1)).toBe(BRAND_LOGO_SIZE);
    expect(textsOf(r).join('')).toBe('TeaLeafFIELD SCOUT');

    const heading = byTestId(r, 'bh-wordmark');
    expect(heading.props.accessibilityRole).toBe('header');
    expect(heading.props.accessibilityLabel).toBe('TeaLeaf Field Scout');
  });

  test('the logo is the glossy leaf icon (2026-11-23), not the earlier green logo or the old logo', () => {
    expect(BRAND_LOGO_SOURCE).toBe(require('../assets/images/brand/tealeaf-leaf-icon.png'));
    expect(BRAND_LOGO_SOURCE).not.toBe(
      require('../assets/images/brand/tealeaf-field-scout-logo-green.png'),
    );
    expect(BRAND_LOGO_SOURCE).not.toBe(require('../assets/images/brand/tealeaf-logo.png'));
  });

  test('the logo is decorative: hidden from screen readers', async () => {
    const r = await t.render(<BrandHeader testID="bh" />);
    const logo = byTestId(r, 'bh-logo');
    expect(logo.props.accessible).toBe(false);
    expect(logo.props.importantForAccessibility).toBe('no');
  });

  test('the logo can be hidden while the wordmark stays (keyboard-open Login)', async () => {
    const r = await t.render(<BrandHeader testID='bh' showLogo={false} />);
    expect(r.root.findAllByType(Image)).toHaveLength(0);
    expect(textsOf(r).join('')).toBe('TeaLeafFIELD SCOUT');
    expect(byTestId(r, 'bh-wordmark').props.accessibilityRole).toBe('header');
  });
});

describe('BrandWordmark', () => {
  const texts = (r: Parameters<typeof textsOf>[0]) => hostElements(r, 'Text');

  test('Tea is dark green and Leaf is the Sign in green, both Poppins SemiBold', async () => {
    const r = await t.render(<BrandWordmark testID="wm" />);
    const tea = flat(byTestId(r, 'wm-tea'));
    const leaf = flat(byTestId(r, 'wm-leaf'));
    expect(tea).toMatchObject({ color: WORDMARK_DARK_GREEN, fontFamily: fontFiles.Poppins[600] });
    expect(WORDMARK_GREEN).toBe(colors.action.primary);
    expect(leaf).toMatchObject({ color: colors.action.primary, fontFamily: fontFiles.Poppins[600] });
  });

  test('FIELD SCOUT is uppercase, dark green, widely spaced Poppins Medium', async () => {
    const r = await t.render(<BrandWordmark testID="wm" />);
    const sub = flat(byTestId(r, 'wm-subtitle'));
    expect(texts(r).some(n => n.children.join('') === 'FIELD SCOUT')).toBe(true);
    expect(sub).toMatchObject({
      color: WORDMARK_DARK_GREEN,
      fontFamily: fontFiles.Poppins[500],
      textTransform: 'uppercase',
    });
    // Widely spaced: at least a fifth of the letter size between letters.
    expect(sub.letterSpacing as number).toBeGreaterThanOrEqual((sub.fontSize as number) * 0.2);
  });

  test('two short lines in the Sign in green flank FIELD SCOUT', async () => {
    const r = await t.render(<BrandWordmark testID="wm" />);
    for (const side of ['left', 'right']) {
      expect(flat(byTestId(r, `wm-line-${side}`))).toMatchObject({
        backgroundColor: colors.action.primary,
        width: 34,
        height: 3,
      });
    }
  });

  test('it is editable text and layout, not an image, and reads as one heading', async () => {
    const r = await t.render(<BrandWordmark testID="wm" />);
    expect(r.root.findAllByType(Image)).toHaveLength(0);
    const root = byTestId(r, 'wm');
    expect(root.props).toMatchObject({
      accessible: true,
      accessibilityRole: 'header',
      accessibilityLabel: 'TeaLeaf Field Scout',
    });
  });

  test('scale multiplies the sizes', async () => {
    const r = await t.render(<BrandWordmark testID="wm" scale={2} />);
    expect(flat(byTestId(r, 'wm-line-left'))).toMatchObject({ width: 68, height: 6 });
  });
});
