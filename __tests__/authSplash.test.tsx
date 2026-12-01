/**
 * @format
 */

import React from 'react';
import { Image } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import i18n from '../src/i18n';
import { SplashScreen, SPLASH_DEMO_DELAY_MS } from '../src/features/auth/screens/SplashScreen';
import { byTestId, createTestRenderer } from '../test-utils/render';
import { a11yNode, hasTestId, leafTexts, pressableById, resetAuthTestState, tr } from '../test-utils/authScreens';

// Minimal local typings for the Node built-ins used here
// (`@types/node` is not a project dependency).
declare const __dirname: string;
declare function require(id: 'fs'): { readFileSync(file: string, encoding: 'utf8'): string };
declare function require(id: 'path'): { join(...parts: string[]): string };
const nodeFs = require('fs');
const nodePath = require('path');

const t = createTestRenderer();
afterEach(async () => {
  await t.unmountAll();
  await resetAuthTestState();
});

const wait = (ms: number) =>
  ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setTimeout(() => resolve(), ms));
  });

describe('Splash: loading', () => {
  test('shows the brand, tagline, welcome message and loading label', async () => {
    const r = await t.render(<SplashScreen />);
    const texts = leafTexts(r).join('|');
    expect(texts).toContain('Tea|Leaf');
    expect(texts).toContain('FIELD SCOUT');
    for (const key of ['auth.brand.tagline', 'auth.splash.welcome', 'auth.splash.message', 'auth.splash.loading']) {
      expect(leafTexts(r)).toContain(tr()(key));
    }
  });

  test('uses the approved background and the official logo, hidden from screen readers', async () => {
    const r = await t.render(<SplashScreen />);
    const images = r.root.findAllByType(Image);
    expect(images.map(i => i.props.testID)).toEqual(
      expect.arrayContaining(['splash-background', 'splash-logo']),
    );
    for (const id of ['splash-background', 'splash-logo']) {
      const image = byTestId(r, id);
      expect(image.props.accessible).toBe(false);
      expect(image.props.importantForAccessibility).toBe('no');
    }
    expect(byTestId(r, 'splash-background').props.resizeMode).toBe('cover');
  });

  test('draws both readability overlays', async () => {
    const r = await t.render(<SplashScreen />);
    expect(hasTestId(r, 'splash-overlay-top')).toBe(true);
    expect(hasTestId(r, 'splash-overlay-bottom')).toBe(true);
  });

  test('the loading indicator is announced as a progress bar with the loading text', async () => {
    const r = await t.render(<SplashScreen />);
    const loading = byTestId(r, 'splash-loading');
    expect(loading.props.accessibilityRole).toBe('progressbar');
    expect(loading.props.accessibilityLabel).toBe(tr()('auth.splash.loading'));
    expect(hasTestId(r, 'splash-error')).toBe(false);
  });

  test('has exactly one heading for the brand and one for the welcome message', async () => {
    const r = await t.render(<SplashScreen />);
    // The wordmark is one heading (a View with the full name); the welcome text is the other.
    const headings = r.root.findAll(
      n => typeof n.type === 'string' && n.props.accessibilityRole === 'header',
    );
    expect(headings.length).toBe(2);
    expect(byTestId(r, 'splash-brand-name').props.accessibilityLabel).toBe('TeaLeaf Field Scout');
  });
});

describe('Splash: demonstration transition', () => {
  test('the default delay is short and is only a demonstration value', () => {
    expect(SPLASH_DEMO_DELAY_MS).toBeLessThanOrEqual(3000);
  });

  test('reports "finished" once, only after the delay', async () => {
    const onFinished = jest.fn();
    await t.render(<SplashScreen onFinished={onFinished} transitionDelayMs={60} />);
    expect(onFinished).not.toHaveBeenCalled();
    await wait(150);
    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  test('does not report anything if it is removed before the delay', async () => {
    const onFinished = jest.fn();
    await t.render(<SplashScreen onFinished={onFinished} transitionDelayMs={60} />);
    await t.unmountAll();
    await wait(150);
    expect(onFinished).not.toHaveBeenCalled();
  });

  test('never reports "finished" in the error state', async () => {
    const onFinished = jest.fn();
    await t.render(<SplashScreen status="error" onFinished={onFinished} transitionDelayMs={30} />);
    await wait(120);
    expect(onFinished).not.toHaveBeenCalled();
  });
});

describe('Splash: initialisation-error presentation', () => {
  test('shows the error message and "Try again", and no loading indicator', async () => {
    const r = await t.render(<SplashScreen status="error" />);
    const texts = leafTexts(r);
    expect(texts).toContain(tr()('auth.splash.errorTitle'));
    expect(texts).toContain(tr()('auth.splash.errorBody'));
    expect(texts).toContain(tr()('auth.splash.retry'));
    expect(hasTestId(r, 'splash-loading')).toBe(false);
    expect(hasTestId(r, 'splash-error')).toBe(true);
  });

  test('"Try again" calls onRetry', async () => {
    const onRetry = jest.fn();
    const r = await t.render(<SplashScreen status="error" onRetry={onRetry} />);
    ReactTestRenderer.act(() => pressableById(r, 'splash-retry').props.onPress({}));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(a11yNode(r, 'splash-retry').props.accessibilityRole).toBe('button');
  });

  test('does not start any real initialisation: it has no backend or storage code', () => {
    const source = nodeFs.readFileSync(
      nodePath.join(__dirname, '..', 'src', 'features', 'auth', 'screens', 'SplashScreen.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/fetch\(|axios|XMLHttpRequest|keychain|op-sqlite|services\/(storage|workspace)/i);
  });
});

describe('Splash: Sinhala and Tamil', () => {
  test.each(['si', 'ta'] as const)('shows the %s welcome text', async lang => {
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage(lang);
    });
    const r = await t.render(<SplashScreen />);
    const texts = leafTexts(r);
    expect(texts).toContain(tr(lang)('auth.splash.welcome'));
    expect(texts).toContain(tr(lang)('auth.splash.loading'));
    expect(tr(lang)('auth.splash.welcome')).not.toBe(tr('en')('auth.splash.welcome'));
  });
});
