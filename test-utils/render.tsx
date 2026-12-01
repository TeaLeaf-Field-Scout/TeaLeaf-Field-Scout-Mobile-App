import type React from 'react';
import ReactTestRenderer from 'react-test-renderer';

/**
 * Shared helper for component tests: mounts inside an async `act` (so promises
 * started on mount, such as reading the reduce-motion setting, settle inside
 * it), and unmounts everything inside `act` afterwards so no timer or update
 * fires after the test.
 *
 * Usage:
 *   const t = createTestRenderer();
 *   afterEach(() => t.unmountAll());
 *   const renderer = await t.render(<Button label="x" />);
 */
export function createTestRenderer() {
  const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

  return {
    async render(element: React.ReactElement) {
      let renderer!: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(element);
      });
      mounted.push(renderer);
      return renderer;
    },
    async unmountAll() {
      await ReactTestRenderer.act(() => {
        while (mounted.length) {
          mounted.pop()!.unmount();
        }
      });
    },
  };
}

/** Host (native) elements of a given type, e.g. 'Text' or 'View'. */
export function hostElements(
  renderer: ReactTestRenderer.ReactTestRenderer,
  type: string,
) {
  return renderer.root.findAll((node) => (node.type as unknown) === type);
}

/** The first host element with the given testID. */
export function byTestId(
  renderer: ReactTestRenderer.ReactTestRenderer,
  testID: string,
) {
  const match = renderer.root.findAll(
    (node) => node.props.testID === testID && typeof node.type === 'string',
  )[0];
  if (!match) {
    throw new Error(`No host element with testID "${testID}"`);
  }
  return match;
}
