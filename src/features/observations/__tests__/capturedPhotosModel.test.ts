import {
  clampIndex,
  indexAfterRemoval,
  nextIndex,
  pagerState,
  previousIndex,
  removalKind,
  resolveSelection,
  selectionAt,
} from '../camera/capturedPhotosModel';
import type { ReviewPhoto } from '../camera/capturedPhotosModel';

const list = (...ids: string[]): ReviewPhoto[] => ids.map(id => ({ id, uri: `file:///staging/${id}.jpg` }));

describe('clampIndex', () => {
  test('keeps a valid index, and clamps anything outside the list', () => {
    expect(clampIndex(0, 3)).toBe(0);
    expect(clampIndex(2, 3)).toBe(2);
    expect(clampIndex(3, 3)).toBe(2);
    expect(clampIndex(99, 3)).toBe(2);
    expect(clampIndex(-1, 3)).toBe(0);
    expect(clampIndex(-99, 3)).toBe(0);
  });
  test('an empty list, and values that are not whole numbers, give 0 (never NaN, never negative)', () => {
    expect(clampIndex(0, 0)).toBe(0);
    expect(clampIndex(5, 0)).toBe(0);
    expect(clampIndex(Number.NaN, 3)).toBe(0);
    expect(clampIndex(1.5, 3)).toBe(0);
    expect(clampIndex(Number.POSITIVE_INFINITY, 3)).toBe(0);
    expect(clampIndex(1, Number.NaN)).toBe(0);
    expect(clampIndex(1, -2)).toBe(0);
  });
});

describe('pagerState: zero, one, two, three and many photos', () => {
  test('zero photos: nothing to show, no button works', () => {
    expect(pagerState(0, 0)).toEqual({ current: 0, total: 0, canPrevious: false, canNext: false });
    expect(pagerState(3, 0)).toEqual({ current: 0, total: 0, canPrevious: false, canNext: false });
  });
  test('one photo: "1 of 1", both buttons disabled', () => {
    expect(pagerState(0, 1)).toEqual({ current: 1, total: 1, canPrevious: false, canNext: false });
  });
  test('two photos: Previous is off on the first, Next is off on the last', () => {
    expect(pagerState(0, 2)).toEqual({ current: 1, total: 2, canPrevious: false, canNext: true });
    expect(pagerState(1, 2)).toEqual({ current: 2, total: 2, canPrevious: true, canNext: false });
  });
  test('three photos: the middle photo can go both ways', () => {
    expect(pagerState(0, 3)).toEqual({ current: 1, total: 3, canPrevious: false, canNext: true });
    expect(pagerState(1, 3)).toEqual({ current: 2, total: 3, canPrevious: true, canNext: true });
    expect(pagerState(2, 3)).toEqual({ current: 3, total: 3, canPrevious: true, canNext: false });
  });
  test('many photos (there is no maximum): the numbers stay right', () => {
    expect(pagerState(0, 40)).toMatchObject({ current: 1, total: 40, canPrevious: false, canNext: true });
    expect(pagerState(39, 40)).toMatchObject({ current: 40, total: 40, canPrevious: true, canNext: false });
    expect(pagerState(17, 40)).toMatchObject({ current: 18, total: 40, canPrevious: true, canNext: true });
  });
  test('an out-of-range index is clamped into the list', () => {
    expect(pagerState(9, 3)).toEqual({ current: 3, total: 3, canPrevious: true, canNext: false });
    expect(pagerState(-4, 3)).toEqual({ current: 1, total: 3, canPrevious: false, canNext: true });
  });
});

describe('Previous / Next: one step, never wrapping, never leaving the list', () => {
  test('Next stops at the last photo and Previous stops at the first', () => {
    expect(nextIndex(0, 3)).toBe(1);
    expect(nextIndex(1, 3)).toBe(2);
    expect(nextIndex(2, 3)).toBe(2);
    expect(previousIndex(2, 3)).toBe(1);
    expect(previousIndex(1, 3)).toBe(0);
    expect(previousIndex(0, 3)).toBe(0);
  });
  test('one photo and no photo: nowhere to go', () => {
    expect(nextIndex(0, 1)).toBe(0);
    expect(previousIndex(0, 1)).toBe(0);
    expect(nextIndex(0, 0)).toBe(0);
    expect(previousIndex(0, 0)).toBe(0);
  });
  test('from an invalid index the result is still inside the list', () => {
    expect(nextIndex(50, 3)).toBe(2);
    expect(previousIndex(-5, 3)).toBe(0);
    expect(nextIndex(Number.NaN, 3)).toBe(1);
  });
});

