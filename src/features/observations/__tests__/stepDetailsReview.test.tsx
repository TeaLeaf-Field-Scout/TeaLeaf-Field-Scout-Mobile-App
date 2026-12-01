/**
 * @format
 *
 * Capture Step 4 validation and review (phase 5): the inline messages on Step 4, the Validation view (Step 5) and the read-only
 * Review summary (Step 6), over the capture session. Navigation is mocked so every call is visible.
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { NavigationRouteContext } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../../i18n';
import en from '../../../i18n/locales/en.json';
import si from '../../../i18n/locales/si.json';
import ta from '../../../i18n/locales/ta.json';
import { CaptureDetailsScreen, CaptureReviewScreen } from '../screens/CaptureStepScreens';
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

const t = createDisclosedRenderer('capture-not-saved-info', 'capture-review-all', 'details-form-more');
type Renderer = ReactTestRenderer.ReactTestRenderer;

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
  await t.openAll();
};
const renderScreen = async (element: React.ReactElement, params?: { showErrors?: boolean }): Promise<Renderer> => {
  const wrapped = params ? (
    <NavigationRouteContext.Provider value={{ key: 'details-key', name: 'CaptureDetails', params } as never}>{element}</NavigationRouteContext.Provider>
  ) : (
    element
  );
  const r = await t.render(<SafeAreaProvider>{wrapped}</SafeAreaProvider>);
  await flush();
  return r;
};
const texts = (r: Renderer) => hostElements(r, 'Text').map(n => n.children.join(''));
const allText = (r: Renderer) => texts(r).join('\n');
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
const leave = async (r: Renderer, id: string) => {
  await ReactTestRenderer.act(async () => {
    input(r, id).props.onBlur?.();
  });
  await flush();
};
const inputValue = (r: Renderer, id: string) => hostElements(r, 'TextInput').find(n => n.props.testID === `${id}-input`)!.props.value;
const session = () => {
  const state = getCaptureState();
  if (state.kind !== 'active') throw new Error('no session');
  return state.session;
};
const sessionAt = async (target: CaptureStep) => {
  await ReactTestRenderer.act(async () => {
    startCaptureSession();
    for (const next of CAPTURE_STEPS.slice(1, CAPTURE_STEPS.indexOf(target) + 1)) {
      dispatchCapture({ type: 'goToStep', step: next, now: 1 });
    }
  });
};
/** Enough photos for the minimum, so that only the entries are left to fix. */
const addPhotos = async (count = 5) => {
  await ReactTestRenderer.act(async () => {
    for (let i = 1; i <= count; i += 1) dispatchCapture({ type: 'photoAdded', photo: { id: `p${i}`, uri: `file:///x/p${i}.jpg` }, now: 2 });
  });
};
const change = async (patch: Record<string, unknown>) => {
  await ReactTestRenderer.act(async () => {
    expect(dispatchCapture({ type: 'detailsChanged', patch: patch as never, now: 2 }).accepted).toBe(true);
  });
};

const MSG = en.details.errors;
const choose = async (r: Renderer, field: string, code: string) => {
  await press(r, `details-form-${field}-trigger`);
  await press(r, `details-form-picker-options-${code}`);
  await press(r, 'details-form-picker-confirm');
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
});
afterEach(async () => {
  await t.unmountAll();
  resetCaptureSession();
});

