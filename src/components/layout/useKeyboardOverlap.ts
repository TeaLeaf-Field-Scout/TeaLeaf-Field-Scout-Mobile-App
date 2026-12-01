import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, TextInput, View } from 'react-native';

/**
 * Space kept between the bottom of the scroll area and the keyboard. The scroll
 * area is shrunk by the keyboard overlap plus this gap.
 */
export const KEYBOARD_GAP = 8;

/**
 * Space the focused field needs below its native input view. A focused field
 * draws a 2 dp border (`borderWidth.strong`) around the input, outside the
 * native input's own bounds. Android scrolls the native input flush to the
 * bottom of the scroll area, which leaves this border outside the area and
 * clips it.
 */
export const FOCUS_BORDER_CLEARANCE = 2;

/** Wait for scrolling and layout to go quiet before measuring. */
const SETTLE_MS = 60;
/** Wait between attempts when a measurement is not available yet. */
const RETRY_MS = 100;
const MAX_RETRIES = 3;
/** A measurement that never calls back is treated as unavailable. */
const MEASURE_TIMEOUT_MS = 250;
/** Time after the finger lifts that it can still become a fling. */
const DRAG_RELEASE_MS = 350;
/** Differences smaller than this (dp) are rounding, not a clipped border. */
const EPSILON = 0.5;
/**
 * Largest correction applied (dp). The flush alignment leaves the input exactly
 * `FOCUS_BORDER_CLEARANCE` short; anything much bigger means the page was moved
 * on purpose (or Android has not scrolled yet), and must not be dragged back.
 */
const MAX_NUDGE = FOCUS_BORDER_CLEARANCE + 2;

/**
 * How much of a view ending at `viewBottom` the keyboard starting at
 * `keyboardTop` covers, plus the gap. Zero when the keyboard does not reach
 * the view.
 */
export function keyboardOverlap(viewBottom: number, keyboardTop: number) {
  const covered = Math.round(viewBottom - keyboardTop);
  return covered > 0 ? covered + KEYBOARD_GAP : 0;
}

/**
 * How far (dp) to scroll down so that `clearance` fits between the bottom of
 * the input and the bottom of the scroll area. Zero when it already fits, when
 * the shortfall is only rounding, or when a value is not a finite number.
 * Never negative: this never scrolls up.
 */
export function scrollDeltaToClear(
  inputBottom: number,
  viewportBottom: number,
  clearance: number,
) {
  if (![inputBottom, viewportBottom, clearance].every(Number.isFinite)) {
    return 0;
  }
  const shortfall = inputBottom + clearance - viewportBottom;
  return shortfall > EPSILON ? shortfall : 0;
}

interface Rect {
  y: number;
  width: number;
  height: number;
}

interface Measurable {
  measureInWindow?: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
}

