/**
 * @format
 *
 * Capture Step 4, Disease & Symptoms (phase 4): the form UI over the capture session. Navigation is mocked so every call is
 * visible; nothing here uses a camera, location, storage or backend.
 */

import React from 'react';
import { Keyboard, Modal, View } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import { CaptureDetailsScreen } from '../screens/CaptureStepScreens';
import { setCatalogues } from '../capture/stepDetailsCatalogue';
import { CAPTURE_STEPS } from '../capture/session';
import type { CaptureStep } from '../capture/session';
import { dispatchCapture, getCaptureState, resetCaptureSession, startCaptureSession } from '../capture/useCaptureSession';
import { useAppStore } from '../../../store';
import { hostElements } from '../../../../test-utils/render';
import { createDisclosedRenderer } from '../../../../test-utils/openDisclosures';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockPopTo = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, popTo: mockPopTo, addListener: () => () => {} }),
}));

// Minimal local typings for the Node built-ins used here (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
declare function require(id: string): unknown;
const fs = require('fs');
const path = require('path');
const srcFile = (...parts: string[]) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const t = createDisclosedRenderer('details-form-more');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const render = async (): Promise<Renderer> => {
  const r = await t.render(
    <SafeAreaProvider>
      <CaptureDetailsScreen />
    </SafeAreaProvider>,
  );
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const has = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id && typeof n.type === 'string').length > 0;
const pressable = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === id && typeof n.props.onPress === 'function');
  if (!found.length) throw new Error(`No pressable "${id}"`);
  return found[found.length - 1];
};
const press = async (r: Renderer, id: string) => {
  await ReactTestRenderer.act(async () => {
    pressable(r, id).props.onPress({});
  });
  await flush();
};
const input = (r: Renderer, id: string) => {
  const found = r.root.findAll(n => n.props.testID === `${id}-input` && typeof n.props.onChangeText === 'function');
  if (!found.length) throw new Error(`No input "${id}"`);
  return found[found.length - 1];
};
const typeInto = async (r: Renderer, id: string, text: string) => {
  await ReactTestRenderer.act(async () => {
    input(r, id).props.onChangeText(text);
  });
  await flush();
};
const inputValue = (r: Renderer, id: string) => hostElements(r, 'TextInput').find(n => n.props.testID === `${id}-input`)!.props.value;
const radios = (r: Renderer) => hostElements(r, 'View').filter(n => n.props.accessibilityRole === 'radio');
/** Whether a node is inside the picker sheet (the severity chips are radios too, outside it). */
const inSheet = (node: ReactTestRenderer.ReactTestInstance): boolean => {
  for (let p = node.parent; p; p = p.parent) {
    if (p.props.testID === 'details-form-picker-sheet') return true;
  }
  return false;
};
const sheetRadios = (r: Renderer) => radios(r).filter(inSheet);
const checked = (r: Renderer) => sheetRadios(r).filter(n => n.props.accessibilityState?.checked).map(n => n.props.accessibilityLabel);
const chipsChecked = (r: Renderer) =>
  radios(r)
    .filter(n => !inSheet(n) && n.props.accessibilityState?.checked)
    .map(n => n.props.accessibilityLabel);
const details = () => {
  const state = getCaptureState();
  if (state.kind !== 'active') throw new Error('no session');
  return state.session.details;
};
const step = () => {
  const state = getCaptureState();
  return state.kind === 'active' ? state.session.step : state.kind;
};
const sessionAt = async (target: CaptureStep) => {
  await ReactTestRenderer.act(async () => {
    startCaptureSession();
    for (const next of CAPTURE_STEPS.slice(1, CAPTURE_STEPS.indexOf(target) + 1)) {
      dispatchCapture({ type: 'goToStep', step: next, now: 1 });
    }
  });
};
const change = async (patch: Record<string, unknown>) => {
  await ReactTestRenderer.act(async () => {
    dispatchCapture({ type: 'detailsChanged', patch: patch as never, now: 2 });
  });
};

const PICK = 'details-form-picker';
const trigger = (field: string) => `details-form-${field}-trigger`;
const openPicker = async (r: Renderer, field: string) => press(r, trigger(field));
const pickerVisible = (r: Renderer) => r.root.findAllByType(Modal).some(m => m.props.visible === true);
const pickerRows = (r: Renderer) => sheetRadios(r).map(n => n.props.accessibilityLabel);
/** Opens a field's picker, chooses a code and confirms. */
const choose = async (r: Renderer, field: string, optionCode: string) => {
  await openPicker(r, field);
  await press(r, `${PICK}-options-${optionCode}`);
  await press(r, `${PICK}-confirm`);
};

