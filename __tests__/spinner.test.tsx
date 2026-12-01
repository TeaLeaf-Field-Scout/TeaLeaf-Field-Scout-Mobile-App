/**
 * @format
 */

import React from 'react';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { Spinner } from '../src/components/common/Spinner';
import { colors } from '../src/theme';
import { byTestId, createTestRenderer } from '../test-utils/render';

const t = createTestRenderer();

const loopHandle = () => ({
  start: jest.fn(),
  stop: jest.fn(),
  reset: jest.fn(),
});

let reduceMotionListener: ((enabled: boolean) => void) | undefined;
let removeListener: jest.Mock;

function mockReduceMotion(enabled: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(enabled);
  removeListener = jest.fn();
  jest
    .spyOn(AccessibilityInfo, 'addEventListener')
    .mockImplementation(((_event: string, handler: (v: boolean) => void) => {
      reduceMotionListener = handler;
      return { remove: removeListener };
    }) as never);
}

/** Mount and let the async reduce-motion read settle. */
async function mount(element: React.ReactElement) {
  const renderer = await t.render(element);
  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
  });
  return renderer;
}

afterEach(async () => {
  await t.unmountAll();
  jest.restoreAllMocks();
  reduceMotionListener = undefined;
});

describe('Spinner', () => {
  test('renders the Lucide loader icon at 20 dp in the given colour', async () => {
    mockReduceMotion(false);
    const loop = jest.spyOn(Animated, 'loop').mockReturnValue(loopHandle() as never);
    const renderer = await mount(<Spinner color={colors.text.brand} />);
    const svg = renderer.root.findByType(Svg);
    expect(svg.props.width).toBe(20);
    expect(svg.props.stroke).toBe(colors.text.brand);
    expect(loop).toHaveBeenCalled();
  });

  test('supports icon size tokens and exact sizes', async () => {
    mockReduceMotion(true);
    const xl = await mount(<Spinner size="xl" />);
    expect(xl.root.findByType(Svg).props.width).toBe(32);
    const exact = await mount(<Spinner size={18} />);
    expect(exact.root.findByType(Svg).props.width).toBe(18);
  });

  describe('motion', () => {
    test('rotates a full turn, forever, when motion is allowed', async () => {
      mockReduceMotion(false);
      const handle = loopHandle();
      const loop = jest.spyOn(Animated, 'loop').mockReturnValue(handle as never);
      const timing = jest.spyOn(Animated, 'timing');

      await mount(<Spinner testID="spin" />);
      expect(loop).toHaveBeenCalledTimes(1);
      expect(handle.start).toHaveBeenCalledTimes(1);
      const config = timing.mock.calls[0][1];
      expect(config.toValue).toBe(1);
      expect(config.useNativeDriver).toBe(true);
      expect(config.duration).toBeGreaterThan(0);
    });

    test('applies a rotate transform to the icon', async () => {
      mockReduceMotion(false);
      jest.spyOn(Animated, 'loop').mockReturnValue(loopHandle() as never);
      const renderer = await mount(<Spinner testID="spin" />);
      const style = StyleSheet.flatten(byTestId(renderer, 'spin').props.style) as {
        transform: { rotate: unknown }[];
      };
      expect(style.transform[0].rotate).toBeDefined();
    });

    test('stops the animation when unmounted', async () => {
      mockReduceMotion(false);
      const handle = loopHandle();
      jest.spyOn(Animated, 'loop').mockReturnValue(handle as never);
      await mount(<Spinner />);
      await t.unmountAll();
      expect(handle.stop).toHaveBeenCalled();
      expect(removeListener).toHaveBeenCalled();
    });

    test('does not animate when the system asks to reduce motion', async () => {
      mockReduceMotion(true);
      const loop = jest.spyOn(Animated, 'loop').mockReturnValue(loopHandle() as never);
      const renderer = await mount(<Spinner testID="spin" />);
      expect(loop).not.toHaveBeenCalled();
      // The icon is still shown, just still.
      expect(renderer.root.findByType(Svg)).toBeDefined();
    });

    test('does not animate before the setting is known', async () => {
      let resolve!: (v: boolean) => void;
      jest
        .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
        .mockReturnValue(new Promise<boolean>((r) => (resolve = r)));
      jest
        .spyOn(AccessibilityInfo, 'addEventListener')
        .mockReturnValue({ remove: jest.fn() } as never);
      const loop = jest.spyOn(Animated, 'loop').mockReturnValue(loopHandle() as never);

      await t.render(<Spinner />);
      expect(loop).not.toHaveBeenCalled();

      await ReactTestRenderer.act(async () => {
        resolve(false);
        await Promise.resolve();
      });
      expect(loop).toHaveBeenCalledTimes(1);
    });

    test('follows the setting changing while mounted', async () => {
      mockReduceMotion(false);
      const handle = loopHandle();
      const loop = jest.spyOn(Animated, 'loop').mockReturnValue(handle as never);
      await mount(<Spinner />);
      expect(loop).toHaveBeenCalledTimes(1);

      await ReactTestRenderer.act(() => {
        reduceMotionListener?.(true);
      });
      expect(handle.stop).toHaveBeenCalled();
      expect(loop).toHaveBeenCalledTimes(1);

      await ReactTestRenderer.act(() => {
        reduceMotionListener?.(false);
      });
      expect(loop).toHaveBeenCalledTimes(2);
    });
  });

  describe('accessibility', () => {
    test('is decorative by default', async () => {
      mockReduceMotion(true);
      const renderer = await mount(<Spinner testID="spin" />);
      const node = byTestId(renderer, 'spin');
      expect(node.props.accessible).toBe(false);
      expect(node.props.accessibilityElementsHidden).toBe(true);
      expect(node.props.importantForAccessibility).toBe('no-hide-descendants');
    });

    test('a label makes a standalone spinner a progress bar', async () => {
      mockReduceMotion(true);
      const renderer = await mount(<Spinner testID="spin" accessibilityLabel="Loading" />);
      const node = byTestId(renderer, 'spin');
      expect(node.props.accessible).toBe(true);
      expect(node.props.accessibilityRole).toBe('progressbar');
      expect(node.props.accessibilityLabel).toBe('Loading');
    });
  });
});
