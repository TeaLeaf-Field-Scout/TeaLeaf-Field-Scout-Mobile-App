/**
 * @format
 */

import React from 'react';
import { Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Screen } from '../src/components/layout/Screen';
import {
  FOCUS_BORDER_CLEARANCE,
  KEYBOARD_GAP,
  keyboardOverlap,
  scrollDeltaToClear,
  useKeyboardOverlap,
} from '../src/components/layout/useKeyboardOverlap';
import { borderWidth } from '../src/theme';
import { createTestRenderer } from '../test-utils/render';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
const fs = require('fs');
const path = require('path');

const t = createTestRenderer();
afterEach(async () => {
  await t.unmountAll();
  jest.restoreAllMocks();
});

type Handler = (event: { endCoordinates: { height: number; screenY: number } }) => void;

/** Capture the keyboard listeners the code under test registers. */
function captureKeyboard() {
  const handlers: Record<string, Handler> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: Handler) => {
    handlers[name] = fn;
    return { remove: jest.fn() };
  }) as never);
  return handlers;
}

const scrollStyle = (r: ReactTestRenderer.ReactTestRenderer) =>
  StyleSheet.flatten(r.root.findByType(ScrollView).props.style) as Record<string, unknown>;

const renderScreen = () =>
  t.render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
    >
      <Screen />
    </SafeAreaProvider>,
  );

describe('Screen keeps the keyboard from covering the content', () => {
  test('taps on other controls are handled while the keyboard is open', async () => {
    captureKeyboard();
    const r = await renderScreen();
    expect(r.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
  });

  test("Android's own scroll to the focused field stays enabled", async () => {
    captureKeyboard();
    const r = await renderScreen();
    expect(r.root.findByType(ScrollView).props.scrollsChildToFocus).not.toBe(false);
  });

  test('the scroll handlers of the keyboard correction are attached', async () => {
    captureKeyboard();
    const r = await renderScreen();
    const props = r.root.findByType(ScrollView).props;
    for (const name of [
      'onScroll',
      'onTouchEnd',
      'onScrollBeginDrag',
      'onScrollEndDrag',
      'onMomentumScrollBegin',
      'onMomentumScrollEnd',
    ]) {
      expect(typeof props[name]).toBe('function');
    }
  });

  test('the scroll area starts unshrunk and the hide event keeps it that way', async () => {
    const handlers = captureKeyboard();
    const r = await renderScreen();
    expect(scrollStyle(r).marginBottom).toBe(0);
    await ReactTestRenderer.act(() => {
      handlers.keyboardDidHide({ endCoordinates: { height: 0, screenY: 800 } });
    });
    expect(scrollStyle(r).marginBottom).toBe(0);
  });

  test('overlap is how far the keyboard reaches into the view, never negative', () => {
    expect(keyboardOverlap(1840, 1262)).toBe(578 + KEYBOARD_GAP);
    expect(keyboardOverlap(1000, 1262)).toBe(0);
    expect(keyboardOverlap(1262, 1262)).toBe(0);
    expect(keyboardOverlap(800.4, 480)).toBe(320 + KEYBOARD_GAP);
  });

  test('removes its keyboard listeners on unmount', async () => {
    const remove = jest.fn();
    jest.spyOn(Keyboard, 'addListener').mockImplementation((() => ({ remove })) as never);
    const r = await renderScreen();
    await ReactTestRenderer.act(() => {
      r.unmount();
    });
    expect(remove).toHaveBeenCalledTimes(2);
  });
});

describe('scrollDeltaToClear (pure)', () => {
  test('is the shortfall when the input leaves less than the clearance', () => {
    // Input flush with the bottom of the scroll area: the whole border is missing.
    expect(scrollDeltaToClear(1000, 1000, 2)).toBe(2);
    expect(scrollDeltaToClear(1001, 1000, 2)).toBe(3);
  });

  test('is zero when the clearance already fits', () => {
    expect(scrollDeltaToClear(998, 1000, 2)).toBe(0);
    expect(scrollDeltaToClear(900, 1000, 2)).toBe(0);
  });

  test('is zero for a rounding-sized shortfall', () => {
    expect(scrollDeltaToClear(998.4, 1000, 2)).toBe(0);
    expect(scrollDeltaToClear(998.6, 1000, 2)).toBeCloseTo(0.6);
  });

  test('never scrolls up', () => {
    expect(scrollDeltaToClear(100, 1000, 2)).toBe(0);
  });

  test('is zero for values that are not finite numbers', () => {
    expect(scrollDeltaToClear(NaN, 1000, 2)).toBe(0);
    expect(scrollDeltaToClear(1000, Infinity, 2)).toBe(0);
    expect(scrollDeltaToClear(1000, 1000, NaN)).toBe(0);
  });
});

describe('the clearance is the focused field border', () => {
  test('equals the theme border width the focused field style uses', () => {
    expect(FOCUS_BORDER_CLEARANCE).toBe(2);
    expect(FOCUS_BORDER_CLEARANCE).toBe(borderWidth.strong);
    // Read as text, so the field component is not imported.
    const source = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'components', 'forms', 'fieldState.ts'),
      'utf8',
    );
    expect(source).toMatch(/focused:\s*\{[^}]*borderWidth:\s*borderWidth\.strong/);
  });
});

