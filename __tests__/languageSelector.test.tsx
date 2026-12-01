/**
 * @format
 */

import React from 'react';
import { StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { Icon } from '../src/components/common/Icon';
import { LanguageSelector } from '../src/components/common/LanguageSelector';
import { LANGUAGE_OPTIONS } from '../src/components/common/languageOptions';
import { LanguageSheet } from '../src/features/auth/components/LanguageSheet';
import { useAppStore } from '../src/store';
import { colors, textStyle } from '../src/theme';
import type { AppLanguage } from '../src/types';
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
const textOf = (r: ReactTestRenderer.ReactTestRenderer, text: string) =>
  hostElements(r, 'Text').find(n => n.children.join('') === text)!;
/** The pressable (composite) element carrying the press handler for a testID. */
const pressableById = (r: ReactTestRenderer.ReactTestRenderer, testID: string) =>
  r.root.findAll(n => n.props.testID === testID && typeof n.props.onPress === 'function')[0];
const allTexts = (r: ReactTestRenderer.ReactTestRenderer) =>
  hostElements(r, 'Text').map(n => n.children.join(''));

describe('LanguageSelector', () => {
  const render = (value: AppLanguage, onPress = jest.fn()) =>
    t.render(
      <LanguageSelector
        value={value}
        onPress={onPress}
        accessibilityLabel="Language"
        testID="ls"
      />,
    );

  test.each([
    ['en', 'EN', 'English'],
    ['si', 'සිං', 'සිංහල'],
    ['ta', 'தமிழ்', 'தமிழ்'],
  ] as const)('%s shows a globe icon, the label %s and a dropdown arrow', async (value, label, nativeName) => {
    const r = await render(value);
    expect(allTexts(r)).toEqual([label]);
    expect(r.root.findAllByType(Icon).map(i => i.props.name)).toEqual(['globe', 'chevron-down']);
    expect(byTestId(r, 'ls').props.accessibilityValue).toEqual({ text: nativeName });
  });

  test.each(['si', 'en', 'ta'] as const)(
    '%s: globe, label and arrow all use the same approved brand token (no new colour)',
    async value => {
      const r = await render(value);
      const icons = r.root.findAllByType(Icon);
      expect(icons.map(i => i.props.color)).toEqual([colors.text.brand, colors.text.brand]);
      const label = flat(byTestId(r, 'ls-label'));
      expect(label.color).toBe(colors.text.brand);
      expect(icons[1].props.size).toBe('sm');
      expect(colors.text.brand).toBe(colors.brand.primaryHover);
    },
  );

  test('the arrow does not change what the control does', async () => {
    const onPress = jest.fn();
    const r = await render('en', onPress);
    ReactTestRenderer.act(() => pressableById(r, 'ls').props.onPress({}));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(byTestId(r, 'ls').props.accessibilityRole).toBe('button');
    expect(useAppStore.getState().language).toBe('en');
  });

  test('the short labels are fixed in the options, in Figma order', () => {
    expect(LANGUAGE_OPTIONS.map(o => [o.value, o.shortLabel])).toEqual([
      ['si', 'සිං'],
      ['en', 'EN'],
      ['ta', 'தமிழ்'],
    ]);
  });

  test('each label uses its own script font, whatever the UI language is', async () => {
    for (const ui of ['en', 'si', 'ta'] as const) {
      await ReactTestRenderer.act(() => {
        useAppStore.getState().setLanguage(ui);
      });
      for (const [value, label] of [
        ['si', 'සිං'],
        ['en', 'EN'],
        ['ta', 'தமிழ்'],
      ] as const) {
        const r = await render(value);
        expect(flat(textOf(r, label)).fontFamily).toBe(textStyle('labelField', value).fontFamily);
        expect(flat(textOf(r, label)).color).toBe(colors.text.brand);
        await t.unmountAll();
      }
    }
  });

  test('the whole control is one button that opens the sheet and does not change the language', async () => {
    const onPress = jest.fn();
    const r = await render('en', onPress);
    const button = byTestId(r, 'ls');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe('Language');
    expect(button.props.accessibilityValue).toEqual({ text: 'English' });

    ReactTestRenderer.act(() => pressableById(r, 'ls').props.onPress({}));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().language).toBe('en');
  });

  test('has a touch target of at least 48 dp', async () => {
    const r = await render('en');
    expect(flat(byTestId(r, 'ls')).minHeight).toBeGreaterThanOrEqual(48);
  });
});

