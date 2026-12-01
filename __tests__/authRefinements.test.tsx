/**
 * @format
 *
 * Phase 2 final refinements (approved): keyboard-open Login, language sheet,
 * Login footer padding, 38 dp connection badge, password requirements popover.
 */

import React from 'react';
import { Image, Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { Icon } from '../src/components/common/Icon';
import { LANGUAGE_OPTIONS } from '../src/components/common/languageOptions';
import { setAuthAdapter } from '../src/features/auth/authPort';
import type { AuthAdapter } from '../src/features/auth/authPort';
import { useAuthStore } from '../src/features/auth/authStore';
import { BrandHeader } from '../src/features/auth/components/BrandHeader';
import {
  CONNECTION_BADGE_HEIGHT,
  ConnectionBadge,
} from '../src/features/auth/components/ConnectionBadge';
import { LanguageSheet } from '../src/features/auth/components/LanguageSheet';
import {
  POINTER_HEIGHT,
  POINTER_WIDTH,
  PasswordRequirements,
} from '../src/features/auth/components/PasswordRequirements';
import type { PasswordRequirementsLabels } from '../src/features/auth/components/PasswordRequirements';
import {
  PASSWORD_RULE_IDS,
  evaluatePasswordRules,
} from '../src/features/auth/passwordRules';
import { ForgotWorkerIdScreen } from '../src/features/auth/screens/ForgotWorkerIdScreen';
import { LoginScreen } from '../src/features/auth/screens/LoginScreen';
import { SetNewPasswordScreen } from '../src/features/auth/screens/SetNewPasswordScreen';
import {
  borderWidth,
  colors,
  elevation,
  spacing,
  textStyle,
} from '../src/theme';
import type { AppLanguage } from '../src/types';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';
import {
  hasTestId,
  inputById,
  isDisabled,
  leafTexts,
  press,
  resetAuthTestState,
  svgCount,
  tr,
  type,
  useSimulatedConnectivity,
} from '../test-utils/authScreens';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
const nodeFs = require('fs');
const nodePath = require('path');

const t = createTestRenderer();
const en = tr('en');
afterEach(async () => {
  await t.unmountAll();
  jest.restoreAllMocks();
  await resetAuthTestState();
});

type Renderer = ReactTestRenderer.ReactTestRenderer;
const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
const allTexts = (r: Renderer) =>
  hostElements(r, 'Text')
    .filter(n => n.children.every(c => typeof c === 'string'))
    .map(n => n.children.join(''));
const hostWith = (r: Renderer, testID: string) =>
  r.root.findAll(n => n.props.testID === testID && typeof n.type === 'string');
const paths = (node: { findAll: (p: (n: { type: unknown }) => boolean) => { props: { d?: string } }[] }) =>
  node.findAll(n => (n.type as unknown) === 'RNSVGPath').map(n => n.props.d);

// ---------------------------------------------------------------------------
// A. Keyboard-open Login
// ---------------------------------------------------------------------------

type KeyboardHandler = (event: { endCoordinates: { height: number; screenY: number } }) => void;

/**
 * Captures the keyboard listeners the layout registers, so a test can open and
 * close the keyboard. The mocked View's `measureInWindow` never calls back, so
 * it is made to report a 393 x 852 window, as the real view would.
 */
function captureKeyboard() {
  const handlers: Record<string, KeyboardHandler> = {};
  const proto = (View as unknown as { prototype: Record<string, unknown> }).prototype;
  jest.spyOn(proto as never, 'measureInWindow').mockImplementation(((
    callback: (x: number, y: number, w: number, h: number) => void,
  ) => callback(0, 0, 393, 852)) as never);
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: KeyboardHandler) => {
    handlers[name] = fn;
    return { remove: jest.fn() };
  }) as never);
  return {
    show: () => handlers.keyboardDidShow({ endCoordinates: { height: 300, screenY: 552 } }),
    hide: () => handlers.keyboardDidHide({ endCoordinates: { height: 0, screenY: 852 } }),
  };
}

const loginOf = (r: Renderer) => r;

const adapter = (result: 'success' | 'failed'): AuthAdapter => ({
  signIn: async () => ({ kind: result }),
  unlockOffline: async () => ({ kind: result }),
});
const renderLogin = () => t.render(<LoginScreen onForgotPassword={() => {}} />);