beforeEach(async () => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockPopTo.mockClear();
  resetCaptureSession();
  await ReactTestRenderer.act(async () => {
    useAppStore.getState().setLanguage('en');
    await i18n.changeLanguage('en');
  });
  await sessionAt('details');
});
afterEach(async () => {
  await t.unmountAll();
  setCatalogues(null);
  resetCaptureSession();
});

type KeyboardHandler = (event: { endCoordinates: { height: number; screenY: number } }) => void;
/** Captures the keyboard listeners the layout registers, so a test can open and close the keyboard. */
function captureKeyboard() {
  const handlers: Record<string, KeyboardHandler> = {};
  const proto = (View as unknown as { prototype: Record<string, unknown> }).prototype;
  jest.spyOn(proto as never, 'measureInWindow').mockImplementation(((callback: (x: number, y: number, w: number, h: number) => void) =>
    callback(0, 0, 393, 852)) as never);
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: KeyboardHandler) => {
    handlers[name] = fn;
    return { remove: jest.fn() };
  }) as never);
  return {
    show: () => handlers.keyboardDidShow({ endCoordinates: { height: 300, screenY: 552 } }),
    hide: () => handlers.keyboardDidHide({ endCoordinates: { height: 0, screenY: 852 } }),
  };
}

describe('keyboard and footer', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('with the keyboard open only the main action stays in the footer; Back returns when it closes', async () => {
    const keyboard = captureKeyboard();
    const r = await render();
    expect(has(r, 'capture-next')).toBe(true);
    expect(has(r, 'capture-back')).toBe(true);
    await ReactTestRenderer.act(() => keyboard.show());
    expect(has(r, 'capture-next')).toBe(true);
    expect(has(r, 'capture-back')).toBe(false);
    expect(has(r, 'app-bar-back')).toBe(true);
    await ReactTestRenderer.act(() => keyboard.hide());
    expect(has(r, 'capture-back')).toBe(true);
  });

  test('Continue still works with the keyboard open', async () => {
    const keyboard = captureKeyboard();
    const r = await render();
    await ReactTestRenderer.act(() => keyboard.show());
    await press(r, 'capture-next');
    expect(step()).toBe('validation');
  });
});

describe('layout and navigation', () => {
  test('1. shows the Disease & Symptoms title and Step 4 of 6', async () => {
    const r = await render();
    const title = hostElements(r, 'Text').find(n => n.props.testID === 'app-bar-title')!;
    expect(title.children.join('')).toBe('Disease & Symptoms');
    expect(texts(r)).toContain('Step 4 of 6 · Disease & Symptoms');
    expect(has(r, 'capture-details-unavailable')).toBe(false);
  });

  test('16. Continue to Validation moves the session to Step 5 and opens the existing review route', async () => {
    const r = await render();
    expect(texts(r)).toContain('Continue to Validation');
    await press(r, 'capture-next');
    expect(step()).toBe('validation');
    expect(mockNavigate).toHaveBeenCalledWith('CaptureReview');
  });

  test('16b. Continue is never blocked, even with an empty form (nothing is validated in this phase)', async () => {
    const r = await render();
    expect(r.root.findAll(n => n.props.testID === 'capture-next')[0].props.accessibilityState?.disabled).toBeFalsy();
    await press(r, 'capture-next');
    expect(step()).toBe('validation');
  });

  test('17. Back goes to the Photos step and the previous screen, and there is no Save Draft', async () => {
    const r = await render();
    await press(r, 'capture-back');
    // The step follows the screen on focus (the real navigator); here the Back press itself is what is checked.
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(texts(r).join('|')).not.toMatch(/save draft/i);
    expect(r.root.findAll(n => /draft/i.test(String(n.props.testID ?? ''))).length).toBe(0);
  });

  test('18. the form scrolls above a footer that stays outside the scroll area, and taps work while typing', async () => {
    const r = await render();
    const scroll = r.root.findAll(n => n.props.keyboardShouldPersistTaps === 'handled')[0];
    expect(scroll).toBeTruthy();
    expect(scroll.findAll(n => n.props.testID === 'details-form').length).toBeGreaterThan(0);
    expect(scroll.findAll(n => n.props.testID === 'capture-next').length).toBe(0);
    expect(has(r, 'capture-details-footer')).toBe(true);
  });
});

