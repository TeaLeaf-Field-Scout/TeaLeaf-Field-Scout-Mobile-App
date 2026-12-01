import type React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { createTestRenderer } from './render';

/**
 * Opens collapsed "Details" rows (their `-header`) and information sheets (their `-trigger`), so a test can read what the
 * screen keeps one tap away. A testID that is not on the screen, or is already open, is left alone.
 */
export async function openDisclosures(r: ReactTestRenderer.ReactTestRenderer, ...ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    const closed = r.root.findAll(
      (n) =>
        (n.props.testID === `${id}-header` || n.props.testID === `${id}-trigger`) &&
        typeof n.props.onPress === 'function' &&
        n.props.accessibilityState?.expanded === false,
    );
    if (closed.length) {
      await ReactTestRenderer.act(async () => {
        closed[closed.length - 1].props.onPress({});
      });
    }
  }
}

/**
 * `createTestRenderer` for a test about CONTENT that sits one tap away: the named disclosures are opened after the first
 * render and again on every `openAll()` (call it from the test's flush, since some appear only after a state change).
 * What is collapsed by default is checked in `__tests__/captureDeclutter.test.tsx`.
 */
export function createDisclosedRenderer(...ids: readonly string[]) {
  const base = createTestRenderer();
  let current: ReactTestRenderer.ReactTestRenderer | null = null;
  let enabled = true;
  const openAll = async () => {
    if (!enabled || !current) return;
    try {
      current.root;
    } catch {
      return; // the test unmounted it itself
    }
    await openDisclosures(current, ...ids);
  };
  return {
    async render(element: React.ReactElement) {
      current = await base.render(element);
      await openAll();
      return current;
    },
    async unmountAll() {
      current = null;
      await base.unmountAll();
    },
    openAll,
    /** For a test about the screen as it first appears (collapsed), or about timers. */
    setAutoOpen(value: boolean) {
      enabled = value;
    },
  };
}

/** Everything the photo screens keep one tap away. */
export const PHOTO_DISCLOSURES = ['photo-quality-why', 'photo-quality-info', 'photo-check-details', 'photos-reviewed-info', 'photo-preview-info'] as const;

/** Everything the Location step keeps one tap away. */
export const LOCATION_DISCLOSURES = ['capture-location-details', 'capture-place-info', 'capture-map-info'] as const;