describe('LanguageSheet', () => {
  const props = (over: Partial<React.ComponentProps<typeof LanguageSheet>> = {}) => ({
    visible: true,
    selected: 'en' as AppLanguage,
    onSelect: jest.fn(),
    onClose: jest.fn(),
    title: 'Choose app language',
    closeLabel: 'Close language list',
    testID: 'sheet',
    ...over,
  });
  const rows = (r: ReactTestRenderer.ReactTestRenderer) =>
    hostElements(r, 'View').filter(n => n.props.accessibilityRole === 'radio');

  test('shows the heading and the three languages in their own scripts', async () => {
    const r = await t.render(<LanguageSheet {...props()} />);
    const texts = allTexts(r);
    expect(texts).toContain('Choose app language');
    for (const name of ['සිංහල', 'English', 'தமிழ்']) {
      expect(texts).toContain(name);
    }
    expect(rows(r)).toHaveLength(3);
  });

  test.each(['si', 'en', 'ta'] as const)('marks %s as the selected row', async selected => {
    const r = await t.render(<LanguageSheet {...props({ selected })} />);
    const checked = rows(r)
      .filter(n => n.props.accessibilityState?.checked)
      .map(n => n.props.accessibilityLabel);
    expect(checked).toEqual([LANGUAGE_OPTIONS.find(o => o.value === selected)!.nativeName]);
  });

  test('choosing another language reports it, then closes, in that order', async () => {
    const calls: string[] = [];
    const r = await t.render(
      <LanguageSheet
        {...props({
          onSelect: (l: AppLanguage) => calls.push(`select:${l}`),
          onClose: () => calls.push('close'),
        })}
      />,
    );
    const tamil = rows(r).find(n => n.props.accessibilityLabel === 'தமிழ்')!;
    const pressable = tamil.parent!.parent!;
    ReactTestRenderer.act(() => {
      pressable.props.onPress({});
    });
    expect(calls).toEqual(['select:ta', 'close']);
  });

  test('pressing the selected language changes nothing', async () => {
    const p = props();
    const r = await t.render(<LanguageSheet {...p} />);
    const english = rows(r).find(n => n.props.accessibilityLabel === 'English')!;
    ReactTestRenderer.act(() => {
      english.parent!.parent!.props.onPress({});
    });
    expect(p.onSelect).not.toHaveBeenCalled();
  });

  test('the dimmed area closes the sheet without changing the language', async () => {
    const p = props();
    const r = await t.render(<LanguageSheet {...p} />);
    const scrim = byTestId(r, 'sheet-scrim');
    expect(scrim.props.accessibilityLabel).toBe('Close language list');
    ReactTestRenderer.act(() => pressableById(r, 'sheet-scrim').props.onPress({}));
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(p.onSelect).not.toHaveBeenCalled();
  });

  test('renders nothing when it is not visible', async () => {
    const r = await t.render(<LanguageSheet {...props({ visible: false })} />);
    expect(allTexts(r)).not.toContain('Choose app language');
  });

  test('keeps no language state: the app store changes only when the caller applies it', async () => {
    const p = props({
      onSelect: (l: AppLanguage) => useAppStore.getState().setLanguage(l),
    });
    const r = await t.render(<LanguageSheet {...p} />);
    expect(useAppStore.getState().language).toBe('en');
    const sinhala = rows(r).find(n => n.props.accessibilityLabel === 'සිංහල')!;
    await ReactTestRenderer.act(() => {
      sinhala.parent!.parent!.props.onPress({});
    });
    expect(useAppStore.getState().language).toBe('si');
  });
});