describe('Suspected Issue', () => {
  test('2. the picker opens with the six approved options', async () => {
    const r = await render();
    expect(pickerVisible(r)).toBe(false);
    expect(texts(r)).toContain('Suspected Issue');
    await openPicker(r, 'suspectedIssue');
    expect(pickerVisible(r)).toBe(true);
    expect(pickerRows(r)).toEqual(['Blister Blight', 'Gray Blight', 'Black Blight', 'Algal Leaf Spot', 'Spider Mite Attack', 'Other']);
  });

  test('3. choosing an issue stores the stable code only, and the field shows the label', async () => {
    const r = await render();
    await choose(r, 'suspectedIssue', 'GRAY_BLIGHT');
    expect(details().suspectedIssue).toBe('GRAY_BLIGHT');
    expect(pickerVisible(r)).toBe(false);
    expect(texts(r)).toContain('Gray Blight');
    expect(JSON.stringify(details())).not.toContain('Gray Blight');
  });

  test('4. OTHER shows a description input; other issues do not', async () => {
    const r = await render();
    expect(has(r, 'details-form-suspectedIssueOther')).toBe(false);
    await choose(r, 'suspectedIssue', 'OTHER');
    expect(details().suspectedIssue).toBe('OTHER');
    expect(has(r, 'details-form-suspectedIssueOther')).toBe(true);
    await choose(r, 'suspectedIssue', 'BLISTER_BLIGHT');
    expect(has(r, 'details-form-suspectedIssueOther')).toBe(false);
  });

  test('4b. Spider Mite Attack uses the same fields as the others', async () => {
    const r = await render();
    await choose(r, 'suspectedIssue', 'SPIDER_MITE_ATTACK');
    expect(details().suspectedIssue).toBe('SPIDER_MITE_ATTACK');
    expect(has(r, 'details-form-suspectedIssueOther')).toBe(false);
    expect(has(r, 'details-form-severity')).toBe(true);
    expect(has(r, 'details-form-lesionColour')).toBe(true);
  });

  test('5. the issue description is limited to 120 characters', async () => {
    const r = await render();
    await choose(r, 'suspectedIssue', 'OTHER');
    expect(input(r, 'details-form-suspectedIssueOther').props.maxLength).toBe(120);
    await typeInto(r, 'details-form-suspectedIssueOther', 'x'.repeat(120));
    expect(details().suspectedIssueOther).toHaveLength(120);
    await typeInto(r, 'details-form-suspectedIssueOther', 'x'.repeat(121));
    expect(details().suspectedIssueOther).toHaveLength(120);
  });

  test('the description keeps exactly what was typed (no trimming)', async () => {
    const r = await render();
    await choose(r, 'suspectedIssue', 'OTHER');
    await typeInto(r, 'details-form-suspectedIssueOther', '  odd spots ');
    expect(details().suspectedIssueOther).toBe('  odd spots ');
  });
});

describe('Severity', () => {
  test('6. Low, Moderate and High; choosing one stores its code; one at a time', async () => {
    const r = await render();
    expect(texts(r)).toEqual(expect.arrayContaining(['Severity', 'Low', 'Moderate', 'High']));
    await press(r, 'details-form-severity-MODERATE');
    expect(details().severity).toBe('MODERATE');
    await press(r, 'details-form-severity-HIGH');
    expect(details().severity).toBe('HIGH');
    expect(chipsChecked(r)).toEqual(['High']);
  });
});

describe('Symptoms', () => {
  test('7. the pending catalogue is shown as unavailable, invents no options and does not block Continue', async () => {
    const r = await render();
    expect(has(r, 'details-form-symptoms-unavailable')).toBe(true);
    expect(texts(r)).toContain('Symptom options aren’t available yet');
    expect(r.root.findAll(n => n.props.accessibilityRole === 'checkbox')).toHaveLength(0);
    expect(details().symptoms).toEqual([]);
    await press(r, 'capture-next');
    expect(step()).toBe('validation');
  });

  test('7b. a future catalogue makes the symptoms selectable without changing the form or the session', async () => {
    expect(
      setCatalogues({
        symptoms: {
          id: 'symptoms',
          version: 'test',
          status: 'approved-initial',
          entries: [
            { code: 'TEST_ONE', label: 'Test one', labelKey: 'details.symptoms.TEST_ONE' },
            { code: 'TEST_TWO', label: 'Test two', labelKey: 'details.symptoms.TEST_TWO' },
          ],
        },
      }),
    ).toBeNull();
    const r = await render();
    expect(has(r, 'details-form-symptoms-unavailable')).toBe(false);
    expect(r.root.findAll(n => n.props.accessibilityRole === 'checkbox').length).toBeGreaterThan(0);
    await press(r, 'details-form-symptoms-TEST_ONE');
    await press(r, 'details-form-symptoms-TEST_TWO');
    expect(details().symptoms).toEqual(['TEST_ONE', 'TEST_TWO']);
    await press(r, 'details-form-symptoms-TEST_ONE');
    expect(details().symptoms).toEqual(['TEST_TWO']);
  });
});

