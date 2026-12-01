/**
 * The "Captured photos (n)" model (Camera module, phase C6.7.1). PURE and deterministic: no React, no native import,
 * no session, no navigation, no clock. The screen and its route feed it plain values and it answers plain values, so
 * every rule of the review screen (which photo is selected, what Previous/Next do at the ends, what is selected after a
 * removal or a retake, which confirmation wording applies) is testable on its own.
 *
 * The selected photo is remembered as an INDEX plus the photo's ID. The id keeps the selection on the same photo when
 * the list changes around it (another photo is removed before it). The index keeps the selection at the same POSITION
 * when the photo itself is replaced by a retake: a retake gives the new photo a new id but the same position (C6.6), so
 * the id is no longer found and the position is used. Nothing here ever reorders photos.
 */
export interface ReviewPhoto {
  id: string;
  uri: string;
}

export interface Selection {
  /** The selected position (0-based). 0 when there are no photos. */
  index: number;
  /** The selected photo's id, or null when there are no photos. */
  id: string | null;
}

/** Keeps an index inside the list: 0 for an empty list, and 0 for anything that is not a whole number. */
export function clampIndex(index: number, count: number): number {
  if (!Number.isInteger(count) || count <= 0 || !Number.isInteger(index)) {
    return 0;
  }
  return Math.min(Math.max(index, 0), count - 1);
}

/** The selection for a position of the given list (clamped), carrying that photo's id. */
export function selectionAt(photos: readonly ReviewPhoto[], index: number): Selection {
  const clamped = clampIndex(index, photos.length);
  return { index: clamped, id: photos[clamped]?.id ?? null };
}

/**
 * Re-reads a remembered selection against the CURRENT list:
 * - the remembered photo is still there (even at another position): select it;
 * - it is gone (removed, or replaced by a retake that gave the position a new id): keep the same POSITION, clamped;
 * - the list is empty: no selection.
 */
export function resolveSelection(photos: readonly ReviewPhoto[], selection: Selection): Selection {
  if (photos.length === 0) {
    return { index: 0, id: null };
  }
  if (selection.id !== null) {
    const found = photos.findIndex(photo => photo.id === selection.id);
    if (found !== -1) {
      return { index: found, id: selection.id };
    }
  }
  return selectionAt(photos, selection.index);
}

/** What the pager shows ("Photo 2 of 3") and which of its buttons work. All 1-based and bounded. */
export interface PagerState {
  /** 1-based number of the selected photo; 0 when there are no photos. */
  current: number;
  total: number;
  canPrevious: boolean;
  canNext: boolean;
}

export function pagerState(index: number, count: number): PagerState {
  const total = Number.isInteger(count) && count > 0 ? count : 0;
  if (total === 0) {
    return { current: 0, total: 0, canPrevious: false, canNext: false };
  }
  const at = clampIndex(index, total);
  return { current: at + 1, total, canPrevious: at > 0, canNext: at < total - 1 };
}

/** The position Previous goes to: one back, never before the first photo (no wrap-around). */
export function previousIndex(index: number, count: number): number {
  return clampIndex(clampIndex(index, count) - 1, count);
}

/** The position Next goes to: one forward, never past the last photo (no wrap-around). */
export function nextIndex(index: number, count: number): number {
  return clampIndex(clampIndex(index, count) + 1, count);
}

/**
 * The position to select after the photo at `removedIndex` was removed from a list that had `countBefore` photos: the
 * photo that moved into its place (the NEXT one), or the new last photo when the last one was removed. 0 when nothing
 * remains.
 */
export function indexAfterRemoval(removedIndex: number, countBefore: number): number {
  const remaining = Math.max(countBefore - 1, 0);
  if (remaining === 0) {
    return 0;
  }
  return clampIndex(removedIndex, remaining);
}

/** Which confirmation wording applies: the last photo opens the camera empty (Figma), any other photo does not. */
export type RemovalKind = 'last' | 'other';

export function removalKind(count: number): RemovalKind {
  return count <= 1 ? 'last' : 'other';
}