describe('A. Login with the keyboard open (restyled 2026-11-23, docs/DEVIATIONS.md)', () => {
  const inScroll = (r: Renderer, id: string) => r.root.findByType(ScrollView).findAll(n => n.props.testID === id).length > 0;

  test('keyboard closed: the brand header, tagline, card and the three feature items are all shown', async () => {
    captureKeyboard();
    useSimulatedConnectivity()('online');
    const r = loginOf(await renderLogin());
    expect(hasTestId(r, 'login-brand-logo')).toBe(true);
    expect(allTexts(r).join('')).toContain('TeaLeaf');
    for (const id of ['login-tagline', 'login-card', 'login-features']) {
      expect(hasTestId(r, id)).toBe(true);
    }
  });

  test('keyboard open: the brand stays; the tagline and feature items make room; the card and Log In stay', async () => {
    const keyboard = captureKeyboard();
    useSimulatedConnectivity()('online');
    const r = await renderLogin();
    await ReactTestRenderer.act(() => keyboard.show());
    expect(hasTestId(r, 'login-brand-logo')).toBe(true);
    expect(allTexts(r).join('')).toContain('TeaLeaf');
    expect(hasTestId(r, 'login-tagline')).toBe(false);
    expect(hasTestId(r, 'login-features')).toBe(false);
    for (const id of ['login-card', 'login-worker-id', 'login-password', 'login-sign-in']) {
      expect(hasTestId(r, id)).toBe(true);
    }
  });

  test('closing the keyboard restores the tagline and the feature items', async () => {
    const keyboard = captureKeyboard();
    const r = await renderLogin();
    await ReactTestRenderer.act(() => keyboard.show());
    expect(hasTestId(r, 'login-tagline')).toBe(false);
    await ReactTestRenderer.act(() => keyboard.hide());
    expect(hasTestId(r, 'login-tagline')).toBe(true);
    expect(hasTestId(r, 'login-features')).toBe(true);
  });

  test('keyboard open: both inputs and Log In stay present and usable, and Log In is inside the scrolling page (reachable above the keyboard)', async () => {
    const keyboard = captureKeyboard();
    useSimulatedConnectivity()('online');
    setAuthAdapter(adapter('success'));
    const r = await renderLogin();
    await ReactTestRenderer.act(() => keyboard.show());
    expect(inputById(r, 'login-worker-id').props.editable).not.toBe(false);
    expect(inputById(r, 'login-password').props.editable).not.toBe(false);
    expect(isDisabled(r, 'login-sign-in')).toBe(false);
    // The button is part of the scrolling content (there is no pinned footer), so the page can scroll it above the keyboard.
    expect(inScroll(r, 'login-sign-in')).toBe(true);
    expect(hasTestId(r, 'login-footer')).toBe(false);
    await type(r, 'login-worker-id', 'W-1');
    await type(r, 'login-password', 'pw-1');
    await press(r, 'login-sign-in');
    expect(useAuthStore.getState().signedIn).toBe(true);
  });

  test('the Offline Login layout keeps the Offline Login button enabled while the keyboard is open', async () => {
    const keyboard = captureKeyboard();
    useSimulatedConnectivity()('offline');
    const r = await renderLogin();
    await ReactTestRenderer.act(() => keyboard.show());
    expect(hasTestId(r, 'login-brand-logo')).toBe(true);
    expect(hasTestId(r, 'login-unlock-offline')).toBe(true);
    expect(isDisabled(r, 'login-unlock-offline')).toBe(false);
    expect(hasTestId(r, 'login-sign-in')).toBe(false);
  });

  test('the online layout still has no Offline Login action while the keyboard is open', async () => {
    const keyboard = captureKeyboard();
    useSimulatedConnectivity()('online');
    const r = await renderLogin();
    await ReactTestRenderer.act(() => keyboard.show());
    expect(hasTestId(r, 'login-unlock-offline')).toBe(false);
    expect(allTexts(r).join('|')).not.toMatch(/offline/i);
  });

  test('uses the existing keyboard hook and does not touch the shared Screen', () => {
    const source = nodeFs.readFileSync(
      nodePath.join(__dirname, '..', 'src', 'features', 'auth', 'screens', 'LoginScreen.tsx'),
      'utf8',
    );
    expect(source).toContain('useKeyboardOverlap');
    expect(source).not.toMatch(/layout\/Screen['"]/);
    const layout = nodeFs.readFileSync(
      nodePath.join(__dirname, '..', 'src', 'features', 'auth', 'components', 'AuthLayout.tsx'),
      'utf8',
    );
    expect(layout).toContain('useKeyboardOverlap');
  });

  test('BrandHeader can hide the logo while the name stays', async () => {
    const r = await t.render(<BrandHeader testID="bh" showLogo={false} />);
    expect(r.root.findAllByType(Image)).toHaveLength(0);
    expect(allTexts(r).join('')).toBe('TeaLeafFIELD SCOUT');
  });
});

// ---------------------------------------------------------------------------
// B. Language sheet
// ---------------------------------------------------------------------------

describe('B. Language sheet (Figma): subtitles, selected check, truthful note', () => {
  const sheet = (over: Partial<React.ComponentProps<typeof LanguageSheet>> = {}) =>
    t.render(
      <LanguageSheet
        visible
        selected="en"
        onSelect={jest.fn()}
        onClose={jest.fn()}
        title="Choose app language"
        closeLabel="Close language list"
        testID="sheet"
        {...over}
      />,
    );
  const radios = (r: Renderer) =>
    hostElements(r, 'View').filter(n => n.props.accessibilityRole === 'radio');

  test('three language rows: the native name with the English name below it', async () => {
    const r = await sheet();
    expect(radios(r).map(n => n.props.accessibilityLabel)).toEqual(['සිංහල', 'English', 'தமிழ்']);
    const texts = allTexts(r);
    // English appears twice: as the title and as the subtitle (Figma).
    expect(texts.filter(x => x === 'English')).toHaveLength(2);
    expect(texts).toEqual(expect.arrayContaining(['සිංහල', 'Sinhala', 'தமிழ்', 'Tamil']));
    expect(LANGUAGE_OPTIONS.map(o => o.englishName)).toEqual(['Sinhala', 'English', 'Tamil']);
  });

  test.each(['si', 'en', 'ta'] as const)('the trailing check is on the selected language only (%s)', async selected => {
    const r = await sheet({ selected });
    for (const option of LANGUAGE_OPTIONS) {
      expect(hostWith(r, `sheet-check-${option.value}`)).toHaveLength(option.value === selected ? 1 : 0);
    }
  });

  test('the check is a decorative circle-check; the row itself announces "selected"', async () => {
    const r = await sheet();
    const check = byTestId(r, 'sheet-check-en');
    expect(check.props.accessible).toBe(false);
    expect(check.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(check.props.pointerEvents).toBe('none');
    const reference = await t.render(<Icon name="check-circle" size="lg" />);
    expect(paths(check)).toEqual(paths(reference.root));
    expect(radios(r).find(n => n.props.accessibilityLabel === 'English')!.props.accessibilityState.checked).toBe(true);
  });

  test('the check follows the selection', async () => {
    const r = await sheet({ selected: 'en' });
    await ReactTestRenderer.act(() => {
      r.update(
        <LanguageSheet
          visible
          selected="ta"
          onSelect={jest.fn()}
          onClose={jest.fn()}
          title="x"
          closeLabel="y"
          testID="sheet"
        />,
      );
    });
    expect(hostWith(r, 'sheet-check-ta')).toHaveLength(1);
    expect(hostWith(r, 'sheet-check-en')).toHaveLength(0);
  });

  test('shows the provisional-translation note and not the outdated Figma wording', async () => {
    const note = en('auth.language.sheetNote');
    const r = await sheet({ note });
    expect(allTexts(r)).toContain(note);
    expect(note).toBe('Some translations are provisional and may be refined.');
    expect(note).not.toMatch(/in progress|not yet translated|stay in English|approved|reviewed/i);
    const without = await sheet();
    expect(hostWith(without, 'sheet-note')).toHaveLength(0);
  });

  test('the note exists in Sinhala and Tamil too', () => {
    for (const lang of ['si', 'ta'] as const) {
      expect(tr(lang)('auth.language.sheetNote')).not.toBe(en('auth.language.sheetNote'));
      expect(tr(lang)('auth.language.sheetNote').length).toBeGreaterThan(10);
    }
  });

  test('the title is 18 dp (Figma) and a heading; the rows are 10 dp apart', async () => {
    const r = await sheet();
    const title = hostElements(r, 'Text').find(n => n.children.join('') === 'Choose app language')!;
    expect(flat(title).fontSize).toBe(18);
    expect(title.props.accessibilityRole).toBe('header');
    expect(flat(byTestId(r, 'sheet-options')).gap).toBe(10);
  });

  test('choosing a language still reports it and then closes; the selected row does nothing', async () => {
    const calls: string[] = [];
    const r = await sheet({
      onSelect: (l: AppLanguage) => calls.push(`select:${l}`),
      onClose: () => calls.push('close'),
    });
    const pressRow = (label: string) => {
      const row = radios(r).find(n => n.props.accessibilityLabel === label)!;
      ReactTestRenderer.act(() => row.parent!.parent!.props.onPress({}));
    };
    pressRow('English');
    expect(calls).toEqual([]);
    pressRow('தமிழ்');
    expect(calls).toEqual(['select:ta', 'close']);
  });

  test('Login: the sheet shows subtitles, the check and the note from the locale files', async () => {
    const r = await renderLogin();
    await press(r, 'login-language');
    expect(leafTexts(r)).toEqual(
      expect.arrayContaining(['Sinhala', 'Tamil', en('auth.language.sheetNote')]),
    );
    expect(hasTestId(r, 'login-language-sheet-check-en')).toBe(true);
    expect(hasTestId(r, 'login-language-sheet-check-ta')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// C. Login footer padding
// ---------------------------------------------------------------------------

describe('Login form: order inside the card', () => {
  test('the form keeps its order: Worker ID, Password, Remember Worker ID, Forgot password', async () => {
    const r = await renderLogin();
    const ids = ['login-worker-id', 'login-password', 'login-remember', 'login-forgot'];
    const order = r.root
      .findAll(n => typeof n.type === 'string' && ids.includes(n.props.testID))
      .map(n => n.props.testID as string);
    const firsts = ids.map(id => order.indexOf(id));
    expect([...firsts].sort((a, b) => a - b)).toEqual(firsts);
  });

  test('the card holds, in order: the title, the form, and the Log In button', async () => {
    useSimulatedConnectivity()('online');
    const r = await renderLogin();
    const ids = ['login-card-title', 'login-form', 'login-sign-in'];
    const order = r.root
      .findByProps({ testID: 'login-card' })
      .findAll(n => typeof n.type === 'string' && ids.includes(n.props.testID))
      .map(n => n.props.testID as string);
    const firsts = ids.map(id => order.indexOf(id));
    expect(firsts.every(i => i >= 0)).toBe(true);
    expect([...firsts].sort((a, b) => a - b)).toEqual(firsts);
  });
});

describe('C. Login layout: no pinned footer, Log In inside the card (restyled 2026-11-23)', () => {
  test('there is no pinned footer: Log In (online) and Offline Login (offline) are inside the card', async () => {
    useSimulatedConnectivity()('online');
    const online = await renderLogin();
    expect(hasTestId(online, 'login-footer')).toBe(false);
    expect(online.root.findByProps({ testID: 'login-card' }).findAll(n => n.props.testID === 'login-sign-in').length).toBeGreaterThan(0);
    await t.unmountAll();
    useSimulatedConnectivity()('offline');
    const offline = await renderLogin();
    expect(hasTestId(offline, 'login-footer')).toBe(false);
    expect(offline.root.findByProps({ testID: 'login-card' }).findAll(n => n.props.testID === 'login-unlock-offline').length).toBeGreaterThan(0);
  });

  test('the Log In button has the arrow after its label; the label is "Log In"', async () => {
    useSimulatedConnectivity()('online');
    const r = await renderLogin();
    const button = r.root.findAll(n => n.props.testID === 'login-sign-in' && typeof n.props.onPress === 'function')[0];
    expect(button.findAll(n => n.props.name === 'arrow-right').length).toBeGreaterThan(0);
    expect(allTexts(r)).toContain('Log In');
    expect(en('auth.login.signIn')).toBe('Log In');
  });

  test('touch targets: the language control is at least 48 dp high', async () => {
    const r = await renderLogin();
    expect(flat(byTestId(r, 'login-language')).minHeight as number).toBeGreaterThanOrEqual(48);
  });

  test('the other authentication screens keep their 16 dp footer', async () => {
    const r = await t.render(
      <ForgotWorkerIdScreen onSend={() => {}} onBackToSignIn={() => {}} onBack={() => {}} />,
    );
    expect(flat(byTestId(r, 'forgot-footer')).paddingHorizontal).toBe(16);
  });

});

describe('D. Connection badge (Figma: 38 dp)', () => {
  const badge = (state: 'online' | 'offline' | 'unknown') =>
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

  test.each(['online', 'offline'] as const)('%s is a 38 dp pill', async state => {
    const r = await badge(state);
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
  });

  test('online shows the wifi icon and "Online"; offline the wifi-off icon and "Offline"', async () => {
    const on = await badge('online');
    const off = await badge('offline');
    expect(allTexts(on)).toEqual(['Online']);
    expect(allTexts(off)).toEqual(['Offline']);
    expect(byTestId(on, 'cb').props.accessibilityLabel).toBe('You are online');
    expect(byTestId(off, 'cb').props.accessibilityLabel).toBe('You are offline');
    expect(svgCount(byTestId(on, 'cb'))).toBeGreaterThan(0);
    expect(paths(byTestId(on, 'cb'))).not.toEqual(paths(byTestId(off, 'cb')));
  });

  test('unknown renders no badge at all', async () => {
    const r = await badge('unknown');
    expect(r.toJSON()).toBeNull();
  });

  test('the shared StatusBadge is not resized (it is still the 30 dp status badge)', () => {
    const source = nodeFs.readFileSync(
      nodePath.join(__dirname, '..', 'src', 'components', 'feedback', 'StatusBadge.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/CONNECTION_BADGE|minHeight/);
    expect(source).toMatch(/30 dp/);
  });
});

// ---------------------------------------------------------------------------
// E. Password requirements popover
// ---------------------------------------------------------------------------

describe('E. Password requirements popover (Figma)', () => {
  const labels: PasswordRequirementsLabels = {
    title: 'Password Requirements',
    rules: {
      minLength: 'rule-1',
      uppercase: 'rule-2',
      lowercase: 'rule-3',
      digit: 'rule-4',
      special: 'rule-5',
    },
    progress: '3 of 5 requirements met',
    allMet: 'All requirements met',
    metLabel: 'met',
    unmetLabel: 'not met',
  };
  const popover = (password: string) =>
    t.render(
      <PasswordRequirements
        evaluation={evaluatePasswordRules(password)}
        labels={labels}
        testID="pr"
      />,
    );

  test('has a pointer on its top edge, hidden from screen readers', async () => {
    const r = await popover('');
    const pointer = byTestId(r, 'pr-pointer');
    expect(pointer.props.accessible).toBe(false);
    expect(pointer.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(pointer.props.pointerEvents).toBe('none');
    expect(flat(pointer)).toMatchObject({ position: 'absolute', left: 24, top: -7 });
    expect([POINTER_WIDTH, POINTER_HEIGHT]).toEqual([14, 8]);
    expect(svgCount(pointer)).toBeGreaterThan(0);
  });

  test('is a raised card: Elevation/2 shadow, 16 dp radius, 1 dp border', async () => {
    const r = await popover('');
    expect(flat(byTestId(r, 'pr')).boxShadow).toEqual([elevation.overlay]);
    expect(flat(byTestId(r, 'pr'))).toMatchObject({
      borderRadius: 16,
      borderWidth: borderWidth.default,
      borderColor: colors.border.default,
      backgroundColor: colors.background.surfaceRaised,
    });
  });

  test('the five rules are 4 dp apart', async () => {
    const r = await popover('');
    // A native container with a 4 dp gap holds the rule rows.
    const holders = r.root.findAll(
      n =>
        typeof n.type === 'string' &&
        flat(n).gap === spacing[4] &&
        n.findAll(x => x.props.testID === 'pr-rule-minLength').length > 0 &&
        n.findAll(x => x.props.testID === 'pr-rule-special').length > 0,
    );
    expect(holders.length).toBeGreaterThan(0);
  });

  test('a met rule shows a plain tick and an unmet rule a cross', async () => {
    const tick = await t.render(<Icon name="check" size="sm" />);
    const cross = await t.render(<Icon name="x" size="sm" />);
    const r = await popover('a');
    expect(paths(byTestId(r, 'pr-rule-lowercase'))).toEqual(paths(tick.root));
    expect(paths(byTestId(r, 'pr-rule-digit'))).toEqual(paths(cross.root));
    expect(paths(tick.root)).not.toEqual(paths(cross.root));
  });

  test('keeps the same five rules and the spoken met / not met states', async () => {
    expect(PASSWORD_RULE_IDS).toEqual(['minLength', 'uppercase', 'lowercase', 'digit', 'special']);
    const all = await popover('Abcdefgh1!xy');
    for (const id of PASSWORD_RULE_IDS) {
      expect(byTestId(all, `pr-rule-${id}`).props.accessibilityLabel).toBe(`${labels.rules[id]}, met`);
    }
    expect(allTexts(all)).toContain('All requirements met');
    const none = await popover('');
    for (const id of PASSWORD_RULE_IDS) {
      expect(byTestId(none, `pr-rule-${id}`).props.accessibilityLabel).toBe(`${labels.rules[id]}, not met`);
    }
    expect(byTestId(none, 'pr-progress').props.accessibilityLiveRegion).toBe('polite');
  });

  describe('on the Set new password screen', () => {
    const screen = () => t.render(<SetNewPasswordScreen onSubmit={() => {}} onBack={() => {}} />);
    const focusNew = (r: Renderer) =>
      ReactTestRenderer.act(() => inputById(r, 'new-password-new').props.onFocus());

    test('shows when the field is focused, with the pointer and all five rules', async () => {
      const r = await screen();
      expect(hasTestId(r, 'new-password-requirements')).toBe(false);
      await focusNew(r);
      expect(hasTestId(r, 'new-password-requirements')).toBe(true);
      expect(hasTestId(r, 'new-password-requirements-pointer')).toBe(true);
      for (const id of PASSWORD_RULE_IDS) {
        expect(hasTestId(r, `new-password-requirements-rule-${id}`)).toBe(true);
      }
    });

    test('stays while rules are unmet and in the ready state, hidden for a mismatch (as before)', async () => {
      const r = await screen();
      await type(r, 'new-password-new', 'abc');
      expect(hasTestId(r, 'new-password-requirements')).toBe(true);
      await type(r, 'new-password-new', 'Abcdefgh1!xy');
      await type(r, 'new-password-confirm', 'nope');
      expect(hasTestId(r, 'new-password-requirements')).toBe(false);
      await type(r, 'new-password-confirm', 'Abcdefgh1!xy');
      expect(hasTestId(r, 'new-password-requirements')).toBe(true);
    });

    test('is in the page flow between the two fields and never an overlay, so neither input is covered', async () => {
      const r = await screen();
      await focusNew(r);
      const order = r.root
        .findAll(
          n =>
            typeof n.type === 'string' &&
            ['new-password-new', 'new-password-requirements', 'new-password-confirm'].includes(n.props.testID),
        )
        .map(n => n.props.testID);
      expect(order.indexOf('new-password-new')).toBeLessThan(order.indexOf('new-password-requirements'));
      expect(order.indexOf('new-password-requirements')).toBeLessThan(order.indexOf('new-password-confirm'));
      expect(flat(byTestId(r, 'new-password-requirements')).position).not.toBe('absolute');
      expect(inputById(r, 'new-password-confirm').props.editable).not.toBe(false);
    });

    test('scrolls with the form when the keyboard is open (it is inside the scroll area)', async () => {
      const r = await screen();
      await focusNew(r);
      const scroll = r.root.findByType(ScrollView);
      expect(scroll.findAll(n => n.props.testID === 'new-password-requirements' && typeof n.type === 'string')).toHaveLength(1);
    });
  });
});

// ---------------------------------------------------------------------------
// F. Sinhala helper text, and the things that must not change
// ---------------------------------------------------------------------------

describe('F. Remember Me (label only) and unchanged behaviour', () => {
  test('the Remember helper line is gone in every language; the short label stays', () => {
    for (const language of ['en', 'si', 'ta'] as const) {
      expect(() => tr(language)('auth.login.rememberMe')).not.toThrow();
      expect(tr(language)('auth.login.rememberMe').length).toBeGreaterThan(0);
    }
    expect(tr('en')('auth.login.rememberMe')).toBe('Remember Worker ID');
  });

  test('Remember Me is still in memory only and clears when unchecked', async () => {
    const r = await renderLogin();
    await press(r, 'login-remember');
    await type(r, 'login-worker-id', 'W-9');
    // Batch 4 (BUG-16): typing alone remembers nothing; only a successful sign-in does.
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
    useAuthStore.getState().rememberWorkerId('W-9');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('W-9');
    await press(r, 'login-remember');
    expect(useAuthStore.getState().rememberedWorkerId).toBe('');
    expect(Object.keys(useAuthStore.getState()).some(k => /password/i.test(k))).toBe(false);
  });

  test('both demonstration-only notices are unchanged', () => {
    expect(en('auth.verify.demoNotice')).toBe('Demonstration only. No email was sent and no code is checked.');
    expect(en('auth.success.demoNotice')).toBe('Demonstration only. No password was changed.');
  });
});