describe('selectionAt', () => {
  test('selects a position and carries that photo\'s id', () => {
    const photos = list('a', 'b', 'c');
    expect(selectionAt(photos, 1)).toEqual({ index: 1, id: 'b' });
    expect(selectionAt(photos, 9)).toEqual({ index: 2, id: 'c' });
    expect(selectionAt([], 0)).toEqual({ index: 0, id: null });
  });
});

describe('resolveSelection: the remembered photo against the CURRENT list', () => {
  test('unchanged list: the same photo stays selected', () => {
    expect(resolveSelection(list('a', 'b', 'c'), { index: 1, id: 'b' })).toEqual({ index: 1, id: 'b' });
  });
  test('a photo BEFORE the selected one was removed: the selection follows the photo (its position moved)', () => {
    expect(resolveSelection(list('b', 'c'), { index: 1, id: 'b' })).toEqual({ index: 0, id: 'b' });
  });
  test('RETAKE: the selected photo was replaced (new id, same position): the POSITION stays selected, on the new photo', () => {
    expect(resolveSelection(list('a', 'b2', 'c'), { index: 1, id: 'b' })).toEqual({ index: 1, id: 'b2' });
  });
  test('the selected photo was removed and the list is shorter: the position is clamped', () => {
    expect(resolveSelection(list('a', 'b'), { index: 2, id: 'c' })).toEqual({ index: 1, id: 'b' });
  });
  test('an empty list has no selection', () => {
    expect(resolveSelection([], { index: 2, id: 'x' })).toEqual({ index: 0, id: null });
  });
  test('a selection with no id (nothing was selected) falls back to the position', () => {
    expect(resolveSelection(list('a', 'b'), { index: 1, id: null })).toEqual({ index: 1, id: 'b' });
  });
  test('it never changes its inputs and always gives the same answer', () => {
    const photos = list('a', 'b');
    const selection = { index: 1, id: 'zzz' };
    const frozen = JSON.stringify({ photos, selection });
    const first = resolveSelection(photos, selection);
    expect(resolveSelection(photos, selection)).toEqual(first);
    expect(JSON.stringify({ photos, selection })).toBe(frozen);
  });
});

describe('indexAfterRemoval: which photo is selected after a removal', () => {
  test('first photo of three: the photo that moved into its place (the next one) is selected', () => {
    expect(indexAfterRemoval(0, 3)).toBe(0);
  });
  test('middle photo of three: the next photo takes its place', () => {
    expect(indexAfterRemoval(1, 3)).toBe(1);
  });
  test('last photo of three: the new last photo is selected', () => {
    expect(indexAfterRemoval(2, 3)).toBe(1);
  });
  test('first, middle and last of two photos', () => {
    expect(indexAfterRemoval(0, 2)).toBe(0);
    expect(indexAfterRemoval(1, 2)).toBe(0);
  });
  test('the ONLY photo: nothing remains, the index is 0', () => {
    expect(indexAfterRemoval(0, 1)).toBe(0);
    expect(indexAfterRemoval(0, 0)).toBe(0);
  });
  test('combined with the new list it selects the right photo', () => {
    const before = list('a', 'b', 'c', 'd');
    const after = before.filter(photo => photo.id !== 'b');
    expect(selectionAt(after, indexAfterRemoval(1, before.length))).toEqual({ index: 1, id: 'c' });
    const afterLast = before.filter(photo => photo.id !== 'd');
    expect(selectionAt(afterLast, indexAfterRemoval(3, before.length))).toEqual({ index: 2, id: 'c' });
  });
});

describe('removalKind: which confirmation wording applies', () => {
  test('the only photo is "last" (the camera will open empty); any other count is "other"', () => {
    expect(removalKind(1)).toBe('last');
    expect(removalKind(0)).toBe('last');
    expect(removalKind(2)).toBe('other');
    expect(removalKind(3)).toBe('other');
    expect(removalKind(40)).toBe('other');
  });
});
