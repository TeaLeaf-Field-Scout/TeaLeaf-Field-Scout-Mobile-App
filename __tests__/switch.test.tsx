/**
 * @format
 *
 * The shared slide Switch (UI fix 2026-11-25): a visible track in both states, a state word so the state is not colour-only, a
 * 48 dp target, role "switch" with a checked state, and the only switch in the app. Strings are synthetic.
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {
  SWITCH_THUMB_COLOR,
  SWITCH_THUMB_SIZE,
  SWITCH_TRACK_OFF_COLOR,
  SWITCH_TRACK_ON_COLOR,
  SWITCH_TRACK_WIDTH,
  Switch,
} from '../src/components/common/Switch';
import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';
import { useAppStore } from '../src/store';
import { colors, touchTargetMin } from '../src/theme';
import { createTestRenderer, hostElements } from '../test-utils/render';

declare const __dirname: string;
// The first render in a file is slow on a loaded machine.
jest.setTimeout(60000);

const t = createTestRenderer();
type Renderer = ReactTestRenderer.ReactTestRenderer;
afterEach(async () => {
  await t.unmountAll();
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('en');
  });
});

const flat = (n: { props: { style?: unknown } }) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, number | string>;
const byId = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0];
const press = async (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  await ReactTestRenderer.act(async () => {
    found[found.length - 1].props.onPress({});
  });
};

/** WCAG relative luminance and contrast ratio of two #RRGGBB colours. */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

function Harness({ initial = false, onChange }: { initial?: boolean; onChange?: (v: boolean) => void }) {
  const [value, setValue] = React.useState(initial);
  return (
    <Switch
      testID="sw"
      accessibilityLabel="Sample setting"
      accessibilityHint="Sample hint"
      value={value}
      onValueChange={v => {
        setValue(v);
        onChange?.(v);
      }}
      onText={en.switch.on}
      offText={en.switch.off}
    />
  );
}

describe('Switch: state, word and behaviour', () => {
  test('OFF: role switch, checked false, the word "Off" and the thumb at the start', async () => {
    const r = await t.render(<Harness />);
    const sw = byId(r, 'sw');
    expect(sw.props.accessibilityRole).toBe('switch');
    expect(sw.props.accessibilityLabel).toBe('Sample setting');
    expect(sw.props.accessibilityHint).toBe('Sample hint');
    expect(sw.props.accessibilityState).toEqual({ checked: false, disabled: false });
    expect(byId(r, 'sw-state').children.join('')).toBe('Off');
    expect(flat(byId(r, 'sw-thumb')).left).toBeLessThan(SWITCH_TRACK_WIDTH / 2);
  });

  test('ON: checked true, the word "On" and the thumb slid to the other end', async () => {
    const r = await t.render(<Harness initial />);
    const sw = byId(r, 'sw');
    expect(sw.props.accessibilityState).toEqual({ checked: true, disabled: false });
    expect(byId(r, 'sw-state').children.join('')).toBe('On');
    expect(flat(byId(r, 'sw-thumb')).left).toBeGreaterThan(SWITCH_TRACK_WIDTH / 2 - SWITCH_THUMB_SIZE / 2);
  });

  test('pressing it reports the new value, flips the word and the state, and pressing again flips back', async () => {
    const seen: boolean[] = [];
    const r = await t.render(<Harness onChange={v => seen.push(v)} />);
    await press(r, 'sw');
    expect(seen).toEqual([true]);
    expect(byId(r, 'sw-state').children.join('')).toBe('On');
    expect(byId(r, 'sw').props.accessibilityState.checked).toBe(true);
    await press(r, 'sw');
    expect(seen).toEqual([true, false]);
    expect(byId(r, 'sw-state').children.join('')).toBe('Off');
  });

  test('it is controlled: with a fixed value a press only asks for the change', async () => {
    const asked: boolean[] = [];
    const r = await t.render(
      <Switch testID="sw" accessibilityLabel="x" value={false} onValueChange={v => asked.push(v)} onText="On" offText="Off" />,
    );
    await press(r, 'sw');
    expect(asked).toEqual([true]);
    expect(byId(r, 'sw-state').children.join('')).toBe('Off'); // the parent decides
  });

  test('disabled: not pressable and reported as disabled', async () => {
    const r = await t.render(<Switch testID="sw" accessibilityLabel="x" value={false} onValueChange={() => undefined} onText="On" offText="Off" disabled />);
    expect(byId(r, 'sw').props.accessibilityState).toEqual({ checked: false, disabled: true });
    expect(r.root.findAll(n => n.props.testID === 'sw' && n.props.disabled === true).length).toBeGreaterThan(0);
  });
});