describe('Step 4: inline messages', () => {
  beforeEach(async () => {
    await sessionAt('details');
  });

  test('a fresh form shows no message at all, and Continue is enabled', async () => {
    const r = await renderScreen(<CaptureDetailsScreen />);
    for (const text of Object.values(MSG)) {
      expect(allText(r)).not.toContain(text);
    }
    expect(pressable(r, 'capture-next').props.accessibilityState?.disabled).not.toBe(true);
  });

  test('required fields show no message on a normal visit, however empty they are', async () => {
    const r = await renderScreen(<CaptureDetailsScreen />);
    await press(r, 'capture-next');
    expect(allText(r)).not.toContain(MSG.required);
  });

  test('after Edit from the Validation view the required messages show, and clear the moment the field is fixed', async () => {
    const r = await renderScreen(<CaptureDetailsScreen />, { showErrors: true });
    expect(texts(r).filter(text => text === MSG.required)).toHaveLength(2);
    await choose(r, 'suspectedIssue', 'GRAY_BLIGHT');
    expect(texts(r).filter(text => text === MSG.required)).toHaveLength(1);
    await press(r, 'details-form-severity-LOW');
    expect(texts(r)).not.toContain(MSG.required);
  });

  test('after Edit, an OTHER description that is empty (or spaces) shows a message that clears when text is typed', async () => {
    const r = await renderScreen(<CaptureDetailsScreen />, { showErrors: true });
    await choose(r, 'suspectedIssue', 'OTHER');
    expect(texts(r)).toContain(MSG.descriptionRequired);
    await typeInto(r, 'details-form-suspectedIssueOther', '   ');
    expect(texts(r)).toContain(MSG.descriptionRequired);
    expect(session().details.suspectedIssueOther).toBe('   ');
    await typeInto(r, 'details-form-suspectedIssueOther', 'new pest');
    expect(texts(r)).not.toContain(MSG.descriptionRequired);
  });

  test('on a normal visit an OTHER description is only questioned once the field has been left', async () => {
    const r = await renderScreen(<CaptureDetailsScreen />);
    await choose(r, 'lesionColour', 'OTHER');
    expect(texts(r)).not.toContain(MSG.descriptionRequired);
    await leave(r, 'details-form-lesionColourOther');
    expect(texts(r)).toContain(MSG.descriptionRequired);
    await typeInto(r, 'details-form-lesionColourOther', 'greyish');
    expect(texts(r)).not.toContain(MSG.descriptionRequired);
  });

  test('a hidden description gives no message and is kept', async () => {
    const r = await renderScreen(<CaptureDetailsScreen />, { showErrors: true });
    await change({ suspectedIssue: 'GRAY_BLIGHT', severity: 'LOW', suspectedIssueOther: '   ' });
    expect(texts(r)).not.toContain(MSG.descriptionRequired);
    expect(session().details.suspectedIssueOther).toBe('   ');
  });

  test.each([
    ['abc', MSG.areaNotANumber],
    ['12.5', MSG.areaDecimal],
    ['-3', MSG.areaNegative],
    ['1e2', MSG.areaScientific],
    ['101', MSG.areaTooLarge],
    ['+5', MSG.areaNotANumber],
  ])('the area %p shows its message once the field is left, keeps the text as typed, and the message clears when fixed', async (typed, message) => {
    const r = await renderScreen(<CaptureDetailsScreen />);
    await typeInto(r, 'details-form-affectedArea', typed);
    expect(texts(r)).not.toContain(message);
    await leave(r, 'details-form-affectedArea');
    expect(texts(r)).toContain(message);
    expect(inputValue(r, 'details-form-affectedArea')).toBe(typed);
    expect(session().details.affectedAreaInput).toBe(typed);
    await typeInto(r, 'details-form-affectedArea', '007');
    expect(texts(r)).not.toContain(message);
    expect(inputValue(r, 'details-form-affectedArea')).toBe('007');
  });

  test.each(['', '0', '100', '007', ' 5 '])('the area %p never shows a message', async typed => {
    const r = await renderScreen(<CaptureDetailsScreen />);
    await typeInto(r, 'details-form-affectedArea', typed);
    await leave(r, 'details-form-affectedArea');
    for (const text of Object.values(MSG)) {
      expect(allText(r)).not.toContain(text);
    }
  });

  test('Continue stays enabled and moves on even while messages are showing', async () => {
    const r = await renderScreen(<CaptureDetailsScreen />, { showErrors: true });
    expect(pressable(r, 'capture-next').props.accessibilityState?.disabled).not.toBe(true);
    await press(r, 'capture-next');
    expect(session().step).toBe('validation');
    expect(mockNavigate).toHaveBeenCalledWith('CaptureReview');
  });
});