/** Window rectangle of a native view, or null when it cannot be measured. */
function measure(target: Measurable | null | undefined): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!target || typeof target.measureInWindow !== 'function') {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => resolve(null), MEASURE_TIMEOUT_MS);
    try {
      target.measureInWindow((x, y, width, height) => {
        clearTimeout(timer);
        const valid = [x, y, width, height].every(Number.isFinite);
        resolve(valid && width > 0 && height > 0 ? { y, width, height } : null);
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

/**
 * Keeps the focused field visible above the on-screen keyboard.
 *
 * With edge-to-edge rendering on Android 15 the window is no longer resized
 * for the keyboard (`adjustResize` has no effect), so the keyboard is drawn
 * over the app. Two things are done here:
 *
 * 1. The scroll area is shrunk by how much of it the keyboard covers, plus
 *    `KEYBOARD_GAP`, so Android scrolls the focused field into view above the
 *    keyboard (`overlap`).
 * 2. Android scrolls the native input, not the field around it, so the input
 *    ends up flush with the bottom of the scroll area and the field's focus
 *    border is clipped. After scrolling settles, the page is scrolled down by
 *    the missing `FOCUS_BORDER_CLEARANCE` (`scrollProps`).
 *
 * The correction uses an absolute scroll position computed from fresh
 * measurements each time, so repeating it changes nothing. It is skipped while
 * the user is dragging or flinging.
 */
export function useKeyboardOverlap() {
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [overlap, setOverlap] = useState(0);

  const mounted = useRef(true);
  const keyboardVisible = useRef(false);
  const userScrolling = useRef(false);
  const run = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const releaseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback(() => {
    run.current += 1;
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const clearReleaseTimer = useCallback(() => {
    if (releaseTimer.current !== null) {
      clearTimeout(releaseTimer.current);
      releaseTimer.current = null;
    }
  }, []);

  /** One measurement pass. `retry` means a measurement was unavailable. */
  const clearFocusedInput = useCallback(async (id: number) => {
    const current = () =>
      mounted.current &&
      keyboardVisible.current &&
      !userScrolling.current &&
      run.current === id;

    if (!current()) {
      return 'done';
    }
    const input = TextInput.State?.currentlyFocusedInput?.();
    const scroll = scrollRef.current;
    if (!input || !scroll) {
      return 'done';
    }

    const [viewport, content, field] = await Promise.all([
      measure(scroll as unknown as Measurable),
      measure(scroll.getInnerViewRef?.() as unknown as Measurable),
      measure(input as unknown as Measurable),
    ]);
    if (!current()) {
      return 'done';
    }
    if (!viewport || !content || !field) {
      return 'retry';
    }

    const delta = scrollDeltaToClear(
      field.y + field.height,
      viewport.y + viewport.height,
      FOCUS_BORDER_CLEARANCE,
    );
    if (delta === 0 || delta > MAX_NUDGE) {
      return 'done';
    }
    // The content view moves up by the scroll offset, so its distance above
    // the scroll area is the current offset. Targets are absolute, not relative.
    const offset = viewport.y - content.y;
    scroll.scrollTo({ y: offset + delta, animated: false });
    return 'done';
  }, []);

  const schedule = useCallback(() => {
    cancel();
    const id = run.current;
    const attempt = (n: number, delay: number) => {
      timer.current = setTimeout(() => {
        timer.current = null;
        clearFocusedInput(id)
          .then((outcome) => {
            if (outcome === 'retry' && n < MAX_RETRIES && run.current === id) {
              attempt(n + 1, RETRY_MS);
            }
          })
          .catch(() => undefined);
      }, delay);
    };
    attempt(0, SETTLE_MS);
  }, [cancel, clearFocusedInput]);

  useEffect(() => {
    mounted.current = true;
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      keyboardVisible.current = true;
      const { height, screenY } = event.endCoordinates;
      const view = ref.current;
      if (view && typeof view.measureInWindow === 'function') {
        view.measureInWindow((_x: number, y: number, _w: number, h: number) => {
          if (mounted.current) {
            setOverlap(keyboardOverlap(y + h, screenY));
          }
        });
      } else {
        setOverlap(height > 0 ? height + KEYBOARD_GAP : 0);
      }
      schedule();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardVisible.current = false;
      cancel();
      setOverlap(0);
    });
    return () => {
      mounted.current = false;
      show.remove();
      hide.remove();
      cancel();
      clearReleaseTimer();
    };
  }, [schedule, cancel, clearReleaseTimer]);

  // The scroll area changed size: check again once the layout has settled.
  useEffect(() => {
    if (overlap > 0) {
      schedule();
    }
  }, [overlap, schedule]);

  const onScroll = useCallback(() => {
    // Android scrolls to a newly focused field itself, which lands here.
    if (keyboardVisible.current && !userScrolling.current) {
      schedule();
    }
  }, [schedule]);

  const onTouchEnd = useCallback(() => {
    // A tap can focus a field without Android needing to scroll at all.
    if (keyboardVisible.current && !userScrolling.current) {
      schedule();
    }
  }, [schedule]);

  const onScrollBeginDrag = useCallback(() => {
    clearReleaseTimer();
    userScrolling.current = true;
    cancel();
  }, [cancel, clearReleaseTimer]);

  const onScrollEndDrag = useCallback(() => {
    // Stays "scrolling" while a fling may follow.
    clearReleaseTimer();
    releaseTimer.current = setTimeout(() => {
      releaseTimer.current = null;
      userScrolling.current = false;
    }, DRAG_RELEASE_MS);
  }, [clearReleaseTimer]);

  const onMomentumScrollBegin = useCallback(() => {
    clearReleaseTimer();
    userScrolling.current = true;
  }, [clearReleaseTimer]);

  const onMomentumScrollEnd = useCallback(() => {
    clearReleaseTimer();
    userScrolling.current = false;
  }, [clearReleaseTimer]);

  return {
    ref,
    overlap,
    scrollRef,
    /** Spread onto the `ScrollView` that holds the fields. */
    scrollProps: {
      ref: scrollRef,
      scrollEventThrottle: 16,
      onScroll,
      onTouchEnd,
      onScrollBeginDrag,
      onScrollEndDrag,
      onMomentumScrollBegin,
      onMomentumScrollEnd,
    },
  };
}