describe('Switch: visible track in both states, 48 dp target', () => {
  test('the target is at least 48 dp high and wide', async () => {
    const r = await t.render(<Harness />);
    expect(touchTargetMin).toBeGreaterThanOrEqual(48);
    expect(flat(byId(r, 'sw')).minHeight).toBeGreaterThanOrEqual(48);
    expect(flat(byId(r, 'sw')).minWidth).toBeGreaterThanOrEqual(48);
  });

  test('both states draw a track: OFF is the neutral control colour, ON is the green action colour', async () => {
    const off = await t.render(<Harness />);
    expect(flat(byId(off, 'sw-track')).backgroundColor).toBe(SWITCH_TRACK_OFF_COLOR);
    expect(SWITCH_TRACK_OFF_COLOR).toBe(colors.border.strong);
    const on = await t.render(<Harness initial />);
    expect(flat(byId(on, 'sw-track')).backgroundColor).toBe(SWITCH_TRACK_ON_COLOR);
    expect(SWITCH_TRACK_ON_COLOR).toBe(colors.action.primary);
    expect(SWITCH_TRACK_ON_COLOR).not.toBe(SWITCH_TRACK_OFF_COLOR);
  });

  test('the OFF track has at least 3:1 contrast against the white card, and the thumb shows on both tracks', () => {
    expect(contrast(SWITCH_TRACK_OFF_COLOR, colors.background.surfaceRaised)).toBeGreaterThanOrEqual(3);
    expect(contrast(SWITCH_TRACK_ON_COLOR, colors.background.surfaceRaised)).toBeGreaterThanOrEqual(3);
    expect(contrast(SWITCH_THUMB_COLOR, SWITCH_TRACK_OFF_COLOR)).toBeGreaterThanOrEqual(3);
    expect(contrast(SWITCH_THUMB_COLOR, SWITCH_TRACK_ON_COLOR)).toBeGreaterThanOrEqual(3);
  });
});

describe('Switch: words in en, si, ta', () => {
  test.each([
    ['en', en],
    ['si', si],
    ['ta', ta],
  ] as const)('%s has an On word and an Off word that differ', (_language, bundle) => {
    expect(bundle.switch.on.length).toBeGreaterThan(0);
    expect(bundle.switch.off.length).toBeGreaterThan(0);
    expect(bundle.switch.on).not.toBe(bundle.switch.off);
  });

  test('Sinhala and Tamil are not English, and their words get no letter spacing or case transform', async () => {
    expect(si.switch.on).not.toBe(en.switch.on);
    expect(ta.switch.off).not.toBe(en.switch.off);
    for (const [language, bundle] of [['si', si], ['ta', ta]] as const) {
      await ReactTestRenderer.act(() => {
        useAppStore.getState().setLanguage(language);
      });
      const r = await t.render(
        <Switch testID="sw" accessibilityLabel="x" value onValueChange={() => undefined} onText={bundle.switch.on} offText={bundle.switch.off} />,
      );
      const word = hostElements(r, 'Text').find(n => n.props.testID === 'sw-state')!;
      expect(flat(word).letterSpacing ?? 0).toBe(0);
      expect(flat(word).textTransform ?? 'none').toBe('none');
      expect(word.props.numberOfLines).toBeUndefined(); // never cut
    }
  });
});

describe('one shared switch for the whole app', () => {
  test('no source file uses the stock React Native Switch', () => {
    const fs = require('fs');
    const path = require('path');
    const root = path.join(__dirname, '..', 'src');
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e: { name: string; isDirectory(): boolean }) => {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === '__tests__' ? [] : walk(full);
        return /\.(ts|tsx)$/.test(e.name) ? [full] : [];
      });
    for (const file of walk(root)) {
      const text = fs.readFileSync(file, 'utf8');
      const fromRn = [...text.matchAll(/import\s*\{([^}]*)\}\s*from\s*'react-native'/g)].flatMap(m => m[1].split(',').map((x: string) => x.trim()));
      expect({ file: path.relative(root, file), usesStockSwitch: fromRn.includes('Switch') }).toEqual({ file: path.relative(root, file), usesStockSwitch: false });
    }
  });
});
