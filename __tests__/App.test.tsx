/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../src/app/App';
import i18n from '../src/i18n';
import { useAppStore } from '../src/store';
import { useAuthStore } from '../src/features/auth/authStore';

const TAB_IDS = ['tab-home', 'tab-capture', 'tab-tasks', 'tab-map', 'tab-more'];

function collectText(node: ReactTestRenderer.ReactTestInstance): string[] {
  return node
    .findAll((n) => (n.type as unknown) === 'Text')
    .map((n) => n.children.join(''));
}

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

// Phase 3: the app shows the sign-in flow until the user is signed in. These tests are
// about the signed-in app, so they start signed in (the auth store, in memory).
beforeEach(() => {
  useAuthStore.setState({ signedIn: true });
});


async function render() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  // Async act: the Home screen's loading spinner and data request settle inside it.
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<App />);
  });
  mounted.push(renderer);
  return renderer;
}

beforeEach(async () => {
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('en');
  });
});

// Unmount and flush navigation timers so nothing fires after teardown.
afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    while (mounted.length) {
      mounted.pop()!.unmount();
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  });
});

test('renders the five placeholder tabs', async () => {
  const renderer = await render();
  for (const id of TAB_IDS) {
    expect(renderer.root.findAllByProps({ testID: id }).length).toBeGreaterThan(0);
  }
  const text = collectText(renderer.root);
  for (const label of ['Home', 'Capture', 'My Tasks', 'Map', 'More']) {
    expect(text).toContain(label);
  }
});

test('switching the in-memory language changes tab labels', async () => {
  const renderer = await render();
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('si');
  });
  expect(collectText(renderer.root)).toContain(i18n.getFixedT('si')('tabs.home'));
  await ReactTestRenderer.act(() => {
    useAppStore.getState().setLanguage('ta');
  });
  expect(collectText(renderer.root)).toContain(i18n.getFixedT('ta')('tabs.home'));
});
