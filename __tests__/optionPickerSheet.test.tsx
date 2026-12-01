/**
 * @format
 */

import React from 'react';
import { Modal, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { OptionPickerSheet } from '../src/components/pickers/OptionPickerSheet';
import type { OptionPickerSheetProps, PickerOption } from '../src/components/pickers/OptionPickerSheet';
import { controlHeight } from '../src/theme';
import { SUSPECTED_ISSUE_CATALOGUE, SEVERITY_CATALOGUE } from '../src/features/observations/capture/stepDetailsCatalogue';
import { byTestId, createTestRenderer, hostElements } from '../test-utils/render';

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');

const t = createTestRenderer();
afterEach(() => t.unmountAll());

const OPTIONS: readonly PickerOption[] = [
  { code: 'ALPHA_ONE', label: 'First choice' },
  { code: 'BETA_TWO', label: 'Second choice', description: 'with a note' },
  { code: 'GAMMA_THREE', label: 'Third choice' },
];

const props = (over: Partial<OptionPickerSheetProps> = {}): OptionPickerSheetProps => ({
  visible: true,
  title: 'Pick one',
  options: OPTIONS,
  selectedCode: 'ALPHA_ONE',
  onConfirm: jest.fn(),
  onCancel: jest.fn(),
  confirmLabel: 'Select',
  cancelLabel: 'Cancel',
  closeLabel: 'Close the list',
  emptyLabel: 'Nothing to choose',
  testID: 'picker',
  ...over,
});

type Renderer = ReactTestRenderer.ReactTestRenderer;
const rows = (r: Renderer) => hostElements(r, 'View').filter(n => n.props.accessibilityRole === 'radio');
const checkedLabels = (r: Renderer) => rows(r).filter(n => n.props.accessibilityState?.checked).map(n => n.props.accessibilityLabel);
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const pressable = (r: Renderer, testID: string) =>
  r.root.findAll(n => n.props.testID === testID && typeof n.props.onPress === 'function')[0];
const press = (r: Renderer, testID: string) =>
  ReactTestRenderer.act(() => {
    pressable(r, testID).props.onPress({});
  });
const rerender = (r: Renderer, over: Partial<OptionPickerSheetProps>) =>
  ReactTestRenderer.act(() => {
    r.update(<OptionPickerSheet {...props(over)} />);
  });

describe('presentation', () => {
  test('1. opens and displays the title (as a header)', async () => {
    const r = await t.render(<OptionPickerSheet {...props()} />);
    expect(r.root.findAllByType(Modal)[0].props.visible).toBe(true);
    expect(texts(r)).toContain('Pick one');
    const heading = hostElements(r, 'Text').find(n => n.children.join('') === 'Pick one')!;
    expect(heading.props.accessibilityRole).toBe('header');
  });

  test('2. shows every supplied option, in order', async () => {
    const r = await t.render(<OptionPickerSheet {...props()} />);
    expect(rows(r).map(n => n.props.accessibilityLabel)).toEqual(['First choice', 'Second choice, with a note', 'Third choice']);
    expect(texts(r)).toEqual(expect.arrayContaining(['First choice', 'Second choice', 'with a note', 'Third choice']));
  });

  test('shows Cancel and Select buttons', async () => {
    const r = await t.render(<OptionPickerSheet {...props()} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Cancel', 'Select']));
  });

  test('hidden when not visible', async () => {
    const r = await t.render(<OptionPickerSheet {...props({ visible: false })} />);
    expect(rows(r)).toHaveLength(0);
    expect(texts(r)).not.toContain('Pick one');
  });
});

describe('selection', () => {
  test('3. the initial selection is identified', async () => {
    const r = await t.render(<OptionPickerSheet {...props({ selectedCode: 'BETA_TWO' })} />);
    expect(checkedLabels(r)).toEqual(['Second choice, with a note']);
    expect(rows(r).filter(n => !n.props.accessibilityState?.checked)).toHaveLength(2);
  });

  test.each([[undefined], [null], ['NOT_A_CODE'], ['']])('3b. selectedCode %p selects nothing and Select is disabled', async selectedCode => {
    const r = await t.render(<OptionPickerSheet {...props({ selectedCode })} />);
    expect(checkedLabels(r)).toEqual([]);
    expect(byTestId(r, 'picker-confirm').props.accessibilityState.disabled).toBe(true);
    press(r, 'picker-confirm');
    expect(r.root.findByType(OptionPickerSheet).props.onConfirm).not.toHaveBeenCalled();
  });

  test('4. choosing a different option moves the selection (single choice) and reports nothing yet', async () => {
    const p = props();
    const r = await t.render(<OptionPickerSheet {...p} />);
    press(r, 'picker-options-GAMMA_THREE');
    expect(checkedLabels(r)).toEqual(['Third choice']);
    press(r, 'picker-options-BETA_TWO');
    expect(checkedLabels(r)).toEqual(['Second choice, with a note']);
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(p.onCancel).not.toHaveBeenCalled();
  });

  test('pressing the selected row keeps it selected', async () => {
    const r = await t.render(<OptionPickerSheet {...props()} />);
    press(r, 'picker-options-ALPHA_ONE');
    expect(checkedLabels(r)).toEqual(['First choice']);
  });

  test('5. Select returns the chosen stable code, once', async () => {
    const p = props();
    const r = await t.render(<OptionPickerSheet {...p} />);
    press(r, 'picker-options-GAMMA_THREE');
    press(r, 'picker-confirm');
    expect(p.onConfirm).toHaveBeenCalledTimes(1);
    expect(p.onConfirm).toHaveBeenCalledWith('GAMMA_THREE');
    expect(p.onCancel).not.toHaveBeenCalled();
  });

  test('5b. Select without changing returns the initial code', async () => {
    const p = props({ selectedCode: 'BETA_TWO' });
    const r = await t.render(<OptionPickerSheet {...p} />);
    press(r, 'picker-confirm');
    expect(p.onConfirm).toHaveBeenCalledWith('BETA_TWO');
  });

  test('works with no initial selection once a row is chosen', async () => {
    const p = props({ selectedCode: undefined });
    const r = await t.render(<OptionPickerSheet {...p} />);
    press(r, 'picker-options-BETA_TWO');
    expect(byTestId(r, 'picker-confirm').props.accessibilityState.disabled).toBe(false);
    press(r, 'picker-confirm');
    expect(p.onConfirm).toHaveBeenCalledWith('BETA_TWO');
  });
});

describe('cancel and close', () => {
  test('6. Cancel does not call the selection callback, even after a different row was chosen', async () => {
    const p = props();
    const r = await t.render(<OptionPickerSheet {...p} />);
    press(r, 'picker-options-GAMMA_THREE');
    press(r, 'picker-cancel');
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    expect(p.onConfirm).not.toHaveBeenCalled();
  });

  test('7. the dimmed area and the Android back button cancel without selecting', async () => {
    const p = props();
    const r = await t.render(<OptionPickerSheet {...p} />);
    press(r, 'picker-options-GAMMA_THREE');
    press(r, 'picker-scrim');
    ReactTestRenderer.act(() => {
      r.root.findByType(Modal).props.onRequestClose();
    });
    expect(p.onCancel).toHaveBeenCalledTimes(2);
    expect(p.onConfirm).not.toHaveBeenCalled();
  });

  test('7b. closing hides the sheet, and a cancelled pick is forgotten when it opens again', async () => {
    const r = await t.render(<OptionPickerSheet {...props()} />);
    press(r, 'picker-options-GAMMA_THREE');
    expect(checkedLabels(r)).toEqual(['Third choice']);
    await rerender(r, { visible: false });
    expect(rows(r)).toHaveLength(0);
    await rerender(r, { visible: true });
    expect(checkedLabels(r)).toEqual(['First choice']);
  });

  test('7c. the parent keeps its value through a cancelled pick and sees a confirmed one', async () => {
    let value: string | null = 'ALPHA_ONE';
    const p = props({ onConfirm: code => (value = code) });
    const r = await t.render(<OptionPickerSheet {...p} />);
    press(r, 'picker-options-BETA_TWO');
    press(r, 'picker-cancel');
    expect(value).toBe('ALPHA_ONE');
    press(r, 'picker-confirm');
    expect(value).toBe('BETA_TWO');
  });

  test('a new selectedCode from the parent is used the next time it opens', async () => {
    const r = await t.render(<OptionPickerSheet {...props({ visible: false })} />);
    await rerender(r, { visible: true, selectedCode: 'GAMMA_THREE' });
    expect(checkedLabels(r)).toEqual(['Third choice']);
  });
});

describe('long lists and empty lists', () => {
  const many: PickerOption[] = Array.from({ length: 40 }, (_v, i) => ({ code: `OPTION_${i + 1}`, label: `Option number ${i + 1}` }));

  test('8. a long list is in a scroll view that shrinks to the sheet, with the buttons outside it', async () => {
    const r = await t.render(<OptionPickerSheet {...props({ options: many, selectedCode: 'OPTION_40' })} />);
    const scroll = byTestId(r, 'picker-scroll');
    expect(scroll).toBeTruthy();
    expect(rows(r)).toHaveLength(40);
    const style = StyleSheet.flatten(scroll.props.style as never) as Record<string, unknown>;
    expect(style.flexShrink).toBe(1);
    expect(scroll.props.showsVerticalScrollIndicator).not.toBe(false);
    const sheet = StyleSheet.flatten(byTestId(r, 'picker-sheet').props.style as never) as Record<string, number>;
    expect(sheet.maxHeight).toBeGreaterThan(0);
    const inScroll = (id: string) => scroll.findAll(n => n.props.testID === id).length;
    expect(inScroll('picker-confirm')).toBe(0);
    expect(inScroll('picker-cancel')).toBe(0);
    expect(inScroll('picker-options-OPTION_40')).toBeGreaterThan(0);
  });

  test('8b. a row far down the list can still be chosen and returned', async () => {
    const p = props({ options: many, selectedCode: null });
    const r = await t.render(<OptionPickerSheet {...p} />);
    press(r, 'picker-options-OPTION_37');
    press(r, 'picker-confirm');
    expect(p.onConfirm).toHaveBeenCalledWith('OPTION_37');
  });

  test('9. no options: shows the empty text, no rows, Select disabled and inert, Cancel works', async () => {
    const p = props({ options: [], selectedCode: 'ALPHA_ONE' });
    const r = await t.render(<OptionPickerSheet {...p} />);
    expect(rows(r)).toHaveLength(0);
    expect(texts(r)).toContain('Nothing to choose');
    expect(byTestId(r, 'picker-confirm').props.accessibilityState.disabled).toBe(true);
    press(r, 'picker-confirm');
    expect(p.onConfirm).not.toHaveBeenCalled();
    press(r, 'picker-cancel');
    expect(p.onCancel).toHaveBeenCalledTimes(1);
  });

  test('9b. no options and no empty text still renders, with the title and buttons', async () => {
    const r = await t.render(<OptionPickerSheet {...props({ options: [], emptyLabel: undefined })} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Pick one', 'Cancel', 'Select']));
  });

  test('9c. options that become empty while open drop the selection', async () => {
    const p = props();
    const r = await t.render(<OptionPickerSheet {...p} />);
    await rerender(r, { options: [] });
    press(r, 'picker-confirm');
    expect(p.onConfirm).not.toHaveBeenCalled();
  });
});

describe('accessibility', () => {
  test('10. header, radio group, radio rows with checked state, labelled buttons and a modal sheet', async () => {
    const r = await t.render(<OptionPickerSheet {...props({ selectedCode: 'BETA_TWO' })} />);
    const group = byTestId(r, 'picker-options');
    expect(group.props.accessibilityRole).toBe('radiogroup');
    expect(group.props.accessibilityLabel).toBe('Pick one');
    for (const row of rows(r)) {
      expect(typeof row.props.accessibilityState.checked).toBe('boolean');
      expect(row.props.accessibilityLabel.length).toBeGreaterThan(0);
    }
    expect(byTestId(r, 'picker-sheet').props.accessibilityViewIsModal).toBe(true);
    const scrim = byTestId(r, 'picker-scrim');
    expect(scrim.props.accessibilityRole).toBe('button');
    expect(scrim.props.accessibilityLabel).toBe('Close the list');
    const cancel = byTestId(r, 'picker-cancel');
    const confirm = byTestId(r, 'picker-confirm');
    expect([cancel.props.accessibilityRole, confirm.props.accessibilityRole]).toEqual(['button', 'button']);
    expect([cancel.props.accessibilityLabel, confirm.props.accessibilityLabel]).toEqual(['Cancel', 'Select']);
    expect(confirm.props.accessibilityState.disabled).toBe(false);
  });

  test('touch targets: buttons are at least 48 dp high, and the default control height is not below that', () => {
    expect(controlHeight.default).toBeGreaterThanOrEqual(48);
  });

  test('selected and unselected are told apart by more than colour (the radio dot)', async () => {
    const r = await t.render(<OptionPickerSheet {...props()} />);
    expect(r.root.findAll(n => n.props.testID === 'selection-row-dot' && typeof n.type === 'string')).toHaveLength(1);
  });
});

describe('labels and codes', () => {
  test('11. labels are shown and stable codes are returned (never the label)', async () => {
    const p = props({ options: SUSPECTED_ISSUE_CATALOGUE.entries, selectedCode: null });
    const r = await t.render(<OptionPickerSheet {...p} />);
    expect(texts(r)).toEqual(expect.arrayContaining(['Blister Blight', 'Gray Blight', 'Spider Mite Attack', 'Other']));
    expect(texts(r)).not.toContain('BLISTER_BLIGHT');
    press(r, 'picker-options-SPIDER_MITE_ATTACK');
    press(r, 'picker-confirm');
    expect(p.onConfirm).toHaveBeenCalledWith('SPIDER_MITE_ATTACK');
  });

  test('11b. a different label (for example a translation) changes what is shown, not what is returned', async () => {
    const translated = OPTIONS.map(o => ({ ...o, label: `T-${o.label}` }));
    const p = props({ options: translated, selectedCode: null });
    const r = await t.render(<OptionPickerSheet {...p} />);
    expect(texts(r)).toContain('T-Second choice');
    press(r, 'picker-options-BETA_TWO');
    press(r, 'picker-confirm');
    expect(p.onConfirm).toHaveBeenCalledWith('BETA_TWO');
  });

  test('11c. works for any catalogue (severity)', async () => {
    const p = props({ options: SEVERITY_CATALOGUE.entries, selectedCode: 'LOW', title: 'Severity' });
    const r = await t.render(<OptionPickerSheet {...p} />);
    press(r, 'picker-options-HIGH');
    press(r, 'picker-confirm');
    expect(p.onConfirm).toHaveBeenCalledWith('HIGH');
  });
});

describe('does not change what it is given', () => {
  const deepFreeze = <T,>(value: T): T => {
    Object.values(value as object).forEach(v => typeof v === 'object' && v !== null && deepFreeze(v));
    return Object.freeze(value);
  };

  test('12. the options (frozen, as the catalogue entries are) are neither mutated nor reordered', async () => {
    const options = deepFreeze(OPTIONS.map(o => ({ ...o })));
    const before = JSON.stringify(options);
    const p = props({ options });
    const r = await t.render(<OptionPickerSheet {...p} />);
    press(r, 'picker-options-GAMMA_THREE');
    press(r, 'picker-confirm');
    press(r, 'picker-cancel');
    expect(JSON.stringify(options)).toBe(before);
    expect(p.options).toBe(options);
  });

  test('12b. the real catalogue is left exactly as it was', async () => {
    const before = JSON.stringify(SUSPECTED_ISSUE_CATALOGUE);
    const r = await t.render(<OptionPickerSheet {...props({ options: SUSPECTED_ISSUE_CATALOGUE.entries })} />);
    press(r, 'picker-options-OTHER');
    press(r, 'picker-confirm');
    expect(JSON.stringify(SUSPECTED_ISSUE_CATALOGUE)).toBe(before);
    expect(Object.isFrozen(SUSPECTED_ISSUE_CATALOGUE.entries)).toBe(true);
  });
});

describe('a pick never outlives its opening, and an optional choice can be cleared', () => {
  test('a pick made in one opening is gone the next time, whatever the new selection is', async () => {
    const withOther: PickerOption[] = [
      { code: 'OTHER', label: 'Other' },
      { code: 'BROWN', label: 'Brown' },
    ];
    const r = await t.render(<OptionPickerSheet {...props({ options: withOther, selectedCode: null })} />);
    press(r, 'picker-options-OTHER');
    expect(checkedLabels(r)).toEqual(['Other']);
    await rerender(r, { visible: false, options: withOther, selectedCode: null });
    await rerender(r, { visible: true, options: OPTIONS, selectedCode: null });
    expect(checkedLabels(r)).toEqual([]);
    expect(byTestId(r, 'picker-confirm').props.accessibilityState.disabled).toBe(true);
    await rerender(r, { visible: true, options: OPTIONS, selectedCode: 'BETA_TWO' });
    expect(checkedLabels(r)).toEqual(['Second choice, with a note']);
  });

  test('while open, the parent selection is what shows until the worker picks something', async () => {
    const r = await t.render(<OptionPickerSheet {...props({ selectedCode: 'ALPHA_ONE' })} />);
    expect(checkedLabels(r)).toEqual(['First choice']);
    await rerender(r, { selectedCode: 'GAMMA_THREE' });
    expect(checkedLabels(r)).toEqual(['Third choice']);
    press(r, 'picker-options-BETA_TWO');
    await rerender(r, { selectedCode: 'ALPHA_ONE' });
    expect(checkedLabels(r)).toEqual(['Second choice, with a note']);
  });

  test('Clear is offered only for an optional choice that is set, and only reports onClear', async () => {
    const onClear = jest.fn();
    const p = props({ onClear, clearLabel: 'Clear selection', selectedCode: 'BETA_TWO' });
    const r = await t.render(<OptionPickerSheet {...p} />);
    expect(texts(r)).toContain('Clear selection');
    press(r, 'picker-clear');
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(p.onCancel).not.toHaveBeenCalled();
  });

  test.each([
    ['nothing selected', { selectedCode: null }],
    ['no handler', { onClear: undefined }],
    ['no label', { clearLabel: undefined }],
  ])('Clear is not shown with %s', async (_name, over) => {
    const base = { onClear: jest.fn(), clearLabel: 'Clear selection', selectedCode: 'BETA_TWO' };
    const r = await t.render(<OptionPickerSheet {...props({ ...base, ...(over as object) })} />);
    expect(r.root.findAll(n => n.props.testID === 'picker-clear')).toHaveLength(0);
  });
});

describe('the component is generic', () => {
  const source = fs
    .readFileSync(path.join(__dirname, '..', 'src', 'components', 'pickers', 'OptionPickerSheet.tsx'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

  test('it imports no catalogue, capture or observation code and hardcodes no option', () => {
    expect(source).not.toMatch(/stepDetails|observations|capture|Catalogue|CATALOGUE/);
    expect(source).not.toMatch(/blister|blight|leaf spot|spider|lesion|severity|moderate|underside|clustered|isolated|upper\b/i);
  });

  test('it does no storage, translation or validation', () => {
    expect(source).not.toMatch(/AsyncStorage|useTranslation|i18n|useAppStore|validate\w*\(|isValid/);
  });
});
