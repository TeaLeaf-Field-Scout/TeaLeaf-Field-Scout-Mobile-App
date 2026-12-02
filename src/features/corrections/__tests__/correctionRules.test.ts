import { OBSERVATION_MAX_PHOTOS, OBSERVATION_MIN_PHOTOS } from '../../../app/config/photoPolicy';
import { emptyDetails } from '../../observations/capture/stepDetails';
import { changedFields, checkPhotoSet, currencyOf, editableFor, isOpen, itemKind } from '../correctionRules';

describe('item kinds', () => {
  test.each([
    ['Retake a clearer image', 'photos'],
    ['  retake A CLEARER image ', 'photos'],
    ['Confirm symptom details', 'symptoms'],
    ['Correct division', 'division'],
    ['Other', 'other'],
    ['Check the sky', 'unknown'],
    ['', 'unknown'],
  ])('%j is %s', (item, kind) => expect(itemKind(item)).toBe(kind));
});

describe('what can be edited (contract 8.10 to 8.15, 8.17)', () => {
  test('notes are always editable, and a request with no known item changes nothing else (8.15)', () => {
    expect(editableFor({ items: ['Check the sky'] })).toEqual({ fields: ['notes'], photos: 'none', divisionNote: false, divisionOnly: false });
  });

  test('retake with no named image falls back to the whole set (8.11)', () => {
    expect(editableFor({ items: ['Retake a clearer image'] })).toMatchObject({ photos: 'whole', fields: ['notes'] });
  });

  test('retake with named images replaces only those (8.16, 8.17)', () => {
    expect(editableFor({ items: ['Retake a clearer image'], targetPhotoIds: ['IMG-X-1'] })).toMatchObject({ photos: 'named' });
  });

  test('confirm symptoms edits the symptoms (8.12)', () => {
    expect(editableFor({ items: ['Confirm symptom details'] }).fields).toEqual(['notes', 'symptoms']);
  });

  test('"Other" opens the disease, symptoms, severity, lesion colour and photos, never division, estate, location or time (8.14)', () => {
    const editable = editableFor({ items: ['Other'] });
    expect(editable.fields).toEqual(expect.arrayContaining(['notes', 'suspectedIssue', 'suspectedIssueOther', 'symptoms', 'severity', 'lesionColour', 'lesionColourOther']));
    expect(editable.fields).not.toContain('affectedAreaInput');
    expect(editable.photos).toBe('whole');
  });

  test('several items add up, without repeats', () => {
    const editable = editableFor({ items: ['Confirm symptom details', 'Other', 'Retake a clearer image'] });
    expect(new Set(editable.fields).size).toBe(editable.fields.length);
  });

  test('a division request alone is division-only: nothing to resubmit (8.13, ruling 2)', () => {
    expect(editableFor({ items: ['Correct division'] })).toEqual({ fields: ['notes'], photos: 'none', divisionNote: true, divisionOnly: true });
  });

  test('a division request with another item shows the note but is not division-only', () => {
    expect(editableFor({ items: ['Correct division', 'Confirm symptom details'] })).toMatchObject({ divisionNote: true, divisionOnly: false });
  });

  test('a division request with an unknown item is not division-only', () => {
    expect(editableFor({ items: ['Correct division', 'Check the sky'] }).divisionOnly).toBe(false);
  });

  test('no items at all is not division-only', () => {
    expect(editableFor({ items: [] }).divisionOnly).toBe(false);
  });
});

describe('is the held request still current (8.22, 8.23)', () => {
  const held = { correctionVersion: 2 };
  test('same version and Requested is current', () => expect(currencyOf(held, { correctionVersion: 2, status: 'Requested' })).toBe('current'));
  test('case and spacing of the status do not matter', () => expect(currencyOf(held, { correctionVersion: 2, status: ' requested ' })).toBe('current'));
  test('a withdrawn request is withdrawn', () => expect(currencyOf(held, { correctionVersion: 2, status: 'Withdrawn' })).toBe('withdrawn'));
  test('a new version is superseded', () => expect(currencyOf(held, { correctionVersion: 3, status: 'Requested' })).toBe('superseded'));
  test('a Superseded status is superseded', () => expect(currencyOf(held, { correctionVersion: 2, status: 'Superseded' })).toBe('superseded'));
  test('withdrawn wins over a changed version', () => expect(currencyOf(held, { correctionVersion: 3, status: 'Withdrawn' })).toBe('withdrawn'));
  test('an applied or unknown status is closed', () => {
    expect(currencyOf(held, { correctionVersion: 2, status: 'Applied' })).toBe('closed');
    expect(currencyOf(held, { correctionVersion: 2, status: 'Something' })).toBe('closed');
  });
  test('only Requested is open', () => {
    expect(isOpen({ status: 'Requested' })).toBe(true);
    expect(isOpen({ status: 'Applied' })).toBe(false);
    expect(isOpen({ status: '' })).toBe(false);
  });
});

describe('the whole-set photo check reads the one photo rule', () => {
  test('below the minimum, in range, above the maximum', () => {
    expect(checkPhotoSet(OBSERVATION_MIN_PHOTOS - 1).ok).toBe(false);
    expect(checkPhotoSet(OBSERVATION_MIN_PHOTOS).ok).toBe(true);
    expect(checkPhotoSet(OBSERVATION_MAX_PHOTOS).ok).toBe(true);
    expect(checkPhotoSet(OBSERVATION_MAX_PHOTOS + 1).ok).toBe(false);
    expect(checkPhotoSet(7)).toEqual({ count: 7, min: OBSERVATION_MIN_PHOTOS, max: OBSERVATION_MAX_PHOTOS, ok: true });
  });
});

describe('which values changed', () => {
  const base = { ...emptyDetails(), suspectedIssue: 'GRAY_BLIGHT' as const, symptoms: ['SYM_A', 'SYM_B'], notes: 'a' };
  test('nothing changed', () => expect(changedFields(base, { ...base })).toEqual([]));
  test('text, choice and symptom lists are compared by value', () => {
    expect(changedFields(base, { ...base, notes: 'b' })).toEqual(['notes']);
    expect(changedFields(base, { ...base, severity: 'HIGH' })).toEqual(['severity']);
    expect(changedFields(base, { ...base, symptoms: ['SYM_A'] })).toEqual(['symptoms']);
    expect(changedFields(base, { ...base, symptoms: ['SYM_B', 'SYM_A'] })).toEqual(['symptoms']); // order is recorded
  });
  test('several changes come back in form order', () => {
    expect(changedFields(base, { ...base, notes: 'z', suspectedIssue: 'BLISTER_BLIGHT' })).toEqual(['suspectedIssue', 'notes']);
  });
});