describe('Step 5: the Validation view', () => {
  beforeEach(async () => {
    await sessionAt('validation');
  });

  test('an empty form lists the missing required fields, says what was not checked, and offers Edit and Continue', async () => {
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(texts(r)).toContain(en.details.validation.itemsTitle);
    const body = allText(r);
    expect(body).toContain(`Suspected Issue: ${MSG.required}`);
    expect(body).toContain(`Severity: ${MSG.required}`);
    expect(texts(r)).toEqual(expect.arrayContaining([en.details.validation.notCheckedBody, en.details.validation.edit, en.capture.notSavedTitle]));
    expect(has(r, 'details-validation-blocking')).toBe(true);
    expect(has(r, 'details-validation-none')).toBe(false);
    expect(pressable(r, 'capture-next').props.accessibilityState?.disabled).not.toBe(true);
  });

  test('with the required fields set it says no required items are missing, and claims nothing more', async () => {
    await addPhotos();
    await change({ suspectedIssue: 'GRAY_BLIGHT', severity: 'HIGH' });
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(texts(r)).toContain(en.details.validation.okTitle);
    expect(has(r, 'details-validation-blocking')).toBe(false);
    expect(has(r, 'details-validation-notices')).toBe(false);
    expect(allText(r)).not.toMatch(/\bvalid\b|complete|ready to submit|passed|all checks|no duplicates|duplicates? found|saved successfully|submitted successfully/i);
    expect(texts(r)).toContain(en.details.validation.notCheckedBody);
  });

  test('OTHER descriptions are listed when required, with whitespace counting as empty, and ignored when hidden', async () => {
    await change({ suspectedIssue: 'OTHER', severity: 'LOW', suspectedIssueOther: '   ', lesionColour: 'OTHER', lesionColourOther: '' });
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(allText(r)).toContain(`Describe the issue: ${MSG.descriptionRequired}`);
    expect(allText(r)).toContain(`Describe the lesion colour: ${MSG.descriptionRequired}`);
    await t.unmountAll();
    await change({ suspectedIssue: 'GRAY_BLIGHT', lesionColour: 'BROWN' });
    const hidden = await renderScreen(<CaptureReviewScreen />);
    expect(allText(hidden)).not.toContain(MSG.descriptionRequired);
    expect(session().details.suspectedIssueOther).toBe('   ');
  });

  test('an invalid affected area is listed with its reason; a valid or empty one is not', async () => {
    await change({ suspectedIssue: 'BLISTER_BLIGHT', severity: 'LOW', affectedAreaInput: '12.5' });
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(allText(r)).toContain(`Affected Leaf Area (%): ${MSG.areaDecimal}`);
    await t.unmountAll();
    await addPhotos();
    for (const ok of ['', '0', '100', '007']) {
      await change({ affectedAreaInput: ok });
      const again = await renderScreen(<CaptureReviewScreen />);
      expect(has(again, 'details-validation-blocking')).toBe(false);
      await t.unmountAll();
    }
  });

  test('an optional code that is no longer in the catalogue is a NOTICE, not a problem to fix, and is not replaced', async () => {
    await addPhotos();
    await change({ suspectedIssue: 'BLISTER_BLIGHT', severity: 'LOW', leafSurface: 'GONE_CODE' });
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(has(r, 'details-validation-notices')).toBe(true);
    expect(has(r, 'details-validation-blocking')).toBe(false);
    expect(allText(r)).toContain('Leaf Surface: “GONE_CODE” is no longer in the list.');
    expect(session().details.leafSurface).toBe('GONE_CODE');
  });

  test('symptoms are never reported while their catalogue is pending', async () => {
    await addPhotos();
    await change({ suspectedIssue: 'BLISTER_BLIGHT', severity: 'LOW', symptoms: ['ANY_CODE'] });
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(allText(r)).not.toContain('Symptoms:');
    expect(has(r, 'details-validation-blocking')).toBe(false);
    expect(has(r, 'details-validation-notices')).toBe(false);
  });

  test('Edit goes back to Step 4 only, one neighbouring step, asking for the required messages', async () => {
    const r = await renderScreen(<CaptureReviewScreen />);
    await press(r, 'details-validation-edit');
    expect(session().step).toBe('details');
    expect(mockPopTo).toHaveBeenCalledTimes(1);
    expect(mockPopTo).toHaveBeenCalledWith('CaptureDetails', { showErrors: true });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  test('Continue goes to Review & Submit in the same route, whatever the results say', async () => {
    const r = await renderScreen(<CaptureReviewScreen />);
    await press(r, 'capture-next');
    expect(session().step).toBe('review');
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(texts(r)).toContain('Step 6 of 6 · Review & Submit');
  });

  test('the results are calculated, never stored: the session has no field for them and the entries are untouched', async () => {
    await change({ suspectedIssue: 'OTHER', suspectedIssueOther: '  ', affectedAreaInput: ' 007 ' });
    const before = JSON.stringify(session());
    const keysBefore = Object.keys(session()).sort();
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(JSON.stringify(session())).toBe(before);
    expect(Object.keys(session()).sort()).toEqual(keysBefore);
    expect(keysBefore).toEqual(['checks', 'createdAt', 'details', 'id', 'location', 'locationEvidence', 'photos', 'reviews', 'step', 'updatedAt']);
    await change({ suspectedIssueOther: 'filled in' });
    expect(allText(r)).not.toContain(MSG.descriptionRequired);
  });
});

describe('Step 6: the read-only Review summary', () => {
  beforeEach(async () => {
    await sessionAt('review');
  });

  test('an empty form shows every row as "Not provided" (symptoms: "Not available yet") and no description rows', async () => {
    const r = await renderScreen(<CaptureReviewScreen />);
    for (const field of ['suspectedIssue', 'severity', 'leafSurface', 'spreadPattern', 'lesionColour', 'affectedAreaInput', 'notes']) {
      expect(has(r, `details-summary-row-${field}`)).toBe(true);
      const row = r.root.findAll(n => n.props.testID === `details-summary-row-${field}`)[0];
      expect(row.props.accessibilityLabel).toMatch(/: Not provided$/);
    }
    expect(r.root.findAll(n => n.props.testID === 'details-summary-row-symptoms')[0].props.accessibilityLabel).toBe('Symptoms: Not available yet');
    expect(has(r, 'details-summary-row-suspectedIssueOther')).toBe(false);
    expect(has(r, 'details-summary-row-lesionColourOther')).toBe(false);
  });

  test('chosen values show their labels, the OTHER descriptions appear, the area is normalised, and notes are shown', async () => {
    await change({
      suspectedIssue: 'OTHER',
      suspectedIssueOther: '  new pest  ',
      severity: 'HIGH',
      leafSurface: 'UNDERSIDE',
      spreadPattern: 'CLUSTERED',
      lesionColour: 'OTHER',
      lesionColourOther: 'greyish',
      affectedAreaInput: '007',
      notes: 'near the edge',
    });
    const r = await renderScreen(<CaptureReviewScreen />);
    const label = (field: string) => r.root.findAll(n => n.props.testID === `details-summary-row-${field}`)[0].props.accessibilityLabel;
    expect(label('suspectedIssue')).toBe('Suspected Issue: Other');
    expect(label('suspectedIssueOther')).toBe('Issue description: new pest');
    expect(label('severity')).toBe('Severity: High');
    expect(label('leafSurface')).toBe('Leaf Surface: Underside');
    expect(label('spreadPattern')).toBe('Spread Pattern: Clustered');
    expect(label('lesionColour')).toBe('Lesion Colour: Other');
    expect(label('lesionColourOther')).toBe('Lesion colour description: greyish');
    expect(label('affectedAreaInput')).toBe('Affected Leaf Area (%): 7%');
    expect(label('notes')).toBe('Additional Notes: near the edge');
  });

  test('an invalid area is shown as the raw text with its reason; 0 and 100 are shown as numbers', async () => {
    await change({ affectedAreaInput: 'abc' });
    const r = await renderScreen(<CaptureReviewScreen />);
    const label = () => r.root.findAll(n => n.props.testID === 'details-summary-row-affectedAreaInput')[0].props.accessibilityLabel;
    expect(label()).toBe(`Affected Leaf Area (%): abc (not accepted: ${MSG.areaNotANumber})`);
    await change({ affectedAreaInput: '0' });
    expect(label()).toBe('Affected Leaf Area (%): 0%');
    await change({ affectedAreaInput: ' 100 ' });
    expect(label()).toBe('Affected Leaf Area (%): 100%');
  });

  test('a hidden OTHER description never appears, and stays in the session', async () => {
    await change({ suspectedIssue: 'GRAY_BLIGHT', suspectedIssueOther: 'left over issue', lesionColour: 'BROWN', lesionColourOther: 'left over colour' });
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(allText(r)).not.toContain('left over');
    expect(JSON.stringify(r.toJSON())).not.toContain('left over');
    expect(session().details.suspectedIssueOther).toBe('left over issue');
    expect(session().details.lesionColourOther).toBe('left over colour');
  });

  test('a code the catalogue no longer offers is shown as the code, marked, never hidden', async () => {
    await change({ leafSurface: 'GONE_CODE' });
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(r.root.findAll(n => n.props.testID === 'details-summary-row-leafSurface')[0].props.accessibilityLabel).toBe(
      `Leaf Surface: GONE_CODE ${en.details.review.notInList}`,
    );
  });

  test('photos and location are shown as plain facts, with no verdict', async () => {
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(texts(r)).toEqual(expect.arrayContaining([en.details.review.sectionCapture, 'Photos', '0 photos', 'Location', en.details.review.locationNotRecorded]));
    expect(allText(r)).not.toMatch(/\bvalid\b|invalid|complete|incomplete|ready to submit|passed|approved/i);
  });

  test('it offers no submit, save, draft or edit action, and says nothing is saved or submitted', async () => {
    const r = await renderScreen(<CaptureReviewScreen />);
    expect(has(r, 'capture-next')).toBe(false);
    expect(has(r, 'capture-submit') || has(r, 'capture-save') || has(r, 'capture-save-draft')).toBe(false);
    expect(has(r, 'details-validation-edit')).toBe(false);
    expect(texts(r)).toEqual(expect.arrayContaining([en.capture.reviewShort, en.capture.reviewBody, en.capture.notSavedTitle]));
    expect(allText(r)).not.toMatch(/Submit observation|Save draft|saved successfully|submitted successfully|added to the sync queue|ready to submit|duplicate/i);
  });

  test('the summary reads the session: a change to the entries appears, and nothing is changed by viewing', async () => {
    const r = await renderScreen(<CaptureReviewScreen />);
    const before = JSON.stringify(session());
    expect(JSON.stringify(session())).toBe(before);
    await change({ severity: 'MODERATE' });
    expect(r.root.findAll(n => n.props.testID === 'details-summary-row-severity')[0].props.accessibilityLabel).toBe('Severity: Moderate');
  });

  test('Back returns to the Validation view inside the route', async () => {
    const r = await renderScreen(<CaptureReviewScreen />);
    await press(r, 'capture-back');
    expect(session().step).toBe('validation');
    expect(has(r, 'details-validation')).toBe(true);
  });
});

describe('Step 4 values survive the whole trip', () => {
  test('entered values are what Validation, Edit and Review all read', async () => {
    await sessionAt('details');
    await addPhotos();
    const form = await renderScreen(<CaptureDetailsScreen />);
    await choose(form, 'suspectedIssue', 'ALGAL_LEAF_SPOT');
    await press(form, 'details-form-severity-MODERATE');
    await typeInto(form, 'details-form-affectedArea', '08');
    await press(form, 'capture-next');
    await t.unmountAll();
    const validation = await renderScreen(<CaptureReviewScreen />);
    expect(texts(validation)).toContain(en.details.validation.okTitle);
    await press(validation, 'capture-next');
    expect(r2(validation, 'details-summary-row-suspectedIssue')).toBe('Suspected Issue: Algal Leaf Spot');
    expect(r2(validation, 'details-summary-row-affectedAreaInput')).toBe('Affected Leaf Area (%): 8%');
    expect(session().details.affectedAreaInput).toBe('08');
  });
});

const r2 = (r: Renderer, id: string) => r.root.findAll(n => n.props.testID === id)[0].props.accessibilityLabel;

describe('localization keys', () => {
  const flatten = (value: unknown, prefix = ''): string[] =>
    value !== null && typeof value === 'object'
      ? Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k))
      : [prefix];

  test('every details.* key exists in English, Sinhala and Tamil (parity)', () => {
    const keys = flatten(en.details);
    expect(keys.length).toBeGreaterThan(60);
    expect(flatten(si.details).sort()).toEqual(keys.sort());
    expect(flatten(ta.details).sort()).toEqual(keys.sort());
  });

  test('Sinhala and Tamil are translated (provisional, pending native review), with the same placeholders as English', () => {
    const placeholders = (text: string) => (text.match(/\{\{\s*\w+\s*\}\}/g) ?? []).sort();
    const get = (root: unknown, path: string) => path.split('.').reduce((node, key) => (node as Record<string, unknown>)[key], root) as string;
    for (const path of flatten(en.details)) {
      for (const locale of [si, ta]) {
        const value = get(locale.details, path);
        expect(typeof value).toBe('string');
        expect(value.length).toBeGreaterThan(0);
        expect(placeholders(value)).toEqual(placeholders(get(en.details, path)));
      }
    }
    // The text that the worker reads is not left in English (the one exception is the interpolation-only "percent").
    for (const path of ['validation.itemsTitle', 'errors.required', 'errors.areaNotANumber', 'validation.okTitle', 'fields.suspectedIssue', 'suspectedIssue.BLISTER_BLIGHT']) {
      expect(get(si.details, path)).not.toBe(get(en.details, path));
      expect(get(ta.details, path)).not.toBe(get(en.details, path));
      expect(get(si.details, path)).toMatch(/[\u0D80-\u0DFF]/);
      expect(get(ta.details, path)).toMatch(/[\u0B80-\u0BFF]/);
    }
  });
});