describe('Leaf Surface, Spread Pattern, Lesion Colour', () => {
  test('8. Leaf Surface picker lists the four options and stores the code', async () => {
    const r = await render();
    await openPicker(r, 'leafSurface');
    expect(pickerRows(r)).toEqual(['Upper', 'Underside', 'Margin', 'Stem']);
    await press(r, `${PICK}-options-UNDERSIDE`);
    await press(r, `${PICK}-confirm`);
    expect(details().leafSurface).toBe('UNDERSIDE');
    expect(texts(r)).toContain('Underside');
  });

  test('9. Spread Pattern picker lists the three options and stores the code', async () => {
    const r = await render();
    await openPicker(r, 'spreadPattern');
    expect(pickerRows(r)).toEqual(['Isolated', 'Clustered', 'Uniform']);
    await press(r, `${PICK}-options-CLUSTERED`);
    await press(r, `${PICK}-confirm`);
    expect(details().spreadPattern).toBe('CLUSTERED');
  });

  test('10. Lesion Colour picker lists the seven options and stores the code', async () => {
    const r = await render();
    await openPicker(r, 'lesionColour');
    expect(pickerRows(r)).toEqual(['Brown with yellow halo', 'Dark brown', 'Brown', 'Yellow', 'Black', 'Reddish brown', 'Other']);
    await press(r, `${PICK}-options-BROWN_YELLOW_HALO`);
    await press(r, `${PICK}-confirm`);
    expect(details().lesionColour).toBe('BROWN_YELLOW_HALO');
    expect(has(r, 'details-form-lesionColourOther')).toBe(false);
  });

  test('11. Lesion Colour OTHER shows its description input, limited to 120 characters', async () => {
    const r = await render();
    expect(has(r, 'details-form-lesionColourOther')).toBe(false);
    await choose(r, 'lesionColour', 'OTHER');
    expect(has(r, 'details-form-lesionColourOther')).toBe(true);
    expect(input(r, 'details-form-lesionColourOther').props.maxLength).toBe(120);
    await typeInto(r, 'details-form-lesionColourOther', 'greyish');
    expect(details().lesionColourOther).toBe('greyish');
    await typeInto(r, 'details-form-lesionColourOther', 'y'.repeat(121));
    expect(details().lesionColourOther).toBe('greyish');
  });

  test('19. cancelling a picker leaves the selected value unchanged, and reopening starts from it', async () => {
    const r = await render();
    await choose(r, 'leafSurface', 'UPPER');
    await openPicker(r, 'leafSurface');
    await press(r, `${PICK}-options-STEM`);
    await press(r, `${PICK}-cancel`);
    expect(details().leafSurface).toBe('UPPER');
    expect(pickerVisible(r)).toBe(false);
    await openPicker(r, 'leafSurface');
    expect(checked(r)).toEqual(['Upper']);
    await press(r, `${PICK}-scrim`);
    expect(details().leafSurface).toBe('UPPER');
  });
});