// ---------------------------------------------------------------------------
// The focused-input correction, with fake native measurements and fake timers.
// ---------------------------------------------------------------------------

type Hook = ReturnType<typeof useKeyboardOverlap>;

function Harness({ onHook }: { onHook: (hook: Hook) => void }) {
  const hook = useKeyboardOverlap();
  onHook(hook);
  return (
    <View ref={hook.ref}>
      <ScrollView {...hook.scrollProps} />
    </View>
  );
}

interface Geometry {
  y: number;
  height: number;
}

/** A native view that reports a window rectangle (dp). */
function nativeView(read: () => Geometry) {
  return {
    measureInWindow: jest.fn(
      (cb: (x: number, y: number, width: number, height: number) => void) => {
        const { y, height } = read();
        cb(0, y, 360, height);
      },
    ),
  };
}

describe('focused-input scroll correction', () => {
  // Scroll area: window y 0..1000. Content starts 300 above it (offset 300).
  let viewport: Geometry;
  let content: Geometry;
  let focused: unknown;
  let scrollTo: jest.Mock;
  let hook: Hook;
  let handlers: Record<string, Handler>;
  let originalState: unknown;

  const show = () =>
    ReactTestRenderer.act(async () => {
      handlers.keyboardDidShow({ endCoordinates: { height: 320, screenY: 480 } });
    });
  const advance = (ms: number) =>
    ReactTestRenderer.act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  const scrolled = () => ReactTestRenderer.act(async () => hook.scrollProps.onScroll());
  const touched = () => ReactTestRenderer.act(async () => hook.scrollProps.onTouchEnd());

  /** An input whose bottom edge is `bottom` (dp, window coordinates). */
  const inputBottomAt = (bottom: number) => {
    const geometry: Geometry = { y: bottom - 100, height: 100 };
    return { geometry, view: nativeView(() => geometry) };
  };

  beforeEach(async () => {
    jest.useFakeTimers();
    viewport = { y: 0, height: 1000 };
    content = { y: -300, height: 5000 };
    scrollTo = jest.fn();
    handlers = captureKeyboard();

    const TextInputWithState = TextInput as unknown as { State?: unknown };
    originalState = TextInputWithState.State;
    TextInputWithState.State = { currentlyFocusedInput: () => focused };

    await t.render(
      <Harness
        onHook={(h) => {
          hook = h;
        }}
      />,
    );
    hook.scrollRef.current = {
      ...nativeView(() => viewport),
      getInnerViewRef: () => nativeView(() => content),
      scrollTo,
    } as never;
    hook.ref.current = nativeView(() => ({ y: 0, height: 800 })) as never;
  });

  afterEach(() => {
    (TextInput as unknown as { State?: unknown }).State = originalState;
    focused = undefined;
    jest.useRealTimers();
  });

  test('a clipped input is scrolled down by exactly the missing clearance', async () => {
    focused = inputBottomAt(1000).view;
    await show();
    await advance(200);
    // offset 300 + delta 2
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ y: 302, animated: false });
  });

  test('uses the current scroll offset, not a fixed one', async () => {
    content = { y: -1234, height: 5000 };
    focused = inputBottomAt(1001).view; // shortfall 3
    await show();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledWith({ y: 1237, animated: false });
  });

  test('an input that already has the clearance is left alone', async () => {
    focused = inputBottomAt(990).view;
    await show();
    await advance(500);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test('a large gap is not chased (the page was moved on purpose, or Android has not scrolled yet)', async () => {
    focused = inputBottomAt(1200).view;
    await show();
    await advance(500);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test('it is idempotent: once corrected, repeating it does nothing', async () => {
    const input = inputBottomAt(1000);
    focused = input.view;
    await show();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(1);

    // The native scroll moved everything up by the correction.
    input.geometry.y -= 2;
    content.y -= 2;
    await scrolled();
    await advance(200);
    await touched();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  test('a repeat before the native scroll lands asks for the same absolute position', async () => {
    focused = inputBottomAt(1000).view;
    await show();
    await advance(200);
    await scrolled(); // nothing moved yet
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollTo.mock.calls[1][0]).toEqual(scrollTo.mock.calls[0][0]);
  });

  test('no focused input: nothing is measured or scrolled', async () => {
    focused = undefined;
    await show();
    await advance(500);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test('without a keyboard on screen there is no correction', async () => {
    focused = inputBottomAt(1000).view;
    await scrolled();
    await touched();
    await advance(500);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test('a measurement that is unavailable at first is retried, then used', async () => {
    const input = inputBottomAt(1000);
    let calls = 0;
    input.view.measureInWindow.mockImplementation((cb) => {
      calls += 1;
      if (calls <= 2) {
        cb(NaN, NaN, NaN, NaN);
      } else {
        cb(0, input.geometry.y, 360, input.geometry.height);
      }
    });
    focused = input.view;
    await show();
    await advance(1000);
    expect(calls).toBe(3);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  test('measurements that never become available stop after a bounded number of retries', async () => {
    const input = inputBottomAt(1000);
    input.view.measureInWindow.mockImplementation((cb) => cb(NaN, NaN, NaN, NaN));
    focused = input.view;
    await show();
    await advance(5000);
    expect(input.view.measureInWindow.mock.calls.length).toBeLessThanOrEqual(4);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test('a measurement that never calls back is treated as unavailable', async () => {
    const input = inputBottomAt(1000);
    input.view.measureInWindow.mockImplementation(() => undefined);
    focused = input.view;
    await show();
    await advance(5000);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test('a missing scroll view is handled safely', async () => {
    hook.scrollRef.current = null;
    focused = inputBottomAt(1000).view;
    await show();
    await advance(500);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test('a throwing measurement is handled safely', async () => {
    const input = inputBottomAt(1000);
    input.view.measureInWindow.mockImplementation(() => {
      throw new Error('native view is gone');
    });
    focused = input.view;
    await show();
    await advance(5000);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test('the user dragging blocks the correction until the scroll ends', async () => {
    focused = inputBottomAt(1000).view;
    await show();
    await ReactTestRenderer.act(async () => hook.scrollProps.onScrollBeginDrag());
    await scrolled(); // scroll events during the drag are ignored
    await touched();
    await advance(1000);
    expect(scrollTo).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => hook.scrollProps.onMomentumScrollEnd());
    await touched();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  test('after the finger lifts it stays "scrolling" while a fling can follow', async () => {
    focused = inputBottomAt(1000).view;
    await show();
    await ReactTestRenderer.act(async () => hook.scrollProps.onScrollBeginDrag());
    await ReactTestRenderer.act(async () => hook.scrollProps.onScrollEndDrag());
    await scrolled();
    await advance(300); // still within the fling window
    expect(scrollTo).not.toHaveBeenCalled();

    await advance(100); // fling window over, no fling started
    await scrolled();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  test('a fling keeps blocking the correction until it ends', async () => {
    focused = inputBottomAt(1000).view;
    await show();
    await ReactTestRenderer.act(async () => hook.scrollProps.onScrollBeginDrag());
    await ReactTestRenderer.act(async () => hook.scrollProps.onScrollEndDrag());
    await ReactTestRenderer.act(async () => hook.scrollProps.onMomentumScrollBegin());
    await advance(2000);
    await scrolled();
    await advance(500);
    expect(scrollTo).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => hook.scrollProps.onMomentumScrollEnd());
    await scrolled();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  // The run itself re-checks "is the user scrolling?" because a run can be
  // scheduled while the user is already scrolling, with nothing to cancel it:
  // a keyboard that appears (or resizes) during a drag, and a fling that starts
  // without a drag-begin. These tests reach that guard directly.
  test('a keyboard that appears during a drag does not scroll the page', async () => {
    focused = inputBottomAt(1000).view;
    await ReactTestRenderer.act(async () => hook.scrollProps.onScrollBeginDrag());
    await show(); // schedules a run while the finger is down
    await advance(1000);
    expect(scrollTo).not.toHaveBeenCalled();

    // Once the user has finished scrolling, the same state is corrected.
    await ReactTestRenderer.act(async () => hook.scrollProps.onScrollEndDrag());
    await advance(400);
    await scrolled();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  test('a keyboard that appears during a fling does not scroll the page', async () => {
    focused = inputBottomAt(1000).view;
    await ReactTestRenderer.act(async () => hook.scrollProps.onMomentumScrollBegin());
    await show();
    await advance(1000);
    expect(scrollTo).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => hook.scrollProps.onMomentumScrollEnd());
    await scrolled();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  test('a fling that starts after a correction was scheduled stops it before it runs', async () => {
    focused = inputBottomAt(1000).view;
    await show(); // run scheduled, waiting for the layout to settle
    // The fling begins without a drag-begin, so nothing cancels the run.
    await ReactTestRenderer.act(async () => hook.scrollProps.onMomentumScrollBegin());
    await advance(1000);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test('no work is scheduled by scroll or touch events while the user is scrolling', async () => {
    // `jest.getTimerCount` also counts React's own scheduler timers, so watch
    // the calls to `setTimeout` that the scroll and touch events make instead.
    const setTimeoutSpy = jest.spyOn(globalThis, 'setTimeout');
    focused = inputBottomAt(1000).view;
    await show();
    expect(setTimeoutSpy).toHaveBeenCalled(); // showing the keyboard schedules a run

    await ReactTestRenderer.act(async () => hook.scrollProps.onScrollBeginDrag());
    setTimeoutSpy.mockClear();
    await scrolled();
    await touched();
    expect(setTimeoutSpy).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => hook.scrollProps.onMomentumScrollBegin());
    setTimeoutSpy.mockClear();
    await scrolled();
    await touched();
    expect(setTimeoutSpy).not.toHaveBeenCalled();

    // Control: once the user has stopped, the same events do schedule a run.
    await ReactTestRenderer.act(async () => hook.scrollProps.onMomentumScrollEnd());
    setTimeoutSpy.mockClear();
    await scrolled();
    expect(setTimeoutSpy).toHaveBeenCalled();
  });

  test('moving focus between fields corrects each one with its own geometry', async () => {
    const first = inputBottomAt(1000);
    focused = first.view;
    await show();
    await advance(200);
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 302, animated: false });

    // Second field: comfortably inside the scroll area, nothing to do.
    const second = inputBottomAt(700);
    focused = second.view;
    await scrolled();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(1);

    // Third field: clipped again, with a different scroll offset.
    content = { y: -500, height: 5000 };
    const third = inputBottomAt(1000);
    focused = third.view;
    await scrolled();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 502, animated: false });
  });

  test('a tap that focuses a field without a native scroll is still corrected', async () => {
    focused = undefined;
    await show();
    await advance(200);
    focused = inputBottomAt(1000).view; // focus arrives later, no scroll event
    await touched();
    await advance(200);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  test('hiding the keyboard cancels a pending correction and resets the overlap', async () => {
    focused = inputBottomAt(1000).view;
    await show();
    expect(hook.overlap).toBe(800 - 480 + KEYBOARD_GAP);
    await ReactTestRenderer.act(async () => {
      handlers.keyboardDidHide({ endCoordinates: { height: 0, screenY: 800 } });
    });
    await advance(1000);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(hook.overlap).toBe(0);
  });

  test('unmounting cancels pending work and leaves no timers behind', async () => {
    const remove = jest.fn();
    jest.spyOn(Keyboard, 'addListener').mockImplementation((() => ({ remove })) as never);
    focused = inputBottomAt(1000).view;
    let local!: Hook;
    const r = await t.render(
      <Harness
        onHook={(h) => {
          local = h;
        }}
      />,
    );
    local.scrollRef.current = {
      ...nativeView(() => viewport),
      getInnerViewRef: () => nativeView(() => content),
      scrollTo,
    } as never;
    await ReactTestRenderer.act(async () => local.scrollProps.onScrollBeginDrag());
    await ReactTestRenderer.act(async () => local.scrollProps.onScrollEndDrag());
    await ReactTestRenderer.act(async () => {
      r.unmount();
    });
    expect(remove).toHaveBeenCalledTimes(2);
    await advance(2000);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('the keyboard overlap measurement', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test('shrinks the scroll area by how far the keyboard reaches into the view, plus the gap', async () => {
    const handlers = captureKeyboard();
    let hook!: Hook;
    await t.render(
      <Harness
        onHook={(h) => {
          hook = h;
        }}
      />,
    );
    hook.ref.current = nativeView(() => ({ y: 0, height: 800 })) as never;
    await ReactTestRenderer.act(async () => {
      handlers.keyboardDidShow({ endCoordinates: { height: 320, screenY: 480 } });
    });
    expect(hook.overlap).toBe(320 + KEYBOARD_GAP);
  });

  test('falls back to the keyboard height when the view cannot be measured', async () => {
    const handlers = captureKeyboard();
    let hook!: Hook;
    await t.render(
      <Harness
        onHook={(h) => {
          hook = h;
        }}
      />,
    );
    hook.ref.current = null;
    await ReactTestRenderer.act(async () => {
      handlers.keyboardDidShow({ endCoordinates: { height: 300, screenY: 500 } });
    });
    expect(hook.overlap).toBe(300 + KEYBOARD_GAP);
  });
});
