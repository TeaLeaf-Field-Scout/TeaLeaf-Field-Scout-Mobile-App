/**
 * @format
 *
 * Negative control for homeHooks.test.tsx: proves the "no React complaints" check
 * would actually see a Hooks-order violation, so a green result there means something.
 */

import React, { useState } from 'react';
import ReactTestRenderer from 'react-test-renderer';

test('a component that calls a Hook conditionally IS reported by React', async () => {
  const reported: string[] = [];
  const spy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    reported.push(String(args[0]));
  });
  function Bad({ extra }: { extra: boolean }) {
    const [a] = useState(1);
    // Deliberately wrong: the second Hook exists only on some renders.
    const b = extra ? useState(2)[0] : 0; // eslint-disable-line react-hooks/rules-of-hooks
    const [c] = useState(3);
    return <>{`${a}${b}${c}`}</>;
  }
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  let threw = false;
  try {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<Bad extra={false} />);
    });
    await ReactTestRenderer.act(async () => {
      renderer.update(<Bad extra />);
    });
  } catch {
    threw = true;
  } finally {
    spy.mockRestore();
    renderer?.unmount();
  }
  expect(threw || reported.some(m => /Hook/i.test(m))).toBe(true);
});