describe('clearing optional choices and character counters', () => {
  test.each([
    ['leafSurface', 'UPPER'],
    ['spreadPattern', 'ISOLATED'],
    ['lesionColour', 'BROWN'],
  ] as const)('%s can be cleared back to "nothing chosen", and nothing else changes', async (field, optionCode) => {
    const r = await render();
    await press(r, 'details-form-severity-LOW');
    await choose(r, field, optionCode);
    expect(details()[field]).toBe(optionCode);
    await openPicker(r, field);
    expect(has(r, `${PICK}-clear`)).toBe(true);
    await press(r, `${PICK}-clear`);
    expect(details()[field]).toBeNull();
    expect(details().severity).toBe('LOW');
    expect(pickerVisible(r)).toBe(false);
    await openPicker(r, field);
    expect(checked(r)).toEqual([]);
    expect(has(r, `${PICK}-clear`)).toBe(false);
  });

  test('clearing the lesion colour hides its OTHER description but keeps the typed text', async () => {
    const r = await render();
    await choose(r, 'lesionColour', 'OTHER');
    await typeInto(r, 'details-form-lesionColourOther', 'greyish');
    await openPicker(r, 'lesionColour');
    await press(r, `${PICK}-clear`);
    expect(has(r, 'details-form-lesionColourOther')).toBe(false);
    expect(details().lesionColourOther).toBe('greyish');
  });

  test('the required suspected issue offers no Clear', async () => {
    const r = await render();
    await choose(r, 'suspectedIssue', 'GRAY_BLIGHT');
    await openPicker(r, 'suspectedIssue');
    expect(has(r, `${PICK}-clear`)).toBe(false);
  });

  test('a limited text field shows a subtle count that follows what is typed', async () => {
    const r = await render();
    // Only while there is something typed.
    expect(texts(r)).not.toContain('0 / 500 characters');
    await typeInto(r, 'details-form-notes', 'abc');
    expect(texts(r)).toContain('3 / 500 characters');
    await choose(r, 'suspectedIssue', 'OTHER');
    expect(texts(r)).not.toContain('0 / 120 characters');
    await typeInto(r, 'details-form-suspectedIssueOther', 'x'.repeat(120));
    expect(texts(r)).toContain('120 / 120 characters');
    await choose(r, 'lesionColour', 'OTHER');
    await typeInto(r, 'details-form-lesionColourOther', 'seven');
    expect(texts(r)).toContain('5 / 120 characters');
  });
});

describe('Affected Leaf Area and Additional Notes', () => {
  test('12. the affected area input updates the session, keeps what was typed, and never crashes', async () => {
    const r = await render();
    expect(texts(r)).toContain('Affected Leaf Area (%)');
    expect(input(r, 'details-form-affectedArea').props.inputMode).toBe('numeric');
    await typeInto(r, 'details-form-affectedArea', '42');
    expect(details().affectedAreaInput).toBe('42');
    await typeInto(r, 'details-form-affectedArea', '007');
    expect(details().affectedAreaInput).toBe('007');
    expect(inputValue(r, 'details-form-affectedArea')).toBe('007');
    for (const odd of ['abc', '12.5', '-3', '1e2', ' 5 ', '٣', '100', '101']) {
      await typeInto(r, 'details-form-affectedArea', odd);
      expect(details().affectedAreaInput).toBe(odd);
      expect(inputValue(r, 'details-form-affectedArea')).toBe(odd);
    }
  });

  test('13. an empty affected area stays empty, and never becomes 0', async () => {
    const r = await render();
    expect(inputValue(r, 'details-form-affectedArea')).toBe('');
    await typeInto(r, 'details-form-affectedArea', '5');
    await typeInto(r, 'details-form-affectedArea', '');
    expect(details().affectedAreaInput).toBe('');
    expect(inputValue(r, 'details-form-affectedArea')).toBe('');
    expect(JSON.stringify(details())).not.toContain('"affectedAreaInput":"0"');
  });

  test('14. Additional Notes is multiline, limited to 500 characters, and updates the session', async () => {
    const r = await render();
    expect(texts(r)).toContain('Additional Notes');
    const notes = input(r, 'details-form-notes');
    expect(notes.props.multiline).toBe(true);
    expect(notes.props.maxLength).toBe(500);
    await typeInto(r, 'details-form-notes', 'Spots near the edge.\nSecond line.');
    expect(details().notes).toBe('Spots near the edge.\nSecond line.');
    await typeInto(r, 'details-form-notes', 'n'.repeat(501));
    expect(details().notes).toBe('Spots near the edge.\nSecond line.');
  });
});

describe('the session is the one source of truth', () => {
  test('15. entered values survive leaving Step 4 and coming back', async () => {
    const r = await render();
    await choose(r, 'suspectedIssue', 'OTHER');
    await typeInto(r, 'details-form-suspectedIssueOther', 'new pest');
    await press(r, 'details-form-severity-LOW');
    await choose(r, 'lesionColour', 'DARK_BROWN');
    await typeInto(r, 'details-form-affectedArea', '08');
    await typeInto(r, 'details-form-notes', 'kept');
    await press(r, 'capture-next');
    expect(step()).toBe('validation');
    await t.unmountAll();
    await ReactTestRenderer.act(async () => {
      dispatchCapture({ type: 'goToStep', step: 'details', now: 3 });
    });
    const again = await render();
    expect(texts(again)).toEqual(expect.arrayContaining(['Other', 'Dark brown']));
    expect(inputValue(again, 'details-form-suspectedIssueOther')).toBe('new pest');
    expect(inputValue(again, 'details-form-affectedArea')).toBe('08');
    expect(inputValue(again, 'details-form-notes')).toBe('kept');
    expect(details()).toMatchObject({ suspectedIssue: 'OTHER', severity: 'LOW', lesionColour: 'DARK_BROWN', affectedAreaInput: '08', notes: 'kept' });
  });

  test('15b. values also survive Back to Photos and forward again', async () => {
    const r = await render();
    await press(r, 'details-form-severity-HIGH');
    await press(r, 'capture-back');
    await t.unmountAll();
    await ReactTestRenderer.act(async () => {
      dispatchCapture({ type: 'goToStep', step: 'details', now: 4 });
    });
    const again = await render();
    expect(details().severity).toBe('HIGH');
    expect(chipsChecked(again)).toEqual(['High']);
  });

  test('20. the form shows what the session holds: a change made to the session appears, with no copy of its own', async () => {
    const r = await render();
    await change({ severity: 'MODERATE', leafSurface: 'MARGIN', notes: 'from the session' });
    expect(chipsChecked(r)).toEqual(['Moderate']);
    expect(texts(r)).toContain('Margin');
    expect(inputValue(r, 'details-form-notes')).toBe('from the session');
  });

  test('20b. a rejected change leaves the form and the session as they were', async () => {
    const r = await render();
    await typeInto(r, 'details-form-notes', 'first');
    await ReactTestRenderer.act(async () => {
      expect(dispatchCapture({ type: 'detailsChanged', patch: { severity: 'EXTREME' } as never, now: 5 }).accepted).toBe(false);
    });
    expect(details().notes).toBe('first');
    expect(details().severity).toBeNull();
  });

  test('20c. the form keeps no copy of the form data: its only state is which picker is open, and it never reaches the store itself', () => {
    const form = code(srcFile('screens', 'details', 'DetailsForm.tsx'));
    expect(form.match(/useState[<(]/g)).toHaveLength(1);
    expect(form).toMatch(/useState<\{ field: DetailsPickerField; open: boolean \} \| null>/);
    expect(form).not.toMatch(/dispatchCapture|useCaptureState|getCaptureState|useCaptureSession|AsyncStorage|stepDetails|\/capture\//);
    const screens = code(srcFile('screens', 'CaptureStepScreens.tsx'));
    const detailsScreen = screens.slice(screens.indexOf('export function CaptureDetailsScreen'), screens.indexOf('export function CaptureReviewScreen'));
    expect(detailsScreen).toMatch(/state\.session\.details/);
    expect(detailsScreen).toMatch(/type: 'detailsChanged'/);
    // The only state is which text fields were left (it decides when a message shows); never form data, and no reducer or ref.
    expect(detailsScreen.match(/useState[<(]/g)).toHaveLength(1);
    expect(detailsScreen).toMatch(/useState<Partial<Record<DetailsBlurField, boolean>>>/);
    expect(detailsScreen).not.toMatch(/useReducer|useRef/);
  });

  test('20d. the form validates nothing: no error message, and no saved or submitted claim', async () => {
    const r = await render();
    await typeInto(r, 'details-form-affectedArea', 'abc');
    expect(r.root.findAll(n => n.props.error !== undefined && n.props.error !== '' && typeof n.type !== 'string').length).toBe(0);
    const all = texts(r).join('|');
    expect(all).not.toMatch(/invalid|must be|is required|saved as|submitted to/i);
  });

  test('catalogue labels come from the translation keys (a translation changes what is shown, not what is stored)', async () => {
    await ReactTestRenderer.act(async () => {
      i18n.addResourceBundle('en', 'translation', { details: { severity: { HIGH: 'Strong' } } }, true, true);
    });
    const r = await render();
    expect(texts(r)).toContain('Strong');
    await press(r, 'details-form-severity-HIGH');
    expect(details().severity).toBe('HIGH');
    await ReactTestRenderer.act(async () => {
      i18n.addResourceBundle('en', 'translation', { details: { severity: { HIGH: 'High' } } }, true, true);
    });
  });
});
